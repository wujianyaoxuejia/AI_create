/**
 * 行星发动机 SE-01 — 规则桩模型
 *
 * LLM_FAKE=1（或直接调用 createFakeLLM）时使用：不联网、确定性、零依赖，
 * 让 M1–M4 的开发、单测、评测骨架在没有 API key 时也能跑通。
 *
 * 它只做关键词匹配，不理解语义；真实评测结论必须由真实模型产生（设计 §13.8）。
 * 部件解析复用 prompt.mjs 的 resolveParts，保证"模型"和"上下文"对同一句话的理解一致。
 */

import { resolveParts } from './prompt.mjs';
import { stableArgs } from '../js/commands.js';

/** 一句话都匹配不上时的 say 文本。 */
export const FAKE_FALLBACK = '我可以帮你拆解、点火、调推力、看状态，说具体一点？';

const CN_DIGITS = {
  零: 0, 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9, 十: 10,
};

/** "推力 80%" / "八成推力" / "推力调到 0.8" → 0.8。 */
function parseLevel(text) {
  // 负号必须认，"推力拉到 -20%" 否则会被读成 +20%。
  let match = text.match(/(-?\d+(?:\.\d+)?)\s*%/);
  if (match) return Number(match[1]) / 100;

  match = text.match(/([零一二两三四五六七八九十\d](?:\.\d+)?)\s*成/);
  if (match) {
    const raw = match[1];
    const base = CN_DIGITS[raw] ?? Number(raw);
    if (Number.isFinite(base)) return base / 10;
  }

  match = text.match(/(?:推力|功率)[^0-9]{0,8}(0?\.\d+|\d+(?:\.\d+)?)/);
  if (match) return Number(match[1]);

  return null;
}

/** 视角词 → VIEW_PRESETS 的 key。 */
const VIEW_WORDS = [
  [/总览|全局|全景/, 'overview'],
  [/喷口|喷管/, 'nozzle'],
  [/反应堆|动力舱|核心/, 'reactor'],
  [/基座|底部|承台/, 'base'],
  [/特写|英雄|hero/i, 'hero'],
];

function parsePreset(text) {
  for (const [pattern, preset] of VIEW_WORDS) {
    if (pattern.test(text)) return preset;
  }
  return null;
}

/** 规则表：返回 { name, args } 或 null。顺序即优先级。 */
function decide(text) {
  const { ids } = resolveParts(text);

  // 整体拆装优先于单件：句子里同时出现"全拆"和某部件时，按整体处理。
  if (/全部拆|全拆|都拆|拆光|分解|拆成零件/.test(text)) {
    return { name: 'explode_all', args: { on: true } };
  }
  if (/全部装回|全装回|组装|恢复结构|合上全部/.test(text)) {
    return { name: 'explode_all', args: { on: false } };
  }

  if (ids.length > 0 && /拆|打开|分离|展开|卸下/.test(text)) {
    return { name: 'explode_part', args: { id: ids[0], on: true } };
  }
  if (ids.length > 0 && /装回|合上|复位|收起|装上/.test(text)) {
    return { name: 'explode_part', args: { id: ids[0], on: false } };
  }

  if (/发射/.test(text)) return { name: 'ignite', args: { type: 'launch' } };
  if (/点火/.test(text)) return { name: 'ignite', args: { type: 'ignition' } };
  if (/中止|停止|停机|取消/.test(text)) return { name: 'abort', args: {} };

  const level = parseLevel(text);
  if (level !== null) return { name: 'set_power', args: { level } };

  if (/白模|浅色|亮色|白色/.test(text)) return { name: 'set_theme', args: { theme: 'light' } };
  if (/深色|暗色|黑色|黑暗/.test(text)) return { name: 'set_theme', args: { theme: 'dark' } };

  if (/视角/.test(text)) {
    const preset = parsePreset(text);
    if (preset) return { name: 'set_view', args: { preset } };
  }

  if (ids.length > 0 && /看看|看一下|聚焦|说说|放大|定位|检查/.test(text)) {
    return { name: 'focus_part', args: { id: ids[0] } };
  }

  if (/状态|拆了多少|拆了什么|什么情况|进度/.test(text)) {
    return { name: 'query_status', args: {} };
  }

  return null;
}

/** 一句话里常有多件事：按标点和"然后/再/接着"切段。 */
const CLAUSE_BREAK = /[，,；;。、]+|然后|接着|随后|再(?=[把将给切点拆装开拉聚])/;

/** 代词指代上一个被提到的部件（"把它拆出来"）。 */
const PRONOUN = /它|这个|那个|该部件|这个部件/;

function splitClauses(text) {
  return String(text ?? '')
    .split(CLAUSE_BREAK)
    .map(clause => clause.trim())
    .filter(Boolean);
}

function decidePronoun(clause, context) {
  if (!context.lastPart || !PRONOUN.test(clause)) return null;
  if (/拆|打开|分离|展开|卸下/.test(clause)) return { name: 'explode_part', args: { id: context.lastPart, on: true } };
  if (/装回|合上|复位|收起|装上/.test(clause)) return { name: 'explode_part', args: { id: context.lastPart, on: false } };
  if (/看看|看一下|聚焦|放大|定位|检查/.test(clause)) return { name: 'focus_part', args: { id: context.lastPart } };
  return null;
}

