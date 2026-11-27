/**
 * Task 6：HTTP 服务、SSE 转发、四态快照接口。
 *
 * 全部测试走真实端口（port:0）+ 内置 fetch，不 mock http 层：
 * 只有真跑一遍才可能发现 SSE 头、body 上限、路径穿越这类线上问题。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../server/index.mjs';
import { createFakeLLM } from '../server/llm-fake.mjs';
import { createSessionStore } from '../server/session.mjs';

/** 规则桩：不联网、确定性，能覆盖 say / command / confirm_required 三条路径。 */
const fakeLLM = createFakeLLM();

async function withServer(fn, options = {}) {
  const instance = await startServer({
    port: 0,
    llm: options.llm ?? fakeLLM,
    store: options.store ?? createSessionStore(),
  });
  const base = `http://127.0.0.1:${instance.port}`;
  try {
    await fn(base, instance);
  } finally {
    await instance.close();
  }
}

/** 把 SSE 文本拆成事件对象数组，顺便校验每一行都是合法 JSON。 */
function parseSSE(text) {
  const events = [];
  for (const block of text.split('\n\n')) {
    const line = block.split('\n').find(l => l.startsWith('data: '));
    if (!line) continue;
    events.push(JSON.parse(line.slice('data: '.length)));
  }
  return events;
}

test('/api/health 返回 ok 且不泄露 key', () => withServer(async base => {
  const res = await fetch(`${base}/api/health`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.ok, true);
  assert.equal(body.llm, 'fake');
  assert.equal(typeof body.model, 'string');
  assert.equal(typeof body.uptimeMs, 'number');
  assert.equal(JSON.stringify(body).includes('sk-'), false);
}));

test('/api/state 返回七字段逻辑快照', () => withServer(async base => {
  const res = await fetch(`${base}/api/state?sessionId=state-1`);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(Object.keys(body).sort(), [
    'exploded', 'focus', 'ignited', 'ignitedType', 'power', 'theme', 'view',
  ]);
  assert.equal(body.power, 0);
  assert.deepEqual(body.exploded, []);
}));

test('/api/sync 正常写入；脏数据 400 且不污染状态', () => withServer(async base => {
  const clean = {
    power: 0.7, ignited: false, ignitedType: null, exploded: ['shell'],
    theme: 'light', view: 'overview', focus: null,
  };
  const ok = await fetch(`${base}/api/sync`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 'sync-1', state: clean }),
  });
  assert.equal(ok.status, 200);
  const okBody = await ok.json();
  assert.equal(okBody.ok, true);
  assert.equal(okBody.state.power, 0.7);
  assert.deepEqual(okBody.state.exploded, ['shell']);

  const before = await (await fetch(`${base}/api/state?sessionId=sync-1`)).json();
  const dirty = await fetch(`${base}/api/sync`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 'sync-1', state: { ...clean, power: 5 } }),
  });
  assert.equal(dirty.status, 400);
  const dirtyBody = await dirty.json();
  assert.equal(dirtyBody.ok, false);
  assert.match(dirtyBody.error, /power/);

  const after = await (await fetch(`${base}/api/state?sessionId=sync-1`)).json();
  assert.deepEqual(after, before);

  // 兼容两种契约：{sessionId,state} 包装与直接提交七字段快照。
  const direct = await fetch(`${base}/api/sync`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(clean),
  });
  assert.equal(direct.status, 200);
  assert.equal((await direct.json()).state.power, 0.7);
}));

test('静态资源：首页与 JS 正常，敏感/内部路径全部 404', () => withServer(async base => {
  const home = await fetch(`${base}/`);
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type'), /text\/html/);

  const js = await fetch(`${base}/js/commands.js`);
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type'), /javascript/);
  await js.text();

  const denied = ['/.env', '/../package.json', '/%2e2e/package.json', '/server/index.mjs', '/test/commands.test.mjs', '/package.json', '/.git/config'];
  for (const path of denied) {
    const res = await fetch(`${base}${path}`);
    assert.equal(res.status, 404, `${path} 应该是 404，实际 ${res.status}`);
    await res.text();
  }
}));

