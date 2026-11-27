import test from 'node:test';
import assert from 'node:assert/strict';

import { runTurn, confirmPending } from '../server/agent-loop.mjs';
import { createState, applyCommand } from '../server/tools.mjs';
import { createSession } from '../server/session.mjs';
import { LLMTimeoutError, LLMHttpError, LLMSchemaError } from '../server/llm.mjs';
import { createFakeLLM } from '../server/llm-fake.mjs';

const SESSION_ID = 's1';

/** 内存 store，形状与 Task 3 的 createSessionStore 一致，测试不碰磁盘。 */
function memoryStore() {
  const map = new Map();
  return {
    map,
    get: id => map.get(id),
    create: id => {
      const session = createSession(id);
      map.set(id, session);
      return session;
    },
    save: session => {
      map.set(session.id, session);
      return session;
    },
  };
}

/** 按顺序返回预设响应；用尽后重复最后一个。messages 会被记录，便于断言回灌。 */
function scriptedLLM(responses) {
  const calls = [];
  return {
    calls,
    async chat(input) {
      const messages = Array.isArray(input) ? input : input.messages;
      // 记录调用当时的快照：实现会在同一个数组上继续追加，存引用会看到未来。
      calls.push({ messages: messages.map(message => ({ ...message })), tools: Array.isArray(input) ? arguments[1] : input.tools });
      const response = responses[Math.min(calls.length - 1, responses.length - 1)];
      if (typeof response === 'function') return response(messages);
      if (response instanceof Error) throw response;
      return response;
    },
  };
}

function toolCall(id, name, args) {
  return { id, name, args };
}

function makeCtx(llm) {
  return { llm, store: memoryStore(), state: createState() };
}

function collector() {
  const events = [];
  return { events, emit: event => events.push(event) };
}

const types = events => events.map(event => event.type);

test('纯文本一轮：一次模型调用，thinking → say → done，turns 增加 1', async () => {
  const llm = scriptedLLM([{ content: '我在，发动机目前待机。', toolCalls: [] }]);
  const ctx = makeCtx(llm);
  const { events, emit } = collector();

  const out = await runTurn(ctx, { sessionId: SESSION_ID, text: '现在怎么样？', emit });

  assert.equal(llm.calls.length, 1);
  assert.deepEqual(types(events), ['thinking', 'say', 'done']);
  assert.equal(events[1].text, '我在，发动机目前待机。');
  assert.equal(out.reply, '我在，发动机目前待机。');
  assert.deepEqual(out.executed, []);
  assert.equal(out.pending, null);
  assert.equal(out.truncated, false);
  assert.equal(ctx.store.get(SESSION_ID).turns.length, 1);
  assert.equal(ctx.store.get(SESSION_ID).turns[0].user, '现在怎么样？');
});

test('单命令：explode_part 产生 command 事件并改状态', async () => {
  const llm = scriptedLLM([
    { content: '', toolCalls: [toolCall('c1', 'explode_part', { id: 'shell', on: true })] },
    { content: '已拆开外壳。', toolCalls: [] },
  ]);
  const ctx = makeCtx(llm);
  const { events, emit } = collector();

  const out = await runTurn(ctx, { sessionId: SESSION_ID, text: '拆开外壳', emit });

  assert.equal(llm.calls.length, 2);
  assert.ok(ctx.state.exploded.has('shell'));
  assert.deepEqual(types(events), ['thinking', 'command', 'thinking', 'say', 'done']);
  assert.equal(events[1].name, 'explode_part');
  assert.deepEqual(out.executed.map(c => c.name), ['explode_part']);
  assert.equal(out.reply, '已拆开外壳。');
});

test('一次 applyCommand 产出多条 wire：全部按序 emit，explode_all 在 ignite 前', async () => {
  const ctx = makeCtx(scriptedLLM([
    { content: '', toolCalls: [toolCall('c1', 'ignite', { type: 'ignition' })] },
    { content: '已点火。', toolCalls: [] },
  ]));
  ctx.state.exploded.add('shell');
  ctx.state.exploded.add('heat-vents');

  const first = collector();
  const pendingOut = await runTurn(ctx, {
    sessionId: SESSION_ID,
    text: '点火',
    requestId: 'r-ignite',
    emit: first.emit,
  });
  assert.equal(pendingOut.pending.name, 'ignite');
  assert.ok(types(first.events).includes('confirm_required'));

  const second = collector();
  const out = await confirmPending(ctx, { sessionId: SESSION_ID, requestId: 'r-ignite', emit: second.emit });

  const commands = second.events.filter(event => event.type === 'command');
  assert.deepEqual(commands.map(event => event.name), ['explode_all', 'ignite']);
  assert.deepEqual(commands[0].args, { on: false });
  assert.equal(commands[1].danger, true);
  assert.ok(commands.some(event => typeof event.adjusted === 'string' && event.adjusted.length > 0));
  assert.equal(ctx.state.ignited, true);
  assert.equal(out.executed.length, 2);
});

