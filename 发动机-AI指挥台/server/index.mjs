/**
 * 行星发动机 SE-01 — HTTP 服务
 *
 * 一条进程同时承担两件事：
 *   1. 静态档案站（index.html / js / css / vendor），挡住路径穿越与内部文件；
 *   2. Agent API（/api/state、/api/sync、/api/chat、/api/confirm、/api/health）。
 *
 * 零第三方依赖：只用 node:http / node:fs / node:path / node:url。
 * SSE 直接转发 agent-loop 的事件，done / error 之后立刻关流。
 */

import http from 'node:http';
import { createReadStream, readFileSync } from 'node:fs';
import { stat } from 'node:fs/promises';
import { extname, isAbsolute, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { confirmPending, runTurn } from './agent-loop.mjs';
import { createFakeLLM } from './llm-fake.mjs';
import { createLLM } from './llm.mjs';
import { createSessionStore } from './session.mjs';
import { applySync, createState, snapshot } from './tools.mjs';

/** 仓库根目录：server/index.mjs 的上一级。 */
export const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

const BODY_LIMIT = 64 * 1024;
const DEFAULT_PORT = 8787;
const DEFAULT_MODEL = 'deepseek-chat';
const DEFAULT_BASE_URL = 'https://api.deepseek.com';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.wasm': 'application/wasm',
};

/** 这些目录/文件里的内容永远不对外：源码、测试、评测、依赖与本地密钥。 */
const DENY_SEGMENTS = new Set(['.git', 'node_modules', 'test', 'server', 'eval', 'docs']);
const DENY_FILES = new Set(['.env', 'package.json', 'package-lock.json']);

// ---------------------------------------------------------------------------
// 配置与 .env
// ---------------------------------------------------------------------------

/** 极简 .env 读取：KEY=VALUE，忽略 # 与空行，去引号，不覆盖已有 process.env。 */
export function loadEnvFile(file) {
  let text;
  try {
    text = readFileSync(file, 'utf8');
  } catch {
    return;
  }
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    let key = line.slice(0, eq).trim();
    if (key.startsWith('export ')) key = key.slice(7).trim();
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) continue;
    let value = line.slice(eq + 1).trim();
    const quoted = value.length >= 2
      && ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")));
    if (quoted) value = value.slice(1, -1);
    if (process.env[key] === undefined) process.env[key] = value;
  }
}

/** 把环境变量收敛成一份显式配置；env 参数用于测试注入。 */
export function resolveConfig(env = process.env) {
  loadEnvFile(resolve(ROOT, '.env'));
  const apiKey = env.LLM_API_KEY ?? '';
  const port = Number(env.PORT);
  return {
    apiKey,
    fake: env.LLM_FAKE === '1' || !apiKey,
    model: env.LLM_MODEL || DEFAULT_MODEL,
    baseUrl: env.LLM_BASE_URL || DEFAULT_BASE_URL,
    port: Number.isInteger(port) && port > 0 ? port : DEFAULT_PORT,
  };
}

// ---------------------------------------------------------------------------
// HTTP 小工具
// ---------------------------------------------------------------------------

