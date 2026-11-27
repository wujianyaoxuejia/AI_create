// 模型适配器的契约测试：全程假 fetch，不联网。
// 重点钉死三件事：输出形状、三类错误的语义、只有 schema 错误重试一次。
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createLLM,
  LLMTimeoutError,
  LLMHttpError,
  LLMSchemaError,
} from '../server/llm.mjs';
import { FAKE_FALLBACK, createFakeLLM } from '../server/llm-fake.mjs';

const jsonBody = (payload, status = 200) =>
  new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json' },
  });

const toolCall = (name, args, id = 'call_1') => ({
  id,
  type: 'function',
  function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) },
});

const toolBody = (...calls) => ({
  choices: [{ message: { content: null, tool_calls: calls } }],
});

const textBody = content => ({
  choices: [{ message: { content, tool_calls: [] } }],
});

/** 按序返回响应，并记录每次请求；用尽后重复最后一个。 */
function scriptedFetch(responses) {
  const calls = [];
  const fn = async (url, init) => {
    calls.push({ url, body: JSON.parse(init.body), init });
    const entry = responses[Math.min(calls.length - 1, responses.length - 1)];
    if (typeof entry === 'function') return entry(url, init);
    // Response 的 body 只能读一次；重试时复用同一个对象必须 clone。
    return entry instanceof Response ? entry.clone() : entry;
  };
  fn.calls = calls;
  return fn;
}

const client = (fetchImpl, extra = {}) =>
  createLLM({ apiKey: 'test-key', baseUrl: 'https://example.test/v1', fetchImpl, ...extra });

test('解析 tool_calls：多个调用全部保留且顺序不变', async () => {
  const f = scriptedFetch([
    jsonBody(toolBody(
      toolCall('set_power', { level: 0.8 }, 'a'),
      toolCall('explode_part', { id: 'shell', on: true }, 'b'),
    )),
  ]);
  const out = await client(f).chat([{ role: 'user', content: '拉到八成再拆外壳' }], []);

  assert.equal(out.kind, 'tool_calls');
  assert.deepEqual(out.calls.map(c => c.name), ['set_power', 'explode_part']);
  assert.deepEqual(out.calls[0].args, { level: 0.8 });
  assert.deepEqual(out.calls[1].args, { id: 'shell', on: true });
  assert.equal(out.calls[0].id, 'a');
  assert.deepEqual(out.toolCalls, out.calls);

  // 请求体是最小 OpenAI 形状：model/messages/temperature。
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].url, 'https://example.test/v1/chat/completions');
  assert.equal(f.calls[0].body.temperature, 0);
  assert.equal(f.calls[0].body.model.length > 0, true);
});

test('纯文本响应 → kind text，content 为 null 时归一成空串', async () => {
  const f = scriptedFetch([jsonBody(textBody('好的，已待命')), jsonBody(textBody(null))]);
  const c = client(f);
  const first = await c.chat([{ role: 'user', content: '待命' }], []);
  assert.equal(first.kind, 'text');
  assert.equal(first.text, '好的，已待命');
  assert.deepEqual(first.toolCalls, []);

  const second = await c.chat([{ role: 'user', content: '嗯' }], []);
  assert.equal(second.kind, 'text');
  assert.equal(second.text, '');
});

test('arguments 非法 JSON → LLMSchemaError，且只重试一次（共 2 次请求）', async () => {
  const f = scriptedFetch([jsonBody(toolBody(toolCall('set_power', '{level:0.8')))]);
  await assert.rejects(
    () => client(f).chat([{ role: 'user', content: '八成' }], []),
    err => err instanceof LLMSchemaError
      && err.name === 'LLMSchemaError'
      && /不是合法 JSON/.test(err.message),
  );
  assert.equal(f.calls.length, 2);
});

test('契约外命令名 → LLMSchemaError，不静默丢弃', async () => {
  const f = scriptedFetch([jsonBody(toolBody(toolCall('launch_rocket', { target: 'mars' })))]);
  await assert.rejects(
    () => client(f).chat([{ role: 'user', content: '发射火箭' }], []),
    err => err instanceof LLMSchemaError && /不在契约内/.test(err.message) && /launch_rocket/.test(err.message),
  );
  assert.equal(f.calls.length, 2);
});

