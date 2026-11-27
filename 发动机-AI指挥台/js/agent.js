/**
 * 行星发动机 SE-01 — AI 指挥台面板
 *
 * 职责边界：
 * - 浏览器是渲染状态的唯一写者（设计 §13.1）。本面板收到 command 事件后一律
 *   通过 `bus.run()` 落地，绝不自作主张改状态；执行完由 app.js 的 debounce 同步。
 * - 危险命令（ignite / explode_all）服务端只推 confirm_required，不执行；
 *   本面板弹确认条，只有人手点击确认后才执行（设计 §13.4）。
 * - 本文件必须在 `node --test` 下可安全 import：模块顶层只做常量与纯函数定义，
 *   不碰 document / window / fetch。所有 DOM 操作都在 `mountAgentDeck()` 内部。
 */

/* SSE 读取超时：服务端没有心跳，30s 没有新字节就认为链路断了。 */
const STREAM_TIMEOUT_MS = 30_000;
/* 命令发出后 400ms 还没收到任何事件，补一行骨架（设计 §13.7）。 */
const SKELETON_DELAY_MS = 400;

/* 确认条 / 日志里用的中文命令名。缺了就退回原始命令名。 */
const COMMAND_LABELS = Object.freeze({
  set_power: '推力',
  explode_part: '拆件',
  explode_all: '全拆',
  focus_part: '聚焦',
  set_theme: '主题',
  set_view: '视角',
  query_status: '状态查询',
  abort: '中止',
  ignite: '点火',
});

/* 只有这两种需要人手确认；服务端也按同一份名单挂起。 */
const DANGER_COMMANDS = Object.freeze(['ignite', 'explode_all']);

/**
 * 把命令名和参数压成一行人能读的话，用于确认条和系统行。
 * @param {string} name
 * @param {Record<string, unknown>} [args]
 * @returns {string}
 */
export function describeCommand(name, args = {}) {
  const label = COMMAND_LABELS[name] || name;
  const a = args && typeof args === 'object' ? args : {};
  switch (name) {
    case 'set_power': {
      const level = Number(a.level);
      const pct = Number.isFinite(level) ? Math.round(level * 100) : null;
      return pct === null ? `${label}` : `${label} → ${pct}%`;
    }
    case 'explode_part':
      return `${label} ${a.id ?? ''}`.trim();
    case 'explode_all':
      return `${label}（${a.count ?? '全部'}）`;
    case 'focus_part':
      return `${label} ${a.id ?? ''}`.trim();
    case 'set_theme':
      return `${label} → ${a.theme ?? ''}`.trim();
    case 'set_view':
      return `${label} → ${a.view ?? ''}`.trim();
    case 'ignite':
      return a.type === 'launch' ? '发射（点火）' : '点火';
    default:
      return label;
  }
}

/**
 * 参数序列化：单引号、无空格，保证 `set_power({'level':0.8})` 这种等宽行好读。
 * @param {Record<string, unknown>} [args]
 * @returns {string}
 */
export function formatArgs(args = {}) {
  if (!args || typeof args !== 'object') return '';
  return Object.keys(args)
    .map(key => {
      const value = args[key];
      if (typeof value === 'string') return `'${key}':'${value}'`;
      if (value === null) return `'${key}':null`;
      if (typeof value === 'object') return `'${key}':${JSON.stringify(value)}`;
      return `'${key}':${String(value)}`;
    })
    .join(',');
}

