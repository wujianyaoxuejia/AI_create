/**
 * 行星发动机 SE-01 — 命令契约与参数校验
 *
 * 这是前端（js/app.js）与服务端（server/tools.mjs）共用的唯一契约：
 * 服务端用它生成 LLM 的 tools，前端用它校验并执行同一条命令，
 * 任何一边想偷偷加参数，都会在这里被拦下。
 *
 * 本模块必须是纯 ESM 且 DOM-free：服务端会直接 import 它。
 * 因此这里不允许出现任何浏览器全局，也不允许 import 浏览器相关模块。
 */

import { PARTS, VIEW_PRESETS } from './data.js';

/** 全部合法部件 id（27 条），用于 enum 与白名单。 */
export const PART_IDS = PARTS.map(p => p.id);

/**
 * 点火时的最低推力：低于它就抬到这个值，避免"点着了但看不见"。
 * 服务端（server/tools.mjs 的 ignite 规则）与浏览器（js/app.js 的 getState）必须给同一个数，
 * 否则一次 /api/sync 就把服务端的判断抹掉，两边各说各话。
 */
export const MIN_IGNITION_POWER = 0.15;

/**
 * 内部件的"检视通道"：要看到它，必须先打开哪一层外壳。
 * 语义已收敛为"哪一层挡住视线"，不负责复刻动画编排。
 * js/app.js 的 revealPartIfNeeded 与 server/tools.mjs 共用这一份。
 */
export const REVEAL_SETS = {
  'reactor-core': ['shell'],
  'magnetic-rings': ['shell'],
  'injector': ['nozzles'],
  'combustion': ['nozzles'],
  'igniters': ['nozzles'],
};

const THEMES = ['dark', 'light'];
const IGNITION_TYPES = ['ignition', 'launch'];

/**
 * 九条命令的定义表。顺序即面板与 tool 列表的展示顺序。
 * mutates 列出会变化的逻辑状态字段；danger 表示需要人手二次确认。
 */
export const COMMAND_SPECS = {
  focus_part: {
    description: '聚焦某个部件并打开它的档案；内部件会先自动打开外层检视通道。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', enum: PART_IDS, description: '部件 id' },
      },
      required: ['id'],
    },
    mutates: ['focus'],
    danger: false,
  },

  explode_part: {
    description: '把单个部件从机身上拆出或装回；发动机运行时结构锁定，会被拒绝。',
    parameters: {
      type: 'object',
      properties: {
        id: { type: 'string', enum: PART_IDS, description: '部件 id' },
        on: { type: 'boolean', description: 'true 拆出，false 装回' },
      },
      required: ['id', 'on'],
    },
    mutates: ['exploded'],
    danger: false,
  },

  explode_all: {
    description: '整体分解或整体重组发动机结构；发动机运行时结构锁定，会被拒绝。',
    parameters: {
      type: 'object',
      properties: {
        on: { type: 'boolean', description: 'true 全部拆出，false 全部装回' },
      },
      required: ['on'],
    },
    mutates: ['exploded'],
    danger: false,
  },

  set_power: {
    description: '把推力上限设为 0 到 1 之间的档位；模拟中会削顶曲线功率，待机时立即生效。',
    parameters: {
      type: 'object',
      properties: {
        level: {
          type: 'number',
          minimum: 0,
          maximum: 1,
          description: '推力档位，0 = 0%，1 = 100%',
        },
      },
      required: ['level'],
    },
    mutates: ['power'],
    danger: false,
  },

  ignite: {
    description: '点火或发射模拟。会锁定结构并自动装回已拆出的部件，属于危险命令，需人手确认。',
    parameters: {
      type: 'object',
      properties: {
        type: {
          type: 'string',
          enum: IGNITION_TYPES,
          default: 'ignition',
          description: 'ignition = 点火，launch = 发射（默认 ignition）',
        },
      },
      required: [],
    },
    mutates: ['ignited', 'ignitedType', 'power', 'exploded'],
    danger: true,
  },

  abort: {
    description: '终止当前模拟并回到待机状态；未在运行时会被拒绝。',
    parameters: { type: 'object', properties: {}, required: [] },
    mutates: ['ignited', 'power'],
    danger: false,
  },

  set_view: {
    description: '切换相机视角预设。',
    parameters: {
      type: 'object',
      properties: {
        preset: { type: 'string', enum: Object.keys(VIEW_PRESETS), description: '视角预设名' },
      },
      required: ['preset'],
    },
    mutates: ['view'],
    danger: false,
  },

  set_theme: {
    description: '切换深色 / 浅色主题。',
    parameters: {
      type: 'object',
      properties: {
        theme: { type: 'string', enum: THEMES, description: 'dark 或 light' },
      },
      required: ['theme'],
    },
    mutates: ['theme'],
    danger: false,
  },

  query_status: {
    description: '只读查询当前状态快照，不改变任何东西。',
    parameters: { type: 'object', properties: {}, required: [] },
    mutates: [],
    danger: false,
  },
};

