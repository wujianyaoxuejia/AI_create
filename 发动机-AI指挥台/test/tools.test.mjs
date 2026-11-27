// 服务端逻辑状态机的契约测试。
// 这一层是唯一允许"决定状态怎么变"的地方：前端只负责渲染，
// 模型只负责提议命令，所有业务规则（锁、自动装回、夹取文案）都在这里。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createState, snapshot, applyCommand, applySync } from '../server/tools.mjs';
import { PART_IDS } from '../js/commands.js';
import { VIEW_PRESETS } from '../js/data.js';

const run = (s, n, a, o) => applyCommand(s, n, a, o);
const names = r => r.commands.map(c => c.name);

test('createState 初始快照符合约定', () => {
  const s = createState();
  assert.ok(s.exploded instanceof Set);
  assert.deepEqual(snapshot(s), {
    power: 0,
    ignited: false,
    ignitedType: null,
    exploded: [],
    theme: 'dark',
    view: 'overview',
    focus: null,
  });
});

// —— set_power：夹取发生在契约层，状态机只负责翻译文案 ——

test('set_power 越界夹到 [0,1] 并标 adjusted', () => {
  const r = run(createState(), 'set_power', { level: 1.5 });
  assert.equal(r.ok, true);
  assert.equal(r.state.power, 1);
  assert.match(r.adjusted, /100%/);
});

test('set_power 下越界夹到 0 并说明', () => {
  const r = run(createState(), 'set_power', { level: -0.3 });
  assert.equal(r.ok, true);
  assert.equal(r.state.power, 0);
  assert.match(r.adjusted, /0%/);
});

test('set_power 合法值不产生 adjusted', () => {
  const r = run(createState(), 'set_power', { level: 0.8 });
  assert.equal(r.ok, true);
  assert.equal(r.state.power, 0.8);
  assert.equal(r.adjusted, undefined);
});

test('set_power 类型错被拒绝且状态不变', () => {
  const s = createState();
  s.power = 0.4;
  const r = run(s, 'set_power', { level: '0.8' });
  assert.equal(r.ok, false);
  assert.match(r.error, /set_power\.level/);
  assert.equal(s.power, 0.4);
  assert.deepEqual(r.commands, undefined);
});

// —— ignite：危险命令 + 自动装回 + 低推力补偿 ——

test('ignite 是危险命令：未确认时只返回 danger，不改状态', () => {
  const r = run(createState(), 'ignite', {});
  assert.equal(r.ok, true);
  assert.equal(r.danger, true);
  assert.equal(r.state.ignited, false);
  assert.deepEqual(r.commands, []);
  assert.equal(r.pending.name, 'ignite');
  assert.equal(r.pending.args.type, 'ignition');
});

test('确认后 ignite 生效，推力过低时抬到 0.15 并说明原因', () => {
  const r = run(createState(), 'ignite', {}, { confirmed: true });
  assert.equal(r.ok, true);
  assert.equal(r.state.ignited, true);
  assert.equal(r.state.power, 0.15);
  assert.equal(r.state.ignitedType, 'ignition');
  assert.match(r.adjusted, /推力过低/);
  assert.deepEqual(r.commands, [{ name: 'ignite', args: { type: 'ignition' } }]);
});

test('ignite type=launch 记录 ignitedType', () => {
  const r = run(createState(), 'ignite', { type: 'launch' }, { confirmed: true });
  assert.equal(r.ok, true);
  assert.equal(r.state.ignitedType, 'launch');
  assert.deepEqual(r.commands[0].args, { type: 'launch' });
});

test('确认后 ignite 不覆盖已经足够的推力', () => {
  const s = createState();
  run(s, 'set_power', { level: 0.8 });
  const r = run(s, 'ignite', {}, { confirmed: true });
  assert.equal(r.state.power, 0.8);
  assert.equal(r.adjusted, undefined);
});

test('已点火时 ignite 先中止再重开', () => {
  const s = createState();
  run(s, 'ignite', {}, { confirmed: true });
  const r = run(s, 'ignite', { type: 'launch' }, { confirmed: true });
  assert.deepEqual(names(r), ['abort', 'ignite']);
  assert.equal(r.state.ignited, true);
  assert.equal(r.state.ignitedType, 'launch');
});

