#!/usr/bin/env node
/**
 * 行星发动机 SE-01 — 20 条用例的端到端回归
 *
 * 判定口径（设计 §13.6）：只比最终快照，不要求命令路径相同。
 * 做法是进程内起真服务（port:0），再用一个"桩客户端"消费 SSE：
 *   - command 事件 → 用同一套 applyCommand 回放到 clientState；
 *   - confirm_required → 只有用例声明 autoConfirm 时才回 /api/confirm（§13.4）；
 *   - 每轮结束 POST /api/sync 把客户端快照写回（§13.1 单写者，下一轮 prompt 才准）。
 *
 * 为什么不用浏览器：评测的是指令流水线，不是像素。渲染由手动验收清单覆盖。
 * 为什么假模型固定 exit 0：规则桩不是评测对象，假分数不能当对外结论（§13.8）。
 */

import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

import { startServer } from '../server/index.mjs';
import { applyCommand, createState, snapshot } from '../server/tools.mjs';

const CASES_PATH = new URL('./cases.json', import.meta.url);
const DEFAULT_MIN = 0.85;
const USAGE = '用法：node eval/run.mjs [--min 0.85]';

/** 计划 Step 1 的分布；用例文件写错时在这里立刻报出来，避免"悄悄少测一类"。 */
const DISTRIBUTION = {
  single: 7,
  multi: 4,
  ambiguous: 1,
  'out-of-range': 3,
  irrelevant: 2,
  danger: 3,
};

const CASE_KEYS = new Set(['category', 'text', 'expect', 'autoConfirm', 'note']);
const EXPECT_KEYS = new Set([
  'power', 'ignited', 'ignitedType', 'exploded', 'theme', 'view', 'focus',
  'ambiguous', 'pending',
]);
const SNAPSHOT_KEYS = ['power', 'ignited', 'ignitedType', 'exploded', 'theme', 'view', 'focus'];

// ---------------------------------------------------------------------------
// 参数与用例
// ---------------------------------------------------------------------------

function parseArgs(argv) {
  let min = DEFAULT_MIN;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      console.log(USAGE);
      process.exit(0);
    }
    let raw;
    if (arg === '--min') {
      raw = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--min=')) {
      raw = arg.slice('--min='.length);
    } else {
      throw new Error(`未知参数 ${arg}。${USAGE}`);
    }
    const value = Number(raw);
    if (raw === undefined || raw === '' || !Number.isFinite(value) || value < 0 || value > 1) {
      throw new Error(`--min 需要 0 到 1 之间的数，收到 ${raw === undefined ? '(空)' : raw}。${USAGE}`);
    }
    min = value;
  }
  return { min };
}

/**
 * 读用例并做结构校验。
 *
 * 校验不是洁癖：expect 里的字段名写错（例如 ambigious）会让判定静默通过，
 * 比脚本直接报错更难发现，所以未知字段一律拒绝。
 */