/* 稳定序列化：服务端判重用的是同一套"键排序后 JSON"的思路。 */
function stableValue(value) {
  if (Array.isArray(value)) return `[${value.map(stableValue).join(',')}]`;
  if (value && typeof value === 'object') {
    const keys = Object.keys(value).sort();
    return `{${keys.map(key => `${JSON.stringify(key)}:${stableValue(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value === undefined ? null : value);
}

/**
 * 命令签名，用于「确认后服务端回放 command」的去重。
 * @param {string} name
 * @param {Record<string, unknown>} [args]
 * @returns {string}
 */
export function commandSignature(name, args = {}) {
  return `${name}:${stableValue(args || {})}`;
}

/**
 * 增量 SSE 解析器。只认 `data:` 行与空行分隔；`retry:` / `id:` / `event:` / `:` 注释一律忽略。
 *
 * 关键点是跨块截断：网络 chunk 可能把一个 `data:` 行劈成两半，所以未遇到 `\n\n`
 * 之前的内容必须留在缓冲区里，等下一块拼上再解析。
 *
 * @param {(data: string) => void} onData 每收到一个完整事件块回调一次（原始 JSON 文本）
 * @returns {{push(chunk: string): void}}
 */
export function createSseParser(onData) {
  let buffer = '';
  const emit = typeof onData === 'function' ? onData : () => {};

  const dispatchBlock = block => {
    const payload = [];
    for (const rawLine of block.split('\n')) {
      const line = rawLine.endsWith('\r') ? rawLine.slice(0, -1) : rawLine;
      if (!line.startsWith('data:')) continue; // retry: / id: / :comment 全部丢弃
      let value = line.slice(5);
      if (value.startsWith(' ')) value = value.slice(1);
      payload.push(value);
    }
    if (payload.length === 0) return;
    emit(payload.join('\n'));
  };

  return {
    push(chunk) {
      if (!chunk) return;
      buffer += chunk;
      // 统一换行，避免服务端用 \r\n 时切不开
      buffer = buffer.replace(/\r\n/g, '\n');
      let index = buffer.indexOf('\n\n');
      while (index !== -1) {
        const block = buffer.slice(0, index);
        buffer = buffer.slice(index + 2);
        dispatchBlock(block);
        index = buffer.indexOf('\n\n');
      }
    },
  };
}

/**
 * 消费 fetch 的 ReadableStream（SSE），按块喂解析器。
 * 不依赖 DOM，Node 的 web stream 同样可用。
 *
 * @param {ReadableStream<Uint8Array>} body
 * @param {(data: string) => void} onData
 * @returns {Promise<void>}
 */
export async function readSseStream(body, onData) {
  if (!body || typeof body.getReader !== 'function') {
    throw new Error('响应没有可读流');
  }
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const parser = createSseParser(onData);
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true }));
    }
    // flush：最后一小段可能没有 \n\n，但不应丢掉
    const tail = decoder.decode();
    if (tail) parser.push(tail);
  } finally {
    reader.releaseLock?.();
  }
}

/**
 * requestId 去重闸门（前端第一道，服务端幂等是第二道）。
 * - 发送中：任何并发提交都拒绝；
 * - 已结算过的 requestId：直接忽略，防止双击/重试造成同一轮跑两次。
 *
 * @returns {{begin(id: string): {ok: true} | {ok: false, reason: 'busy'|'duplicate'}, settle(id: string): void, pending(): string|null}}
 */
export function createRequestIdGuard() {
  const settled = new Set();
  let inFlight = null;

  return {
    begin(id) {
      if (inFlight) return { ok: false, reason: 'busy' };
      if (!id) return { ok: false, reason: 'duplicate' }; // 没有 id 无法判重，按重复处理
      if (settled.has(id)) return { ok: false, reason: 'duplicate' };
      inFlight = id;
      return { ok: true };
    },
    settle(id) {
      if (id) settled.add(id);
      if (inFlight === id) inFlight = null;
    },
    pending() {
      return inFlight;
    },
  };
}