/* ------------------------------------------------------------------ */
/*  手写校验器（JSON Schema 子集）                                      */
/* ------------------------------------------------------------------ */

const fail = (name, message) => ({ ok: false, error: `${name}: ${message}` });

function describe(value) {
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return 'array';
  if (value === null) return 'null';
  return String(value);
}

function checkValue(name, key, rule, value) {
  if (Object.prototype.hasOwnProperty.call(rule, 'enum') && !rule.enum.includes(value)) {
    return { ok: false, error: `${name}.${key}: 取值 ${describe(value)} 不在允许的枚举中` };
  }

  const type = rule.type;
  if (type === 'number') {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      return { ok: false, error: `${name}.${key}: 必须是有限数值，收到 ${describe(value)}` };
    }
    if (typeof rule.minimum === 'number' && value < rule.minimum) {
      return { ok: true, value: rule.minimum, clamped: { field: key, from: value, to: rule.minimum } };
    }
    if (typeof rule.maximum === 'number' && value > rule.maximum) {
      return { ok: true, value: rule.maximum, clamped: { field: key, from: value, to: rule.maximum } };
    }
    return { ok: true, value };
  }

  const actual = Array.isArray(value) ? 'array' : value === null ? 'null' : typeof value;
  if (type && actual !== type) {
    return { ok: false, error: `${name}.${key}: 必须是 ${type}，收到 ${actual}` };
  }
  return { ok: true, value };
}

/**
 * 校验并归一化一条命令的参数。
 * 只支持本契约用到的 JSON Schema 子集：type / enum / minimum / maximum / required / default。
 * 返回值中的 args 是白名单化后的新对象，不会修改调用方传入的对象。
 *
 * 边界策略（与设计 §7.4 的兜底表一致）：
 * - 类型错、枚举越界、缺必填、未知命令、NaN / ±Infinity 一律拒绝；
 * - 类型正确且有限、但超出 minimum / maximum 时夹取到边界，并在 clamped 中留痕，
 *   由上层（服务端 applyCommand / 前端总线）向用户说明"已按上限执行"。
 *
 * @param {string} name 命令名
 * @param {unknown} rawArgs 原始参数
 * @returns {{ ok: true, args: Record<string, unknown>, clamped?: Array<{ field: string, from: number, to: number }> } | { ok: false, error: string }}
 */
export function validateArgs(name, rawArgs) {
  const spec = COMMAND_SPECS[name];
  if (!spec) return { ok: false, error: `未知命令：${String(name)}` };

  let args = rawArgs;
  if (args === undefined) args = {};
  if (args === null || typeof args !== 'object' || Array.isArray(args)) {
    return fail(name, `参数必须是对象，收到 ${describe(args)}`);
  }

  const properties = spec.parameters.properties || {};
  const required = spec.parameters.required || [];
  const normalized = {};
  const clamped = [];

  for (const key of required) {
    if (!Object.prototype.hasOwnProperty.call(args, key) || args[key] === undefined) {
      return fail(name, `缺少必填参数 ${key}`);
    }
  }

  for (const [key, rule] of Object.entries(properties)) {
    const present = Object.prototype.hasOwnProperty.call(args, key) && args[key] !== undefined;
    if (!present) {
      if (Object.prototype.hasOwnProperty.call(rule, 'default')) {
        normalized[key] = rule.default;
      }
      continue;
    }
    const checked = checkValue(name, key, rule, args[key]);
    if (!checked.ok) return { ok: false, error: checked.error };
    normalized[key] = checked.value;
    if (checked.clamped) clamped.push(checked.clamped);
  }

  const verdict = { ok: true, args: normalized };
  if (clamped.length > 0) verdict.clamped = clamped;
  return verdict;
}