function sendJson(res, status, payload) {
  if (res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function sendText(res, status, text) {
  if (res.writableEnded) return;
  const body = Buffer.from(text, 'utf8');
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function notFound(res) {
  sendText(res, 404, 'Not found');
}

/** 读完请求体；超限不中断连接，只标记 overflow，读完后回 413。 */
function readBody(req, limit) {
  return new Promise((resolveBody, rejectBody) => {
    const chunks = [];
    let size = 0;
    let overflow = false;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > limit) {
        overflow = true;
        chunks.length = 0;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolveBody({ overflow, buffer: Buffer.concat(chunks) }));
    req.on('error', rejectBody);
  });
}

/** 解析 JSON body；失败时已写响应并返回 null。 */
async function readJsonBody(req, res) {
  const { overflow, buffer } = await readBody(req, BODY_LIMIT);
  if (overflow) {
    sendJson(res, 413, { ok: false, error: `请求体超过 ${BODY_LIMIT / 1024}KB` });
    return null;
  }
  if (buffer.length === 0) {
    sendJson(res, 400, { ok: false, error: '请求体为空' });
    return null;
  }
  try {
    const value = JSON.parse(buffer.toString('utf8'));
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      sendJson(res, 400, { ok: false, error: '请求体必须是 JSON 对象' });
      return null;
    }
    return value;
  } catch {
    sendJson(res, 400, { ok: false, error: '请求体不是合法 JSON' });
    return null;
  }
}

function writeSseEvent(res, event) {
  res.write(`data: ${JSON.stringify(event)}\n\n`);
}

/**
 * 打开 SSE 流并返回写入器。
 *
 * 注意：IncomingMessage 的 close 在请求体读完后就会触发（Node 16+），
 * 不能直接当成断线；只有请求还没读完时的 close、或响应未正常结束时
 * 的 res close 才是真正的客户端断开。
 */
function openSse(req, res) {
  res.writeHead(200, {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  });
  res.write('retry: 3000\n\n');

  let closed = false;
  req.on('close', () => {
    if (!req.complete) closed = true;
  });
  res.on('close', () => {
    if (!res.writableEnded) closed = true;
  });
  res.on('error', () => {
    closed = true;
  });

  const alive = () => !closed && !res.writableEnded && !res.destroyed;

  return {
    get closed() {
      return !alive();
    },
    send(event) {
      if (!alive()) return;
      writeSseEvent(res, event);
      if (event?.type === 'done' || event?.type === 'error') {
        closed = true;
        res.end();
      }
    },
    end() {
      if (alive()) res.end();
    },
  };
}

// ---------------------------------------------------------------------------
// 静态文件
// ---------------------------------------------------------------------------

function relativeInsideRoot(root, file) {
  const rel = relative(root, file);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

function isDenied(relPath) {
  const parts = relPath.split('/').filter(Boolean);
  if (parts.some(part => DENY_SEGMENTS.has(part) || part.startsWith('.git'))) return true;
  const base = parts.at(-1) ?? '';
  if (DENY_FILES.has(base) || base.startsWith('.env')) return true;
  return false;
}

async function serveStatic(req, res, root) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url || '/', 'http://localhost').pathname);
  } catch {
    sendText(res, 400, 'Bad request');
    return;
  }

  // Windows 反斜杠与空字节都按路径分隔符/非法字符处理。
  const normalized = pathname.replace(/\\/g, '/');
  if (normalized.includes('\0')) {
    notFound(res);
    return;
  }

  const rel = normalized.replace(/^\/+/, '') || 'index.html';
  if (isDenied(rel)) {
    notFound(res);
    return;
  }

  const file = resolve(root, rel);
  if (!relativeInsideRoot(root, file)) {
    notFound(res);
    return;
  }

  let info;
  try {
    info = await stat(file);
  } catch (error) {
    if (error?.code === 'ENOENT' || error?.code === 'ENOTDIR') {
      notFound(res);
      return;
    }
    sendText(res, 500, 'Server error');
    return;
  }
  if (!info.isFile()) {
    notFound(res);
    return;
  }

  const type = MIME[extname(file).toLowerCase()] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': info.size,
    'Cache-Control': 'no-cache',
  });
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  const stream = createReadStream(file);
  stream.on('error', () => {
    if (!res.writableEnded) res.destroy();
  });
  stream.pipe(res);
}

// ---------------------------------------------------------------------------
// API
// ---------------------------------------------------------------------------

function getSession(store, sessionId) {
  return store.get?.(sessionId) ?? store.create(sessionId);
}