/* 浏览器与 Node 20 都有 crypto.randomUUID，兜底分支只为老 Safari。 */
function makeRequestId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `req-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/* ---------------------------- DOM 小工具 ---------------------------- */

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function isDangerCommand(name) {
  return DANGER_COMMANDS.includes(name);
}

/* ---------------------------- 面板挂载 ---------------------------- */

/**
 * 挂载指挥台。DOM 由本函数创建，index.html 里只放一个 <link> 和脚本入口。
 *
 * @param {import('./commands.js').CommandBus} bus
 * @param {{sessionId: string, onSync?: (state: Record<string, unknown>) => void, fetchImpl?: typeof fetch}} options
 * @returns {{destroy(): void}}
 */
export function mountAgentDeck(bus, options = {}) {
  if (typeof document === 'undefined' || !bus) {
    return { destroy() {} };
  }

  const sid = String(options.sessionId || '').trim();
  if (!sid) console.warn('[agent] 未传 sessionId，/api/chat 会落到 default 会话。应由 app.js 统一生成。');
  const sessionId = sid || 'default';
  const onSync = typeof options.onSync === 'function' ? options.onSync : null;
  const doFetch = options.fetchImpl || ((url, init) => fetch(url, init));

  /* ------------------------------ 结构 ------------------------------ */

  const root = el('div', 'deck');
  root.id = 'agent-deck';

  // 折叠按钮
  const toggle = el('button', 'deck-toggle');
  toggle.type = 'button';
  toggle.setAttribute('aria-expanded', 'false');
  toggle.setAttribute('aria-controls', 'agent-deck-panel');
  const toggleMark = el('span', 'deck-toggle-mark', 'AI');
  const toggleText = el('span', 'deck-toggle-text', '指挥台');
  const toggleDot = el('span', 'deck-toggle-dot');
  toggle.append(toggleMark, toggleText, toggleDot);

  // 面板
  const panel = el('section', 'deck-panel');
  panel.id = 'agent-deck-panel';
  panel.hidden = true;
  panel.setAttribute('aria-label', 'AI 指挥台');

  const head = el('header', 'deck-head');
  const headTitle = el('div', 'deck-head-title');
  headTitle.append(
    el('p', 'deck-kicker', 'SE-01 / COMMAND DECK'),
    el('h2', 'deck-name', 'AI 指挥台')
  );
  const headSide = el('div', 'deck-head-side');
  const healthBadge = el('span', 'deck-badge', '检测中…');
  healthBadge.title = 'GET /api/health';
  const closeBtn = el('button', 'deck-close', '×');
  closeBtn.type = 'button';
  closeBtn.setAttribute('aria-label', '收起指挥台');
  headSide.append(healthBadge, closeBtn);
  head.append(headTitle, headSide);

  // 顶部不可用提示（health 非 2xx / 没有模型时显示）
  const banner = el('div', 'deck-banner');
  banner.hidden = true;
  banner.setAttribute('role', 'status');

  // 对话流
  const chat = el('div', 'deck-chat');
  chat.setAttribute('role', 'log');
  chat.setAttribute('aria-live', 'polite');
  chat.setAttribute('aria-label', '对话流');
  let chatEmpty = el('p', 'deck-empty', '输入一句指令开始。例：「把推力拉到八成」「点火」。');
  chat.append(chatEmpty);

  // 工具调用日志
  const tools = el('section', 'deck-tools');
  tools.setAttribute('aria-label', '工具调用日志');
  const toolsHead = el('div', 'deck-tools-head');
  const toolsCount = el('span', 'deck-tools-count', '00');
  toolsHead.append(el('span', 'deck-tools-title', '工具调用日志 / TOOL CALLS'), toolsCount);
  const toolsBody = el('div', 'deck-tools-body');
  const toolsEmpty = el('p', 'deck-tools-empty', '还没有工具调用。');
  toolsBody.append(toolsEmpty);
  tools.append(toolsHead, toolsBody);

  // 状态 HUD
  const hud = el('section', 'deck-hud');
  hud.setAttribute('aria-label', '状态 HUD');
  const hudPower = el('div', 'deck-hud-item');
  hudPower.append(el('span', 'deck-hud-label', '推力'));
  const hudPowerValue = el('span', 'deck-hud-value', '—');
  hudPower.append(hudPowerValue);
  const hudIgnite = el('div', 'deck-hud-item');
  hudIgnite.append(el('span', 'deck-hud-label', '点火'));
  const hudIgniteValue = el('span', 'deck-hud-value', '—');
  hudIgnite.append(hudIgniteValue);
  const hudParts = el('div', 'deck-hud-item');
  hudParts.append(el('span', 'deck-hud-label', '已拆件'));
  const hudPartsValue = el('span', 'deck-hud-value', '—');
  hudParts.append(hudPartsValue);
  hud.append(hudPower, hudIgnite, hudParts);

  // 确认条（输入框上方，同一时刻只有一条）
  const confirmBar = el('div', 'deck-confirm');
  confirmBar.hidden = true;
  confirmBar.setAttribute('role', 'alert');
  const confirmText = el('span', 'deck-confirm-text');
  const confirmYes = el('button', 'deck-btn deck-btn-danger', '确认');
  confirmYes.type = 'button';
  const confirmNo = el('button', 'deck-btn', '取消');
  confirmNo.type = 'button';
  confirmBar.append(confirmText, confirmYes, confirmNo);

  // 输入行
  const form = el('form', 'deck-form');
  form.setAttribute('autocomplete', 'off');
  const input = el('input', 'deck-input');
  input.type = 'text';
  input.maxLength = 200;
  input.placeholder = '说一句指令，例如：把推力拉到八成';
  input.setAttribute('aria-label', '指令输入');
  input.setAttribute('autocomplete', 'off');
  const sendBtn = el('button', 'deck-send', '发送');
  sendBtn.type = 'submit';
  form.append(input, sendBtn);

  panel.append(head, banner, chat, tools, hud, confirmBar, form);
  root.append(panel, toggle);
  document.body.append(root);

  /* ---------------------------- 面板状态 ---------------------------- */

  let open = false;
  let sending = false;
  let unavailable = '';
  let skeletonRow = null;
  let skeletonTimer = 0;
  let activeController = null;
  let toolCount = 0;
  let confirmState = null; // { name, args, requestId, serverSide }
  let confirming = false;
  let health = null; // { llm, model }

  const guard = createRequestIdGuard();

  /* ---------------------------- 对话流 ---------------------------- */

  function dropChatEmpty() {
    if (chatEmpty) {
      chatEmpty.remove();
      chatEmpty = null;
    }
  }

  function scrollChat() {
    chat.scrollTop = chat.scrollHeight;
  }

  function appendChat(kind, text) {
    dropChatEmpty();
    const row = el('div', `deck-msg ${kind}`);
    row.append(document.createTextNode(text));
    chat.append(row);
    scrollChat();
    return row;
  }

  function appendSystem(text) {
    dropChatEmpty();
    const row = el('div', 'deck-msg system');
    row.append(el('span', 'deck-msg-tag', '›'), document.createTextNode(text));
    chat.append(row);
    scrollChat();
    return row;
  }

  /** 失败一律红行，code 不吞（需求 5）。 */
  function appendError(code, message) {
    dropChatEmpty();
    const row = el('div', 'deck-msg error');
    const tag = el('span', 'deck-msg-code', `[${code || 'error'}]`);
    row.append(tag, document.createTextNode(` ${message || '未知错误'}`));
    chat.append(row);
    scrollChat();
    return row;
  }

  /* -------------------------- 工具调用日志 -------------------------- */

  function dropToolsEmpty() {
    if (toolsEmpty && toolsEmpty.isConnected) toolsEmpty.remove();
  }

  function bumpToolCount() {
    toolCount += 1;
    toolsCount.textContent = String(toolCount).padStart(2, '0');
  }

  function scrollTools() {
    toolsBody.scrollTop = toolsBody.scrollHeight;
  }

  /**
   * 一行工具调用：`✓ set_power({"level":0.8})  ⚠ 已按上限 1 执行`
   * @param {{mark: string, name: string, args?: Record<string, unknown>, tone?: 'ok'|'error'|'warn'|'info', note?: string}} entry
   */
  function appendTool({ mark, name, args, tone = 'ok', note = '' }) {
    dropToolsEmpty();
    bumpToolCount();
    const row = el('div', `deck-tool-row is-${tone}`);
    const markEl = el('span', 'deck-tool-mark', mark);
    const call = el('span', 'deck-tool-call');
    const argText = args && Object.keys(args).length ? `{${formatArgs(args)}}` : '';
    call.append(el('span', 'deck-tool-name', name), document.createTextNode(`(${argText})`));
    row.append(markEl, call);
    if (note) row.append(el('span', 'deck-tool-note', note));
    toolsBody.append(row);
    scrollTools();
    return row;
  }

  function appendThinking(step) {
    dropToolsEmpty();
    const row = el('div', 'deck-tool-row is-thinking');
    row.append(
      el('span', 'deck-tool-mark', '·'),
      el('span', 'deck-tool-call', `thinking · 第 ${Number.isFinite(step) ? step : '?'} 步`)
    );
    toolsBody.append(row);
    scrollTools();
  }

  /* ------------------------------ HUD ------------------------------ */

  function renderHud(state) {
    if (!state || typeof state !== 'object') return;
    const power = Number(state.power);
    hudPowerValue.textContent = Number.isFinite(power) ? `${Math.round(power * 100)}%` : '—';
    const ignited = Boolean(state.ignited);
    hudIgniteValue.textContent = ignited ? (state.ignitedType === 'launch' ? '发射' : '点火') : '未点火';
    hudIgniteValue.dataset.on = ignited ? 'true' : 'false';
    const parts = Array.isArray(state.exploded) ? state.exploded.length : 0;
    hudPartsValue.textContent = String(parts);
    hudPartsValue.dataset.on = parts > 0 ? 'true' : 'false';
  }

  renderHud(bus.getState());
  const unsubscribe = typeof bus.subscribe === 'function' ? bus.subscribe(renderHud) : () => {};

  /* --------------------------- 骨架 / 超时 --------------------------- */

  function clearSkeleton() {
    if (skeletonTimer) {
      clearTimeout(skeletonTimer);
      skeletonTimer = 0;
    }
    if (skeletonRow) {
      skeletonRow.remove();
      skeletonRow = null;
    }
  }

  function armSkeleton() {
    clearSkeleton();
    skeletonTimer = setTimeout(() => {
      skeletonTimer = 0;
      dropChatEmpty();
      const row = el('div', 'deck-msg skeleton');
      row.append(
        el('span', 'deck-msg-tag', '…'),
        el('span', 'deck-skeleton-text', '接令中…'),
        el('span', 'deck-skeleton-bar')
      );
      chat.append(row);
      skeletonRow = row;
      scrollChat();
    }, SKELETON_DELAY_MS);
  }

  /* ---------------------------- 发送状态 ---------------------------- */

  function syncDisabled() {
    const blocked = sending || Boolean(unavailable);
    input.disabled = blocked;
    sendBtn.disabled = blocked;
    root.classList.toggle('is-busy', sending);
    sendBtn.textContent = sending ? '…' : '发送';
  }

  function setSending(value) {
    sending = value;
    syncDisabled();
  }

  /* ------------------------------ health ------------------------------ */

  function setBadge(text, tone) {
    healthBadge.textContent = text;
    healthBadge.dataset.tone = tone || 'muted';
  }

  function showUnavailable(message) {
    unavailable = message;
    banner.textContent = message;
    banner.hidden = false;
    syncDisabled();
  }

  function clearUnavailable() {
    unavailable = '';
    banner.hidden = true;
    banner.textContent = '';
    syncDisabled();
  }

  async function probeHealth() {
    try {
      const res = await doFetch('/api/health', { headers: { accept: 'application/json' } });
      if (!res.ok) {
        setBadge('指挥不可用', 'error');
        showUnavailable('未配置模型密钥，指挥功能不可用');
        return;
      }
      const data = await res.json();
      health = data && typeof data === 'object' ? data : null;
      if (health?.llm === 'fake') {
        setBadge('规则桩', 'warn');
        // 规则桩仍然可用，只是能力有限，不拦输入，只在面板角落标明来源
        clearUnavailable();
      } else if (health?.llm === 'real') {
        setBadge('模型在线', 'ok');
        clearUnavailable();
      } else {
        setBadge('来源未知', 'muted');
      }
    } catch (err) {
      console.warn('[agent] health 探测失败', err);
      setBadge('离线', 'error');
      showUnavailable('未配置模型密钥，指挥功能不可用');
    }
  }

  /* ---------------------------- 事件处理 ---------------------------- */

  function runCommand(name, args, extra = {}) {
    const result = bus.run(name, args || {});
    if (!result || result.ok === false) {
      const message = result?.error || '执行失败';
      appendTool({ mark: '✗', name, args, tone: 'error', note: message });
      appendError('command', `${name}(${args && Object.keys(args).length ? `{${formatArgs(args)}}` : ''}) → ${message}`);
      return result;
    }
    const notes = [];
    if (extra.adjusted) notes.push(`⚠ ${extra.adjusted}`);
    if (Array.isArray(result.clamped) && result.clamped.length) {
      const detail = result.clamped
        .map(item => `${item.field} ${item.from} → ${item.to}`)
        .join('，');
      notes.push(`⚠ 已按边界执行：${detail}`);
    }
    const note = notes.join('  ');
    appendTool({ mark: '✓', name, args, tone: note ? 'warn' : 'ok', note });
    return result;
  }

  function queueConfirm(next) {
    if (confirmState) appendSystem('上一条确认已作废。');
    confirmState = next;
    const verb = describeCommand(next.name, next.args);
    confirmText.textContent = `⚠ 即将 ${verb}`;
    confirmBar.hidden = false;
    confirmYes.disabled = false;
    confirmYes.focus({ preventScroll: true });
    appendSystem(`危险指令 ${next.name}(${formatArgs(next.args)}) 已挂起，等待人工确认。`);
  }

  function dismissConfirm() {
    confirmState = null;
    confirmBar.hidden = true;
    confirmYes.disabled = false;
  }

  /**
   * 处理一条 SSE 事件。
   * @param {Record<string, unknown>} event
   * @param {{kind?: 'chat'|'confirm', gotDone?: boolean, gotError?: boolean, skipSignature?: string}} stream
   */
  function handleEvent(event, stream = {}) {
    if (!event || typeof event !== 'object') return;
    clearSkeleton();

    switch (event.type) {
      case 'thinking':
        appendThinking(event.step);
        break;

      case 'say':
        if (typeof event.text === 'string' && event.text.trim()) appendChat('assistant', event.text);
        break;

      case 'command': {
        // 确认流的回放：用户刚点过确认，危险命令这时是**被授权**的，要执行。
        // 非确认流里服务端若把危险命令直接推下来，面板仍不执行（§13.4 双保险）。
        if (stream.kind !== 'confirm' && event.danger === true) {
          queueConfirm({ name: event.name, args: event.args || {}, requestId: null, serverSide: false });
          break;
        }
        if (stream.skipSignature && commandSignature(event.name, event.args) === stream.skipSignature) break;
        runCommand(event.name, event.args, { adjusted: event.adjusted });
        break;
      }

      case 'confirm_required':
        queueConfirm({
          name: event.name,
          args: event.args || {},
          requestId: typeof event.requestId === 'string' ? event.requestId : null,
          serverSide: true,
        });
        break;

      case 'error':
        stream.gotError = true;
        appendError(event.code, event.message);
        break;

      case 'done':
        stream.gotDone = true;
        // §13.1：一轮结束把浏览器快照上报一次，让服务端与服务端逻辑状态对齐
        if (onSync) {
          try {
            onSync(bus.getState());
          } catch (err) {
            console.warn('[agent] onSync 回调失败', err);
          }
        }
        break;

      default:
        break;
    }
  }

  /* ------------------------------ SSE ------------------------------ */

  /**
   * POST 一个 SSE 端点并消费到底。超时/HTTP 错误抛带标记的 Error，由调用方决定怎么显示。
   */
  async function postSse(path, body, stream) {
    const controller = new AbortController();
    activeController = controller;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, STREAM_TIMEOUT_MS);

    try {
      const res = await doFetch(path, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
        body: JSON.stringify(body),
        signal: controller.signal,
      });

      if (!res.ok) {
        const payload = await res.json().catch(() => null);
        const error = new Error(payload?.error || payload?.message || `HTTP ${res.status}`);
        error.status = res.status;
        throw error;
      }

      await readSseStream(res.body, data => {
        let event;
        try {
          event = JSON.parse(data);
        } catch (err) {
          console.warn('[agent] 无法解析的 SSE 数据', data, err);
          return;
        }
        handleEvent(event, stream);
      });
    } catch (err) {
      if (timedOut || err?.name === 'AbortError') {
        const timeout = new Error('指挥链路超时');
        timeout.timeout = true;
        throw timeout;
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (activeController === controller) activeController = null;
    }
  }

  /* ------------------------------ 发送 ------------------------------ */

  async function send(text) {
    const trimmed = String(text || '').trim();
    if (!trimmed) return;
    if (sending) return; // 发送中不允许再次提交
    if (unavailable) return;

    const requestId = makeRequestId();
    const gate = guard.begin(requestId);
    if (!gate.ok) {
      if (gate.reason === 'duplicate') appendSystem('这条指令已经发过，已忽略重复提交。');
      return;
    }

    appendChat('user', trimmed);
    input.value = '';
    setSending(true);
    armSkeleton();

    const stream = { kind: 'chat', gotDone: false, gotError: false };

    try {
      await postSse('/api/chat', { sessionId, text: trimmed, requestId }, stream);
      if (!stream.gotDone && !stream.gotError) {
        appendSystem('链路提前结束，没有收到完成标记。');
      }
    } catch (err) {
      if (err?.timeout) {
        // 保留原输入，方便用户直接重试
        appendChat('assistant', '指挥链路超时，可重试');
        if (!input.value) input.value = trimmed;
      } else if (err?.status === 503) {
        showUnavailable('未配置模型密钥，指挥功能不可用');
        appendError('http', '服务端没有可用的模型（503）。');
      } else if (!err?.status) {
        // 浏览器给的原文是 "Failed to fetch"，对用户没有信息量，换成能指导下一步的说法
        appendError('network', '连不上指挥链路（服务可能没在运行，或端口不对）；指令已放回输入框，可重试。');
        if (!input.value) input.value = trimmed;
      } else {
        appendError('http', err?.message || String(err));
        if (!input.value) input.value = trimmed;
      }
    } finally {
      clearSkeleton();
      guard.settle(requestId);
      setSending(false);
      input.focus({ preventScroll: true });
      scrollChat();
    }
  }

  /* ---------------------------- 确认 / 取消 ---------------------------- */

  async function acceptConfirm() {
    if (!confirmState || confirming) return;
    const pending = confirmState;
    confirmState = null;
    confirmBar.hidden = true;
    confirming = true;
    confirmYes.disabled = true;

    appendSystem(`已确认：${describeCommand(pending.name, pending.args)}`);

    if (pending.serverSide && pending.requestId) {
      // 服务端挂起的确认：本地**不执行**，等 /api/confirm 把完整、已排序的命令流回放下来。
      // 否则本地这条 ignite 会跑在 EXPLODE_ALL(装回) 之前，日志顺序和真实状态都对不上。
      const stream = {
        kind: 'confirm',
        gotDone: false,
        gotError: false,
      };
      setSending(true);
      try {
        await postSse('/api/confirm', { sessionId, requestId: pending.requestId }, stream);
      } catch (err) {
        if (err?.status === 409) {
          appendError('confirm', '这条确认已失效（服务端 409），请重新下指令。');
        } else if (err?.timeout) {
          appendError('timeout', '确认回执超时，命令可能没有执行；请查状态后再决定。');
        } else {
          appendError(err?.status ? 'http' : 'network', err?.message || String(err));
        }
      } finally {
        clearSkeleton();
        setSending(false);
        confirming = false;
      }
      return;
    }

    // 本地挂起的危险命令：没有服务端待确认项，面板就是唯一执行者。
    const result = runCommand(pending.name, pending.args);
    if (!result || result.ok === false) {
      appendSystem('本地执行失败，未向服务端确认。');
    }
    confirming = false;
  }

  function cancelConfirm() {
    if (!confirmState) return;
    const pending = confirmState;
    dismissConfirm();
    // 需求：取消只追加一行，不发任何请求。
    appendSystem(`已取消：${describeCommand(pending.name, pending.args)}`);
  }

  /* ------------------------------ 事件绑定 ------------------------------ */

  function setOpen(value) {
    open = Boolean(value);
    panel.hidden = !open;
    root.classList.toggle('is-open', open);
    toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      input.focus({ preventScroll: true });
      scrollChat();
      scrollTools();
    } else {
      toggle.focus({ preventScroll: true });
    }
  }

  const onToggle = () => setOpen(!open);
  const onClose = () => setOpen(false);
  const onFormSubmit = event => {
    event.preventDefault();
    send(input.value);
  };
  const onInputKeydown = event => {
    if (event.key === 'Escape' && confirmState) {
      event.stopPropagation();
      cancelConfirm();
    }
  };
  const onConfirmYes = () => acceptConfirm();
  const onConfirmNo = () => cancelConfirm();

  toggle.addEventListener('click', onToggle);
  closeBtn.addEventListener('click', onClose);
  form.addEventListener('submit', onFormSubmit);
  input.addEventListener('keydown', onInputKeydown);
  confirmYes.addEventListener('click', onConfirmYes);
  confirmNo.addEventListener('click', onConfirmNo);

  probeHealth();

  return {
    destroy() {
      clearSkeleton();
      if (activeController) activeController.abort();
      unsubscribe();
      toggle.removeEventListener('click', onToggle);
      closeBtn.removeEventListener('click', onClose);
      form.removeEventListener('submit', onFormSubmit);
      input.removeEventListener('keydown', onInputKeydown);
      confirmYes.removeEventListener('click', onConfirmYes);
      confirmNo.removeEventListener('click', onConfirmNo);
      root.remove();
    },
    /** 测试/调试用：拿到当前 requestId 闸门状态 */
    get pendingRequestId() {
      return guard.pending();
    },
    get health() {
      return health;
    },
  };
}