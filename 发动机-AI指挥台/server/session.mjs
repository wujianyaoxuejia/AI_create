/**
 * 行星发动机 SE-01 — 会话存储
 *
 * 会话是服务端唯一持久的东西：对话轮次、逻辑状态副本、滚动摘要、
 * 幂等标记、待确认命令。渲染状态仍以浏览器为准（设计 §13.1），
 * 服务端这份 state 只是影子副本，可被下一次 /api/sync 整份覆盖。
 *
 * 历史只保存最近 MAX_TURNS 轮：更早的轮次在 appendTurn 里被压成摘要，
 * 并从 turns 中删除，所以每一轮只会被消化一次，摘要不会重复叠加。
 *
 * 纯 ESM、DOM-free；没有第三方依赖。
 */

import { randomUUID } from 'node:crypto';
import { applySync, createState, snapshot } from './tools.mjs';

const DEFAULT_TTL_MS = 30 * 60 * 1000;

/** 历史窗口：只保留最近 6 轮，超出的在 appendTurn 中并入摘要。 */
export const MAX_TURNS = 6;

/** 摘要中单句的最大长度：摘要只用于"记个大概"，不是原文存档。 */
const DIGEST_CLIP = 60;

function clip(text, max) {
  const value = String(text ?? '');
  return value.length <= max ? value : `${value.slice(0, max - 1)}…`;
}

/**
 * 新建会话。返回的对象是普通数据对象，只额外挂了一个不可枚举的 toJSON，
 * 保证 JSON.stringify 能处理 state 里的 Set。
 *
 * @param {string} [id]
 * @returns {{ id: string, createdAt: number, updatedAt: number, turns: { user: string, assistant: string }[], state: object, summary: string, lastRequestId: string | null, pendingConfirm: object | null }}
 */
export function createSession(id = randomUUID()) {
  const now = Date.now();
  const session = {
    id,
    createdAt: now,
    updatedAt: now,
    turns: [],
    state: createState(),
    summary: '',
    lastRequestId: null,
    pendingConfirm: null,
  };
  attachSerialization(session);
  return session;
}

/** 把 toJSON 挂成不可枚举，避免 Object.keys(session) 多出一个方法。 */
function attachSerialization(session) {
  if (Object.prototype.hasOwnProperty.call(session, 'toJSON')) return session;
  Object.defineProperty(session, 'toJSON', {
    enumerable: false,
    configurable: true,
    value() {
      return {
        id: this.id,
        createdAt: this.createdAt,
        updatedAt: this.updatedAt,
        turns: this.turns,
        // state 里的 exploded 是 Set，必须走 snapshot 变成纯数组。
        state: snapshot(this.state),
        summary: this.summary,
        lastRequestId: this.lastRequestId,
        pendingConfirm: this.pendingConfirm,
      };
    },
  });
  return session;
}

/**
 * 追加一轮对话。若超过窗口，最早的轮次被移出 turns 并压成一行摘要。
 * 摘要只追加、不回写，因此同一轮不会被重复摘要。
 *
 * @param {object} session
 * @param {{ user: string, assistant?: string }} turn
 * @returns {object} 同一个 session（便于链式调用）
 */
export function appendTurn(session, { user, assistant = '' } = {}) {
  if (!session || typeof session !== 'object') {
    throw new TypeError('appendTurn: session 必须是对象');
  }
  if (!Array.isArray(session.turns)) session.turns = [];
  if (typeof session.summary !== 'string') session.summary = '';

  session.turns.push({ user: String(user ?? ''), assistant: String(assistant ?? '') });

  while (session.turns.length > MAX_TURNS) {
    const old = session.turns.shift();
    // 旧轮次此刻离开窗口，只以摘要形式存在；之后不会再被读取或二次摘要。
    const line = `用户：${clip(old.user, DIGEST_CLIP)}；助手：${clip(old.assistant, DIGEST_CLIP)}`;
    session.summary = session.summary ? `${session.summary}\n${line}` : line;
  }

  return session;
}

/**
 * 从 JSON（字符串或对象）还原会话：重建 Set、重新挂上 toJSON。
 * 状态部分交给 applySync 校验，脏数据会抛 TypeError 而不是悄悄落盘。
 *
 * @param {string | object} input
 * @returns {ReturnType<typeof createSession>}
 */
export function fromJSON(input) {
  const data = typeof input === 'string' ? JSON.parse(input) : input;
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new TypeError('fromJSON: 会话数据必须是对象');
  }

  const session = createSession(data.id);
  session.createdAt = Number.isFinite(data.createdAt) ? data.createdAt : session.createdAt;
  session.updatedAt = Number.isFinite(data.updatedAt) ? data.updatedAt : session.createdAt;
  session.turns = Array.isArray(data.turns)
    ? data.turns.map(t => ({ user: String(t?.user ?? ''), assistant: String(t?.assistant ?? '') }))
    : [];
  session.summary = typeof data.summary === 'string' ? data.summary : '';
  session.lastRequestId = data.lastRequestId ?? null;
  session.pendingConfirm = data.pendingConfirm ?? null;
  if (data.state) applySync(session.state, data.state);

  return session;
}

/**
 * 内存会话表。单进程 demo，不落数据库；进程重启即清空。
 *
 * @param {{ ttlMs?: number }} [options]
 * @returns {{ get: (id: string) => object | undefined, create: (id?: string) => object, save: (session: object) => object, prune: (now?: number) => number }}
 */
export function createSessionStore({ ttlMs = DEFAULT_TTL_MS } = {}) {
  if (!(Number.isFinite(ttlMs) && ttlMs > 0)) {
    throw new TypeError('createSessionStore: ttlMs 必须是正数');
  }

  const sessions = new Map();

  return {
    get(id) {
      return sessions.get(id);
    },

    create(id) {
      // 同一个 id 再次 create 不覆盖：丢历史比丢一次请求更难排查。
      if (id && sessions.has(id)) return sessions.get(id);
      const session = createSession(id);
      sessions.set(session.id, session);
      return session;
    },

    save(session) {
      if (!session || typeof session.id !== 'string' || !session.id) {
        throw new TypeError('save: 会话必须有 id');
      }
      session.updatedAt = Date.now();
      attachSerialization(session);
      sessions.set(session.id, session);
      return session;
    },

    prune(now = Date.now()) {
      let removed = 0;
      for (const [id, session] of sessions) {
        const last = session.updatedAt ?? session.createdAt ?? 0;
        if (now - last > ttlMs) {
          sessions.delete(id);
          removed += 1;
        }
      }
      return removed;
    },
  };
}