test('已点火时 ignite 未确认也不改状态', () => {
  const s = createState();
  run(s, 'ignite', {}, { confirmed: true });
  const before = snapshot(s);
  const r = run(s, 'ignite', {});
  assert.equal(r.danger, true);
  assert.deepEqual(r.commands, []);
  assert.deepEqual(snapshot(s), before);
});

test('点火会锁定结构：已拆件时自动装回并说明', () => {
  const s = createState();
  run(s, 'explode_part', { id: 'shell', on: true });
  const r = run(s, 'ignite', {}, { confirmed: true });
  assert.equal(r.commands[0].name, 'explode_all');
  assert.deepEqual(r.commands[0].args, { on: false });
  assert.equal(r.state.exploded.size, 0);
  assert.match(r.adjusted, /装回/);
});

test('点火自动装回 N 个部件且计数正确', () => {
  const s = createState();
  run(s, 'explode_part', { id: 'shell', on: true });
  run(s, 'explode_part', { id: 'nozzles', on: true });
  const r = run(s, 'ignite', {}, { confirmed: true });
  assert.match(r.adjusted, /2 个部件/);
  assert.deepEqual(names(r), ['explode_all', 'ignite']);
  assert.equal(r.state.exploded.size, 0);
});

// —— abort ——

test('未点火时 abort 报错而非静默成功', () => {
  const r = run(createState(), 'abort', {});
  assert.equal(r.ok, false);
  assert.match(r.error, /未在运行/);
});

test('abort 复位点火标记与推力', () => {
  const s = createState();
  run(s, 'ignite', {}, { confirmed: true });
  const r = run(s, 'abort', {});
  assert.equal(r.ok, true);
  assert.equal(r.state.ignited, false);
  assert.equal(r.state.ignitedType, null);
  assert.equal(r.state.power, 0);
  assert.deepEqual(r.commands, [{ name: 'abort', args: {} }]);
});

// —— 锁：运行中禁止结构操作 ——

test('运行中禁止拆解，提示先中止', () => {
  const s = createState();
  run(s, 'ignite', {}, { confirmed: true });
  const r = run(s, 'explode_part', { id: 'shell', on: true });
  assert.equal(r.ok, false);
  assert.match(r.error, /结构已锁定/);
  assert.equal(s.exploded.size, 0);
});

test('运行中 explode_all / focus_part 同样被锁', () => {
  const s = createState();
  run(s, 'ignite', {}, { confirmed: true });

  const all = run(s, 'explode_all', { on: false });
  assert.equal(all.ok, false);
  assert.match(all.error, /结构已锁定/);

  const focus = run(s, 'focus_part', { id: 'shell' });
  assert.equal(focus.ok, false);
  assert.match(focus.error, /结构已锁定/);

  assert.equal(s.exploded.size, 0);
  assert.equal(s.focus, null);
});

// —— 拆解与内部件检视通道 ——

test('拆内部件先自动打开外层通道，产出两条有序指令', () => {
  const r = run(createState(), 'explode_part', { id: 'reactor-core', on: true });
  assert.deepEqual(r.commands.map(c => c.args.id), ['shell', 'reactor-core']);
  assert.deepEqual(r.state.exploded, new Set(['shell', 'reactor-core']));
});

test('内部件外层已打开时只发一条指令', () => {
  const s = createState();
  run(s, 'explode_part', { id: 'shell', on: true });
  const r = run(s, 'explode_part', { id: 'reactor-core', on: true });
  assert.deepEqual(r.commands.map(c => c.args.id), ['reactor-core']);
});

test('explode_part on:false 从集合移除并下发装回指令', () => {
  const s = createState();
  run(s, 'explode_part', { id: 'shell', on: true });
  const r = run(s, 'explode_part', { id: 'shell', on: false });
  assert.equal(s.exploded.size, 0);
  assert.deepEqual(r.commands, [{ name: 'explode_part', args: { id: 'shell', on: false } }]);
});