/**
 * 把参数对象写成稳定的字符串：键排序、只留自有属性。
 * 用途是判断"两次调用是不是同一次调用"——模型给的键顺序不保证一致（见 llm-fake / agent-loop）。
 */
export function stableArgs(value) {
  if (value == null) return '{}';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableArgs).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map(key => `${JSON.stringify(key)}:${stableArgs(value[key])}`).join(',')}}`;
}

/**
 * 转成 OpenAI function calling 的 tools 数组。
 * @param {Record<string, { description: string, parameters: object }>} [specs]
 */
export function toToolDefs(specs = COMMAND_SPECS) {
  return Object.entries(specs).map(([name, spec]) => ({
    type: 'function',
    function: {
      name,
      description: spec.description,
      parameters: spec.parameters,
    },
  }));
}

/* ------------------------------------------------------------------ */
/*  命令总线                                                            */
/* ------------------------------------------------------------------ */

/**
 * 命令名 → 前端执行器。ctx 由 js/app.js 注入，全部是既有函数。
 * 总线本身不持有状态：状态的唯一写者是浏览器，getState 由 ctx 提供。
 */
const DISPATCH = {
  focus_part: { fn: 'focusPart', args: a => [a.id] },
  explode_part: { fn: 'setPartTarget', args: a => [a.id, a.on] },
  explode_all: { fn: 'setAllTargets', args: a => [a.on ? 1 : 0, !a.on] },
  set_power: { fn: 'applyThrottle', args: a => [a.level] },
  ignite: { fn: 'startSimulation', args: a => [a.type] },
  abort: { fn: 'abortSimulation', args: () => [] },
  set_view: { fn: 'applyPreset', args: a => [a.preset] },
  set_theme: { fn: 'setTheme', args: a => [a.theme] },
  query_status: { fn: null, args: () => [] },
};

/**
 * 创建命令总线：校验 → 调既有函数 → 取新状态 → onCommit(state, meta) → 通知订阅者。
 * meta.clamped 携带契约层的夹取记录，UI 可据此提示"已按上限 100% 执行"；
 * state 仍保持七字段快照形状，不被元数据污染。
 *
 * @param {object} ctx 执行器与状态读取器
 * @param {{ onCommit?: (state: object, meta: { name: string, args: object, clamped: Array<object> }) => void }} [options]
 */
export function createCommandBus(ctx = {}, { onCommit } = {}) {
  const listeners = new Set();

  const readState = () => (typeof ctx.getState === 'function' ? ctx.getState() : null);

  const notify = (state = readState()) => {
    for (const listener of [...listeners]) listener(state);
    return state;
  };

  const execute = (name, args) => {
    const route = DISPATCH[name];
    if (!route || !route.fn) return;
    const fn = ctx[route.fn];
    if (typeof fn !== 'function') {
      throw new Error(`缺少执行器 ${route.fn}`);
    }
    fn(...route.args(args));
  };

  return {
    run(name, args) {
      const verdict = validateArgs(name, args);
      if (!verdict.ok) {
        return { ok: false, error: verdict.error, state: readState() };
      }

      try {
        execute(name, verdict.args);
      } catch (error) {
        return { ok: false, error: `${name}: ${error.message}`, state: readState() };
      }

      const state = readState();
      const clamped = verdict.clamped || [];
      if (typeof onCommit === 'function') {
        onCommit(state, { name, args: verdict.args, clamped });
      }
      notify(state);

      const result = { ok: true, name, args: verdict.args, state };
      if (verdict.clamped) result.clamped = verdict.clamped;
      if (COMMAND_SPECS[name].danger) result.danger = true;
      return result;
    },

    getState: readState,

    list() {
      return Object.entries(COMMAND_SPECS).map(([name, spec]) => ({ name, ...spec }));
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    notify,
  };
}