function loadCases() {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(CASES_PATH, 'utf8'));
  } catch (error) {
    throw new Error(`读不到 ${CASES_PATH.pathname}：${error.message}`);
  }
  if (!Array.isArray(parsed)) throw new Error('cases.json 顶层必须是数组');
  if (parsed.length !== 20) throw new Error(`用例必须是 20 条，实际 ${parsed.length} 条`);

  const counts = {};
  parsed.forEach((item, index) => {
    const at = `第 ${index + 1} 条`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      throw new Error(`${at}：必须是对象`);
    }
    for (const key of Object.keys(item)) {
      if (!CASE_KEYS.has(key)) throw new Error(`${at}：未知字段 ${key}`);
    }
    if (typeof item.text !== 'string' || !item.text.trim()) {
      throw new Error(`${at}：text 必须是非空字符串`);
    }
    if (!Object.prototype.hasOwnProperty.call(DISTRIBUTION, item.category)) {
      throw new Error(`${at}：category 必须是 ${Object.keys(DISTRIBUTION).join(' / ')}`);
    }
    if (!item.expect || typeof item.expect !== 'object' || Array.isArray(item.expect)) {
      throw new Error(`${at}：expect 必须是对象`);
    }
    for (const key of Object.keys(item.expect)) {
      if (!EXPECT_KEYS.has(key)) throw new Error(`${at}：expect 里的未知字段 ${key}`);
    }
    if ('ambiguous' in item.expect && item.expect.ambiguous !== true) {
      throw new Error(`${at}：ambiguous 只能是 true`);
    }
    if ('pending' in item.expect && (typeof item.expect.pending !== 'string' || !item.expect.pending)) {
      throw new Error(`${at}：pending 必须是命令名`);
    }
    if ('power' in item.expect && (
      typeof item.expect.power !== 'number'
      || !Number.isFinite(item.expect.power)
      || item.expect.power < 0
      || item.expect.power > 1
    )) {
      throw new Error(`${at}：power 必须是 0..1 的有限数`);
    }
    if ('exploded' in item.expect && !Array.isArray(item.expect.exploded)) {
      throw new Error(`${at}：exploded 必须是数组`);
    }
    if ('autoConfirm' in item && typeof item.autoConfirm !== 'boolean') {
      throw new Error(`${at}：autoConfirm 必须是布尔值`);
    }
    counts[item.category] = (counts[item.category] ?? 0) + 1;
  });

  for (const [category, want] of Object.entries(DISTRIBUTION)) {
    const got = counts[category] ?? 0;
    if (got !== want) {
      throw new Error(`用例分布不符：${category} 期望 ${want} 条，实际 ${got} 条`);
    }
  }

  return parsed;
}

// ---------------------------------------------------------------------------
// HTTP / SSE
// ---------------------------------------------------------------------------

/** 把 SSE 流逐块拆成事件对象；服务端一条事件一帧，retry 注释块直接跳过。 */
async function readSse(res, onEvent) {
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  const emitBlock = async block => {
    const payload = block
      .split('\n')
      .filter(line => line.startsWith('data:'))
      .map(line => line.slice('data:'.length).trimStart())
      .join('\n');
    if (!payload) return;
    let event;
    try {
      event = JSON.parse(payload);
    } catch {
      throw new Error(`SSE 事件不是合法 JSON：${payload.slice(0, 120)}`);
    }
    await onEvent(event);
  };

  const drain = async () => {
    let boundary;
    while ((boundary = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, boundary);
      buffer = buffer.slice(boundary + 2);
      await emitBlock(block);
    }
  };

  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      await drain();
    }
    buffer += decoder.decode();
    await drain();
    if (buffer.trim()) await emitBlock(buffer);
  } finally {
    reader.releaseLock();
  }
}

