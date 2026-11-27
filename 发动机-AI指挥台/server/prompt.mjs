/**
 * 行星发动机 SE-01 — 上下文组装
 *
 * 这一层回答面试官的经典追问：上下文怎么组、何时压缩、为什么只注入三条。
 * 三条原则：
 *   1. 部件档案按需注入（最简 RAG），不把 27 条全塞进去；
 *   2. 历史只留最近 6 轮，更早的压成一条滚动摘要；
 *   3. 状态每轮替换成一行紧凑 JSON，不随轮次累加。
 *
 * 纯 ESM、DOM-free。
 */

import { PART_MAP, PARTS } from '../js/data.js';
import { MAX_TURNS } from './session.mjs';
import { createState, snapshot } from './tools.mjs';

/** 单次最多注入的部件档案数。 */
const MAX_PROFILES = 3;

/** 每条档案只注入摘要，且截断，防止单条档案吃掉预算。 */
const MAX_PROFILE_CHARS = 200;

/** 状态行之外，system 的硬预算。 */
const SYSTEM_BUDGET = 4000;

/** 滚动摘要最多保留的字符数。 */
const MAX_SUMMARY_CHARS = 1200;

/**
 * 系统提示词：纯字符串，不依赖任何运行时参数。
 * 领域知识（锁、装回、检视通道、推力上限、确认）是 Agent 相对 UI 的增量价值。
 */
export const SYSTEM_PROMPT = `你是「行星发动机 SE-01」的指挥助手。你可以调用 9 条工具命令：focus_part、explode_part、explode_all、set_power、ignite、abort、set_view、set_theme、query_status。你只允许调用工具，或者用一句中文回复（会被当作 say 播报给用户）；不要解释推理过程，不要长篇大论，不要把工具调用和解释混在一段里。

领域规则（必须遵守）：
1. ignite 是危险命令：**照常调用 ignite**，服务端会自动弹出人工确认条，用户点「确认」后才真正执行。不要在对话里拒绝、不要要求用户"先去点按钮"、也不要声称已经点火——那是打扰。
2. 点火会锁定结构：ignited 为 true 时，explode_part / explode_all / focus_part 都会被拒绝。要拆解必须先调用 abort 中止模拟。
3. 已拆出的部件在点火时会被自动装回（explode_all on=false），所以不要设计「先拆开再点火」的流程。
4. 拆内部件 reactor-core、magnetic-rings 前要先拆 shell；injector、combustion、igniters 前要先拆 nozzles。服务端会自动补这一步，你按顺序提议即可。
5. set_power 设置的是推力上限，不是瞬时推力；取值 0–1，越界会被夹取并在回执里标 adjusted。
6. 不确定用户指哪个部件时，不要猜：用一句中文反问并给出候选。用户只说「这个 / 那个 / 它」而消息里又没有 focus、也没有本句提到的部件名时，一律反问，例如回「你指哪个？比如外壳 shell、喷口 nozzles、散热阵列 heat-vents。」——不要退化成"全拆"或"随便挑一个"。但若说法本身只有一个映射（例如「壳子」= shell、「喷口」= nozzles），直接执行，不要为了反问而反问。
7. 每次只做用户要求的动作，完成后用一句话说明结果。
8. 调用工具必须走工具调用通道；不要把「set_theme(theme="light")」这类文本写进正文当作调用。
9. 一律用中文回答。状态行里的字段名不要原样照抄（exploded → 已拆出的部件、power → 推力、ignited → 点火状态、theme → 主题），也不要把英文 id 列表直接塞进中文句子里。
10. 用户带条件时（"如果已经……就不用……"），先比对状态行再决定：条件已经满足就只说明情况，不要为了"执行"而多此一举地再发一次命令。

消息里的状态行是当前逻辑快照：exploded 是已拆出的部件 id，explodedCount 是其数量；ignited 为 true 时结构锁定。`;

/**
 * 手工别名表：口语、简称、同义说法 → 部件 id（或候选数组）。
 * 结构化字段（id / name / code / en）会自动进索引，这里只补"人话"。
 * 数组表示无法唯一确定，resolveParts 会把它标成 ambiguous，而不是猜第一个。
 */
