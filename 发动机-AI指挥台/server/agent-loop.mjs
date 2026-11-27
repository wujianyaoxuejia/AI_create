/**
 * 行星发动机 SE-01 — 单轮 Agent 循环
 *
 * 把「模型 → 契约校验 → 逻辑状态机 → wire 指令 → 回灌」串成一轮对话。
 * 约束：
 *   - 最多 maxSteps 步（默认 4），超过就停并说明，避免模型自嗨烧 token；
 *   - 危险命令（ignite）只挂起，等确认；状态一行都不改；
 *   - 模型幻觉参数不抛给用户，作为 tool 观察回灌让它自己纠一次；
 *   - 同一 requestId 只执行一次，重放缓存事件；
 *   - 模型抖动（超时 / HTTP / schema）只 emit error + done，绝不把 500 抛给前端。
 */

import { buildMessages } from './prompt.mjs';
import { applyCommand, createState, snapshot } from './tools.mjs';
import { COMMAND_SPECS, stableArgs, toToolDefs, validateArgs } from '../js/commands.js';
import { appendTurn, createSession } from './session.mjs';
import { LLMHttpError, LLMSchemaError, LLMTimeoutError } from './llm.mjs';

const DEFAULT_MAX_STEPS = 4;
const CONFIRM_MAX_STEPS = 2;
const ERROR_REPLY = '模型暂时不可用，请稍后再试。';
const CACHE_LIMIT = 100;

/** 每个 ctx 一份 requestId 缓存；WeakMap 让测试之间互不污染。 */
const caches = new WeakMap();

function cacheFor(ctx) {
  let cache = caches.get(ctx);
  if (!cache) {
    cache = new Map();
    caches.set(ctx, cache);
  }
  return cache;
}

function remember(cache, key, value) {
  cache.set(key, value);
  while (cache.size > CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    cache.delete(oldest);
  }
}

function loadSession(ctx, sessionId) {
  const store = ctx.store;
  const existing = store?.get?.(sessionId);
  if (existing) return existing;
  if (store?.create) return store.create(sessionId);
  return createSession(sessionId);
}

function saveSession(ctx, session) {
  ctx.store?.save?.(session);
}

function currentState(ctx, session) {
  return ctx.state ?? session.state ?? createState();
}

function normalizeCalls(response) {
  const raw = response?.calls ?? response?.toolCalls ?? [];
  if (!Array.isArray(raw)) return [];
  return raw.map((call, index) => {
    const name = call?.name ?? call?.function?.name;
    let args = call?.args ?? call?.function?.arguments ?? {};
    if (typeof args === 'string') {
      try {
        args = JSON.parse(args);
      } catch {
        args = { __parseError: 'arguments 不是合法 JSON' };
      }
    }
    return { id: call?.id ?? `call_${index}`, name, args };
  });
}

function textOf(response) {
  const text = response?.text ?? response?.content ?? '';
  return typeof text === 'string' ? text : String(text ?? '');
}

function assistantMessage(calls) {
  return {
    role: 'assistant',
    content: '',
    tool_calls: calls.map(call => ({
      id: call.id,
      type: 'function',
      function: { name: call.name, arguments: JSON.stringify(call.args ?? {}) },
    })),
  };
}

function observationMessage(call, observation) {
  return {
    role: 'tool',
    tool_call_id: call.id,
    name: call.name,
    content: JSON.stringify(observation),
  };
}

function mapError(error) {
  if (error instanceof LLMTimeoutError || error?.name === 'LLMTimeoutError') {
    return { code: 'timeout', message: error.message };
  }
  if (error instanceof LLMHttpError || error?.name === 'LLMHttpError') {
    return { code: 'http', message: error.message };
  }
  if (error instanceof LLMSchemaError || error?.name === 'LLMSchemaError') {
    return { code: 'schema', message: error.message };
  }
  return { code: 'internal', message: error?.message ?? String(error) };
}

function commandEvent(wire, { danger = false, adjusted = '' } = {}) {
  const event = { type: 'command', name: wire.name, args: wire.args };
  if (danger || COMMAND_SPECS[wire.name]?.danger) event.danger = true;
  if (adjusted) event.adjusted = adjusted;
  return event;
}

function applyOne(ctx, state, call) {
  // 提前把「解析失败」当成契约错误回灌，避免 JSON.parse 的异常冒到 HTTP 层。
  if (call.args && call.args.__parseError) {
    return { ok: false, error: `${call.name}: ${call.args.__parseError}` };
  }
  const verdict = validateArgs(call.name, call.args ?? {});
  if (!verdict.ok) return { ok: false, error: verdict.error };

  const apply = ctx.tools?.applyCommand ?? applyCommand;
  return apply(state, call.name, verdict.args, { confirmed: false });
}