test('explode_all on:true 展开全部 27 件', () => {
  const r = run(createState(), 'explode_all', { on: true });
  assert.equal(r.ok, true);
  assert.equal(r.state.exploded.size, 27);
  assert.equal(r.state.exploded.size, PART_IDS.length);
  assert.deepEqual(r.commands, [{ name: 'explode_all', args: { on: true } }]);
});

test('explode_all on:false 清空结构', () => {
  const s = createState();
  run(s, 'explode_all', { on: true });
  const r = run(s, 'explode_all', { on: false });
  assert.equal(r.state.exploded.size, 0);
  assert.deepEqual(r.commands, [{ name: 'explode_all', args: { on: false } }]);
});

test('focus_part 在内部件上镜像 reveal 副作用', () => {
  const r = run(createState(), 'focus_part', { id: 'injector' });
  assert.deepEqual(names(r), ['explode_part', 'focus_part']);
  assert.equal(r.commands[0].args.id, 'nozzles');
  assert.equal(r.state.focus, 'injector');
});

test('focus_part 只设 focus，不拆被聚焦的部件', () => {
  const s = createState();
  const r = run(s, 'focus_part', { id: 'shell' });
  assert.deepEqual(names(r), ['focus_part']);
  assert.equal(s.focus, 'shell');
  assert.equal(s.exploded.size, 0);
});

// —— 纯字段命令 ——

test('set_view / set_theme 直接改字段并下发', () => {
  const s = createState();
  const v = run(s, 'set_view', { preset: 'hero' });
  assert.equal(s.view, 'hero');
  assert.deepEqual(v.commands, [{ name: 'set_view', args: { preset: 'hero' } }]);

  const t = run(s, 'set_theme', { theme: 'light' });
  assert.equal(s.theme, 'light');
  assert.deepEqual(t.commands, [{ name: 'set_theme', args: { theme: 'light' } }]);
});

test('query_status 不改状态、不发指令', () => {
  const s = createState();
  s.power = 0.4;
  const before = snapshot(s);
  const r = run(s, 'query_status', {});
  assert.equal(r.ok, true);
  assert.deepEqual(r.commands, []);
  assert.deepEqual(snapshot(s), before);
  assert.equal(r.adjusted, undefined);
});

// —— 拒绝路径 ——

test('幻觉 id 被拒绝且状态不变', () => {
  const s = createState();
  const r = run(s, 'explode_part', { id: 'booster-array', on: true });
  assert.equal(r.ok, false);
  assert.match(r.error, /booster-array/);
  assert.equal(s.exploded.size, 0);
});

test('未知命令被拒绝且状态不变', () => {
  const s = createState();
  const before = snapshot(s);
  const r = run(s, 'launch_missile', {});
  assert.equal(r.ok, false);
  assert.match(r.error, /未知命令/);
  assert.deepEqual(snapshot(s), before);
});

test('错误结果携带同一个 state 引用', () => {
  const s = createState();
  const r = run(s, 'abort', {});
  assert.equal(r.ok, false);
  assert.equal(r.state, s);
  assert.deepEqual(Object.keys(r).sort(), ['error', 'ok', 'state']);
});

// —— 连续操作：真实使用路径 ——

test('连续操作：拆两件 → 点火被装回 → 运行中被锁 → abort 后恢复', () => {
  const s = createState();
  run(s, 'explode_part', { id: 'shell', on: true });
  run(s, 'explode_part', { id: 'nozzles', on: true });
  assert.equal(s.exploded.size, 2);

  const ign = run(s, 'ignite', {}, { confirmed: true });
  assert.equal(ign.state.exploded.size, 0);
  assert.equal(ign.state.ignited, true);

  const locked = run(s, 'explode_part', { id: 'shell', on: true });
  assert.equal(locked.ok, false);

  const ab = run(s, 'abort', {});
  assert.equal(ab.ok, true);
  assert.equal(s.ignited, false);
  assert.equal(s.power, 0);

  const again = run(s, 'explode_part', { id: 'shell', on: true });
  assert.equal(again.ok, true);
  assert.equal(s.exploded.size, 1);
});

// —— applySync：客户端是渲染状态的唯一写者 ——

