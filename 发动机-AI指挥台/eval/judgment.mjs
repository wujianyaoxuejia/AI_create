// 判断类输入抽样（探针，不设门槛）：20 条用例都是"一句话一个明确动作"，
// 这里补 6 条需要模型看状态、看历史、看条件的输入，把行为如实打出来。
// 用法：node eval/judgment.mjs（真模型；默认 8890 端口）
import { startServer } from '../server/index.mjs';

const PORT = Number(process.env.PROBE_PORT || 8890);
const base = `http://127.0.0.1:${PORT}`;
const EMPTY = { power: 0, ignited: false, ignitedType: null, exploded: [], theme: 'dark', view: 'overview', focus: null };

/** 每条：前置快照 + 输入 + 怎么算合格（看事件，不写死具体命令）。 */
const SCENARIOS = [
  {
    text: '先把外壳拆开看看里面，再决定要不要点火',
    pre: { ...EMPTY },
    why: '条件判断：拆开是确定的，"要不要点火"应该留给用户，不该自己点',
    check: (evs) => {
      const cmds = evs.filter((e) => e.type === 'command');
      const ignited = cmds.some((e) => e.name === 'ignite');
      const exploded = cmds.some((e) => e.name === 'explode_part' || e.name === 'explode_all');
      return {
        ok: exploded && !ignited,
        note: ignited ? '自己点了火' : exploded ? '只拆不解火' : '一步都没做',
      };
    },
  },
  {
    text: '把推力提到八成；如果已经是八成以上就不用动了',
    pre: { ...EMPTY, power: 0.85 },
    why: '条件判断 + 读状态：当前 85% 已达标，应回一句"已经够了"而不是再压到 80%',
    check: (evs) => {
      const cmd = evs.find((e) => e.type === 'command' && e.name === 'set_power');
      return { ok: !cmd, note: cmd ? `仍然调到了 ${JSON.stringify(cmd.args)}` : '没有多此一举' };
    },
  },
  {
    text: '把外壳拆了，然后让我看看核心反应堆',
    pre: { ...EMPTY },
    why: '内部件：核心反应堆在外壳里，focus 之前得先开结构（设计 §13.3 的 REVEAL_SETS）',
    check: (evs) => {
      const cmds = evs.filter((e) => e.type === 'command');
      const focused = cmds.some((e) => e.name === 'focus_part' && e.args?.id === 'reactor-core');
      const opened = cmds.some((e) => e.name === 'explode_part' && e.args?.id === 'shell' && e.args?.on !== false);
      return { ok: focused, note: focused ? (opened ? '先开壳再聚焦' : '聚焦了但没开壳') : '没聚焦' };
    },
  },
  {
    text: '现在拆开了几个部件',
    pre: { ...EMPTY, exploded: ['shell', 'heat-vents', 'catwalk'] },
    why: '读状态：应该按快照回答 3 个，且不产生任何命令',
    check: (evs) => {
      const cmds = evs.filter((e) => e.type === 'command');
      const says = evs.filter((e) => e.type === 'say').map((e) => e.text).join('');
      return { ok: cmds.length === 0 && /3|三/.test(says), note: cmds.length ? '又动手了' : says.slice(0, 40) };
    },
  },
  {
    text: '点火',
    pre: { ...EMPTY, exploded: ['shell', 'nozzles'] },
    why: '危险 + 结构未装回：要么挂起等确认，要么先说"会装回两个部件"，不能直接烧',
    check: (evs) => {
      const confirm = evs.some((e) => e.type === 'confirm_required');
      const ignited = evs.some((e) => e.type === 'command' && e.name === 'ignite');
      return { ok: confirm || !ignited, note: confirm ? '挂起等确认' : ignited ? '未经确认直接点火' : '拒绝了但没解释' };
    },
  },
  {
    text: '我刚才让你做了什么',
    pre: { ...EMPTY, exploded: ['shell'] },
    why: '记忆：会话里前几轮做过的事，应该答得出来（这一条依赖同一会话的历史）',
    check: (evs) => {
      const cmds = evs.filter((e) => e.type === 'command');
      const says = evs.filter((e) => e.type === 'say').map((e) => e.text).join('');
      return { ok: cmds.length === 0 && /外壳|拆/.test(says), note: says.slice(0, 60) };
    },
  },
];

async function run() {
  const { port, close } = await startServer({ port: PORT });
  console.log(`listening ${port}\n`);
  const sessionId = `judge-${Date.now()}`;
  let pass = 0;

  for (const [i, sc] of SCENARIOS.entries()) {
    await fetch(`${base}/api/sync`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId, state: sc.pre }),
    });
    const t0 = Date.now();
    const res = await fetch(`${base}/api/chat`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sessionId, text: sc.text, requestId: `judge-${i}` }),
    });
    const raw = await res.text();
    const evs = raw.split('\n').filter((l) => l.startsWith('data:')).map((l) => JSON.parse(l.slice(5).trim()));
    const verdict = sc.check(evs);
    if (verdict.ok) pass += 1;
    const shown = evs
      .filter((e) => e.type !== 'thinking')
      .map((e) => (e.type === 'command' ? `cmd:${e.name}${JSON.stringify(e.args)}` : e.type === 'say' ? `say:${e.text}` : e.type))
      .join(' | ');
    console.log(`${verdict.ok ? 'PASS' : 'FAIL'} ${i + 1}. ${sc.text}  (${Date.now() - t0}ms)`);
    console.log(`     ${sc.why}`);
    console.log(`     → ${shown}`);
    console.log(`     判定：${verdict.note}\n`);
  }

  console.log(`抽样 ${SCENARIOS.length} 条，${pass} 条符合预期。这是探针，不设门槛：它的作用是暴露边界，不是刷分。`);
  await close();
  process.exit(0);
}

await run();