/**
 * 跑循环，直到模型给纯文本、命中危险命令或步数用尽。
 * 返回结果不做最终落盘，由 runTurn / confirmPending 统一收口。
 */
async function drive(ctx, session, state, initialMessages, userText, options) {
  const { emit, maxSteps, requestId } = options;
  const stepsLimit = Math.max(1, Number(maxSteps) || DEFAULT_MAX_STEPS);
  const messages = initialMessages.slice();
  const executed = [];
  let steps = 0;
  let reply = '';
  let pending = null;
  let error = null;
  let truncated = false;
  let stopped = false;
  const applied = new Set();

  while (steps < stepsLimit && !stopped) {
    steps += 1;
    emit({ type: 'thinking', step: steps });

    let response;
    try {
      const tools = ctx.tools?.toToolDefs?.() ?? toToolDefs();
      response = await ctx.llm.chat({ messages, tools, temperature: 0 });
    } catch (err) {
      error = mapError(err);
      reply = ERROR_REPLY;
      emit({ type: 'error', code: error.code, message: error.message });
      stopped = true;
      break;
    }

    const calls = normalizeCalls(response);
    if (calls.length === 0) {
      reply = textOf(response) || '好的。';
      emit({ type: 'say', text: reply });
      stopped = true;
      break;
    }

    messages.push(assistantMessage(calls));

    for (let index = 0; index < calls.length; index += 1) {
      const call = calls[index];
      const signature = `${call.name}:${stableArgs(call.args)}`;

      // 模型原地打转（同一条命令、同一组参数再来一遍）：命令是幂等的，再执行一次没有任何收益，
      // 只会烧满 maxSteps 然后报「太复杂」。这里直接收敛，并把原因说成人话。
      if (applied.has(signature)) {
        reply = `「${call.name}」这一轮已经执行过，就到这里。`;
        emit({ type: 'say', text: reply });
        stopped = true;
        break;
      }

      const result = applyOne(ctx, state, call);

      if (result.ok && result.pending) {
        // 危险命令：状态完全不动，把待确认项交给上层，立即结束本轮。
        pending = {
          name: result.pending.name,
          args: result.pending.args,
          requestId: requestId ?? null,
        };
        session.pendingConfirm = { ...pending, text: userText };
        emit({ type: 'confirm_required', name: pending.name, args: pending.args, requestId: pending.requestId });
        stopped = true;
        break;
      }

      if (!result.ok) {
        messages.push(observationMessage(call, { error: result.error }));
        continue;
      }

      const wires = Array.isArray(result.commands) ? result.commands : [];
      wires.forEach((wire, wireIndex) => {
        const isLast = wireIndex === wires.length - 1;
        emit(commandEvent(wire, { adjusted: isLast && result.adjusted ? result.adjusted : '' }));
        executed.push({ name: wire.name, args: wire.args });
      });

      const observation = { ok: true, commands: wires };
      if (result.adjusted) observation.adjusted = result.adjusted;
      // 查状态是只读命令：没有 wire 可下发，但模型（和桩）要拿真实数字才能回答「现在怎么样」。
      if (call.name === 'query_status') observation.state = snapshot(state);
      messages.push(observationMessage(call, observation));
      applied.add(signature);
    }

    if (pending) break;
  }

  if (!stopped && !pending && !error) {
    truncated = true;
    reply = `这条指令太复杂，已执行 ${steps} 步，请拆开再说。`;
    emit({ type: 'say', text: reply });
  }

  return { reply, executed, pending, steps, truncated, error };
}

function finalize(ctx, session, userText, outcome, started) {
  const ms = Date.now() - started;

  if (outcome.pending) {
    saveSession(ctx, session);
    // 事件形状按 Task 6 的 SSE 契约保持最小：{type,steps,ms}。
    const event = { type: 'done', steps: outcome.steps, ms };
    return { event, result: { ...outcome, ms } };
  }

  appendTurn(session, {
    user: userText,
    assistant: outcome.error ? ERROR_REPLY : outcome.reply,
  });
  saveSession(ctx, session);

  return {
    event: { type: 'done', steps: outcome.steps, ms },
    result: { ...outcome, ms },
  };
}

function successResult(outcome, { sessionId, requestId, ms }) {
  return {
    ok: !outcome.error,
    reply: outcome.reply,
    executed: outcome.executed,
    pending: outcome.pending,
    steps: outcome.steps,
    truncated: outcome.truncated,
    ms,
    sessionId,
    requestId: requestId ?? null,
    ...(outcome.error ? { error: outcome.error } : {}),
  };
}