test('HTTP 429 → LLMHttpError，带 status 与响应体前 500 字符，且不重试', async () => {
  const body = `slow down ${'x'.repeat(600)}`;
  const f = scriptedFetch([new Response(body, { status: 429 })]);
  await assert.rejects(
    () => client(f).chat([{ role: 'user', content: '八成' }], []),
    err => err instanceof LLMHttpError
      && err.name === 'LLMHttpError'
      && err.status === 429
      && err.body.length === 500
      && err.message.includes('429')
      && err.message.includes('slow down'),
  );
  assert.equal(f.calls.length, 1);
});

test('超时 → LLMTimeoutError，只发 1 次请求', async () => {
  let calls = 0;
  const hang = (url, init) => {
    calls += 1;
    return new Promise((_, reject) => {
      init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
    });
  };
  await assert.rejects(
    () => client(hang, { timeoutMs: 10 }).chat([{ role: 'user', content: '八成' }], []),
    err => err instanceof LLMTimeoutError
      && err.name === 'LLMTimeoutError'
      && /超时/.test(err.message),
  );
  assert.equal(calls, 1);
});

test('schema 错误重试 1 次：第二次请求追加纠正 system，成功后返回正常结果', async () => {
  const f = scriptedFetch([
    jsonBody(toolBody(toolCall('set_power', '{level:0.8'))),
    jsonBody(toolBody(toolCall('set_power', { level: 0.8 }))),
  ]);
  const out = await client(f).chat([{ role: 'user', content: '推力八成' }], []);

  assert.equal(out.kind, 'tool_calls');
  assert.deepEqual(out.calls[0].args, { level: 0.8 });
  assert.equal(f.calls.length, 2);

  const firstMessages = f.calls[0].body.messages;
  const secondMessages = f.calls[1].body.messages;
  assert.equal(secondMessages.length, firstMessages.length + 1);
  const correction = secondMessages.at(-1);
  assert.equal(correction.role, 'system');
  assert.match(correction.content, /上一次输出不合规/);
  assert.match(correction.content, /不是合法 JSON/);
  assert.equal(f.calls[1].body.temperature, 0);
});

test('缺 choices / 缺 message → LLMSchemaError', async () => {
  const noChoices = scriptedFetch([jsonBody({ choices: [] })]);
  await assert.rejects(
    () => client(noChoices).chat([{ role: 'user', content: '八成' }], []),
    err => err instanceof LLMSchemaError && /choices/.test(err.message),
  );
  assert.equal(noChoices.calls.length, 2);

  const noMessage = scriptedFetch([jsonBody({ choices: [{}] })]);
  await assert.rejects(
    () => client(noMessage).chat([{ role: 'user', content: '八成' }], []),
    err => err instanceof LLMSchemaError && /message/.test(err.message),
  );
});

test('缺 apiKey 构造即报错（提示 LLM_API_KEY）', () => {
  assert.throws(() => createLLM({ apiKey: '', env: {} }), /LLM_API_KEY/);
});

test('LLM_FAKE=1 且无 key 时 createLLM 直接返回规则桩', async () => {
  const llm = createLLM({ env: { LLM_FAKE: '1' } });
  const out = await llm.chat([{ role: 'user', content: '点火' }], []);
  assert.equal(out.kind, 'tool_calls');
  assert.equal(out.calls[0].name, 'ignite');
});