test('applySync 全量覆盖（客户端是渲染状态写者）', () => {
  const s = createState();
  const next = applySync(s, {
    power: 0.6,
    ignited: false,
    exploded: ['shell', 'nozzles'],
    theme: 'light',
    view: 'overview',
    focus: 'shell',
  });
  assert.equal(next, s);
  assert.equal(next.power, 0.6);
  assert.equal(next.theme, 'light');
  assert.deepEqual(snapshot(next).exploded.sort(), ['nozzles', 'shell']);
});

test('applySync 缺省 ignitedType 按 ignited 推导', () => {
  const a = applySync(createState(), {
    power: 0.3,
    ignited: true,
    exploded: [],
    theme: 'dark',
    view: 'overview',
    focus: null,
  });
  assert.equal(a.ignitedType, 'ignition');

  const b = applySync(createState(), {
    power: 0.3,
    ignited: false,
    exploded: [],
    theme: 'dark',
    view: 'overview',
    focus: null,
  });
  assert.equal(b.ignitedType, null);
});

test('applySync 脏数据被拒绝且状态不被污染', () => {
  const s = createState();
  s.power = 0.4;
  const before = snapshot(s);
  const base = {
    power: 0.6,
    ignited: false,
    ignitedType: null,
    exploded: ['shell'],
    theme: 'dark',
    view: 'overview',
    focus: null,
  };

  assert.throws(() => applySync(s, null), /快照必须是对象/);
  assert.throws(() => applySync(s, []), /快照必须是对象/);
  assert.throws(() => applySync(s, { ...base, power: 1.5 }), /power/);
  assert.throws(() => applySync(s, { ...base, power: '0.6' }), /power/);
  assert.throws(() => applySync(s, { ...base, ignited: 'yes' }), /ignited/);
  assert.throws(() => applySync(s, { ...base, exploded: 'shell' }), /exploded/);
  assert.throws(() => applySync(s, { ...base, exploded: ['booster-array'] }), /exploded/);
  assert.throws(() => applySync(s, { ...base, theme: 'blue' }), /theme/);
  assert.throws(() => applySync(s, { ...base, view: 'side' }), /view/);
  assert.throws(() => applySync(s, { ...base, focus: 'nope' }), /focus/);
  assert.throws(() => applySync(s, { ...base, ignitedType: 'warp' }), /ignitedType/);

  assert.deepEqual(snapshot(s), before);
});

// —— snapshot ——

test('snapshot 形状稳定', () => {
  assert.deepEqual(Object.keys(snapshot(createState())).sort(), [
    'exploded',
    'focus',
    'ignited',
    'ignitedType',
    'power',
    'theme',
    'view',
  ]);
});

test('snapshot 返回深拷贝，改返回值不影响内部状态', () => {
  const s = createState();
  run(s, 'explode_part', { id: 'shell', on: true });
  const snap = snapshot(s);
  assert.notEqual(snap.exploded, s.exploded);
  snap.exploded.push('nozzles');
  snap.power = 9;
  snap.focus = 'nozzles';
  assert.equal(s.exploded.size, 1);
  assert.equal(s.power, 0);
  assert.equal(s.focus, null);
});

test('命令线格式只含 name 与 args', () => {
  const r = run(createState(), 'set_power', { level: 0.5 });
  assert.deepEqual(Object.keys(r.commands[0]).sort(), ['args', 'name']);
  assert.equal(r.commands[0].name, 'set_power');
});

test('applySync 覆盖后 exploded 与调用方数组隔离', () => {
  const ids = ['shell', 'nozzles'];
  const s = applySync(createState(), {
    power: 0.2,
    ignited: false,
    exploded: ids,
    theme: 'dark',
    view: 'overview',
    focus: null,
  });
  ids.push('foundation');
  assert.deepEqual(snapshot(s).exploded.sort(), ['nozzles', 'shell']);
});

test('set_view 的每个合法预设都能写入', () => {
  for (const preset of Object.keys(VIEW_PRESETS)) {
    const s = createState();
    const r = run(s, 'set_view', { preset });
    assert.equal(r.ok, true);
    assert.equal(s.view, preset);
  }
});