const ALIASES = {
  // 结构与承载
  外壳: 'shell',
  // 「壳子」在口语里就是主承力壳体（上部导流罩另有名字），不做多候选：
  // 让模型反问"你指壳体还是导流罩"是坏体验，实测用户也只会觉得它笨。
  大壳子: 'shell',
  壳子: 'shell',
  // 真正多候选的例子：只说「冷却系统」时，低温回路与喷管再生冷却环都算。
  冷却系统: ['cryo-lines', 'nozzle-cooling'],
  基座: 'foundation',
  承台: 'foundation',
  承压平台: 'foundation',
  锚栓: 'anchor-bolts',
  支腿: 'support-legs',
  支撑腿: 'support-legs',
  桁架: 'support-legs',
  承力环: 'load-ring',
  导流罩: 'upper-throat',
  // 聚变动力
  动力舱: 'reactor-core',
  反应堆: 'reactor-core',
  核心反应堆: 'reactor-core',
  点火闸: 'ignition-gate',
  磁约束环: 'magnetic-rings',
  磁环: 'magnetic-rings',
  喷注器: 'injector',
  预燃室: 'combustion',
  点火器: 'igniters',
  点火枪: 'igniters',
  // 流体与热管理
  散热口: 'heat-vents',
  散热阵列: 'heat-vents',
  排气口: 'heat-vents',
  涡轮泵: 'turbopumps',
  燃料主管: 'fuel-lines',
  燃料管路: 'fuel-lines',
  冷却回路: 'cryo-lines',
  低温冷却回路: 'cryo-lines',
  预热器: 'preheater',
  // 喷管与矢量控制
  喷口: 'nozzles',
  喷管: 'nozzles',
  喷口冷却: 'nozzle-cooling',
  喷管冷却: 'nozzle-cooling',
  再生冷却环: 'nozzle-cooling',
  万向节: 'gimbal',
  矢量叶片: 'vector-vanes',
  喷口叶片: 'vector-vanes',
  导流锥: 'deflector',
  // 控制与辅助
  控制中枢: 'control',
  栈桥: 'catwalk',
  检修栈桥: 'catwalk',
  桅杆: 'sensor-mast',
  辅机舱: 'aux',
  信标: 'beacons',
  警示灯: 'beacons',
};

/** surface（小写）→ 候选 id 数组。 */
const ALIAS_INDEX = buildAliasIndex();

function buildAliasIndex() {
  const index = new Map();
  const add = (surface, ids) => {
    const key = String(surface).trim().toLowerCase();
    if (!key) return;
    const list = index.get(key) || [];
    for (const id of ids) {
      if (!list.includes(id)) list.push(id);
    }
    index.set(key, list);
  };

  for (const part of PARTS) {
    add(part.id, [part.id]);
    add(part.name, [part.id]);
    add(part.code, [part.id]);
    add(part.en, [part.id]);
  }
  for (const [surface, target] of Object.entries(ALIASES)) {
    add(surface, Array.isArray(target) ? target : [target]);
  }

  return index;
}

/**
 * 把用户话里的部件提及解析成 id。
 *
 * 算法：所有别名按"字符串长度从长到短"扫描，命中即占用该段字符；
 * 更短的别名无法再覆盖已占用的字符，因此「喷口冷却」不会同时命中「喷口」。
 * 命中多个候选 id 的别名只标记 ambiguous，不替用户选。
 *
 * @param {string} text
 * @returns {{ ids: string[], ambiguous: boolean, candidates: string[] }}
 */
