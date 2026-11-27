/**
 * 行星发动机 SE-01 — 模型适配器
 *
 * 换模型只改这一个文件：默认走 OpenAI 兼容的 POST {baseUrl}/chat/completions，
 * 只用全局 fetch 与 AbortController，零依赖。
 *
 * 输出统一成两种形状：
 *   { kind: 'tool_calls', calls: [{ id, name, args }] }
 *   { kind: 'text', text }
 * 同时保留 content / toolCalls 字段，兼容 Task 5 计划里的旧形状。
 *
 * 错误分三类，重试策略不同：
 *   - LLMSchemaError：结构不合规，追加一条纠正 system 后重试 1 次；
 *   - LLMTimeoutError：超时，不重试（重试只会更慢）；
 *   - LLMHttpError：非 2xx，不重试。
 */

import { COMMAND_SPECS } from '../js/commands.js';
import { createFakeLLM } from './llm-fake.mjs';

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4o-mini';
const DEFAULT_TIMEOUT_MS = 20000;
const MAX_SCHEMA_RETRIES = 1;
const BODY_PREVIEW_CHARS = 500;

/** 模型请求超时。 */
export class LLMTimeoutError extends Error {
  constructor(message, { timeoutMs } = {}) {
    super(message);
    this.name = 'LLMTimeoutError';
    this.timeoutMs = timeoutMs;
  }
}

/** 模型返回非 2xx；message 里带响应体前 500 字符，排查时不用再翻日志。 */
export class LLMHttpError extends Error {
  constructor(message, { status, body } = {}) {
    super(message);
    this.name = 'LLMHttpError';
    this.status = status;
    this.body = body;
  }
}

/** 模型输出不符合约定结构（无 choices/message、args 非法、命令名越界）。 */
export class LLMSchemaError extends Error {
  constructor(message, { cause } = {}) {
    super(message);
    this.name = 'LLMSchemaError';
    if (cause !== undefined) this.cause = cause;
  }
}

function normalizeTools(tools) {
  return tools.map(tool => {
    if (tool && tool.type === 'function' && tool.function) return tool;
    return { type: 'function', function: tool };
  });
}

function textPreview(value) {
  return String(value ?? '').slice(0, BODY_PREVIEW_CHARS);
}

/**
 * 创建真实模型客户端。
 *
 * @param {{
 *   baseUrl?: string, apiKey?: string, model?: string,
 *   fetchImpl?: typeof fetch, timeoutMs?: number, env?: Record<string, string | undefined>,
 * }} [config]
 * @returns {{ chat: (messagesOrRequest: object[] | object, tools?: object[], opts?: object) => Promise<object> }}
 */
