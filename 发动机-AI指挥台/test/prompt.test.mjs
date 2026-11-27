// 上下文组装的契约测试。
// 这一层不调模型、不碰网络：只负责"把哪些信息放进 prompt"。
// 面试会追问的两个数字（命中档案 ≤3、历史 6 轮）都在这里被钉死。
import test from 'node:test';
import assert from 'node:assert/strict';
import { resolveParts, buildMessages, SYSTEM_PROMPT } from '../server/prompt.mjs';
import { appendTurn, createSession, createSessionStore, fromJSON, MAX_TURNS } from '../server/session.mjs';
import { createState, snapshot } from '../server/tools.mjs';

// —— 部件解析：别名、编号、最长匹配、歧义 ——

test('别名命中：核心反应堆 → reactor-core', () => {
  assert.deepEqual(resolveParts('看看核心反应堆').ids, ['reactor-core']);
});

test('口语：把外壳拆了 → shell', () => {
  assert.deepEqual(resolveParts('把外壳拆了').ids, ['shell']);
});

test('口语：打开喷口冷却只命中冷却环（最长匹配优先）', () => {
  const r = resolveParts('打开喷口冷却');
  assert.deepEqual(r.ids, ['nozzle-cooling']);
  assert.ok(!r.ids.includes('nozzles'));
});

test('最长匹配的反面：单说喷口才命中喷管', () => {
  assert.deepEqual(resolveParts('把喷口打开').ids, ['nozzles']);
});

test('口语：动力舱 → reactor-core', () => {
  assert.deepEqual(resolveParts('看看动力舱').ids, ['reactor-core']);
});

test('编号命中：PWR-03 → magnetic-rings，大小写不敏感', () => {
  assert.deepEqual(resolveParts('PWR-03').ids, ['magnetic-rings']);
  assert.deepEqual(resolveParts('pwr-03').ids, ['magnetic-rings']);
  assert.deepEqual(resolveParts('STR-05').ids, ['shell']);
});

test('编号命中：NOZ-01 → nozzles，大小写不敏感', () => {
  // 用 data.js 里真实存在的编号，证明编号索引确实来自数据而不是硬编码。
  assert.deepEqual(resolveParts('NOZ-01').ids, ['nozzles']);
  assert.deepEqual(resolveParts('noz-01').ids, ['nozzles']);
  assert.deepEqual(resolveParts('NOZ-03').ids, ['gimbal']);
});

test('不存在的编号：不猜，返回空', () => {
  // 数据只有 STR-01 / PWR-03 / NOZ-01 这类编号，没有 SE-01-P07 体系；
  // 与其把"第 7 个部件"硬编成映射，不如不命中，让上层反问。
  const r = resolveParts('SE-01-P07 怎么了');
  assert.deepEqual(r.ids, []);
  assert.equal(r.ambiguous, false);

  const unknown = resolveParts('XYZ-99 怎么了');
  assert.deepEqual(unknown.ids, []);
  assert.equal(unknown.ambiguous, false);
});

test('一句话两个部件：喷口和基座都拆开', () => {
  assert.deepEqual(resolveParts('喷口和基座都拆开').ids, ['nozzles', 'foundation']);
});

test('口语：磁约束环 → magnetic-rings', () => {
  assert.deepEqual(resolveParts('磁约束环怎么样了').ids, ['magnetic-rings']);
});

test('动作词不算部件：这玩意儿怎么点火', () => {
  const r = resolveParts('这玩意儿怎么点火');
  assert.deepEqual(r.ids, []);
  assert.equal(r.ambiguous, false);
});

test('一段话命中两个：拆开散热口，再看看喷管', () => {
  assert.deepEqual(resolveParts('拆开散热口，再看看喷管').ids, ['heat-vents', 'nozzles']);
});

test('含糊指代标记 ambiguous 不猜', () => {
  const r = resolveParts('把冷却系统拆了');
  assert.equal(r.ambiguous, true);
  assert.deepEqual(r.ids, []);
  assert.ok(r.candidates.includes('cryo-lines'));
  assert.ok(r.candidates.includes('nozzle-cooling'));
});

test('「壳子」是唯一映射，不再当含糊指代', () => {
  // 决策记录：口语里的"壳子"就是主承力壳体；把它做成多候选会让模型反问一句废话。
  assert.deepEqual(resolveParts('把那个大壳子拆了'), { ids: ['shell'], ambiguous: false, candidates: [] });
  assert.deepEqual(resolveParts('把壳子拆开看看'), { ids: ['shell'], ambiguous: false, candidates: [] });
});

test('无关输入不命中', () => {
  assert.deepEqual(resolveParts('你好'), { ids: [], ambiguous: false, candidates: [] });
});

test('同一部件多次出现只返回一次', () => {
  assert.deepEqual(resolveParts('外壳和主承力壳体').ids, ['shell']);
});