export function resolveParts(text) {
  const hay = String(text ?? '').toLowerCase();
  if (!hay) return { ids: [], ambiguous: false, candidates: [] };

  const surfaces = [...ALIAS_INDEX.keys()].sort(
    (a, b) => b.length - a.length || a.localeCompare(b),
  );
  const taken = new Uint8Array(hay.length);
  const matched = [];

  for (const surface of surfaces) {
    let from = 0;
    while (from <= hay.length - surface.length) {
      const at = hay.indexOf(surface, from);
      if (at === -1) break;

      let free = true;
      for (let i = at; i < at + surface.length; i += 1) {
        if (taken[i]) {
          free = false;
          break;
        }
      }

      if (free) {
        for (let i = at; i < at + surface.length; i += 1) taken[i] = 1;
        matched.push({ at, ids: ALIAS_INDEX.get(surface) });
        from = at + surface.length;
      } else {
        from = at + 1;
      }
    }
  }

  matched.sort((a, b) => a.at - b.at);

  const ids = [];
  const candidates = [];
  let ambiguous = false;

  for (const hit of matched) {
    if (hit.ids.length === 1) {
      if (!ids.includes(hit.ids[0])) ids.push(hit.ids[0]);
    } else {
      ambiguous = true;
      for (const id of hit.ids) {
        if (!candidates.includes(id)) candidates.push(id);
      }
    }
  }

  return { ids, ambiguous, candidates };
}

function truncate(text, max) {
  const value = String(text ?? '');
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

/** 状态压缩成一行 JSON；explodedCount 是给模型的"数量"提示，避免它数错。 */
function renderState(state) {
  const snap = snapshot(state);
  const compact = {
    power: snap.power,
    ignited: snap.ignited,
    ignitedType: snap.ignitedType,
    exploded: snap.exploded,
    explodedCount: snap.exploded.length,
    theme: snap.theme,
    view: snap.view,
    focus: snap.focus,
  };
  return `【状态】${JSON.stringify(compact)}`;
}

function profileLine(part) {
  return `- ${part.id}（${part.name}）：${truncate(part.summary, MAX_PROFILE_CHARS)}`;
}

function composeSystem(state, profiles) {
  let text = `${SYSTEM_PROMPT}\n\n${renderState(state)}`;
  if (profiles.length > 0) {
    text += `\n\n【命中部件档案】（只列本次提到的部件）\n${profiles.map(profileLine).join('\n')}`;
  }
  return text;
}

/**
 * 组装一轮发给模型的消息。
 *
 * 返回的 messages 形状固定为 `[system, (摘要 system)?, ...最近 6 轮, user]`。
 * 本函数是纯读取：不 digest、不修改 session。更早轮次的压缩由
 * `session.appendTurn` 在落盘时完成，因此同一轮只会被摘要一次。
 *
 * @param {object} session
 * @param {string} text 本轮用户输入
 * @returns {{ messages: object[], hits: object[], historyUsed: number }}
 */
export function buildMessages(session, text) {
  const state = session.state ?? createState();
  const input = String(text ?? '');

  // turns 恒 ≤ MAX_TURNS（appendTurn 维护）；再切一次只是防御外部直接改写。
  const turns = Array.isArray(session.turns) ? session.turns.slice(-MAX_TURNS) : [];

  // 若调用方已经把本轮输入记进 turns，先去掉尾部重复，避免同一句话出现两次。
  const last = turns[turns.length - 1];
  if (last && String(last.user) === input) turns.pop();

  const history = turns.flatMap(turn => {
    const pair = [{ role: 'user', content: String(turn.user ?? '') }];
    if (turn.assistant !== undefined && turn.assistant !== null && turn.assistant !== '') {
      pair.push({ role: 'assistant', content: String(turn.assistant) });
    }
    return pair;
  });

  const summaryText = session.summary ? truncate(String(session.summary), MAX_SUMMARY_CHARS) : '';

  const { ids } = resolveParts(input);
  const hits = ids
    .slice(0, MAX_PROFILES)
    .map(id => PART_MAP[id])
    .filter(Boolean);

  // 预算保护：超了先砍档案，再砍摘要；SYSTEM_PROMPT 本身不动。
  const profiles = hits.slice();
  let system = composeSystem(state, profiles);
  while (system.length > SYSTEM_BUDGET && profiles.length > 0) {
    profiles.pop();
    system = composeSystem(state, profiles);
  }
  if (system.length > SYSTEM_BUDGET) system = truncate(system, SYSTEM_BUDGET);

  const messages = [{ role: 'system', content: system }];
  if (summaryText) messages.push({ role: 'system', content: `【摘要】${summaryText}` });
  messages.push(...history);
  messages.push({ role: 'user', content: input });

  return { messages, hits, historyUsed: turns.length };
}