export function createLLM(config = {}) {
  const env = config.env ?? process.env;

  // 无 key 的开发/评测场景：LLM_FAKE=1 时整体换成规则桩，接口不变。
  if (env.LLM_FAKE === '1' && !config.apiKey) {
    return createFakeLLM();
  }

  const apiKey = config.apiKey ?? env.LLM_API_KEY ?? '';
  if (!apiKey) {
    throw new Error(
      '缺少 LLM_API_KEY：请设置环境变量，或在 createLLM 传入 apiKey；无 key 时设 LLM_FAKE=1 使用规则桩。',
    );
  }

  const baseUrl = String(config.baseUrl ?? env.LLM_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
  const model = config.model ?? env.LLM_MODEL ?? DEFAULT_MODEL;
  const timeoutMs = Number.isFinite(config.timeoutMs) && config.timeoutMs > 0
    ? config.timeoutMs
    : DEFAULT_TIMEOUT_MS;
  const fetchImpl = config.fetchImpl ?? globalThis.fetch;

  if (typeof fetchImpl !== 'function') {
    throw new TypeError('createLLM: 当前运行环境没有 fetch，请传入 fetchImpl');
  }

  const url = `${baseUrl}/chat/completions`;

  async function requestOnce(messages, tools, temperature) {
    const body = { model, messages, temperature };
    if (tools.length > 0) body.tools = normalizeTools(tools);

    const controller = new AbortController();
    let timer;
    const timeout = new Promise((_, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new LLMTimeoutError(`LLM 请求超时（${timeoutMs}ms）`, { timeoutMs }));
      }, timeoutMs);
    });

    let response;
    try {
      response = await Promise.race([
        fetchImpl(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        }),
        timeout,
      ]);
    } catch (err) {
      // 自己 abort 的，一律归为超时；其它网络错误保持原样抛出。
      if (err instanceof LLMTimeoutError) throw err;
      if (controller.signal.aborted || err?.name === 'AbortError') {
        throw new LLMTimeoutError(`LLM 请求超时（${timeoutMs}ms）`, { timeoutMs });
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }

    if (!response || !response.ok) {
      const status = response?.status ?? 0;
      let raw = '';
      try {
        raw = await response.text();
      } catch {
        raw = '';
      }
      const preview = textPreview(raw);
      throw new LLMHttpError(
        `LLM HTTP ${status}${preview ? `: ${preview}` : '（空响应体）'}`,
        { status, body: preview },
      );
    }

    let data;
    try {
      data = await response.json();
    } catch (err) {
      throw new LLMSchemaError('LLM 响应不是合法 JSON', { cause: err });
    }

    return parseOpenAIResponse(data);
  }

  function parseOpenAIResponse(data) {
    const choices = data?.choices;
    if (!Array.isArray(choices) || choices.length === 0) {
      throw new LLMSchemaError('LLM 响应缺少 choices 数组');
    }

    const message = choices[0]?.message;
    if (!message || typeof message !== 'object') {
      throw new LLMSchemaError('LLM 响应缺少 message 对象');
    }

    const content = typeof message.content === 'string' ? message.content : '';
    const rawCalls = message.tool_calls;
    if (rawCalls === undefined || rawCalls === null) {
      return { content, calls: [] };
    }
    if (!Array.isArray(rawCalls)) {
      throw new LLMSchemaError('LLM 响应的 tool_calls 必须是数组');
    }

    const calls = rawCalls.map((toolCall, index) => {
      const fn = toolCall?.function;
      if (!fn || typeof fn.name !== 'string' || !fn.name) {
        throw new LLMSchemaError('tool_call 缺少 function.name');
      }
      // 契约外的命令名不能静默丢弃：上层必须知道模型越界了。
      if (!Object.prototype.hasOwnProperty.call(COMMAND_SPECS, fn.name)) {
        throw new LLMSchemaError(`tool_call 命令名不在契约内：${fn.name}`);
      }

      let args;
      try {
        args = JSON.parse(fn.arguments ?? '{}');
      } catch (err) {
        throw new LLMSchemaError(`命令 ${fn.name} 的 arguments 不是合法 JSON`, { cause: err });
      }
      if (!args || typeof args !== 'object' || Array.isArray(args)) {
        throw new LLMSchemaError(`命令 ${fn.name} 的 arguments 必须是 JSON 对象`);
      }

      return { id: toolCall.id ?? `call_${index + 1}`, name: fn.name, args };
    });

    return { content, calls };
  }

  /**
   * 有些开源/国产模型不会走 tool_calls 通道，而是把调用写进正文：
   *   set_theme(theme="light")   或   set_theme({"theme":"light"})
   * 这在 qwen-plus 上实测出现过。能确定是契约内命令且参数可解析时，就当工具调用收下；
   * 解析不了就仍然当纯文本，让 agent-loop 的兜底去处理，绝不猜参数。
   */
  function coerceTextToolCall(content, toolDefs) {
    if (typeof content !== 'string' || !content.trim() || toolDefs.length === 0) return null;
    const names = new Set(toolDefs.map((t) => t?.function?.name).filter(Boolean));
    const text = content.trim();

    // 形态一：name(key=value, ...) / name({"key":value})
    const call = text.match(/^([a-zA-Z_][\w]*)\(([\s\S]*)\)$/);
    if (call && names.has(call[1])) {
      const args = parseLooseArgs(call[2]);
      if (args) return { id: 'text_call_1', name: call[1], args };
    }

    // 形态二：{"name":"...","arguments":{...}}（整段就是一次调用）
    if (text.startsWith('{')) {
      try {
        const obj = JSON.parse(text);
        const name = obj?.name ?? obj?.tool;
        const args = obj?.arguments ?? obj?.args ?? obj?.parameters;
        if (typeof name === 'string' && names.has(name)) {
          const parsed = typeof args === 'string' ? JSON.parse(args) : args;
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            return { id: 'text_call_1', name, args: parsed };
          }
        }
      } catch {
        return null;
      }
    }
    return null;
  }

  /** 把 `theme="light", level=0.8` 这类写法解析成对象；任何一处解析不了就返回 null。 */
  function parseLooseArgs(inner) {
    const raw = String(inner ?? '').trim();
    if (!raw) return {};
    if (raw.startsWith('{')) {
      try {
        const obj = JSON.parse(raw);
        return obj && typeof obj === 'object' && !Array.isArray(obj) ? obj : null;
      } catch {
        return null;
      }
    }

    const args = {};
    const parts = [];
    let buf = '';
    let quote = null;
    for (const ch of raw) {
      if (quote) {
        if (ch === quote) quote = null;
        buf += ch;
      } else if (ch === '"' || ch === "'") {
        quote = ch;
        buf += ch;
      } else if (ch === ',') {
        parts.push(buf);
        buf = '';
      } else {
        buf += ch;
      }
    }
    if (buf.trim()) parts.push(buf);

    for (const part of parts) {
      const eq = part.indexOf('=');
      if (eq <= 0) return null;
      const key = part.slice(0, eq).trim();
      const value = part.slice(eq + 1).trim();
      if (!/^[a-zA-Z_][\w]*$/.test(key)) return null;
      if (/^".*"$/.test(value) || /^'.*'$/.test(value)) {
        args[key] = value.slice(1, -1);
      } else if (/^-?\d+(?:\.\d+)?$/.test(value)) {
        args[key] = Number(value);
      } else if (value === 'true' || value === 'false') {
        args[key] = value === 'true';
      } else {
        return null;
      }
    }
    return args;
  }

  async function chat(messagesOrRequest, tools, opts) {
    const request = Array.isArray(messagesOrRequest)
      ? { messages: messagesOrRequest, tools, ...(opts ?? {}) }
      : (messagesOrRequest ?? {});

    const messages = Array.isArray(request.messages) ? request.messages : [];
    const toolDefs = Array.isArray(request.tools) ? request.tools : [];
    const temperature = request.temperature ?? 0;

    let parsed;
    try {
      parsed = await requestOnce(messages, toolDefs, temperature);
    } catch (err) {
      if (!(err instanceof LLMSchemaError)) throw err;

      // 只在 schema 错误上重试一次：把"哪里不合规"显式回灌，temperature 归零。
      const correction = {
        role: 'system',
        content: `上一次输出不合规：${err.message}。请重新输出：要么调用契约内的工具（arguments 必须是合法 JSON 对象），要么只回一句纯文本。`,
      };
      parsed = await requestOnce([...messages, correction], toolDefs, 0);
    }

    const { content, calls } = parsed;
    if (calls.length > 0) {
      return { kind: 'tool_calls', calls, content, toolCalls: calls };
    }

    // 文本形态的调用（部分模型不走 tool_calls 通道）
    const coerced = coerceTextToolCall(content, toolDefs);
    if (coerced) {
      return { kind: 'tool_calls', calls: [coerced], content, toolCalls: [coerced] };
    }

    return { kind: 'text', text: content, content, toolCalls: [] };
  }

  return { chat };
}