test('假模型 10 类中文指令 → 对应 tool_call', async () => {
  const fake = createFakeLLM();
  const cases = [
    ['拆开外壳', 'explode_part', { id: 'shell', on: true }],
    ['把外壳装回', 'explode_part', { id: 'shell', on: false }],
    ['全拆了', 'explode_all', { on: true }],
    ['全部组装回去', 'explode_all', { on: false }],
    ['点火', 'ignite', { type: 'ignition' }],
    ['发射', 'ignite', { type: 'launch' }],
    ['中止模拟', 'abort', {}],
    ['推力 80%', 'set_power', { level: 0.8 }],
    ['八成推力', 'set_power', { level: 0.8 }],
    ['推力调到 0.8', 'set_power', { level: 0.8 }],
    ['看看喷管', 'focus_part', { id: 'nozzles' }],
    ['切白模', 'set_theme', { theme: 'light' }],
    ['切成深色', 'set_theme', { theme: 'dark' }],
    ['切到喷口视角', 'set_view', { preset: 'nozzle' }],
    ['总览视角', 'set_view', { preset: 'overview' }],
    ['现在什么状态', 'query_status', {}],
    ['拆了多少', 'query_status', {}],
  ];

  for (const [input, name, args] of cases) {
    const out = await fake.chat([{ role: 'user', content: input }], []);
    assert.equal(out.kind, 'tool_calls', `${input} 应产出工具调用`);
    assert.equal(out.calls[0].name, name, `${input} 的命令名`);
    assert.deepEqual(out.calls[0].args, args, `${input} 的参数`);
  }
});

test('假模型：同一轮拿到成功回执后改用一句话收尾，不重复同一调用', async () => {
  const fake = createFakeLLM();
  const first = await fake.chat([{ role: 'user', content: '把推力拉到八成' }], []);
  assert.equal(first.kind, 'tool_calls');
  assert.equal(first.calls[0].name, 'set_power');

  const second = await fake.chat([
    { role: 'user', content: '把推力拉到八成' },
    {
      role: 'assistant',
      content: '',
      tool_calls: [{
        id: first.calls[0].id,
        type: 'function',
        function: { name: 'set_power', arguments: JSON.stringify(first.calls[0].args) },
      }],
    },
    {
      role: 'tool',
      tool_call_id: first.calls[0].id,
      name: 'set_power',
      content: JSON.stringify({ ok: true, commands: [{ name: 'set_power', args: { level: 0.8 } }] }),
    },
  ], []);

  assert.equal(second.kind, 'text');
  assert.equal(second.toolCalls.length, 0);
  assert.match(second.content, /80%/);
});

test('假模型：工具回执是错误时不宣称完成', async () => {
  const fake = createFakeLLM();
  const first = await fake.chat([{ role: 'user', content: '拆开外壳' }], []);

  const second = await fake.chat([
    { role: 'user', content: '拆开外壳' },
    {
      role: 'assistant',
      content: '',
      tool_calls: [{
        id: first.calls[0].id,
        type: 'function',
        function: { name: first.calls[0].name, arguments: JSON.stringify(first.calls[0].args) },
      }],
    },
    {
      role: 'tool',
      tool_call_id: first.calls[0].id,
      name: first.calls[0].name,
      content: JSON.stringify({ error: '结构已锁定' }),
    },
  ], []);

  assert.equal(second.kind, 'text');
  assert.match(second.content, /没能执行/);
  assert.match(second.content, /结构已锁定/);
});

test('假模型：一句话里的多件事一次下发多个 tool_call', async () => {
  const out = await createFakeLLM().chat([{ role: 'user', content: '把推力拉到九成，然后切换到白模' }], []);
  assert.equal(out.kind, 'tool_calls');
  assert.deepEqual(out.calls.map(call => call.name), ['set_power', 'set_theme']);
  assert.deepEqual(out.calls[0].args, { level: 0.9 });
  assert.deepEqual(out.calls[1].args, { theme: 'light' });
});

test('假模型：代词回指上一个被提到的部件', async () => {
  const out = await createFakeLLM().chat([{ role: 'user', content: '先看看核心反应堆，再把它拆出来' }], []);
  assert.deepEqual(out.calls.map(call => [call.name, call.args.id]), [
    ['focus_part', 'reactor-core'],
    ['explode_part', 'reactor-core'],
  ]);
});

test('假模型：一句"分别"拆多个部件', async () => {
  const out = await createFakeLLM().chat([{ role: 'user', content: '把外壳和基座分别拆开' }], []);
  assert.deepEqual(out.calls.map(call => call.args.id).sort(), ['foundation', 'shell']);
  assert.ok(out.calls.every(call => call.name === 'explode_part' && call.args.on === true));
});