test('危险命令：confirm_required、无 command、状态未点火、pendingConfirm 已存', async () => {
  const llm = scriptedLLM([{ content: '', toolCalls: [toolCall('c1', 'ignite', {})] }]);
  const ctx = makeCtx(llm);
  const { events, emit } = collector();

  const out = await runTurn(ctx, { sessionId: SESSION_ID, text: '点火', requestId: 'r1', emit });

  assert.ok(types(events).includes('confirm_required'));
  assert.ok(!types(events).includes('command'));
  assert.equal(ctx.state.ignited, false);
  assert.equal(out.executed.length, 0);
  assert.equal(out.pending.name, 'ignite');
  const pending = ctx.store.get(SESSION_ID).pendingConfirm;
  assert.equal(pending.name, 'ignite');
  assert.equal(pending.requestId, 'r1');
});

test('confirmPending：确认后 ignition 生效，pendingConfirm 清空', async () => {
  const llm = scriptedLLM([
    { content: '', toolCalls: [toolCall('c1', 'ignite', { type: 'launch' })] },
    { content: '发射程序已启动。', toolCalls: [] },
  ]);
  const ctx = makeCtx(llm);
  await runTurn(ctx, { sessionId: SESSION_ID, text: '发射', requestId: 'r2', emit: () => {} });

  const { events, emit } = collector();
  const out = await confirmPending(ctx, { sessionId: SESSION_ID, requestId: 'r2', emit });

  assert.equal(ctx.state.ignited, true);
  assert.equal(ctx.state.ignitedType, 'launch');
  assert.equal(ctx.store.get(SESSION_ID).pendingConfirm, null);
  assert.ok(types(events).includes('say'));
  assert.equal(out.reply, '发射程序已启动。');
  assert.ok(types(events).includes('done'));
});

test('连续 5 个不同命令：第 4 步截断，truncated 为 true 且有兜底 say', async () => {
  const step = level => ({ content: '', toolCalls: [toolCall(`x${level}`, 'set_power', { level })] });
  const ctx = makeCtx(scriptedLLM([step(0.1), step(0.2), step(0.3), step(0.4), step(0.5)]));
  const { events, emit } = collector();

  const out = await runTurn(ctx, { sessionId: SESSION_ID, text: '一直降', emit });

  assert.equal(out.steps, 4);
  assert.equal(out.truncated, true);
  assert.equal(out.executed.length, 4);
  assert.match(out.reply, /太复杂/);
  assert.equal(types(events).filter(type => type === 'thinking').length, 4);
  assert.ok(types(events).includes('say'));
});

test('幻觉参数：不抛，错误作为 tool 观察回灌，下一步改对后成功', async () => {
  const llm = scriptedLLM([
    { content: '', toolCalls: [toolCall('c1', 'set_power', { level: 'abc' })] },
    { content: '', toolCalls: [toolCall('c2', 'set_power', { level: 0.4 })] },
    { content: '推力已到 40%。', toolCalls: [] },
  ]);
  const ctx = makeCtx(llm);
  const { events, emit } = collector();

  const out = await runTurn(ctx, { sessionId: SESSION_ID, text: '把推力调一下', emit });

  assert.equal(llm.calls.length, 3);
  const secondMessages = llm.calls[1].messages;
  const observation = secondMessages.at(-1);
  assert.equal(observation.role, 'tool');
  assert.match(observation.content, /set_power\.level/);
  assert.equal(ctx.state.power, 0.4);
  assert.deepEqual(out.executed.map(c => c.name), ['set_power']);
  assert.deepEqual(events.filter(event => event.type === 'command').map(event => event.name), ['set_power']);
});