test('英文名大小写不敏感', () => {
  assert.deepEqual(resolveParts('seven aerospike nozzle cluster').ids, ['nozzles']);
});

// —— buildMessages：注入克制、窗口、快照、摘要 ——

const mkSession = id => createSessionStore().create(id);

test('只注入命中的档案，最多 3 条，未命中的不出现', () => {
  const s = mkSession('t1');
  const { messages, hits } = buildMessages(s, '拆开散热口，再看看喷管');
  assert.ok(hits.length <= 3);
  assert.deepEqual(hits.map(p => p.id), ['heat-vents', 'nozzles']);
  const corpus = JSON.stringify(messages);
  assert.ok(corpus.includes('heat-vents'));
  assert.ok(!corpus.includes('基座承压平台'));
});

test('无命中时不注入任何档案', () => {
  const s = mkSession('t1b');
  const { messages, hits } = buildMessages(s, '这玩意儿怎么点火');
  assert.equal(hits.length, 0);
  const sys = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
  assert.ok(!sys.includes('【命中部件档案】'));
});

test('命中超过 3 条时截断到 3 条', () => {
  const s = mkSession('t1c');
  const { hits } = buildMessages(s, '外壳、喷口、基座、散热口、涡轮泵都看看');
  assert.equal(hits.length, 3);
});

test('历史最多 6 轮，超出时最老的进摘要', () => {
  const s = mkSession('t2');
  for (let i = 0; i < 8; i++) {
    appendTurn(s, { user: `第${i}句`, assistant: `第${i}答` });
  }
  assert.equal(s.turns.length, MAX_TURNS);
  const { messages, historyUsed } = buildMessages(s, '继续');
  assert.equal(historyUsed, 6);
  assert.ok(messages.some(m => m.role === 'system' && m.content.includes('摘要')));

  const summary = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
  assert.ok(summary.includes('第0句'));
  assert.ok(summary.includes('第1句'));

  const users = messages.filter(m => m.role === 'user').map(m => m.content);
  assert.deepEqual(users, ['第2句', '第3句', '第4句', '第5句', '第6句', '第7句', '继续']);
  // 6 轮 = 12 条历史消息，不偷偷多留也不多砍。
  assert.equal(messages.length, 1 + 1 + 12 + 1);
});

test('appendTurn 9 轮：只保留 6 轮，摘要不重复叠加', () => {
  const s = mkSession('t2c');
  for (let i = 0; i < 9; i++) {
    appendTurn(s, { user: `第${i}句`, assistant: `第${i}答` });
  }

  // ① 窗口恒定 6 轮；最早 3 轮已离开 turns。
  assert.equal(s.turns.length, 6);
  assert.equal(s.turns[0].user, '第3句');

  // ② 摘要里含最早 3 轮的关键内容。
  for (const i of [0, 1, 2]) {
    assert.ok(s.summary.includes(`第${i}句`), `摘要缺第${i}句`);
  }
  assert.ok(!s.summary.includes('第3句'), '第3句还在窗口内，不应提前进摘要');

  // ③ buildMessages 是纯读：调用前后 summary 一字不变。
  const before = s.summary;
  const first = buildMessages(s, '继续');
  assert.equal(s.summary, before);

  // ④ 消息里只有一个摘要段，且再次构建不会出现第二份。
  const summaries = first.messages.filter(m => m.role === 'system' && m.content.startsWith('【摘要】'));
  assert.equal(summaries.length, 1);

  const second = buildMessages(s, '再继续');
  assert.equal(s.summary, before);
  const again = second.messages.filter(m => m.role === 'system' && m.content.startsWith('【摘要】'));
  assert.equal(again.length, 1);
  assert.ok(!again[0].content.includes('用户：用户：'));
});

test('滚动摘要字段会进入 system（不依赖超窗）', () => {
  const s = mkSession('t2b');
  s.summary = '此前用户已拆开外壳';
  const { messages } = buildMessages(s, '然后呢');
  const summary = messages.find(m => m.role === 'system' && m.content.includes('摘要'));
  assert.ok(summary);
  assert.ok(summary.content.includes('此前用户已拆开外壳'));
});

test('状态快照压缩成一行，含 power/ignited/exploded 数量/theme', () => {
  const s = mkSession('t3');
  s.state.power = 0.35;
  s.state.exploded = new Set(['shell', 'heat-vents']);
  const { messages } = buildMessages(s, '待命');
  const line = messages
    .filter(m => m.role === 'system')
    .map(m => m.content)
    .join('\n')
    .split('\n')
    .find(l => l.includes('【状态】'));
  assert.ok(line, '缺少状态行');
  assert.ok(line.includes('"power":0.35'));
  assert.ok(line.includes('"ignited":false'));
  assert.ok(line.includes('"explodedCount":2'));
  assert.ok(line.includes('"theme":"dark"'));
  assert.ok(line.length < 400, `状态行过长：${line.length}`);
});

