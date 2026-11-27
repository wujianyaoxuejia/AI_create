// 延迟探针：量「提交 → 首个 command 事件」（设计 §13.7 要求 P50 ≤ 2s）。
// 真模型（.env 里的 dashscope + qwen-plus），每条之间用 /api/sync 复位。
import { startServer } from './server/index.mjs';

const PORT = Number(process.env.PROBE_PORT || 8891);
const base = `http://127.0.0.1:${PORT}`;
const EMPTY = { power: 0, ignited: false, ignitedType: null, exploded: [], theme: 'dark', view: 'overview', focus: null };

const INPUTS = [
  '把外壳拆开',
  '把推力降到四成',
  '切白模',
  '切到喷口视角',
  '把散热阵列和基座都拆了',
  '现在什么状态',
  '整体分解',
  '把外壳装回去',
  '退回总览视角',
  '把推力提到九成',
  '先看看核心反应堆',
  '把外壳和基座分别拆开',
];

async function sync(sessionId) {
  await fetch(`${base}/api/sync`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId, state: EMPTY }),
  });
}

async function measure(text, i) {
  const sessionId = `lat-${i}-${Date.now()}`;
  await sync(sessionId);
  const t0 = Date.now();
  const res = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId, text, requestId: `lat-${i}` }),
  });
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let firstCommand = null;
  let firstEvent = null;
  let kinds = [];
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let idx;
    while ((idx = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, idx);
      buf = buf.slice(idx + 2);
      for (const line of chunk.split('\n')) {
        if (!line.startsWith('data:')) continue;
        const ev = JSON.parse(line.slice(5).trim());
        const at = Date.now() - t0;
        if (firstEvent == null) firstEvent = at;
        kinds.push(ev.type);
        if (!firstCommand && ev.type === 'command') firstCommand = at;
      }
    }
  }
  const total = Date.now() - t0;
  return { text, firstEvent, firstCommand, total, kinds: kinds.join(',') };
}

const { port, close } = await startServer({ port: PORT });
console.log(`listening ${port}`);
const rows = [];
for (let i = 0; i < INPUTS.length; i += 1) {
  try {
    const r = await measure(INPUTS[i], i);
    rows.push(r);
    console.log(
      `${String(i + 1).padStart(2)} | firstEvent ${String(r.firstEvent).padStart(5)}ms | firstCommand ${String(r.firstCommand ?? '-').padStart(5)}ms | total ${String(r.total).padStart(5)}ms | ${r.kinds} | ${r.text}`,
    );
  } catch (err) {
    console.log(`${i + 1} | ERROR ${err.message}`);
  }
}

const cmds = rows.map((r) => r.firstCommand).filter((v) => typeof v === 'number').sort((a, b) => a - b);
const pct = (p) => (cmds.length ? cmds[Math.min(cmds.length - 1, Math.round((p / 100) * (cmds.length - 1)))] : null);
const totals = rows.map((r) => r.total).sort((a, b) => a - b);
console.log(`\nfirstCommand n=${cmds.length} P50=${pct(50)}ms P90=${pct(90)}ms max=${cmds.length ? cmds[cmds.length - 1] : '-'}ms`);
console.log(`total P50=${totals[Math.round((totals.length - 1) / 2)]}ms max=${totals[totals.length - 1]}ms`);
await close();
process.exit(0);