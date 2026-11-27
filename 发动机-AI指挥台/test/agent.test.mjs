/**
 * 指挥台纯逻辑测试：SSE 分块解析、requestId 去重闸门、确认回放的签名去重。
 *
 * 这些都不碰 DOM：agent.js 顶层只定义常量与纯函数，mountAgentDeck 里的 DOM
 * 逻辑在没有 document 的环境下会直接返回空壳，所以 node --test 可以安全 import。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSseParser,
  readSseStream,
  createRequestIdGuard,
  commandSignature,
  formatArgs,
  describeCommand,
  mountAgentDeck,
} from '../js/agent.js';

/* 收集解析结果的小工具 */
function collect() {
  const events = [];
  const parser = createSseParser(data => events.push(data));
  return { events, parser };
}

test('SSE：一个 data 行被网络 chunk 切成两半时仍能解析', () => {
  const { events, parser } = collect();

  // 故意切在 JSON 中间，且第一块没有换行符
  parser.push('data: {"type":"thi');
  assert.equal(events.length, 0, '未见到空行前不能提前回调');

  parser.push('nking","step":1}\n\n');
  assert.equal(events.length, 1);
  assert.deepEqual(JSON.parse(events[0]), { type: 'thinking', step: 1 });
});

test('SSE：跨块截断在 data 前缀与中文字符上也不丢字节', async () => {
  const encoder = new TextEncoder();
  const payload = 'data: {"type":"say","text":"推力已提到 80%"}\n\n';

  // 按字节切三段：data 前缀、JSON 中间、UTF-8 多字节字符中间
  const bytes = encoder.encode(payload);
  const cutA = 3;
  const cutB = Math.floor(bytes.length / 2);
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(bytes.slice(0, cutA));
      controller.enqueue(bytes.slice(cutA, cutB));
      controller.enqueue(bytes.slice(cutB));
      controller.close();
    },
  });

  const events = [];
  await readSseStream(stream, data => events.push(data));
  assert.equal(events.length, 1);
  assert.deepEqual(JSON.parse(events[0]), { type: 'say', text: '推力已提到 80%' });
});

test('SSE：retry / id / event / 注释行全部忽略', () => {
  const { events, parser } = collect();

  parser.push('retry: 3000\n\n');
  parser.push(': keep-alive\n\n');
  parser.push('id: 42\nevent: message\ndata: {"type":"done","steps":2,"ms":120}\n\n');

  assert.equal(events.length, 1, 'retry 行不能变成一个空事件');
  assert.deepEqual(JSON.parse(events[0]), { type: 'done', steps: 2, ms: 120 });
});

test('SSE：一块里多个事件按顺序派发，尾部半截留到下一块', () => {
  const { events, parser } = collect();

  parser.push(
    'retry: 3000\n\n' +
    'data: {"type":"thinking","step":1}\n\n' +
    'data: {"type":"command","name":"set_power","args":{"level":0.8}}\n\n' +
    'data: {"type":"say","text":"好的'
  );

  assert.equal(events.length, 2);
  assert.equal(JSON.parse(events[0]).type, 'thinking');
  assert.equal(JSON.parse(events[1]).name, 'set_power');

  parser.push('，已调整。"}\n\n');
  assert.equal(events.length, 3);
  assert.equal(JSON.parse(events[2]).text, '好的，已调整。');
});

test('SSE：\\r\\n 换行也能切块', () => {
  const { events, parser } = collect();
  parser.push('retry: 3000\r\n\r\ndata: {"type":"say","text":"ok"}\r\n\r\n');
  assert.equal(events.length, 1);
  assert.equal(JSON.parse(events[0]).text, 'ok');
});

test('requestId 闸门：发送中拒绝并发，结算后拒绝同一个 id', () => {
  const guard = createRequestIdGuard();
  const id = '0f8a4b6e-0000-4000-8000-000000000001';

  assert.deepEqual(guard.begin(id), { ok: true });
  assert.equal(guard.pending(), id);

  // 发送中第二次提交（哪怕换 id）也拒绝
  assert.deepEqual(guard.begin('another-id'), { ok: false, reason: 'busy' });
  assert.equal(guard.pending(), id, '被拒绝的提交不能顶掉在飞的那条');

  guard.settle(id);
  assert.equal(guard.pending(), null);

  // 同一个 id 重发：直接忽略
  assert.deepEqual(guard.begin(id), { ok: false, reason: 'duplicate' });

  // 新 id 可以正常发
  assert.deepEqual(guard.begin('fresh-id'), { ok: true });
  guard.settle('fresh-id');
});

test('requestId 闸门：settle 旧 id 不会清掉新请求', () => {
  const guard = createRequestIdGuard();
  guard.begin('a');
  guard.settle('a');
  guard.begin('b');
  guard.settle('a'); // 迟到的 finally
  assert.equal(guard.pending(), 'b', '迟到的 settle 只能结算自己那条');
  guard.settle('b');
});

test('确认回放去重：同一命令不同键顺序的签名相同', () => {
  const a = commandSignature('explode_part', { id: 'nozzle', on: true });
  const b = commandSignature('explode_part', { on: true, id: 'nozzle' });
  assert.equal(a, b);
  assert.notEqual(a, commandSignature('explode_part', { id: 'nozzle', on: false }));
});

test('工具日志格式：等宽行里的参数是单引号、无空格', () => {
  assert.equal(formatArgs({ level: 0.8 }), "'level':0.8");
  assert.equal(formatArgs({ id: 'nozzle', on: true }), "'id':'nozzle','on':true");
  assert.equal(formatArgs({}), '');
  assert.equal(formatArgs(), '');
});

test('确认条文案：点火与发射可区分', () => {
  assert.equal(describeCommand('ignite', { type: 'ignition' }), '点火');
  assert.equal(describeCommand('ignite', { type: 'launch' }), '发射（点火）');
  assert.equal(describeCommand('set_power', { level: 0.8 }), '推力 → 80%');
  assert.equal(describeCommand('explode_part', { id: 'nozzle' }), '拆件 nozzle');
});

test('没有 document 时 mountAgentDeck 返回空壳而不抛错', () => {
  const deck = mountAgentDeck({ run() {}, getState() {}, subscribe() {} });
  assert.equal(typeof deck.destroy, 'function');
  assert.doesNotThrow(() => deck.destroy());
});