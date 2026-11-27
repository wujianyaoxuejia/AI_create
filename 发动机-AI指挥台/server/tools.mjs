/**
 * 行星发动机 SE-01 — 服务端逻辑状态机
 *
 * 业务规则只在这里实现一次：锁、自动装回、检视通道、夹取文案。
 * 前端拿到的是"该执行哪些指令"，服务端自己只保存一份快照副本；
 * 渲染状态的唯一写者是浏览器（设计 §13.1），因此 applySync 是全量覆盖。
 *
 * 本模块与 js/commands.js 一样是纯 ESM、DOM-free，只在 Node 里运行。
 */

import { PART_MAP, VIEW_PRESETS } from '../js/data.js';
import { MIN_IGNITION_POWER, PART_IDS, REVEAL_SETS, validateArgs } from '../js/commands.js';

const THEMES = ['dark', 'light'];
const IGNITION_TYPES = ['ignition', 'launch'];

/** 运行中结构锁定，三种结构命令共用这一句提示。 */
const LOCKED = '发动机运行中，结构已锁定，请先中止';

const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

/**
 * 新建内部状态。exploded 用 Set，方便 O(1) 判断"外层是否已打开"。
 * 初始推力为 0，点火时会抬到 MIN_IGNITION_POWER。
 */
export function createState() {
  return {
    power: 0,
    ignited: false,
    ignitedType: null,
    exploded: new Set(),
    theme: 'dark',
    view: 'overview',
    focus: null,
  };
}

/**
 * 对外快照：深拷贝的纯对象，可直接 JSON 序列化。
 * exploded 排序，保证同一状态永远得到同一份字节。
 */
export function snapshot(state) {
  return {
    power: state.power,
    ignited: state.ignited,
    ignitedType: state.ignitedType,
    exploded: [...state.exploded].sort(),
    theme: state.theme,
    view: state.view,
    focus: state.focus,
  };
}

/** 成功结果的统一出口，避免每个分支手写 ok/state/commands。 */
function ok(state, commands, extra = {}) {
  const result = { ok: true, state, commands };
  if (extra.adjusted) result.adjusted = extra.adjusted;
  if (extra.danger) result.danger = true;
  if (extra.pending) result.pending = extra.pending;
  return result;
}

/**
 * 执行一条命令，返回结果与（原地更新后的）状态。
 *
 * 顺序固定为：validateArgs → 查部件白名单 → 查锁 → 改状态。
 * 先改后校验会留下半截状态，任何一步失败都必须让 state 保持原样。
 *
 * @param {ReturnType<typeof createState>} state
 * @param {string} name
 * @param {unknown} args
 * @param {{ confirmed?: boolean }} [options] ignite 需要人手确认
 * @returns {{ ok: true, state: object, commands: Array<{ name: string, args: object }>, adjusted?: string, danger?: boolean, pending?: object } | { ok: false, state: object, error: string }}
 */