test('假模型：负百分比带符号，不会被读成正数', async () => {
  const out = await createFakeLLM().chat([{ role: 'user', content: '推力给我拉到 -20%' }], []);
  assert.equal(out.calls[0].name, 'set_power');
  assert.ok(out.calls[0].args.level < 0, `应解析出负数，实际 ${out.calls[0].args.level}`);
});

test('假模型对无关输入返回 say，不报错、不调工具', async () => {
  const out = await createFakeLLM().chat([{ role: 'user', content: '你好' }], []);
  assert.equal(out.kind, 'text');
  assert.equal(out.toolCalls.length, 0);
  assert.equal(out.content, FAKE_FALLBACK);
  assert.ok(out.content.length > 0);
});

test('假模型：点火拿到成功回执后说"已点火"，不再让人"去面板确认"', async () => {
  const messages = [
    { role: 'user', content: '点火' },
    {
      role: 'assistant',
      content: '',
      tool_calls: [{
        id: 'call_ignite',
        type: 'function',
        function: { name: 'ignite', arguments: JSON.stringify({ type: 'ignition' }) },
      }],
    },
    {
      role: 'tool',
      tool_call_id: 'call_ignite',
      name: 'ignite',
      content: JSON.stringify({ ok: true, commands: [{ name: 'ignite', args: { type: 'ignition' } }] }),
    },
  ];

  const out = await createFakeLLM().chat(messages, []);

  assert.equal(out.kind, 'text');
  assert.match(out.content, /已点火/);
  assert.doesNotMatch(out.content, /确认/);
});

test('假模型：发射拿到成功回执后说的是发射，不是点火', async () => {
  const out = await createFakeLLM().chat([
    { role: 'user', content: '发射' },
    {
      role: 'assistant',
      content: '',
      tool_calls: [{
        id: 'call_launch',
        type: 'function',
        function: { name: 'ignite', arguments: JSON.stringify({ type: 'launch' }) },
      }],
    },
    {
      role: 'tool',
      tool_call_id: 'call_launch',
      name: 'ignite',
      content: JSON.stringify({ ok: true, commands: [{ name: 'ignite', args: { type: 'launch' } }] }),
    },
  ], []);

  assert.equal(out.kind, 'text');
  assert.match(out.content, /发射/);
});
// 有些模型（实测 qwen-plus）会把调用写成正文：set_theme(theme="light")。
// 这是形态问题，不是意图问题，能安全还原的就还原；还原不了必须退回文本，不许猜。
const tools = [
  { type: 'function', function: { name: 'set_theme', parameters: { type: 'object' } } },
  { type: 'function', function: { name: 'set_power', parameters: { type: 'object' } } },
];

test('正文形态的工具调用：name(k=v) 被还原成 tool_calls', async () => {
  const f = scriptedFetch([
    jsonBody(textBody('set_theme(theme="light")')),
  ]);
  const out = await client(f).chat([{ role: 'user', content: '切白模' }], tools);

  assert.equal(out.kind, 'tool_calls');
  assert.equal(out.calls[0].name, 'set_theme');
  assert.deepEqual(out.calls[0].args, { theme: 'light' });
});

test('正文形态的工具调用：数字与布尔不被当成字符串', async () => {
  const f = scriptedFetch([
    jsonBody(textBody('set_power(level=0.8, on=true)')),
  ]);
  const out = await client(f).chat([{ role: 'user', content: '推力八成' }], tools);

  assert.deepEqual(out.calls[0].args, { level: 0.8, on: true });
});

test('正文不是可还原的调用时退回文本：契约外名字不认', async () => {
  const f = scriptedFetch([
    jsonBody(textBody('delete_everything(id="shell")')),
  ]);
  const out = await client(f).chat([{ role: 'user', content: '删库' }], tools);

  assert.equal(out.kind, 'text');
  assert.match(out.content, /delete_everything/);
});

test('正文形态但参数解析不出来时退回文本，不编参数', async () => {
  const f = scriptedFetch([
    jsonBody(textBody('set_power(level=)')),
  ]);
  const out = await client(f).chat([{ role: 'user', content: '推力' }], tools);

  assert.equal(out.kind, 'text');
});
