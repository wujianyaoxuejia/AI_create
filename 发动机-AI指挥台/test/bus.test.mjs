/**
 * 前端命令总线契约测试。
 *
 * 只验证"总线怎么调 ctx、什么时候通知"，用假 ctx 代替真实 DOM 执行器，
 * 因此不需要浏览器。真实接线（app.js）由浏览器回归覆盖。
 *
 * 注意：假 ctx 必须"有状态"——每个执行器顺手改自己的快照，
 * 否则 onCommit 拿到的永远是初始快照，"提交的是新状态"这件事就测不出来。
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import { createCommandBus } from '../js/commands.js';

function fakeCtx() {
  const calls = [];
  const snap = {
    power: 0.5,
    ignited: false,
    ignitedType: null,
    exploded: [],
    theme: 'dark',
    view: 'overview',
    focus: null,
  };
  const log = n => (...a) => calls.push([n, ...a]);

  return { calls, snap, ctx: {
    focusPart: id => { log('focusPart')(id); snap.focus = id; },
    setPartTarget: (id, on) => {
      log('setPartTarget')(id, on);
      snap.exploded = on ? [...new Set([...snap.exploded, id])] : snap.exploded.filter(x => x !== id);
    },
    setAllTargets: (target, reverse) => {
      log('setAllTargets')(target, reverse);
      snap.exploded = target === 1 ? ['shell', 'nozzles'] : [];
    },
    applyPreset: name => { log('applyPreset')(name); snap.view = name; },
    startSimulation: type => { log('startSimulation')(type); snap.ignited = true; snap.ignitedType = type; },
    abortSimulation: () => { log('abortSimulation')(); snap.ignited = false; snap.ignitedType = null; },
    setTheme: theme => { log('setTheme')(theme); snap.theme = theme; },
    applyThrottle: level => { log('applyThrottle')(level); snap.power = level; },
    getState: () => ({ ...snap, exploded: [...snap.exploded] }),
  } };
}

test('总线把命令转发到已有函数', () => {
  const { ctx, calls } = fakeCtx();
  createCommandBus(ctx).run('explode_part', { id: 'shell', on: true });
  assert.deepEqual(calls[0], ['setPartTarget', 'shell', true]);
});

test('set_power 走 applyThrottle（推力上限）', () => {
  const { ctx, calls } = fakeCtx();
  createCommandBus(ctx).run('set_power', { level: 0.8 });
  assert.deepEqual(calls[0], ['applyThrottle', 0.8]);
});

test('非法参数不调用任何函数', () => {
  const { ctx, calls } = fakeCtx();
  const r = createCommandBus(ctx).run('set_power', { level: NaN });
  assert.equal(r.ok, false);
  assert.equal(calls.length, 0);
});

// 计划里这条原本用 level: 5 断言拒绝，但 Task 1 已决议"越界在契约层夹取"，
// level: 5 是合法夹取而非非法参数。这里固化真实语义，免得日后被"修回去"。
test('越界推力夹取后照常执行，不当作非法参数', () => {
  const { ctx, calls } = fakeCtx();
  const r = createCommandBus(ctx).run('set_power', { level: 5 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.clamped, [{ field: 'level', from: 5, to: 1 }]);
  assert.deepEqual(calls[0], ['applyThrottle', 1]);
});

test('每次成功执行都触发 onCommit，供上游做状态同步', () => {
  const { ctx } = fakeCtx();
  const commits = [];
  const bus = createCommandBus(ctx, { onCommit: s => commits.push(s) });
  bus.run('set_theme', { theme: 'light' });
  assert.equal(commits.length, 1);
  assert.equal(commits[0].theme, 'light');
});

test('subscribe 在状态变化后触发', () => {
  const { ctx } = fakeCtx();
  let n = 0;
  const bus = createCommandBus(ctx);
  bus.subscribe(() => n++);
  bus.run('set_theme', { theme: 'light' });
  assert.equal(n, 1);
});