export function applyCommand(state, name, args = {}, { confirmed = false } = {}) {
  const verdict = validateArgs(name, args);
  if (!verdict.ok) return { ok: false, state, error: verdict.error };

  const a = verdict.args;
  const commands = [];

  switch (name) {
    case 'set_power': {
      state.power = a.level;
      commands.push({ name: 'set_power', args: { level: a.level } });
      // 夹取只发生在契约层；这里只把 clamped 翻译成用户能看懂的一句话。
      const clamped = verdict.clamped || [];
      const adjusted = clamped
        .map(c => `推力已被限制到 ${Math.round(c.to * 100)}%`)
        .join('；');
      return ok(state, commands, { adjusted });
    }

    case 'ignite': {
      // 危险命令：没有确认就什么都不做，把待确认的命令交回给上层。
      if (!confirmed) {
        return ok(state, [], {
          danger: true,
          pending: { name: 'ignite', args: { type: a.type } },
        });
      }

      const adjusted = [];

      if (state.ignited) {
        commands.push({ name: 'abort', args: {} });
        state.ignited = false;
        state.ignitedType = null;
        state.power = 0;
      }

      if (state.exploded.size > 0) {
        const count = state.exploded.size;
        state.exploded.clear();
        commands.push({ name: 'explode_all', args: { on: false } });
        adjusted.push(`点火会锁定结构，已自动装回 ${count} 个部件`);
      }

      if (state.power < MIN_IGNITION_POWER) {
        state.power = MIN_IGNITION_POWER;
        adjusted.push('推力过低，已抬到 15% 以维持点火');
      }

      state.ignited = true;
      state.ignitedType = a.type;
      commands.push({ name: 'ignite', args: { type: a.type } });

      return ok(state, commands, { adjusted: adjusted.join('；') });
    }

    case 'abort': {
      if (!state.ignited) {
        return { ok: false, state, error: '发动机未在运行' };
      }
      state.ignited = false;
      state.ignitedType = null;
      state.power = 0;
      commands.push({ name: 'abort', args: {} });
      return ok(state, commands);
    }

    case 'explode_part': {
      if (state.ignited) return { ok: false, state, error: LOCKED };
      // validateArgs 的 enum 已经挡住幻觉 id，这里再查一次 PART_MAP：
      // 契约与状态机是两份数据，防御性检查保证契约改动时不会漏进脏 id。
      if (!hasOwn(PART_MAP, a.id)) {
        return { ok: false, state, error: `未知部件：${a.id}` };
      }

      if (a.on) {
        for (const outer of REVEAL_SETS[a.id] || []) {
          if (!state.exploded.has(outer)) {
            state.exploded.add(outer);
            commands.push({ name: 'explode_part', args: { id: outer, on: true } });
          }
        }
        state.exploded.add(a.id);
      } else {
        state.exploded.delete(a.id);
      }
      commands.push({ name: 'explode_part', args: { id: a.id, on: a.on } });
      return ok(state, commands);
    }

    case 'explode_all': {
      if (state.ignited) return { ok: false, state, error: LOCKED };
      if (a.on) {
        state.exploded.clear();
        for (const id of PART_IDS) state.exploded.add(id);
      } else {
        state.exploded.clear();
      }
      commands.push({ name: 'explode_all', args: { on: a.on } });
      return ok(state, commands);
    }

    case 'focus_part': {
      if (state.ignited) return { ok: false, state, error: LOCKED };
      if (!hasOwn(PART_MAP, a.id)) {
        return { ok: false, state, error: `未知部件：${a.id}` };
      }
      // 镜像 app.js 的 revealPartIfNeeded：内部件必须先打开外层通道。
      for (const outer of REVEAL_SETS[a.id] || []) {
        if (!state.exploded.has(outer)) {
          state.exploded.add(outer);
          commands.push({ name: 'explode_part', args: { id: outer, on: true } });
        }
      }
      state.focus = a.id;
      commands.push({ name: 'focus_part', args: { id: a.id } });
      return ok(state, commands);
    }

    case 'set_view': {
      state.view = a.preset;
      commands.push({ name: 'set_view', args: { preset: a.preset } });
      return ok(state, commands);
    }

    case 'set_theme': {
      state.theme = a.theme;
      commands.push({ name: 'set_theme', args: { theme: a.theme } });
      return ok(state, commands);
    }

    case 'query_status': {
      return ok(state, []);
    }

    default:
      // validateArgs 已经拒绝未知命令，这里只是穷尽性兜底。
      return { ok: false, state, error: `未知命令：${name}` };
  }
}

/** applySync 的拒绝出口：抛 TypeError，由 HTTP 层翻译成 400。 */
function invalid(message) {
  throw new TypeError(`applySync: ${message}`);
}

/**
 * 全量覆盖服务端快照（设计 §13.1：客户端是渲染状态的唯一写者）。
 *
 * 客户端是写者，但"写者"不等于"可信"：形状不对的快照如果直接落盘，
 * 后续 prompt 与状态 HUD 都会被污染。因此先把整份快照校验完，再一次性
 * 覆盖——任何一项不合法都抛 TypeError，state 保持原样（不部分采纳）。
 *
 * @param {ReturnType<typeof createState>} state
 * @param {unknown} next
 * @returns {ReturnType<typeof createState>}
 */
export function applySync(state, next) {
  if (typeof next !== 'object' || next === null || Array.isArray(next)) {
    invalid('快照必须是对象');
  }

  const { power, ignited, exploded, theme, view, focus } = next;

  if (typeof power !== 'number' || !Number.isFinite(power) || power < 0 || power > 1) {
    invalid(`power 必须是 0..1 的有限数，收到 ${String(power)}`);
  }
  if (typeof ignited !== 'boolean') {
    invalid(`ignited 必须是布尔值，收到 ${typeof ignited}`);
  }
  if (!Array.isArray(exploded)) {
    invalid('exploded 必须是部件 id 数组');
  }
  for (const id of exploded) {
    if (typeof id !== 'string' || !hasOwn(PART_MAP, id)) {
      invalid(`exploded 含未知部件 id：${String(id)}`);
    }
  }
  if (!THEMES.includes(theme)) {
    invalid(`theme 必须是 dark 或 light，收到 ${String(theme)}`);
  }
  if (typeof view !== 'string' || !hasOwn(VIEW_PRESETS, view)) {
    invalid(`view 不是合法预设：${String(view)}`);
  }
  if (!(focus === null || (typeof focus === 'string' && hasOwn(PART_MAP, focus)))) {
    invalid(`focus 必须是合法部件 id 或 null，收到 ${String(focus)}`);
  }

  // ignitedType 可省略：老客户端不发送它，按 ignited 推导一个一致的值。
  let ignitedType = next.ignitedType;
  if (ignitedType === undefined) {
    ignitedType = ignited ? 'ignition' : null;
  }
  if (!(ignitedType === null || IGNITION_TYPES.includes(ignitedType))) {
    invalid(`ignitedType 必须是 ignition / launch / null，收到 ${String(ignitedType)}`);
  }

  // 全部通过后才动 state，避免"写了一半再抛错"。
  state.power = power;
  state.ignited = ignited;
  state.ignitedType = ignitedType;
  state.exploded = new Set(exploded);
  state.theme = theme;
  state.view = view;
  state.focus = focus;

  return state;
}