for (const [label, error, code] of [
  ['timeout', new LLMTimeoutError('LLM 请求超时（20000ms）', { timeoutMs: 20000 }), 'timeout'],
  ['http', new LLMHttpError('LLM HTTP 500: boom', { status: 500, body: 'boom' }), 'http'],
  ['schema', new LLMSchemaError('命令 set_power 的 arguments 不是合法 JSON'), 'schema'],
]) {
  test(`模型错误（${label}）→ emit error + done，不抛，turns 仍增加`, async () => {
    const ctx = makeCtx(scriptedLLM([error]));
    const { events, emit } = collector();

    const out = await runTurn(ctx, { sessionId: SESSION_ID, text: '拆开外壳', emit });

    assert.equal(types(events).includes('error'), true);
    const errorEvent = events.find(event => event.type === 'error');
    assert.equal(errorEvent.code, code);
    assert.equal(types(events).at(-1), 'done');
    assert.match(out.reply, /暂时不可用/);
    assert.equal(ctx.store.get(SESSION_ID).turns.length, 1);
  });
}

test('requestId 幂等：同一 id 两次只执行一次 applyCommand', async () => {
  let applied = 0;
  const spy = (...args) => {
    applied += 1;
    return applyCommand(...args);
  };
  const ctx = makeCtx(scriptedLLM([
    { content: '', toolCalls: [toolCall('c1', 'set_power', { level: 0.3 })] },
    { content: 'ok', toolCalls: [] },
  ]));
  ctx.tools = { applyCommand: spy };

  const first = await runTurn(ctx, { sessionId: SESSION_ID, text: '三成', requestId: 'r9', emit: () => {} });
  const second = await runTurn(ctx, { sessionId: SESSION_ID, text: '三成', requestId: 'r9', emit: () => {} });

  assert.equal(applied, 1);
  assert.equal(ctx.state.power, 0.3);
  assert.equal(first.executed.length, 1);
  assert.deepEqual(second.executed, []);
  assert.equal(ctx.store.get(SESSION_ID).turns.length, 1);
});

test('确认过期：requestId 不匹配 → ok:false，状态不变', async () => {
  const ctx = makeCtx(scriptedLLM([{ content: '', toolCalls: [toolCall('c1', 'ignite', {})] }]));
  await runTurn(ctx, { sessionId: SESSION_ID, text: '点火', requestId: 'r1', emit: () => {} });

  const out = await confirmPending(ctx, { sessionId: SESSION_ID, requestId: 'r2', emit: () => {} });

  assert.equal(out.ok, false);
  assert.match(out.error, /过期/);
  assert.equal(ctx.state.ignited, false);
});

test('规则桩闭环：一条指令只执行一次，正常收尾而不是被截断', async () => {
  const ctx = makeCtx(createFakeLLM());
  const { events, emit } = collector();

  const out = await runTurn(ctx, { sessionId: SESSION_ID, text: '把推力拉到八成', emit });

  assert.equal(ctx.state.power, 0.8);
  assert.equal(out.executed.length, 1);
  assert.equal(out.executed[0].name, 'set_power');
  assert.equal(out.truncated, false);
  assert.doesNotMatch(out.reply, /太复杂/);
  assert.deepEqual(types(events), ['thinking', 'command', 'thinking', 'say', 'done']);
});

test('模型重复下发同一命令：立即收敛，不烧满步数', async () => {
  const repeat = () => ({ content: '', toolCalls: [toolCall('c', 'set_power', { level: 0.5 })] });
  const llm = scriptedLLM([repeat(), repeat(), repeat()]);
  const ctx = makeCtx(llm);

  const out = await runTurn(ctx, { sessionId: SESSION_ID, text: '推力五成' });

  assert.equal(ctx.state.power, 0.5);
  assert.equal(out.executed.length, 1);
  assert.equal(out.truncated, false);
  assert.equal(llm.calls.length, 2);
});

test('查状态：回执里带快照，规则桩能说出真实数字', async () => {
  const ctx = makeCtx(createFakeLLM());
  ctx.state.power = 0.8;
  ctx.state.exploded.add('shell');

  const out = await runTurn(ctx, { sessionId: SESSION_ID, text: '现在什么状态' });

  assert.deepEqual(out.executed, [], '查状态不下发任何指令');
  assert.match(out.reply, /80%/);
  assert.match(out.reply, /已拆 1 个部件/);
});