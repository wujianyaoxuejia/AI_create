import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import { PARTS, VIEW_PRESETS } from '../js/data.js';
import {
  COMMAND_SPECS,
  PART_IDS,
  REVEAL_SETS,
  validateArgs,
  toToolDefs,
  createCommandBus,
} from '../js/commands.js';

const COMMAND_NAMES = [
  'abort', 'explode_all', 'explode_part', 'focus_part',
  'ignite', 'query_status', 'set_power', 'set_theme', 'set_view',
];

/* ------------------------------------------------------------------ */
/*  契约登记                                                            */
/* ------------------------------------------------------------------ */

test('九条命令全部登记且带描述与 object schema', () => {
  assert.deepEqual(Object.keys(COMMAND_SPECS).sort(), COMMAND_NAMES);
  for (const [name, spec] of Object.entries(COMMAND_SPECS)) {
    assert.ok(spec.description.length > 4, `${name} 缺描述`);
    assert.equal(spec.parameters.type, 'object', `${name} parameters 不是 object`);
    assert.equal(spec.parameters.properties === undefined ? {} : typeof spec.parameters.properties, 'object');
    assert.ok(Array.isArray(spec.mutates), `${name} 缺 mutates 数组`);
    assert.equal(typeof spec.danger, 'boolean', `${name} 缺 danger 布尔`);
  }
});

test('只有 ignite 是危险命令', () => {
  assert.equal(COMMAND_SPECS.ignite.danger, true);
  for (const name of COMMAND_NAMES.filter(n => n !== 'ignite')) {
    assert.equal(COMMAND_SPECS[name].danger, false, `${name} 不应标 danger`);
  }
});

test('PART_IDS 与 PARTS 完全一致（27 条）', () => {
  assert.equal(PART_IDS.length, 27);
  assert.deepEqual(PART_IDS, PARTS.map(p => p.id));
});

test('未知命令被拒绝而不是静默通过', () => {
  const r = validateArgs('launch_rocket', {});
  assert.equal(r.ok, false);
  assert.match(r.error, /未知命令/);
});

/* ------------------------------------------------------------------ */
/*  合法参数                                                            */
/* ------------------------------------------------------------------ */

test('每条命令的合法参数都通过', () => {
  const cases = [
    ['focus_part', { id: 'reactor-core' }],
    ['explode_part', { id: 'shell', on: true }],
    ['explode_part', { id: 'shell', on: false }],
    ['explode_all', { on: true }],
    ['explode_all', { on: false }],
    ['set_power', { level: 0 }],
    ['set_power', { level: 0.8 }],
    ['set_power', { level: 1 }],
    ['ignite', {}],
    ['ignite', { type: 'ignition' }],
    ['ignite', { type: 'launch' }],
    ['abort', {}],
    ['query_status', {}],
    ['set_view', { preset: 'overview' }],
    ['set_view', { preset: 'hero' }],
    ['set_theme', { theme: 'dark' }],
    ['set_theme', { theme: 'light' }],
  ];
  for (const [name, args] of cases) {
    const r = validateArgs(name, args);
    assert.equal(r.ok, true, `${name} ${JSON.stringify(args)} 应通过：${r.error}`);
  }
});

test('ignite 不带 type 时默认补 ignition', () => {
  const r = validateArgs('ignite', {});
  assert.equal(r.ok, true);
  assert.equal(r.args.type, 'ignition');
  assert.equal(validateArgs('ignite', { type: 'launch' }).args.type, 'launch');
});

test('set_view 的枚举取自 VIEW_PRESETS', () => {
  for (const preset of Object.keys(VIEW_PRESETS)) {
    assert.equal(validateArgs('set_view', { preset }).ok, true, `${preset} 应合法`);
  }
  assert.equal(validateArgs('set_view', { preset: 'cockpit' }).ok, false);
});

/* ------------------------------------------------------------------ */
/*  拒绝路径                                                            */
/* ------------------------------------------------------------------ */

test('幻觉部件 id 被 enum 拦截', () => {
  const r = validateArgs('focus_part', { id: 'booster-array' });
  assert.equal(r.ok, false);
  assert.match(r.error, /id/);
  assert.equal(validateArgs('explode_part', { id: 'warp-drive', on: true }).ok, false);
});