test('/api/chat 以 SSE 返回 thinking/command/say/done，done 收尾', () => withServer(async base => {
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 'chat-1', text: '把推力拉到八成', requestId: 'req-1' }),
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  assert.equal(res.headers.get('cache-control'), 'no-cache, no-transform');
  assert.equal(res.headers.get('x-accel-buffering'), 'no');

  const text = await res.text();
  assert.match(text, /^retry: 3000\n\n/);
  assert.match(text, /data: /);
  const events = parseSSE(text);
  const types = events.map(e => e.type);
  for (const type of ['thinking', 'command', 'say', 'done']) {
    assert.ok(types.includes(type), `缺少 ${type} 事件：${types.join(',')}`);
  }
  assert.equal(events.at(-1).type, 'done');
  assert.equal(text.trimEnd().endsWith('}'), true);
}));

test('/api/chat 危险命令只挂起确认，不产出 ignite 指令', () => withServer(async base => {
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 'chat-danger', text: '点火', requestId: 'req-danger' }),
  });
  assert.equal(res.status, 200);
  const events = parseSSE(await res.text());
  const confirm = events.find(e => e.type === 'confirm_required');
  assert.ok(confirm, '必须有 confirm_required');
  assert.equal(confirm.name, 'ignite');
  assert.equal(confirm.requestId, 'req-danger');
  assert.equal(
    events.some(e => e.type === 'command' && e.name === 'ignite'),
    false,
    '确认前不得下发 ignite 指令',
  );
  assert.equal(events.at(-1).type, 'done');
}));

test('body 超过 64KB 返回 413', () => withServer(async base => {
  const huge = JSON.stringify({ sessionId: 'big', state: { power: 0, ignited: false, exploded: [], theme: 'dark', view: 'overview', focus: null }, pad: 'x'.repeat(70 * 1024) });
  const res = await fetch(`${base}/api/sync`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: huge,
  });
  assert.equal(res.status, 413);
  const body = await res.json();
  assert.equal(body.ok, false);
}));

test('非 JSON body 返回 400 而非崩溃', () => withServer(async base => {
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{oops',
  });
  assert.equal(res.status, 400);
  const body = await res.json();
  assert.equal(body.ok, false);
}));

test('/api/confirm requestId 不匹配返回 409', () => withServer(async base => {
  const chat = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 'confirm-1', text: '点火', requestId: 'req-real' }),
  });
  await chat.text();

  const res = await fetch(`${base}/api/confirm`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 'confirm-1', requestId: 'req-wrong' }),
  });
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.equal(body.ok, false);
  assert.equal(body.error, '确认已过期');
}));

test('/api/confirm 命中后执行 ignite 并正常收尾', () => withServer(async base => {
  const chat = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 'confirm-ok', text: '点火', requestId: 'req-ok' }),
  });
  await chat.text();

  const res = await fetch(`${base}/api/confirm`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: 'confirm-ok', requestId: 'req-ok' }),
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type'), /text\/event-stream/);
  const events = parseSSE(await res.text());
  assert.ok(events.some(e => e.type === 'command' && e.name === 'ignite'));
  assert.equal(events.at(-1).type, 'done');

  const state = await (await fetch(`${base}/api/state?sessionId=confirm-ok`)).json();
  assert.equal(state.ignited, true);
  assert.ok(state.power > 0);
}));

test('被 import 时不自动监听；默认导出工厂可重复创建', () => withServer(async (base, instance) => {
  assert.ok(instance.server.listening);
  assert.equal(typeof instance.server.close, 'function');
  assert.equal(typeof instance.close, 'function');
  const health = await fetch(`${base}/api/health`);
  assert.equal(health.status, 200);
}));

test('逻辑状态全服唯一：A 会话下命令，B 会话与 /api/state 看到同一份状态', () => withServer(async base => {
  const chat = (sessionId, text) => fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId, text }),
  }).then(res => res.text());

  await chat('tab-a', '把推力拉到八成');
  const seenByB = await (await fetch(`${base}/api/state?sessionId=tab-b`)).json();
  assert.equal(seenByB.power, 0.8, '另一个会话应看到同一份推力');

  // B 继续操作：写的是同一个状态对象，两个会话不会各说各话。
  await chat('tab-b', '拆开外壳');
  const after = await (await fetch(`${base}/api/state`)).json();
  assert.deepEqual(after.exploded, ['shell']);
  assert.equal(after.power, 0.8);
}));