/**
 * 把一句话拆成意图列表。
 *
 * 桩原先每轮只返回一条命令，于是"拉到九成，然后切白模"永远只做一半。
 * 模型本来就能在一次响应里返回多个 tool_call，这里按分句补齐；
 * "把它拆出来"这类代词回指上一个被提到的部件。
 */
function planCalls(text) {
  const source = String(text ?? '');
  const { ids } = resolveParts(source);

  // "把外壳和基座分别拆开"：一句多件，按件逐个下发。
  if (/分别/.test(source) && ids.length > 1 && /拆|打开|分离|展开|卸下/.test(source)) {
    return ids.map(id => ({ name: 'explode_part', args: { id, on: true } }));
  }

  const planned = [];
  const context = { lastPart: null };
  for (const clause of splitClauses(source)) {
    const call = decide(clause) ?? decidePronoun(clause, context);
    if (!call) continue;
    if (call.name === 'focus_part' || call.name === 'explode_part') context.lastPart = call.args.id;
    planned.push(call);
  }
  return planned;
}

function lastUserText(messages) {
  if (!Array.isArray(messages)) return '';
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i]?.role === 'user') return String(messages[i].content ?? '');
  }
  return '';
}

/** 工具回执解析：内容不是 JSON 时当作没有回执。 */
function parseReceipt(value) {
  if (typeof value !== 'string') return value ?? null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

/**
 * 收齐这一轮里已经下发过的调用签名，以及最后一条工具回执。
 *
 * 真实模型看到成功回执会自己收尾；规则桩没有这层理解，只能靠这份记录判断
 * "这条已经做过了"——否则它会对着同一句话一直返回同一个 tool_call，把循环烧到步数上限。
 */
function priorToolState(messages) {
  const signatures = new Set();
  let receipt = null;

  for (const message of Array.isArray(messages) ? messages : []) {
    if (message?.role === 'tool') {
      receipt = parseReceipt(message.content);
      continue;
    }
    if (message?.role !== 'assistant' || !Array.isArray(message.tool_calls)) continue;
    for (const call of message.tool_calls) {
      const name = call?.function?.name ?? call?.name;
      if (!name) continue;
      const raw = call?.function?.arguments ?? call?.args ?? {};
      signatures.add(`${name}:${stableArgs(typeof raw === 'string' ? parseReceipt(raw) : raw)}`);
    }
  }

  return { signatures, receipt };
}

/** 查状态的回执里带快照，直接说成人话。 */
function describeState(state) {
  if (!state) return '状态已读取。';
  const power = `${Math.round(Number(state.power ?? 0) * 100)}%`;
  const explodedCount = Array.isArray(state.exploded) ? state.exploded.length : 0;
  const running = state.ignited ? '运行中' : '待机';
  return `当前推力 ${power}，${running}，已拆 ${explodedCount} 个部件。`;
}

/** 命令执行成功后，桩模型的收尾话术。 */
function describeDone(call, receipt = null) {
  const args = call.args ?? {};
  switch (call.name) {
    case 'set_power':
      return `推力已设置为 ${Math.round(Number(args.level ?? 0) * 100)}%。`;
    case 'set_theme':
      return args.theme === 'light' ? '已切换到白模。' : '已切换回深色。';
    case 'set_view':
      return '视角已切换。';
    case 'explode_all':
      return args.on ? '结构已全部拆开。' : '结构已全部装回。';
    case 'explode_part':
      return args.on ? '该部件已拆出。' : '该部件已装回。';
    case 'focus_part':
      return '已聚焦到该部件。';
    case 'ignite':
      // 这个函数只在"已经拿到执行回执"时被调用；挂起确认走 confirm_required 分支，不到这里。
      return args.type === 'launch' ? '已进入发射程序。' : '已点火。';
    case 'abort':
      return '模拟已中止。';
    case 'query_status':
      return describeState(receipt?.state);
    default:
      return '已执行。';
  }
}

/** 纯文本响应的统一形状（含 llm.mjs 的镜像字段）。 */
function fakeText(text) {
  return { kind: 'text', text, content: text, toolCalls: [] };
}

/**
 * 创建规则桩。接口与 createLLM 完全一致，上层不需要分支。
 *
 * @returns {{ chat: (messagesOrRequest: object[] | object) => Promise<object> }}
 */
export function createFakeLLM() {
  let seq = 0;

  return {
    async chat(messagesOrRequest) {
      const request = Array.isArray(messagesOrRequest)
        ? { messages: messagesOrRequest }
        : (messagesOrRequest ?? {});
      const text = lastUserText(request.messages);
      const planned = planCalls(text);
      if (planned.length === 0) return fakeText(FAKE_FALLBACK);

      const { signatures, receipt } = priorToolState(request.messages);
      const fresh = planned.filter(call => !signatures.has(`${call.name}:${stableArgs(call.args)}`));

      if (fresh.length === 0) {
        // 这些命令都已经下发过：再发一次不会改变任何状态，真实模型这时会说"已经做好了"。
        if (receipt?.error) return fakeText(`这条指令没能执行：${receipt.error}`);
        return fakeText(planned.map(call => describeDone(call, receipt)).join(''));
      }

      const calls = fresh.map(call => {
        seq += 1;
        return { id: `call_fake_${seq}`, name: call.name, args: call.args };
      });
      return { kind: 'tool_calls', calls, content: '', toolCalls: calls };
    },
  };
}