async function handleApi(req, res, url, deps) {
  const { method } = req;
  const pathname = url.pathname;

  if (pathname === '/api/health') {
    if (method !== 'GET' && method !== 'HEAD') return methodNotAllowed(res, 'GET, HEAD');
    const body = JSON.stringify({
      ok: true,
      llm: deps.llmKind,
      model: deps.model,
      uptimeMs: Date.now() - deps.startedAt,
    });
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Content-Length': Buffer.byteLength(body),
      'Cache-Control': 'no-store',
    });
    res.end(method === 'HEAD' ? undefined : body);
    return;
  }

  if (pathname === '/api/state') {
    if (method !== 'GET') return methodNotAllowed(res, 'GET');
    const sessionId = url.searchParams.get('sessionId') || 'default';
    const state = deps.state ?? getSession(deps.store, sessionId).state;
    sendJson(res, 200, snapshot(state));
    return;
  }

  if (pathname === '/api/sync') {
    if (method !== 'POST') return methodNotAllowed(res, 'POST');
    const body = await readJsonBody(req, res);
    if (!body) return;
    const candidate = body.state !== undefined ? body.state : body;
    const sessionId = typeof body.sessionId === 'string' && body.sessionId ? body.sessionId : 'default';
    const state = deps.state ?? getSession(deps.store, sessionId).state;
    try {
      applySync(state, candidate);
    } catch (error) {
      if (error instanceof TypeError) {
        sendJson(res, 400, { ok: false, error: error.message });
        return;
      }
      throw error;
    }
    sendJson(res, 200, { ok: true, state: snapshot(state) });
    return;
  }

  if (pathname === '/api/chat') {
    if (method !== 'POST') return methodNotAllowed(res, 'POST');
    const body = await readJsonBody(req, res);
    if (!body) return;
    if (typeof body.text !== 'string' || !body.text.trim()) {
      sendJson(res, 400, { ok: false, error: 'text 必须是非空字符串' });
      return;
    }
    const sessionId = typeof body.sessionId === 'string' && body.sessionId ? body.sessionId : 'default';
    const requestId = typeof body.requestId === 'string' ? body.requestId : undefined;
    const sse = openSse(req, res);
    try {
      await runTurn(deps.ctx, { sessionId, text: body.text, requestId, emit: sse.send });
    } catch (error) {
      sse.send({ type: 'error', code: 'internal', message: error?.message ?? String(error) });
    } finally {
      sse.end();
    }
    return;
  }

  if (pathname === '/api/confirm') {
    if (method !== 'POST') return methodNotAllowed(res, 'POST');
    const body = await readJsonBody(req, res);
    if (!body) return;
    const sessionId = typeof body.sessionId === 'string' && body.sessionId ? body.sessionId : 'default';
    const requestId = typeof body.requestId === 'string' ? body.requestId : undefined;
    const pending = deps.store.get?.(sessionId)?.pendingConfirm;
    if (!pending || (pending.requestId && pending.requestId !== requestId)) {
      sendJson(res, 409, { ok: false, error: '确认已过期' });
      return;
    }
    const sse = openSse(req, res);
    try {
      await confirmPending(deps.ctx, { sessionId, requestId, emit: sse.send });
    } catch (error) {
      sse.send({ type: 'error', code: 'internal', message: error?.message ?? String(error) });
    } finally {
      sse.end();
    }
    return;
  }

  sendJson(res, 404, { ok: false, error: '接口不存在' });
}

function methodNotAllowed(res, allow) {
  res.setHeader('Allow', allow);
  sendJson(res, 405, { ok: false, error: '方法不允许' });
}

// ---------------------------------------------------------------------------
// 工厂
// ---------------------------------------------------------------------------

/**
 * 创建（但不监听）HTTP 服务。
 *
 * @param {{
 *   llm?: object, store?: object, state?: object, root?: string,
 *   llmKind?: 'fake' | 'real', model?: string,
 * }} [options]
 * @returns {import('node:http').Server}
 */