test('system 总长受 4000 字符预算保护', () => {
  const s = mkSession('t3b');
  const { messages } = buildMessages(s, '外壳、喷口、基座都看看');
  const sys = messages.filter(m => m.role === 'system').map(m => m.content).join('\n');
  assert.ok(sys.length <= 4000, `system 超预算：${sys.length}`);
});

test('最近一次用户输入不会被重复追加', () => {
  const s = mkSession('t4');
  appendTurn(s, { user: '继续', assistant: '' });
  const { messages, historyUsed } = buildMessages(s, '继续');
  assert.equal(messages.filter(m => m.role === 'user' && m.content === '继续').length, 1);
  assert.equal(historyUsed, 0);
});

test('消息结构：system 开头、user 结尾', () => {
  const s = mkSession('t5');
  const { messages } = buildMessages(s, '看看喷管');
  assert.equal(messages[0].role, 'system');
  assert.equal(messages.at(-1).role, 'user');
  assert.equal(messages.at(-1).content, '看看喷管');
});

// —— 系统提示词：领域知识是 Agent 的价值所在 ——

test('SYSTEM_PROMPT 是纯字符串且含命令清单与输出约束', () => {
  assert.equal(typeof SYSTEM_PROMPT, 'string');
  assert.ok(SYSTEM_PROMPT.length > 200);
  assert.ok(SYSTEM_PROMPT.includes('只允许调用工具'));
  for (const name of ['focus_part', 'explode_part', 'explode_all', 'set_power', 'ignite', 'abort', 'set_view', 'set_theme', 'query_status']) {
    assert.ok(SYSTEM_PROMPT.includes(name), `缺少命令 ${name}`);
  }
});

test('SYSTEM_PROMPT 写明拆解与点火的互斥领域知识', () => {
  assert.match(SYSTEM_PROMPT, /锁定/);
  assert.match(SYSTEM_PROMPT, /ignite/);
  assert.match(SYSTEM_PROMPT, /abort/);
  assert.match(SYSTEM_PROMPT, /确认/);
  assert.match(SYSTEM_PROMPT, /推力上限/);
  assert.match(SYSTEM_PROMPT, /shell/);
  assert.match(SYSTEM_PROMPT, /nozzles/);
});

// —— 会话：存储、TTL、序列化 ——

test('createSession 默认字段齐全', () => {
  const s = createSession();
  assert.equal(typeof s.id, 'string');
  assert.equal(s.turns.length, 0);
  assert.equal(s.summary, '');
  assert.equal(s.lastRequestId, null);
  assert.equal(s.pendingConfirm, null);
  assert.deepEqual(Object.keys(snapshot(s.state)).sort(), [
    'exploded', 'focus', 'ignited', 'ignitedType', 'power', 'theme', 'view',
  ]);
});

test('store 创建 / 读取 / 保存', () => {
  const store = createSessionStore();
  const s = store.create('a');
  assert.equal(store.get('a'), s);
  assert.equal(store.get('missing'), undefined);
  s.summary = '改了';
  assert.equal(store.save(s), s);
  assert.equal(store.get('a').summary, '改了');
  // 同一个 id 再次 create 不覆盖已有会话，避免丢历史。
  assert.equal(store.create('a'), s);
});

test('prune 删除超过 TTL 的会话，保留新鲜的', () => {
  const store = createSessionStore({ ttlMs: 1000 });
  const old = store.create('old');
  const fresh = store.create('fresh');
  old.updatedAt = Date.now() - 5000;
  const removed = store.prune();
  assert.equal(removed, 1);
  assert.equal(store.get('old'), undefined);
  assert.equal(store.get('fresh'), fresh);
});

test('会话可序列化并还原：Set / pendingConfirm / turns 不丢', () => {
  const s = createSession('roundtrip');
  appendTurn(s, { user: '点火', assistant: '需要确认' });
  s.summary = '聊过点火';
  s.lastRequestId = 'r1';
  s.pendingConfirm = { name: 'ignite', args: { type: 'launch' } };
  s.state.power = 0.4;
  s.state.exploded = new Set(['shell']);

  const json = JSON.parse(JSON.stringify(s));
  assert.deepEqual(json.state.exploded, ['shell']);
  assert.deepEqual(json.pendingConfirm, { name: 'ignite', args: { type: 'launch' } });
  assert.deepEqual(json.turns, [{ user: '点火', assistant: '需要确认' }]);

  const restored = fromJSON(json);
  assert.equal(restored.id, 'roundtrip');
  assert.ok(restored.state.exploded instanceof Set);
  assert.deepEqual(snapshot(restored.state), snapshot(s.state));
  assert.deepEqual(restored.pendingConfirm, s.pendingConfirm);
  assert.equal(restored.turns[0].user, '点火');

  // 再序列化一次应当稳定。
  assert.deepEqual(JSON.parse(JSON.stringify(restored)), json);
});