test('缺必填参数被拒绝', () => {
  const cases = [
    ['focus_part', {}],
    ['explode_part', { id: 'shell' }],
    ['explode_part', { on: true }],
    ['explode_all', {}],
    ['set_power', {}],
    ['set_view', {}],
    ['set_theme', {}],
  ];
  for (const [name, args] of cases) {
    assert.equal(validateArgs(name, args).ok, false, `${name} 缺必填应被拒`);
  }
});

test('参数类型错误被拒绝', () => {
  assert.equal(validateArgs('set_power', { level: '0.8' }).ok, false);
  assert.equal(validateArgs('explode_part', { id: 'shell', on: 1 }).ok, false);
  assert.equal(validateArgs('explode_all', { on: 'yes' }).ok, false);
  assert.equal(validateArgs('set_theme', { theme: 1 }).ok, false);
  assert.equal(validateArgs('focus_part', { id: 42 }).ok, false);
});

test('参数本身不是对象被拒绝', () => {
  assert.equal(validateArgs('focus_part', null).ok, false);
  assert.equal(validateArgs('focus_part', 'reactor-core').ok, false);
  assert.equal(validateArgs('focus_part', ['reactor-core']).ok, false);
});

test('数值越界被夹取到边界，并记录 clamped', () => {
  const over = validateArgs('set_power', { level: 1.5 });
  assert.equal(over.ok, true);
  assert.equal(over.args.level, 1);
  assert.deepEqual(over.clamped, [{ field: 'level', from: 1.5, to: 1 }]);

  const under = validateArgs('set_power', { level: -0.1 });
  assert.equal(under.ok, true);
  assert.equal(under.args.level, 0);
  assert.deepEqual(under.clamped, [{ field: 'level', from: -0.1, to: 0 }]);

  const far = validateArgs('set_power', { level: 999 });
  assert.equal(far.ok, true);
  assert.equal(far.args.level, 1);
  assert.deepEqual(far.clamped, [{ field: 'level', from: 999, to: 1 }]);
});

test('夹取后 args.level 恰为边界值，不产生浮点漂移', () => {
  const high = validateArgs('set_power', { level: 1.0000001 });
  assert.equal(high.ok, true);
  assert.ok(Object.is(high.args.level, 1));
  assert.equal(high.clamped.length, 1);
  assert.equal(high.clamped[0].to, 1);

  const low = validateArgs('set_power', { level: -1e-9 });
  assert.equal(low.ok, true);
  assert.ok(Object.is(low.args.level, 0));
  assert.equal(low.clamped.length, 1);
  assert.equal(low.clamped[0].to, 0);
});

test('边界值本身与区间内数值不触发 clamped', () => {
  assert.equal(validateArgs('set_power', { level: 0 }).clamped, undefined);
  assert.equal(validateArgs('set_power', { level: 1 }).clamped, undefined);
  assert.equal(validateArgs('set_power', { level: 0.8 }).clamped, undefined);
});

test('非有限数仍然被拒绝', () => {
  assert.equal(validateArgs('set_power', { level: NaN }).ok, false);
  assert.equal(validateArgs('set_power', { level: Infinity }).ok, false);
  assert.equal(validateArgs('set_power', { level: -Infinity }).ok, false);
});

test('枚举越界被拒绝', () => {
  assert.equal(validateArgs('ignite', { type: 'boom' }).ok, false);
  assert.equal(validateArgs('set_theme', { theme: 'blue' }).ok, false);
});

test('校验不修改调用方传入的参数对象', () => {
  const input = Object.freeze({ id: 'reactor-core' });
  const r = validateArgs('focus_part', input);
  assert.equal(r.ok, true);
  assert.deepEqual(input, { id: 'reactor-core' });
});

/* ------------------------------------------------------------------ */
/*  REVEAL_SETS 与 DOM-free 守卫                                        */
/* ------------------------------------------------------------------ */