export function createServer(options = {}) {
  const {
    llm,
    store = createSessionStore(),
    state,
    root = ROOT,
    llmKind,
    model = DEFAULT_MODEL,
  } = options;

  const startedAt = Date.now();
  const client = llm ?? createFakeLLM();
  // 注入的客户端默认按 fake 标注；真模型调用方显式传 llmKind:'real'。
  const resolvedKind = llmKind ?? 'fake';
  // 逻辑状态是全服唯一的一份（设计 §13.1 单写者模型）：所有会话共用它，
  // 浏览器通过 /api/sync 全量覆盖，Agent 命令原地修改，两边看到的是同一个对象。
  const logicalState = state ?? createState();
  const ctx = { llm: client, store, state: logicalState };
  const deps = { ctx, store, state: logicalState, llmKind: resolvedKind, model, startedAt };

  return http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || '/', 'http://localhost');
      if (url.pathname.startsWith('/api/')) {
        await handleApi(req, res, url, deps);
        return;
      }
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        methodNotAllowed(res, 'GET, HEAD');
        return;
      }
      await serveStatic(req, res, root);
    } catch (error) {
      if (!res.headersSent) {
        sendJson(res, 500, { ok: false, error: '服务器内部错误' });
      } else if (!res.writableEnded) {
        res.destroy();
      }
      console.error('[server]', error);
    }
  });
}

/**
 * 启动服务；port:0 时由系统分配随机端口。
 *
 * @param {{ port?: number, host?: string, llm?: object, store?: object, state?: object,
 *   root?: string, llmKind?: 'fake' | 'real', model?: string, env?: Record<string, string | undefined> }} [options]
 * @returns {Promise<{ server: import('node:http').Server, port: number, close: () => Promise<void> }>}
 */
export async function startServer(options = {}) {
  const config = resolveConfig(options.env ?? process.env);
  const host = options.host ?? '127.0.0.1';

  let llm = options.llm;
  let llmKind = options.llmKind;
  if (!llm) {
    if (config.fake) {
      llm = createFakeLLM();
      llmKind = 'fake';
    } else {
      llm = createLLM({ apiKey: config.apiKey, baseUrl: config.baseUrl, model: config.model });
      llmKind = 'real';
    }
  } else if (!llmKind) {
    llmKind = 'fake';
  }

  const server = createServer({
    llm,
    llmKind,
    model: options.model ?? config.model,
    store: options.store ?? createSessionStore(),
    state: options.state,
    root: options.root ?? ROOT,
  });

  const port = options.port ?? config.port;
  await new Promise((resolveListen, rejectListen) => {
    const onError = error => rejectListen(error);
    server.once('error', onError);
    server.listen(port, host, () => {
      server.off('error', onError);
      resolveListen();
    });
  });

  const address = server.address();
  const actualPort = typeof address === 'object' && address ? address.port : port;

  return {
    server,
    port: actualPort,
    close: () => new Promise((resolveClose, rejectClose) => {
      if (!server.listening) {
        resolveClose();
        return;
      }
      server.close(error => (error ? rejectClose(error) : resolveClose()));
    }),
  };
}

// 只有直接 `node server/index.mjs` 时才监听；被测试 import 时保持安静。
const isMainModule = (() => {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return import.meta.url === pathToFileURL(entry).href;
  } catch {
    return false;
  }
})();

if (isMainModule) {
  startServer()
    .then(({ port }) => {
      console.log(`行星发动机 SE-01 服务已启动: http://127.0.0.1:${port}/`);
      // 没配 key 也能跑（规则桩），但必须说清：否则演示时容易被误当成真模型。
      if (!process.env.LLM_API_KEY && process.env.LLM_FAKE !== '1') {
        console.warn('提示: 未配置 LLM_API_KEY，使用规则桩（关键词匹配）代替模型；面板会标「规则桩」。');
      }
    })
    .catch(error => {
      console.error(`启动失败: ${error.message}`);
      process.exitCode = 1;
    });
}