/**
 * 执行一轮用户输入。
 *
 * @param {{ llm: object, store: object, state: object, tools?: object }} ctx
 * @param {{ sessionId: string, text: string, requestId?: string, emit?: (event: object) => void }} input
 */
export async function runTurn(ctx, { sessionId, text, requestId, emit = () => {} }) {
  const started = Date.now();
  const session = loadSession(ctx, sessionId);
  const state = currentState(ctx, session);
  const userText = String(text ?? '');
  const cache = cacheFor(ctx);
  const key = requestId ? `turn:${sessionId}:${requestId}` : null;

  if (key && cache.has(key)) {
    const cached = cache.get(key);
    for (const event of cached.events) emit(event);
    return { ...cached.result, executed: [], duplicate: true };
  }

  const events = [];
  const emitAndRecord = event => {
    events.push(event);
    emit(event);
  };

  const { messages } = buildMessages({ ...session, state }, userText);
  const outcome = await drive(ctx, session, state, messages, userText, {
    emit: emitAndRecord,
    maxSteps: DEFAULT_MAX_STEPS,
    requestId,
  });

  const { event, result } = finalize(ctx, session, userText, outcome, started);
  const finalResult = successResult(result, { sessionId, requestId, ms: result.ms });
  emitAndRecord(event);

  if (key) remember(cache, key, { events, result: finalResult });
  return finalResult;
}

/**
 * 确认上一轮被挂起的危险命令，然后继续最多 2 步让模型播报结果。
 *
 * @param {{ llm: object, store: object, state: object, tools?: object }} ctx
 * @param {{ sessionId: string, requestId?: string, emit?: (event: object) => void }} input
 */
export async function confirmPending(ctx, { sessionId, requestId, emit = () => {} }) {
  const started = Date.now();
  const session = loadSession(ctx, sessionId);
  const pending = session.pendingConfirm;
  const cache = cacheFor(ctx);
  const key = requestId ? `confirm:${sessionId}:${requestId}` : null;

  if (key && cache.has(key)) {
    const cached = cache.get(key);
    for (const event of cached.events) emit(event);
    return { ...cached.result, executed: [], duplicate: true };
  }

  if (!pending) return { ok: false, error: '确认已过期' };
  if (requestId && pending.requestId && requestId !== pending.requestId) {
    return { ok: false, error: '确认已过期' };
  }

  const state = currentState(ctx, session);
  const events = [];
  const emitAndRecord = event => {
    events.push(event);
    emit(event);
  };

  const result = applyCommand(state, pending.name, pending.args, { confirmed: true });
  if (!result.ok) {
    session.pendingConfirm = null;
    saveSession(ctx, session);
    emitAndRecord({ type: 'error', code: 'internal', message: result.error });
    const ms = Date.now() - started;
    emitAndRecord({ type: 'done', steps: 0, ms });
    return { ok: false, error: result.error, ms };
  }

  const wires = Array.isArray(result.commands) ? result.commands : [];
  const executed = [];
  wires.forEach((wire, wireIndex) => {
    const isLast = wireIndex === wires.length - 1;
    emitAndRecord(commandEvent(wire, {
      danger: wire.name === 'ignite',
      adjusted: isLast && result.adjusted ? result.adjusted : '',
    }));
    executed.push({ name: wire.name, args: wire.args });
  });
  session.pendingConfirm = null;

  const userText = pending.text ?? '';
  const callId = `confirm_${requestId ?? 'latest'}`;
  const messages = buildMessages({ ...session, state }, userText).messages;
  messages.push({
    role: 'assistant',
    content: '',
    tool_calls: [{
      id: callId,
      type: 'function',
      function: { name: pending.name, arguments: JSON.stringify(pending.args ?? {}) },
    }],
  });
  messages.push({
    role: 'tool',
    tool_call_id: callId,
    name: pending.name,
    content: JSON.stringify({ ok: true, commands: wires, adjusted: result.adjusted }),
  });

  const outcome = await drive(ctx, session, state, messages, userText, {
    emit: emitAndRecord,
    maxSteps: CONFIRM_MAX_STEPS,
    requestId,
  });
  // 确认动作本身已经执行过 wire，结果里要保留，drive 只追加后续步骤。
  outcome.executed = [...executed, ...outcome.executed];
  if (!outcome.reply) outcome.reply = '已确认。';

  const { event, result: finalOutcome } = finalize(ctx, session, userText, outcome, started);
  const finalResult = successResult(finalOutcome, { sessionId, requestId, ms: finalOutcome.ms });
  emitAndRecord(event);

  if (key) remember(cache, key, { events, result: finalResult });
  return finalResult;
}