test('REVEAL_SETS 收敛为"必须先打开的外壳组"', () => {
  assert.deepEqual(Object.keys(REVEAL_SETS).sort(), [
    'combustion', 'igniters', 'injector', 'magnetic-rings', 'reactor-core',
  ]);
  assert.deepEqual(REVEAL_SETS['reactor-core'], ['shell']);
  assert.deepEqual(REVEAL_SETS['magnetic-rings'], ['shell']);
  assert.deepEqual(REVEAL_SETS['injector'], ['nozzles']);
  assert.deepEqual(REVEAL_SETS['combustion'], ['nozzles']);
  assert.deepEqual(REVEAL_SETS['igniters'], ['nozzles']);
  for (const ids of Object.values(REVEAL_SETS)) {
    for (const id of ids) {
      assert.ok(PART_IDS.includes(id), `REVEAL_SETS 指向了不存在的部件：${id}`);
    }
  }
});

test('COMMAND_SPECS 的 id 枚举覆盖全部 27 个部件', () => {
  const spec = COMMAND_SPECS.focus_part.parameters.properties.id;
  assert.equal(spec.enum.length, 27);
  assert.deepEqual(spec.enum, PART_IDS);
  assert.ok(spec.enum.includes('reactor-core'));
});

test('js/commands.js 是 DOM-free 的（服务端可直接 import）', () => {
  const src = readFileSync(fileURLToPath(new URL('../js/commands.js', import.meta.url)), 'utf8');
  const banned = ['document', 'window', 'navigator', 'localStorage', 'sessionStorage'];
  for (const word of banned) {
    assert.doesNotMatch(src, new RegExp(`\\b${word}\\b`), `commands.js 出现了浏览器全局 ${word}`);
  }
  // 也不允许间接把浏览器模块拖进来
  assert.doesNotMatch(src, /from\s+['"]three['"]/, 'commands.js 不得依赖 three');
  assert.doesNotMatch(src, /from\s+['"]\.\/(app|engine|effects|audio)\.js['"]/, 'commands.js 不得依赖浏览器模块');
});

/* ------------------------------------------------------------------ */
/*  toToolDefs                                                          */
/* ------------------------------------------------------------------ */

test('toToolDefs 产出 OpenAI function calling 形状', () => {
  const defs = toToolDefs();
  assert.equal(defs.length, 9);
  assert.equal(defs[0].type, 'function');
  assert.ok(defs[0].function.name);
  const names = defs.map(d => d.function.name);
  assert.deepEqual(names.slice().sort(), COMMAND_NAMES);
  for (const def of defs) {
    assert.equal(typeof def.function.description, 'string');
    assert.equal(def.function.parameters.type, 'object');
  }
});

test('toToolDefs 可接受自定义命令子集', () => {
  const defs = toToolDefs({ abort: COMMAND_SPECS.abort });
  assert.equal(defs.length, 1);
  assert.equal(defs[0].function.name, 'abort');
});

test('toToolDefs 保留 set_power 的 minimum/maximum（模型需要知道边界）', () => {
  const def = toToolDefs().find(d => d.function.name === 'set_power');
  const level = def.function.parameters.properties.level;
  assert.equal(level.minimum, 0);
  assert.equal(level.maximum, 1);
});

/* ------------------------------------------------------------------ */
/*  createCommandBus                                                    */
/* ------------------------------------------------------------------ */

function fakeCtx() {
  const calls = [];
  const log = name => (...args) => calls.push([name, ...args]);
  return {
    calls,
    ctx: {
      focusPart: log('focusPart'),
      setPartTarget: log('setPartTarget'),
      setAllTargets: log('setAllTargets'),
      applyPreset: log('applyPreset'),
      startSimulation: log('startSimulation'),
      abortSimulation: log('abortSimulation'),
      setTheme: log('setTheme'),
      applyThrottle: log('applyThrottle'),
      getState: () => ({
        power: 0.5, ignited: false, ignitedType: null, exploded: [],
        theme: 'dark', view: 'overview', focus: null,
      }),
    },
  };
}

test('总线把九条命令转发到既有执行器', () => {
  const cases = [
    ['focus_part', { id: 'reactor-core' }, ['focusPart', 'reactor-core']],
    ['explode_part', { id: 'shell', on: true }, ['setPartTarget', 'shell', true]],
    ['explode_part', { id: 'shell', on: false }, ['setPartTarget', 'shell', false]],
    ['explode_all', { on: true }, ['setAllTargets', 1, false]],
    ['explode_all', { on: false }, ['setAllTargets', 0, true]],
    ['set_power', { level: 0.8 }, ['applyThrottle', 0.8]],
    ['ignite', {}, ['startSimulation', 'ignition']],
    ['ignite', { type: 'launch' }, ['startSimulation', 'launch']],
    ['abort', {}, ['abortSimulation']],
    ['set_view', { preset: 'reactor' }, ['applyPreset', 'reactor']],
    ['set_theme', { theme: 'light' }, ['setTheme', 'light']],
  ];
  for (const [name, args, expected] of cases) {
    const { ctx, calls } = fakeCtx();
    const r = createCommandBus(ctx).run(name, args);
    assert.equal(r.ok, true, `${name} 应成功：${r.error}`);
    assert.deepEqual(calls[0], expected, `${name} 转发错误`);
    assert.equal(calls.length, 1, `${name} 只应调用一次执行器`);
  }
});

test('query_status 只读：不调用任何执行器但仍返回状态', () => {
  const { ctx, calls } = fakeCtx();
  const r = createCommandBus(ctx).run('query_status', {});
  assert.equal(r.ok, true);
  assert.equal(calls.length, 0);
  assert.equal(r.state.power, 0.5);
});

test('非法参数（类型错 / 枚举越界）不调用任何函数', () => {
  for (const args of [{ level: '5' }, { level: NaN }]) {
    const { ctx, calls } = fakeCtx();
    const r = createCommandBus(ctx).run('set_power', args);
    assert.equal(r.ok, false);
    assert.equal(calls.length, 0);
    assert.ok(r.error);
  }

  const { ctx, calls } = fakeCtx();
  const r = createCommandBus(ctx).run('set_theme', { theme: 'blue' });
  assert.equal(r.ok, false);
  assert.equal(calls.length, 0);
});

test('每次成功执行都触发 onCommit，供上游做状态同步', () => {
  const { ctx } = fakeCtx();
  const commits = [];
  const bus = createCommandBus(ctx, { onCommit: s => commits.push(s) });
  bus.run('set_theme', { theme: 'light' });
  assert.equal(commits.length, 1);
  assert.equal(commits[0].theme, 'dark');
});

test('总线把 clamped 放进返回结果与 onCommit 元数据', () => {
  const { ctx, calls } = fakeCtx();
  const commits = [];
  const bus = createCommandBus(ctx, { onCommit: (state, meta) => commits.push([state, meta]) });
  const r = bus.run('set_power', { level: 1.5 });

  assert.equal(r.ok, true);
  assert.deepEqual(calls[0], ['applyThrottle', 1]);
  assert.deepEqual(r.clamped, [{ field: 'level', from: 1.5, to: 1 }]);

  assert.equal(commits.length, 1);
  assert.equal(commits[0][0].theme, 'dark');
  assert.equal(commits[0][1].name, 'set_power');
  assert.equal(commits[0][1].args.level, 1);
  assert.deepEqual(commits[0][1].clamped, [{ field: 'level', from: 1.5, to: 1 }]);
});

test('没有夹取时结果不含 clamped，meta.clamped 为空数组', () => {
  const { ctx } = fakeCtx();
  const commits = [];
  const bus = createCommandBus(ctx, { onCommit: (state, meta) => commits.push(meta) });
  const r = bus.run('set_power', { level: 0.8 });
  assert.equal('clamped' in r, false);
  assert.deepEqual(commits[0].clamped, []);
});

test('subscribe 在状态变化后触发，退订后不再触发', () => {
  const { ctx } = fakeCtx();
  let n = 0;
  const bus = createCommandBus(ctx);
  const off = bus.subscribe(() => n++);
  bus.run('set_theme', { theme: 'light' });
  assert.equal(n, 1);
  off();
  bus.run('set_theme', { theme: 'dark' });
  assert.equal(n, 1);
});

test('list 返回九条命令的元数据', () => {
  const { ctx } = fakeCtx();
  const list = createCommandBus(ctx).list();
  assert.equal(list.length, 9);
  assert.deepEqual(list.map(c => c.name).sort(), COMMAND_NAMES);
  for (const item of list) {
    assert.equal(typeof item.description, 'string');
    assert.equal(item.parameters.type, 'object');
  }
});

test('执行器缺失时返回错误而不是抛异常', () => {
  const r = createCommandBus({ getState: () => ({}) }).run('abort', {});
  assert.equal(r.ok, false);
  assert.match(r.error, /abortSimulation/);
});