/** POST 一个 SSE 接口并逐事件回调；非 2xx 直接抛错，交给用例记录。 */
async function postSse(base, pathname, payload, onEvent) {
  const res = await fetch(`${base}${pathname}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`${pathname} 返回 HTTP ${res.status}${detail ? `：${detail.slice(0, 160)}` : ''}`);
  }
  const type = res.headers.get('content-type') ?? '';
  if (!type.includes('text/event-stream')) {
    const detail = await res.text().catch(() => '');
    throw new Error(`${pathname} 未返回 SSE（${type}）：${detail.slice(0, 160)}`);
  }
  await readSse(res, onEvent);
}

/** 整份覆盖服务端逻辑状态（§13.1）。 */
async function syncState(base, sessionId, state) {
  const res = await fetch(`${base}/api/sync`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId, state }),
  });
  if (!res.ok) throw new Error(`/api/sync 返回 HTTP ${res.status}`);
  const body = await res.json();
  if (!body.ok) throw new Error(`/api/sync 失败：${body.error ?? 'unknown'}`);
}

// ---------------------------------------------------------------------------
// 判定
// ---------------------------------------------------------------------------

function compareSnapshot(actual, expected) {
  const problems = [];

  if ('power' in expected) {
    const got = Number(actual.power);
    if (!Number.isFinite(got) || Math.abs(got - expected.power) > 0.01) {
      problems.push(`power 期望 ${expected.power}（±0.01），实际 ${actual.power}`);
    }
  }
  for (const key of ['ignited', 'ignitedType', 'theme', 'view', 'focus']) {
    if (!(key in expected)) continue;
    if (actual[key] !== expected[key]) {
      problems.push(`${key} 期望 ${String(expected[key])}，实际 ${String(actual[key])}`);
    }
  }
  if ('exploded' in expected) {
    // 只比集合，不比顺序：同一条命令路径不必产生同样的数组顺序。
    const want = [...new Set(expected.exploded)].sort();
    const got = [...new Set(actual.exploded)].sort();
    if (want.join(',') !== got.join(',')) {
      problems.push(`exploded 期望 [${want.join(',')}]，实际 [${got.join(',')}]`);
    }
  }

  return problems;
}

function judge(testCase, state, stats) {
  const problems = [];
  const expected = testCase.expect ?? {};

  if (stats.errors.length > 0) problems.push(`请求/模型错误：${stats.errors.join('；')}`);
  if (stats.applyErrors.length > 0) problems.push(`桩客户端回放失败：${stats.applyErrors.join('；')}`);

  if (expected.ambiguous) {
    if (stats.emitted.length > 0) {
      problems.push(`期望不产生任何 command，实际 ${stats.emitted.map(c => `${c.name}${JSON.stringify(c.args)}`).join(' → ')}`);
    }
    if (stats.pendings.length > 0) {
      problems.push(`期望不产生确认请求，实际 confirm_required ${stats.pendings.join(',')}`);
    }
  }

  if (expected.pending) {
    if (!stats.pendings.includes(expected.pending)) {
      problems.push(`期望挂起 ${expected.pending}，实际没有出现 confirm_required`);
    }
    if (stats.emitted.some(c => c.name === expected.pending)) {
      problems.push(`期望 ${expected.pending} 在确认前不执行，实际已下发 command`);
    }
  }

  problems.push(...compareSnapshot(state, expected));
  return problems;
}

function formatExpect(expect) {
  const parts = [];
  if (expect.ambiguous) parts.push('无 command');
  if (expect.pending) parts.push(`挂起 ${expect.pending}`);
  for (const key of SNAPSHOT_KEYS) {
    if (!(key in expect)) continue;
    const value = expect[key];
    parts.push(`${key}=${Array.isArray(value) ? `[${value.join(',')}]` : String(value)}`);
  }
  return parts.length > 0 ? parts.join(' ') : '（未声明）';
}

function formatSnapshot(state) {
  return [
    `power=${state.power}`,
    `ignited=${state.ignited}`,
    `ignitedType=${state.ignitedType ?? 'null'}`,
    `exploded=[${state.exploded.join(',')}]`,
    `theme=${state.theme}`,
    `view=${state.view}`,
    `focus=${state.focus ?? 'null'}`,
  ].join(' ');
}

function describeCommands(stats) {
  const parts = stats.emitted.map(c => `${c.name}${JSON.stringify(c.args ?? {})}`);
  if (stats.pendings.length > 0) parts.push(`待确认：${stats.pendings.join(',')}`);
  return parts.length > 0 ? parts.join(' → ') : '（无）';
}

// ---------------------------------------------------------------------------
// 单条用例
// ---------------------------------------------------------------------------

async function runCase(base, testCase, index) {
  const sessionId = `eval-${String(index + 1).padStart(2, '0')}-${randomUUID()}`;
  const requestId = randomUUID();
  const clientState = createState();
  const stats = {
    steps: 0,
    ms: 0,
    emitted: [],
    applied: [],
    pendings: [],
    says: [],
    errors: [],
    applyErrors: [],
  };

  // 服务端逻辑状态是全服唯一的一份（§13.9②），只新建会话不能回零，必须整份覆盖。
  await syncState(base, sessionId, snapshot(createState()));

  const handleEvent = async event => {
    switch (event.type) {
      case 'command': {
        const args = event.args ?? {};
        stats.emitted.push({ name: event.name, args });
        const result = applyCommand(clientState, event.name, args, { confirmed: true });
        if (result.ok) stats.applied.push({ name: event.name, args });
        else stats.applyErrors.push(`${event.name}: ${result.error}`);
        return;
      }
      case 'confirm_required': {
        stats.pendings.push(event.name);
        if (!testCase.autoConfirm) return;
        try {
          await postSse(base, '/api/confirm', {
            sessionId,
            requestId: event.requestId ?? requestId,
          }, handleEvent);
        } catch (error) {
          stats.errors.push(`确认失败：${error.message}`);
        }
        return;
      }
      case 'say':
        stats.says.push(String(event.text ?? ''));
        return;
      case 'error':
        stats.errors.push(`服务端 error：${event.code ?? 'unknown'} ${event.message ?? ''}`.trim());
        return;
      case 'done':
        stats.steps += Number(event.steps) || 0;
        stats.ms += Number(event.ms) || 0;
        return;
      default:
        return; // thinking 只表示一步开始，不参与判定
    }
  };

  try {
    await postSse(base, '/api/chat', { sessionId, text: testCase.text, requestId }, handleEvent);
  } catch (error) {
    stats.errors.push(`对话失败：${error.message}`);
  }

  const finalState = snapshot(clientState);
  try {
    // 桩客户端是渲染状态的写者：下一轮 prompt 里的状态行靠这次 sync 才准。
    await syncState(base, sessionId, finalState);
  } catch (error) {
    stats.errors.push(`同步失败：${error.message}`);
  }

  const problems = judge(testCase, finalState, stats);
  return {
    index,
    text: testCase.text,
    expect: testCase.expect ?? {},
    state: finalState,
    stats,
    problems,
    ok: problems.length === 0,
  };
}

// ---------------------------------------------------------------------------
// 入口
// ---------------------------------------------------------------------------

async function main() {
  const { min } = parseArgs(process.argv.slice(2));
  const cases = loadCases();

  const instance = await startServer({ port: 0 });
  const base = `http://127.0.0.1:${instance.port}`;
  let fakeMode = true;
  const results = [];

  try {
    const health = await (await fetch(`${base}/api/health`)).json();
    // 健康检查是唯一权威：没配 key 时 startServer 也会退回规则桩，
    // 不能只看 LLM_FAKE，否则会把假分数当成真模型结论。
    fakeMode = health.llm !== 'real';
    console.log(fakeMode
      ? '[自检] 规则桩模型（LLM_FAKE=1 或未配置 LLM_API_KEY）：只验证 harness，分数不代表模型能力，退出码固定 0。'
      : `[真模型] ${health.model}：门槛 ${Math.round(min * 100)}%，低于门槛 exit 1。`);
    console.log(`用例 ${cases.length} 条，逐条串行执行。`);

    for (let index = 0; index < cases.length; index += 1) {
      results.push(await runCase(base, cases[index], index));
    }
  } finally {
    await instance.close();
  }

  const total = results.length;
  const passed = results.filter(result => result.ok).length;
  const failures = results.filter(result => !result.ok);
  const sumSteps = results.reduce((sum, result) => sum + result.stats.steps, 0);
  const sumMs = results.reduce((sum, result) => sum + result.stats.ms, 0);
  const ratio = total > 0 ? passed / total : 0;
  const met = ratio >= min;

  if (failures.length > 0) {
    console.log('\n失败用例：');
    for (const result of failures) {
      console.log(`\n✗ [${String(result.index + 1).padStart(2, '0')}/${total}] ${result.text}`);
      console.log(`  期望：${formatExpect(result.expect)}`);
      console.log(`  实际：${formatSnapshot(result.state)}`);
      console.log(`  命令：${describeCommands(result.stats)}`);
      for (const problem of result.problems) console.log(`  - ${problem}`);
    }
    console.log('');
  }

  const avgSteps = total > 0 ? (sumSteps / total).toFixed(1) : '0.0';
  const avgMs = total > 0 ? Math.round(sumMs / total) : 0;
  console.log(`${met ? 'PASS' : 'FAIL'} ${passed}/${total} (${Math.round(ratio * 100)}%) avgSteps=${avgSteps} avgMs=${avgMs}`);

  if (fakeMode) {
    console.log('[自检] 退出码固定 0：规则桩不是评测对象；真实分数请配置 LLM_API_KEY 后重跑。');
    process.exitCode = 0;
  } else {
    process.exitCode = met ? 0 : 1;
  }
}

main().catch(error => {
  console.error(`评测中止：${error.message}`);
  process.exitCode = 2;
});