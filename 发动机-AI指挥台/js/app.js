import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { SSAOPass } from 'three/addons/postprocessing/SSAOPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { PARTS, PART_MAP, CATEGORIES, VIEW_PRESETS } from './data.js';
import { PlanetaryEngine } from './engine.js';
import { EngineEffects } from './effects.js';
import { EngineAudio } from './audio.js';
import { MIN_IGNITION_POWER, REVEAL_SETS, createCommandBus } from './commands.js';
import { mountAgentDeck } from './agent.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smoothstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const INTERNAL_PARTS = new Set(['reactor-core', 'magnetic-rings', 'injector', 'combustion', 'igniters']);

/* ================================================================== */
/*  Core scene                                                         */
/* ================================================================== */

const canvas = $('#scene-canvas');
let renderer;
try {
  renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
    alpha: false,
    stencil: false,
  });
} catch (err) {
  showBootError('WebGL 初始化失败，请更换支持 WebGL 2 的浏览器。');
  throw err;
}

renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.1, 1800);
const initialView = VIEW_PRESETS.overview;
camera.position.fromArray(initialView.position);

const controls = new OrbitControls(camera, canvas);
controls.target.fromArray(initialView.target);
controls.enableDamping = true;
controls.dampingFactor = 0.065;
controls.rotateSpeed = 0.58;
controls.zoomSpeed = 0.8;
controls.panSpeed = 0.5;
controls.minDistance = 11;
controls.maxDistance = 160;
controls.minPolarAngle = 0.16;
controls.maxPolarAngle = Math.PI * 0.495;
// Portrait screens need a little more distance to keep the crown and the base
// in frame without wasting the available vertical space.
const initialAspect = window.innerWidth / window.innerHeight;
if (initialAspect < 1) {
  camera.position.sub(controls.target)
    .multiplyScalar(1 + (1 - initialAspect) * 0.32)
    .add(controls.target);
}

controls.autoRotate = false;
controls.autoRotateSpeed = 0.45;
controls.screenSpacePanning = false;
controls.update();

const engine = new PlanetaryEngine(scene, renderer, {
  quality: window.devicePixelRatio > 1.5 ? 'high' : 'normal',
});
const effects = new EngineEffects(scene, engine);
const audio = new EngineAudio();

/* Post-processing */
const composer = new EffectComposer(renderer);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);

const ssaoPass = new SSAOPass(scene, camera, window.innerWidth, window.innerHeight);
ssaoPass.kernelRadius = 16;
ssaoPass.minDistance = 0.0008;
ssaoPass.maxDistance = 0.16;
ssaoPass.enabled = false;
composer.addPass(ssaoPass);

const outlinePass = new OutlinePass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  scene,
  camera
);
outlinePass.edgeStrength = 2.9;
outlinePass.edgeGlow = 0.42;
outlinePass.edgeThickness = 1.05;
outlinePass.pulsePeriod = 0;
outlinePass.visibleEdgeColor.set('#77ecff');
outlinePass.hiddenEdgeColor.set('#368a9b');
composer.addPass(outlinePass);

const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.42,
  0.46,
  0.95
);
composer.addPass(bloomPass);
composer.addPass(new OutputPass());

/* ================================================================== */
/*  App state                                                          */
/* ================================================================== */

const state = {
  theme: 'dark',
  labels: true,
  sound: false,
  autoRotate: false,
  selectedPart: null,
  hoveredPart: null,
  view: 'overview',
  explodedCount: 0,
  bloomBase: 0.42,
  exposureBase: 1.0,
  shake: 0,
  simBoost: 0,
  cameraTween: null,
  userDragging: false,
  lastUIUpdate: 0,
};

const sim = {
  active: false,
  type: null,
  t: 0,
  duration: 0,
  power: 0,
  throttle: null,
  lastStage: -1,
  fired: new Set(),
  hideTimer: null,
};

const partRows = new Map();
const labels = [];
const pointer = new THREE.Vector2(-2, -2);
const raycaster = new THREE.Raycaster();
const clock = new THREE.Clock();
const tmpVec = new THREE.Vector3();
const tmpBox = new THREE.Box3();
const tmpBoxSize = new THREE.Vector3();
const tmpBoxCenter = new THREE.Vector3();

/* ================================================================== */
/*  Parts index                                                         */
/* ================================================================== */

function renderParts(filter = '') {
  const list = $('#parts-list');
  const query = filter.trim().toLowerCase();
  const fragment = document.createDocumentFragment();
  let shown = 0;

  for (const category of CATEGORIES) {
    const items = PARTS.filter(p =>
      p.cat === category.id &&
      (!query ||
        p.name.toLowerCase().includes(query) ||
        p.en.toLowerCase().includes(query) ||
        p.code.toLowerCase().includes(query) ||
        p.summary.toLowerCase().includes(query))
    );
    if (!items.length) continue;

    const cat = document.createElement('div');
    cat.className = 'cat-head';
    cat.style.setProperty('--cat-color', category.color);
    cat.innerHTML = `<span class="cat-dot"></span><strong>${category.name}</strong><span>${category.en}</span><em>${String(items.length).padStart(2, '0')}</em>`;
    fragment.appendChild(cat);

    for (const part of items) {
      const index = PARTS.indexOf(part) + 1;
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'part-row';
      row.dataset.id = part.id;
      row.style.setProperty('--cat-color', category.color);
      row.setAttribute('role', 'listitem');
      row.innerHTML = `
        <span class="part-index">${String(index).padStart(2, '0')}</span>
        <span class="part-text"><span class="part-name">${part.name}</span><span class="part-tag">${part.code}</span></span>
        <span class="part-indicator"></span>
      `;
      fragment.appendChild(row);
      partRows.set(part.id, row);
      shown++;
    }
  }

  list.innerHTML = '';
  list.appendChild(fragment);
  if (!shown) {
    list.innerHTML = '<div class="no-results">未检索到匹配部件<br><span style="opacity:.55">NO MATCHING COMPONENT</span></div>';
  }
  syncPartRowStates();
}

function syncPartRowStates() {
  for (const [id, row] of partRows) {
    const part = engine.parts.get(id);
    if (!part) continue;
    row.classList.toggle('selected', state.selectedPart === id);
    row.classList.toggle('separated', part.progress > 0.5);
  }
  $('#part-count').textContent = String(PARTS.length).padStart(2, '0');
  $('#part-total').textContent = String(PARTS.length).padStart(2, '0');
}

function selectPart(id, opts = {}) {
  if (!id || !PART_MAP[id]) {
    clearSelection();
    return;
  }
  state.selectedPart = id;
  const part = engine.parts.get(id);
  const def = PART_MAP[id];
  if (!part) return;

  if (opts.reveal !== false) revealPartIfNeeded(id);

  $('#detail-overview').hidden = true;
  $('#detail-content').hidden = false;
  $('#detail-heading').textContent = '部件档案';
  $('#detail-code').textContent = def.code;
  $('#detail-category').textContent = CATEGORIES.find(c => c.id === def.cat)?.name || '';
  $('#detail-name').textContent = def.name;
  $('#detail-en').textContent = def.en;
  $('#detail-desc').textContent = def.description;
  $('#detail-material').textContent = def.material;
  $('#detail-tags').innerHTML = def.tags.map(t => `<span>${t}</span>`).join('');
  $('#spec-grid').innerHTML = def.specs.map(([k, v]) => `<div><span>${k}</span><b>${v}</b></div>`).join('');
  updateDetailState();
  syncPartRowStates();
  updateOutline();
  if (opts.focus) {
    const delay = opts.focusDelay ?? (INTERNAL_PARTS.has(id) ? 900 : 220);
    if (delay) setTimeout(() => {
      if (state.selectedPart === id) focusPart(id);
    }, delay);
    else focusPart(id);
  }
  if (window.innerWidth <= 1120 && opts.fromList) closeMobilePanels();
}

function clearSelection() {
  state.selectedPart = null;
  $('#detail-overview').hidden = false;
  $('#detail-content').hidden = true;
  $('#detail-heading').textContent = '总装概览';
  syncPartRowStates();
  updateOutline();
}

function updateDetailState() {
  if (!state.selectedPart) return;
  const part = engine.parts.get(state.selectedPart);
  if (!part) return;
  const live = $('.detail-live');
  if (!live) return;
  const separated = part.progress > 0.5;
  live.classList.toggle('separated', separated);
  live.innerHTML = `<i></i>${separated ? '已分离' : '在位'}`;
  const toggle = $('#btn-part-toggle span');
  if (toggle) toggle.textContent = separated ? '装回部件' : '拆解部件';
}

function revealPartIfNeeded(id) {
  if (!INTERNAL_PARTS.has(id)) return;
  const reveal = REVEAL_SETS[id] || [];
  let opened = false;
  for (const rid of reveal) {
    const p = engine.parts.get(rid);
    if (p && p.progress < 0.55 && p.target < 0.5) {
      setPartTarget(rid, 1, 0.02);
      opened = true;
    }
  }
  if (opened) toast('检视通道已开启 · 外层结构正在分离', 'info');
}

/* ================================================================== */
/*  Explosion sequencing                                               */
/* ================================================================== */

function setPartTarget(id, target, delay = 0) {
  const part = engine.parts.get(id);
  if (!part) return;
  if (Math.abs(part.target - target) < 0.001 && part.pendingDelay <= 0) return;
  part.target = target;
  part.pendingDelay = delay;
}

function setAllTargets(target, reverse = false) {
  if (sim.active) {
    toast('模拟进行中，结构锁定', 'warn');
    return;
  }
  for (const part of engine.parts.values()) {
    const order = part.def.order ?? 0;
    const delay = reverse
      ? Math.max(0, (22 - order) * 0.018)
      : order * 0.042;
    part.target = target;
    part.pendingDelay = delay;
  }
  if (target === 1) audio.uiClick?.();
}

function allExpanded() {
  return [...engine.parts.values()].every(p => p.target === 1);
}

function allRetracted() {
  return [...engine.parts.values()].every(p => p.progress < 0.01 && p.target < 0.5);
}

function toggleExplodeAll() {
  if (sim.active) return;
  const expanding = !allExpanded();
  // 结构变更只经总线这一条路径；镜头、音效属于本地表现，留在原处补
  bus.run('explode_all', { on: expanding });
  if (expanding) {
    setTimeout(() => {
      if (!sim.active && allExpanded()) {
        tweenCamera(new THREE.Vector3(63, 33, 73), new THREE.Vector3(0, 20, 0), 1.6);
      }
    }, 520);
  } else {
    setTimeout(() => {
      if (!sim.active) applyPreset('overview');
    }, 650);
  }
  audio.uiClick?.();
}

function resetStructure() {
  if (sim.active) {
    toast('模拟进行中，结构锁定', 'warn');
    return;
  }
  // 复位就是"整体装回"，复用同一条命令，AI 与按钮不会走出两条逻辑
  bus.run('explode_all', { on: false });
  toast('结构复位 · ASSEMBLY RESET', 'info');
  audio.uiClick?.();
}

function updatePartAnimations(dt) {
  let changed = false;
  for (const part of engine.parts.values()) {
    if (part.pendingDelay > 0) {
      part.pendingDelay -= dt;
      if (part.pendingDelay > 0) continue;
    }
    if (Math.abs(part.progress - part.target) > 0.0008) {
      const speed = part.target > part.progress ? 2.6 : 3.5;
      part.progress += (part.target - part.progress) * Math.min(1, dt * speed);
      if (Math.abs(part.progress - part.target) < 0.002) part.progress = part.target;
      engine.setPartProgress(part.id, part.progress);
      changed = true;
    }
  }
  if (changed) {
    const now = performance.now();
    if (now - state.lastUIUpdate > 90) {
      updateProgressUI();
      updateDetailState();
      state.lastUIUpdate = now;
    }
  }
}

function updateProgressUI() {
  const parts = [...engine.parts.values()];
  const avg = parts.reduce((sum, p) => sum + p.progress, 0) / parts.length;
  const pct = Math.round(avg * 100);
  const exploded = parts.filter(p => p.progress > 0.5).length;
  $('#disassembly-bar').style.width = `${pct}%`;
  $('#disassembly-pct').textContent = `${String(pct).padStart(2, '0')}%`;
  $('#exploded-count').textContent = String(exploded).padStart(2, '0');
  state.explodedCount = exploded;

  for (const [id, row] of partRows) {
    const p = engine.parts.get(id);
    if (!p) continue;
    row.classList.toggle('separated', p.progress > 0.5);
    row.classList.toggle('selected', state.selectedPart === id);
  }
  updateDetailState();

  const expanded = parts.every(p => p.target === 1);
  const explodeBtn = $('#btn-explode .dock-copy b');
  const explodeEm = $('#btn-explode .dock-copy em');
  const footBtn = $('#foot-explode');
  explodeBtn.textContent = expanded ? '重组结构' : '整体分解';
  explodeEm.textContent = expanded ? 'REASSEMBLE' : 'EXPLODE';
  $('#btn-explode').classList.toggle('active', expanded);
  footBtn.classList.toggle('active', expanded);
  const footLabel = $('#foot-explode span');
  if (footLabel) footLabel.textContent = expanded ? '整体重装' : '整体分解';
}

/* ================================================================== */
/*  Focus / camera                                                     */
/* ================================================================== */

function partWorldBox(id) {
  const part = engine.parts.get(id);
  if (!part) return null;
  part.group.updateWorldMatrix(true, true);
  const box = new THREE.Box3();
  let has = false;
  part.group.traverse(obj => {
    if (!obj.isMesh || obj.isSprite || obj.userData.noPick) return;
    const b = new THREE.Box3().setFromObject(obj);
    if (!b.isEmpty()) {
      box.union(b);
      has = true;
    }
  });
  return has ? box : null;
}

function focusPart(id) {
  const box = partWorldBox(id);
  if (!box) return;
  box.getCenter(tmpBoxCenter);
  box.getSize(tmpBoxSize);
  const maxDim = Math.max(tmpBoxSize.x, tmpBoxSize.y, tmpBoxSize.z);
  const fov = THREE.MathUtils.degToRad(camera.fov);
  let distance = (maxDim * 0.5) / Math.tan(fov * 0.5) * 1.65;
  distance = clamp(distance, 12, 70);
  const dir = new THREE.Vector3().subVectors(camera.position, controls.target);
  dir.y = Math.max(dir.y, 3);
  dir.normalize();
  const dest = tmpBoxCenter.clone().addScaledVector(dir, distance);
  dest.y = Math.max(dest.y, 4);
  tweenCamera(dest, tmpBoxCenter.clone(), 1.15);
  clearViewActive();
}

function tweenCamera(position, target, duration = 1.1) {
  const fitted = position.clone();
  const aspect = window.innerWidth / window.innerHeight;
  if (aspect < 1) {
    fitted.sub(target)
      .multiplyScalar(1 + (1 - aspect) * 0.32)
      .add(target);
  }
  state.cameraTween = {
    fromPos: camera.position.clone(),
    toPos: fitted,
    fromTarget: controls.target.clone(),
    toTarget: target.clone(),
    t: 0,
    duration,
  };
  state.userDragging = false;
}

function applyPreset(name) {
  const preset = VIEW_PRESETS[name];
  if (!preset) return;
  state.view = name;
  tweenCamera(new THREE.Vector3().fromArray(preset.position), new THREE.Vector3().fromArray(preset.target), 1.0);
  $$('.view-button').forEach(b => b.classList.toggle('active', b.dataset.view === name));
}

function clearViewActive() {
  $$('.view-button').forEach(b => b.classList.remove('active'));
}

function updateCameraTween(dt) {
  const tw = state.cameraTween;
  if (!tw) return;
  tw.t += dt / tw.duration;
  const k = tw.t >= 1 ? 1 : 1 - Math.pow(1 - tw.t, 3);
  camera.position.lerpVectors(tw.fromPos, tw.toPos, k);
  controls.target.lerpVectors(tw.fromTarget, tw.toTarget, k);
  controls.update();
  if (tw.t >= 1) state.cameraTween = null;
}

/* ================================================================== */
/*  Raycasting + highlighting                                          */
/* ================================================================== */

let hoverDirty = false;

function updatePointer(event) {
  const rect = canvas.getBoundingClientRect();
  pointer.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  hoverDirty = true;
  updateReticle(event);
}

function raycastHover() {
  if (!hoverDirty) return;
  hoverDirty = false;
  if (sim.active && sim.t > 1.5) {
    setHoveredPart(null);
    return;
  }
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(engine.pickables, false);
  let id = null;
  for (const hit of hits) {
    const obj = hit.object;
    if (!obj.visible) continue;
    if (obj.userData.partId) {
      id = obj.userData.partId;
      break;
    }
  }
  setHoveredPart(id);
}

function setHoveredPart(id, showTooltip = true) {
  const changed = state.hoveredPart !== id;
  state.hoveredPart = id;
  const tooltip = $('#part-tooltip');
  const reticle = $('#reticle');
  if (id && showTooltip) {
    const def = PART_MAP[id];
    const part = engine.parts.get(id);
    $('#tooltip-code').textContent = def.code;
    $('#tooltip-name').textContent = def.name;
    $('#tooltip-hint').textContent = part && part.progress > 0.45 ? '单击装回' : '单击拆解';
    tooltip.classList.add('visible');
    reticle.classList.add('hover');
    canvas.style.cursor = 'pointer';
  } else {
    tooltip.classList.remove('visible');
    reticle.classList.remove('hover');
    canvas.style.cursor = 'none';
  }
  if (changed) updateOutline();
}

function updateOutline() {
  const ids = new Set();
  if (state.selectedPart) ids.add(state.selectedPart);
  if (state.hoveredPart) ids.add(state.hoveredPart);
  const objects = [];
  for (const id of ids) {
    const part = engine.parts.get(id);
    if (!part) continue;
    part.group.traverse(obj => {
      if (!obj.isMesh || obj.isSprite || obj.userData.noPick) return;
      if (!obj.material || obj.material.transparent) return;
      objects.push(obj);
    });
  }
  outlinePass.selectedObjects = objects;
}

function updateReticle(event) {
  const reticle = $('#reticle');
  reticle.style.left = `${event.clientX}px`;
  reticle.style.top = `${event.clientY}px`;
}

/* interaction helpers */
let pointerDown = { x: 0, y: 0, t: 0, active: false };

canvas.addEventListener('pointerenter', () => {
  if (window.matchMedia('(pointer: coarse)').matches) return;
  $('#reticle').classList.add('show');
});
canvas.addEventListener('pointerleave', () => {
  $('#reticle').classList.remove('show');
  setHoveredPart(null);
});
canvas.addEventListener('pointermove', event => {
  updatePointer(event);
  const tooltip = $('#part-tooltip');
  tooltip.style.left = `${event.clientX}px`;
  tooltip.style.top = `${event.clientY}px`;
});
canvas.addEventListener('pointerdown', event => {
  pointerDown = { x: event.clientX, y: event.clientY, t: performance.now(), active: true };
  state.cameraTween = null;
  if (event.button === 0) state.userDragging = true;
});
canvas.addEventListener('pointerup', event => {
  state.userDragging = false;
  if (!pointerDown.active || event.button !== 0) return;
  const moved = Math.hypot(event.clientX - pointerDown.x, event.clientY - pointerDown.y);
  const elapsed = performance.now() - pointerDown.t;
  pointerDown.active = false;
  if (moved > 7 || elapsed > 650) return;
  updatePointer(event);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(engine.pickables, false);
  let id = null;
  for (const h of hits) {
    if (h.object?.userData.partId) {
      id = h.object.userData.partId;
      break;
    }
  }
  if (!id) return;
  if (sim.active) {
    toast('点火序列执行中 · 结构已锁定', 'warn');
    return;
  }
  handlePartClick(id);
});

canvas.addEventListener('dblclick', event => {
  if (sim.active) return;
  updatePointer(event);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(engine.pickables, false);
  const hit = hits.find(h => h.object?.userData.partId);
  if (hit) {
    selectPart(hit.object.userData.partId, { focus: true, fromList: false });
  }
});

canvas.addEventListener('contextmenu', e => e.preventDefault());

function handlePartClick(id) {
  const same = state.selectedPart === id;
  selectPart(id, { focus: false });
  const part = engine.parts.get(id);
  if (!part) return;
  // 选择和档案面板留在本地；只有"拆出/装回"是命令，走总线
  bus.run('explode_part', { id, on: same ? part.progress <= 0.45 : true });
  audio.uiClick?.();
}

controls.addEventListener('start', () => {
  state.cameraTween = null;
  state.userDragging = true;
  clearViewActive();
});
controls.addEventListener('end', () => {
  state.userDragging = false;
});

/* ================================================================== */
/*  Labels                                                             */
/* ================================================================== */

const FEATURED_LABELS = new Set(['nozzles', 'vector-vanes', 'shell', 'support-legs', 'heat-vents', 'cryo-lines']);

function buildLabels() {
  const layer = $('#labels-layer');
  const numbered = PARTS.filter(p => p.label && FEATURED_LABELS.has(p.id));
  numbered.forEach((def, i) => {
    const part = engine.parts.get(def.id);
    if (!part) return;
    let anchor = part.group.children.find(c => c.userData.labelAnchor === def.id);
    if (!anchor) {
      anchor = new THREE.Object3D();
      anchor.userData.labelAnchor = def.id;
      anchor.position.fromArray(def.label.pos);
      part.group.add(anchor);
    }
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'anno';
    el.dataset.part = def.id;
    const partIndex = PARTS.indexOf(def) + 1;
    el.innerHTML = `
      <span class="anno-dot"></span>
      <span class="anno-line"></span>
      <span class="anno-text"><b>${String(partIndex).padStart(2, '0')}</b><span>${def.label.text}</span><em>${def.label.value}</em></span>
    `;
    el.addEventListener('click', e => {
      e.stopPropagation();
      selectPart(def.id, { focus: true, fromList: false });
    });
    layer.appendChild(el);
    labels.push({ el, anchor, def });
  });
}

function updateLabels() {
  const layer = $('#labels-layer');
  if (!state.labels || sim.active) {
    layer.style.display = 'none';
    return;
  }
  layer.style.display = '';
  const w = window.innerWidth;
  const h = window.innerHeight;
  const priority = ['nozzles', 'vector-vanes', 'shell', 'support-legs', 'heat-vents', 'cryo-lines'];
  const queue = [...labels].sort((a, b) => priority.indexOf(a.def.id) - priority.indexOf(b.def.id));
  const occupied = [];
  for (const item of queue) {
    if (state.selectedPart && item.def.id !== state.selectedPart) {
      item.el.classList.remove('visible');
      continue;
    }
    item.anchor.getWorldPosition(tmpVec);
    const dist = camera.position.distanceTo(tmpVec);
    tmpVec.project(camera);
    const onScreen = tmpVec.z < 1 && Math.abs(tmpVec.x) < 1.12 && Math.abs(tmpVec.y) < 1.1;
    if (!onScreen || dist > 130) {
      item.el.classList.remove('visible');
      continue;
    }
    const x = (tmpVec.x * 0.5 + 0.5) * w;
    const y = (-tmpVec.y * 0.5 + 0.5) * h;
    if (x < 0 || x > w || y < 56 || y > h - 34) {
      item.el.classList.remove('visible');
      continue;
    }
    const flip = x > w * 0.61;
    const textWidth = 75 + item.def.label.text.length * 10 + item.def.label.value.length * 6;
    const left = flip ? x - 12 - 34 - textWidth : x + 12;
    const right = flip ? x - 12 : x + 12 + 34 + textWidth;
    const box = { left: left - 4, right: right + 4, top: y - 15, bottom: y + 15 };
    const overlaps = occupied.some(o =>
      !(box.right < o.left || box.left > o.right || box.bottom < o.top || box.top > o.bottom)
    );
    if (overlaps) {
      item.el.classList.remove('visible');
      continue;
    }
    occupied.push(box);
    item.el.style.left = `${x}px`;
    item.el.style.top = `${y}px`;
    item.el.classList.toggle('flip', flip);
    item.el.classList.add('visible');
  }
}

/* ================================================================== */
/*  Simulation                                                         */
/* ================================================================== */

const IGNITION_STAGES = [
  { at: 0, kicker: 'SEQUENCE 01 / 点火授权', title: '预冷与吹除', sub: '向燃烧室注入高压氦气，排除残余氧气', log: '点火授权链路', status: 'READY' },
  { at: 1.05, kicker: 'SEQUENCE 02 / 低温回路', title: '磁约束预冷', sub: '超流氦进入磁体环，线圈温度降至 -269 °C', log: '低温回路预冷', status: 'ACTIVE' },
  { at: 2.1, kicker: 'SEQUENCE 03 / 反应堆充能', title: '约束场建立', sub: '六道超导环达到 12.8 T 额定场强', log: '超导磁约束场', status: '12.8 T' },
  { at: 3.1, kicker: 'SEQUENCE 04 / 点火', title: '火石注入', sub: '点火闸开启 · 等离子体引燃程序执行', log: '火石点火链路', status: 'ARMED' },
  { at: 3.55, kicker: 'SEQUENCE 05 / 主点火', title: '点火成功', sub: '七组喷管建立稳定等离子射流', log: '主喷管点火', status: 'STABLE' },
  { at: 6.6, kicker: 'SEQUENCE 06 / 工况稳定', title: '参数收敛', sub: '推力、约束场与冷却流量进入稳态', log: '工况参数收敛', status: 'NOMINAL' },
  { at: 8.0, kicker: 'SEQUENCE 07 / 测试结束', title: '受控关机', sub: '点火测试完成，反应堆回到待机状态', log: '点火测试完成', status: 'COMPLETE' },
];

const LAUNCH_STAGES = [
  { at: 0, kicker: 'LAUNCH SEQ 01 / 全机锁定', title: '发射前自检', sub: '七条支撑腿锁定 · 外部检修臂撤收', log: '全机状态自检', status: 'LOCKED' },
  { at: 1.2, kicker: 'LAUNCH SEQ 02 / 反应堆升功率', title: '重聚变堆启动', sub: '点火闸开启 · 岩石燃料注入预燃室', log: '重聚变反应堆', status: 'ONLINE' },
  { at: 2.5, kicker: 'LAUNCH SEQ 03 / 磁约束满功率', title: '约束场满功率', sub: '等离子体温度跨越 10 亿 °C', log: '磁约束满功率', status: 'STABLE' },
  { at: 3.55, kicker: 'LAUNCH SEQ 04 / 主点火', title: '全功率点火', sub: '矢量喷口解锁 · 推重比进入发射工况', log: '全功率主点火', status: 'IGNITED' },
  { at: 5.2, kicker: 'LAUNCH SEQ 05 / 推力爬升', title: '推力爬升', sub: '七组气动塞式喷管达到额定推力', log: '推力矢量控制', status: 'VECTOR' },
  { at: 7.4, kicker: 'LAUNCH SEQ 06 / 行星推进', title: '持续加速', sub: '地球轨道开始发生可测量偏移', log: '行星轨道修正', status: 'BURNING' },
  { at: 10.6, kicker: 'LAUNCH SEQ 07 / 模拟结束', title: '工况保持', sub: '发射模拟完成 · 当前喷流参数已记录', log: '发射模拟完成', status: 'COMPLETE' },
];

function showSimulation(type) {
  const isLaunch = type === 'launch';
  sim.active = true;
  sim.type = type;
  sim.t = 0;
  sim.duration = isLaunch ? 12.4 : 9.4;
  sim.power = 0;
  sim.lastStage = -1;
  sim.fired.clear();
  sim.nextShock = 0;
  document.body.classList.add('sim-active', isLaunch ? 'sim-launch' : 'sim-ignition');
  $('#sim-hud').classList.add('open');
  $('#sim-mode-label').textContent = isLaunch ? 'FULL BURN / LAUNCH SEQUENCE' : 'IGNITION SEQUENCE';
  $('#sim-log').innerHTML = '';
  applySimStage(0);
  setSimulationPower(0.01, isLaunch);
  setStructureForSim();
  const mood = isLaunch
    ? { pos: [56, 20, 62], target: [0, 27, 0] }
    : { pos: [50, 22, 56], target: [0, 23, 0] };
  tweenCamera(new THREE.Vector3(...mood.pos), new THREE.Vector3(...mood.target), 1.6);
  clearViewActive();
  audio.alarm(isLaunch ? 'launch' : 'ignition');
  setTimeout(() => {
    if (sim.active && sim.type === type) flashScreen(0.7);
  }, 250);
}

function setStructureForSim() {
  for (const part of engine.parts.values()) {
    part.target = 0;
    part.pendingDelay = Math.random() * 0.18;
  }
  toast('结构已锁定 · 自动装回', 'info', 2100);
}

function stageList(type) {
  return type === 'launch' ? LAUNCH_STAGES : IGNITION_STAGES;
}

function applySimStage(index) {
  const type = sim.type;
  const stages = stageList(type);
  const stage = stages[clamp(index, 0, stages.length - 1)];
  if (!stage) return;
  if (sim.lastStage === index) return;
  sim.lastStage = index;
  $('#sim-kicker').textContent = stage.kicker;
  $('#sim-title').textContent = stage.title;
  $('#sim-sub').textContent = stage.sub;
  const visible = stages.slice(Math.max(0, index - 2), index + 1);
  $('#sim-log').innerHTML = visible.map((s, i) => {
    const done = i < visible.length - 1;
    return `<div class="sim-log-row ${done ? 'complete' : 'active'}"><i>${done ? '✓' : '›'}</i><span>${s.log}</span><em>${done ? 'OK' : s.status}</em></div>`;
  }).join('');
  if (index === 0) audio.alarm(type === 'launch' ? 'launch' : 'ignition');
}

function setSimulationPower(power, isLaunch) {
  sim.power = power;
  effects.setPower(power, isLaunch);
  engine.setPower(clamp(power, 0, 1), isLaunch);
  if (state.sound) audio.setPower(power, isLaunch);
}

/**
 * 推力上限（设计 §13.5）。
 * 模拟中只记录档位，由 updateSimulation 每帧削顶；
 * 待机时直接写辉光与百分比，"推力拉到八成"立刻看得见。
 */
function applyThrottle(v) {
  sim.throttle = clamp(v, 0, 1);
  if (!sim.active) {
    sim.power = sim.throttle;
    effects.setPower(sim.throttle, false);
    engine.setPower(sim.throttle, false);
    $('#power-status').textContent = `${Math.round(sim.throttle * 100)}.0%`;
  }
}

function ignitionTriggered() {
  if (sim.fired.has('ignite')) return;
  sim.fired.add('ignite');
  if (sim.type === 'launch') {
    effects.triggerLaunch();
    state.shake = prefersReducedMotion ? 0 : 1.6;
    flashScreen(1);
    audio.boom(1);
    toast('主点火成功 · 全功率发射模拟', 'warn', 2600);
  } else {
    effects.triggerIgnition();
    state.shake = prefersReducedMotion ? 0 : 0.9;
    flashScreen(1);
    audio.boom(0.65);
    toast('点火成功 · 七组喷管进入稳态', 'info', 2200);
  }
}

function updateSimulation(dt) {
  if (!sim.active) return;
  sim.t += dt;
  const t = sim.t;
  const isLaunch = sim.type === 'launch';
  const stages = stageList(sim.type);
  let stageIndex = 0;
  for (let i = 0; i < stages.length; i++) {
    if (t >= stages[i].at) stageIndex = i;
  }
  applySimStage(stageIndex);

  let power = 0;
  if (!isLaunch) {
    if (t < 1.05) power = lerp(0.01, 0.1, smoothstep(0, 1.05, t));
    else if (t < 2.1) power = lerp(0.1, 0.3, smoothstep(1.05, 2.1, t));
    else if (t < 3.1) power = lerp(0.3, 0.58, smoothstep(2.1, 3.1, t));
    else if (t < 3.55) power = lerp(0.58, 0.78, smoothstep(3.1, 3.55, t));
    else if (t < 6.6) power = lerp(1.0, 0.97, smoothstep(3.55, 6.6, t));
    else if (t < 8.0) power = lerp(0.97, 0.86, smoothstep(6.6, 8.0, t));
    else power = Math.max(0, lerp(0.86, 0, smoothstep(8.0, 9.2, t)));
  } else {
    if (t < 1.2) power = lerp(0.01, 0.08, smoothstep(0, 1.2, t));
    else if (t < 2.5) power = lerp(0.08, 0.28, smoothstep(1.2, 2.5, t));
    else if (t < 3.55) power = lerp(0.28, 0.76, smoothstep(2.5, 3.55, t));
    else if (t < 5.2) power = lerp(1.04, 1.13, smoothstep(3.55, 5.2, t));
    else if (t < 10.6) power = 1.13 + Math.sin(t * 1.2) * 0.012;
    else power = Math.max(0, lerp(1.12, 0, smoothstep(10.6, 12.2, t)));
  }

  if (t >= 3.55) ignitionTriggered();
  if (t > 3.6) {
    const rumble = isLaunch ? 0.05 + power * 0.035 : 0.012;
    state.shake = Math.max(state.shake, prefersReducedMotion ? 0 : rumble);
  }
  if (isLaunch && t > 4.4 && t > (sim.nextShock || 0)) {
    sim.nextShock = t + 2.1;
    effects.triggerShockwave(new THREE.Vector3(0, 2.35, 0), 1.0, 12 + Math.random() * 4, 2.2, true);
  }
  // 推力上限只削顶，不改曲线形状（设计 §13.5）
  if (sim.throttle != null) power = Math.min(power, sim.throttle);
  setSimulationPower(power, isLaunch);
  updateSimHUD(power, isLaunch);

  if (t >= sim.duration) {
    finishSimulation(isLaunch ? '发射模拟完成 · 喷流参数已归档' : '点火测试完成 · 反应堆已回到待机');
  }
}

function updateSimHUD(power, isLaunch) {
  const t = sim.t;
  const mins = Math.floor(t / 60);
  const secs = Math.floor(t % 60);
  const deci = Math.floor((t % 1) * 10);
  $('#sim-timer').textContent = `T+ ${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${deci}`;
  const progress = clamp(t / sim.duration, 0, 1);
  $('#sim-progress-num').textContent = String(Math.round(progress * 100)).padStart(2, '0');
  $('#sim-ring').style.strokeDashoffset = String(301.6 * (1 - progress));

  const temp = (power * (isLaunch ? 1.08 : 1.0)).toFixed(2);
  $('#sim-temp').textContent = `${temp}×10⁹`;
  $('#sim-thrust').textContent = (power * 1.5).toFixed(2);
  $('#sim-velocity').textContent = String(Math.round(power * 1180));
  $('#sim-mag').textContent = (power * 12.8).toFixed(1);

  const pct = Math.round(power * 100);
  $('#power-status').textContent = `${pct}.0%`;
  $('#reactor-status').innerHTML = '<i class="status-dot"></i>' + (sim.active
    ? (t < 3.55 ? 'ARMING' : isLaunch ? 'FULL BURN' : 'IGNITED')
    : 'STANDBY');

  if (isLaunch) {
    document.body.style.setProperty('--sim-pulse', String(power));
  }
}

function finishSimulation(message) {
  if (!sim.active) return;
  sim.active = false;
  const wasLaunch = sim.type === 'launch';
  setSimulationPower(0, false);
  effects.setPower(0, false);
  engine.setPower(0, false);
  state.shake = 0;
  $('#sim-hud').classList.remove('open');
  $('#power-status').textContent = '0.0%';
  $('#reactor-status').innerHTML = '<i class="status-dot"></i>STANDBY';
  document.body.classList.remove('sim-active', 'sim-ignition', 'sim-launch');
  clearTimeout(sim.hideTimer);
  sim.hideTimer = setTimeout(() => {
    $('#sim-hud').classList.remove('open');
  }, 200);
  toast(message, 'info', 3000);
  if (!wasLaunch) {
    // gently return to the wide overview after a successful test
    setTimeout(() => {
      if (!sim.active) applyPreset('overview');
    }, 900);
  }

  // 自然收尾不是总线命令，得自己推一次：否则服务端会一直以为"已点火"。
  scheduleSync(getState());
}

function abortSimulation(reason = '模拟已终止') {
  if (!sim.active) return;
  sim.active = false;
  effects.cut();
  engine.setPower(0, false);
  sim.power = 0;
  state.shake = 0;
  $('#sim-hud').classList.remove('open');
  $('#power-status').textContent = '0.0%';
  $('#reactor-status').innerHTML = '<i class="status-dot"></i>STANDBY';
  document.body.classList.remove('sim-active', 'sim-ignition', 'sim-launch');
  audio.setPower(0);
  toast(reason, 'warn', 2400);
}

function startSimulation(type) {
  if (sim.active) {
    abortSimulation('当前模拟已终止 · 可重新启动');
    return;
  }
  if (state.selectedPart) clearSelection();
  showSimulation(type);
}

/* ================================================================== */
/*  Command bus                                                        */
/* ================================================================== */

/**
 * 七字段快照，形状必须与 server/tools.mjs 的 snapshot 一致。
 * exploded 用"目标位置"而不是动画进度推导：命令刚下达、结构还在移动时，
 * 逻辑上就已经是拆出状态，和服务端 exploded 集合的语义对齐。
 */
function getState() {
  // 逻辑推力：设过节流阀就按节流阀，否则按当前推力；点火期间不低于 MIN_IGNITION_POWER，
  // 与服务端 ignite 的抬升规则保持一致（否则下一次 sync 就把服务端的 0.15 覆盖成 0.01）。
  const logicalPower = sim.throttle ?? Math.max(sim.power, sim.active ? MIN_IGNITION_POWER : 0);
  return {
    // applySync 只接受 0..1，而发射曲线峰值到 1.13，必须削到 1 才不会被整份拒绝
    power: clamp(logicalPower, 0, 1),
    ignited: sim.active,
    ignitedType: sim.active ? sim.type : null,
    exploded: [...engine.parts.values()]
      .filter(part => part.target >= 0.5)
      .map(part => part.id)
      .sort(),
    theme: state.theme,
    view: state.view,
    focus: state.selectedPart ?? null,
  };
}

/* ================================================================== */
/*  指挥台会话与状态同步                                                */
/* ================================================================== */

const SESSION_STORAGE_KEY = 'se01-session';

/** 非安全上下文（局域网 http）没有 crypto.randomUUID，退化成时间戳 + 随机串。 */
function randomId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return `se01-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * 会话 id 只在 app.js 生成一次，面板、/api/chat、/api/confirm、/api/sync 共用，
 * 存 sessionStorage 是为了刷新页面后仍能接上服务端那一轮的对话（含挂起确认）。
 */
function readOrCreateSessionId() {
  try {
    const saved = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (saved) return saved;
    const id = randomId();
    sessionStorage.setItem(SESSION_STORAGE_KEY, id);
    return id;
  } catch (err) {
    // 隐私模式 / 受限上下文里 sessionStorage 可能不可用，退化成内存会话
    console.warn('[agent] sessionStorage 不可用，改用内存会话', err);
    return randomId();
  }
}

const SESSION_ID = readOrCreateSessionId();

/** 上报整份快照。失败只记日志：同步不是交互的前置条件（§13.1）。 */
function postSync(state) {
  fetch('/api/sync', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sessionId: SESSION_ID, state }),
  }).catch(err => console.warn('[agent] 状态同步失败（忽略，不打断交互）', err));
}

/**
 * 状态同步出口：debounce 300ms，flush 时取最新快照而不是入参快照，
 * 避免短时间内多次提交时旧快照最后落地。
 */
let syncTimer = 0;
function scheduleSync(_state) {
  if (syncTimer) return;
  syncTimer = setTimeout(() => {
    syncTimer = 0;
    postSync(getState());
  }, 300);
}

/**
 * 总线上下文：执行器全部复用既有函数，只有两处适配：
 * - setPartTarget 的契约参数是布尔 on，场景里的位置是 0/1，这里归一。
 * - focusPart 契约含"打开档案"（见 COMMAND_SPECS），裸 focusPart 只推镜头；
 *   走 selectPart 才能让 getState().focus 有值，否则同步一圈就把 focus 抹成 null。
 */
export const bus = createCommandBus({
  focusPart: id => selectPart(id, { focus: true, fromList: false }),
  setPartTarget: (id, on) => setPartTarget(id, on ? 1 : 0),
  setAllTargets,
  applyPreset,
  startSimulation,
  abortSimulation,
  setTheme,
  applyThrottle,
  getState,
}, { onCommit: scheduleSync });

// 调试 / 控制台验证入口：__bus.run('set_power', { level: 0.5 })
window.__bus = bus;

function flashScreen(strength = 1) {
  const el = $('#sim-flash');
  el.style.opacity = String(clamp(strength, 0, 1));
  el.classList.remove('fire');
  void el.offsetWidth;
  el.classList.add('fire');
  setTimeout(() => { el.style.opacity = '0'; }, 1200);
}

/* ================================================================== */
/*  Theme / settings                                                   */
/* ================================================================== */

function setTheme(theme) {
  state.theme = theme;
  engine.setTheme(theme);
  document.body.classList.toggle('theme-light', theme === 'light');
  document.body.classList.toggle('theme-dark', theme === 'dark');
  const meta = $('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'light' ? '#e6eaed' : '#060a0f');
  state.bloomBase = theme === 'light' ? 0.06 : 0.42;
  state.exposureBase = theme === 'light' ? 0.74 : 1.0;
  bloomPass.strength = state.bloomBase;
  bloomPass.threshold = theme === 'light' ? 1.0 : 0.92;
  ssaoPass.enabled = theme === 'light';
  outlinePass.visibleEdgeColor.set(theme === 'light' ? '#086d82' : '#77ecff');
  outlinePass.hiddenEdgeColor.set(theme === 'light' ? '#627985' : '#368a9b');
  const tool = $('#btn-theme');
  if (tool) {
    const span = $('span', tool);
    if (span) span.textContent = theme === 'light' ? '深色' : '白模';
    tool.classList.toggle('active', theme === 'light');
  }
  try { localStorage.setItem('se01-theme', theme); } catch (_) {}
}

function toggleTheme() {
  // 主题也是命令：按钮、快捷键与 AI 共用同一条入口
  bus.run('set_theme', { theme: state.theme === 'dark' ? 'light' : 'dark' });
  audio.uiClick?.();
}

function toggleLabels() {
  state.labels = !state.labels;
  document.body.classList.toggle('labels-off', !state.labels);
  $('#btn-labels').classList.toggle('active', state.labels);
  $('#btn-labels').setAttribute('aria-pressed', String(state.labels));
  $('#labels-layer').style.display = state.labels ? '' : 'none';
  audio.uiClick?.();
}

function toggleAutoRotate() {
  state.autoRotate = !state.autoRotate;
  controls.autoRotate = state.autoRotate;
  $('#btn-rotate').classList.toggle('active', state.autoRotate);
  $('#btn-rotate').setAttribute('aria-pressed', String(state.autoRotate));
  audio.uiClick?.();
}

async function toggleSound() {
  if (!state.sound) {
    try {
      await audio.enable();
      state.sound = true;
      audio.setPower(sim.active ? sim.power : 0, sim.type === 'launch');
      $('#btn-sound').classList.add('active');
      $('#btn-sound').setAttribute('aria-pressed', 'true');
      $('#btn-sound span').textContent = '声效';
      toast('声效已启用 · 建议佩戴耳机', 'info', 2200);
    } catch (e) {
      toast('浏览器阻止了音频启动', 'warn');
    }
  } else {
    audio.disable();
    state.sound = false;
    $('#btn-sound').classList.remove('active');
    $('#btn-sound').setAttribute('aria-pressed', 'false');
  }
}

function toggleFullscreen() {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => toast('当前浏览器不支持全屏', 'warn'));
  } else {
    document.exitFullscreen?.();
  }
}

/* ================================================================== */
/*  UI wiring                                                          */
/* ================================================================== */

function openHelp() {
  $('#help-modal').classList.add('open');
}
function closeHelp() {
  $('#help-modal').classList.remove('open');
}

function closeMobilePanels() {
  $('#parts-panel').classList.remove('mobile-open');
  $('#detail-panel').classList.remove('mobile-open');
}

function toast(message, kind = 'info', duration = 2200) {
  const layer = $('#toast-layer');
  const el = document.createElement('div');
  el.className = `toast ${kind === 'warn' ? 'warn' : ''}`;
  el.innerHTML = `<i></i><span>${message}</span>`;
  layer.appendChild(el);
  setTimeout(() => {
    el.classList.add('out');
    setTimeout(() => el.remove(), 320);
  }, duration);
}

function updateClock() {
  const now = new Date();
  const time = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Shanghai', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  }).format(now);
  $('#clock').textContent = time;
}

function setupUI() {
  renderParts();
  buildLabels();
  updateProgressUI();
  updateClock();
  setInterval(updateClock, 1000);

  // list interactions
  const list = $('#parts-list');
  list.addEventListener('click', e => {
    const row = e.target.closest('.part-row');
    if (!row) return;
    selectPart(row.dataset.id, { focus: true, fromList: true });
    audio.uiClick?.();
  });
  list.addEventListener('pointerover', e => {
    const row = e.target.closest('.part-row');
    if (!row) return;
    setHoveredPart(row.dataset.id, false);
  });
  list.addEventListener('pointerout', e => {
    const row = e.target.closest('.part-row');
    if (!row) return;
    if (!row.contains(e.relatedTarget)) setHoveredPart(null);
  });

  $('#part-search').addEventListener('input', e => renderParts(e.target.value));
  $('#foot-explode').addEventListener('click', toggleExplodeAll);
  $('#btn-explode').addEventListener('click', toggleExplodeAll);
  $('#foot-reset').addEventListener('click', resetStructure);
  $('#btn-reset').addEventListener('click', resetStructure);
  $('#btn-ignite').addEventListener('click', () => bus.run('ignite', { type: 'ignition' }));
  $('#btn-launch').addEventListener('click', () => bus.run('ignite', { type: 'launch' }));
  $('#sim-abort').addEventListener('click', () => bus.run('abort'));
  $('#btn-rotate').addEventListener('click', toggleAutoRotate);
  $('#btn-labels').addEventListener('click', toggleLabels);
  $('#btn-sound').addEventListener('click', toggleSound);
  $('#btn-theme').addEventListener('click', toggleTheme);
  $('#btn-fullscreen').addEventListener('click', toggleFullscreen);
  $('#open-help').addEventListener('click', openHelp);
  $('#help-close').addEventListener('click', closeHelp);
  $('#help-modal').addEventListener('click', e => {
    if (e.target === $('#help-modal')) closeHelp();
  });
  $('#guide-close').addEventListener('click', () => {
    $('#guide-card').classList.add('hidden');
  });
  $('#btn-back-overview').addEventListener('click', clearSelection);
  $('#btn-focus').addEventListener('click', () => {
    if (state.selectedPart) focusPart(state.selectedPart);
  });
  $('#btn-part-toggle').addEventListener('click', () => {
    if (!state.selectedPart || sim.active) return;
    const part = engine.parts.get(state.selectedPart);
    if (!part) return;
    bus.run('explode_part', { id: state.selectedPart, on: part.progress <= 0.45 });
    audio.uiClick?.();
  });
  $('#toggle-parts').addEventListener('click', () => {
    $('#parts-panel').classList.toggle('mobile-open');
    $('#detail-panel').classList.remove('mobile-open');
  });
  $('#toggle-detail').addEventListener('click', () => {
    $('#detail-panel').classList.toggle('mobile-open');
    $('#parts-panel').classList.remove('mobile-open');
  });
  $$('[data-close]').forEach(btn => btn.addEventListener('click', () => {
    const map = { parts: '#parts-panel', detail: '#detail-panel' };
    $(map[btn.dataset.close])?.classList.remove('mobile-open');
  }));
  $$('.view-button').forEach(btn => btn.addEventListener('click', () => {
    bus.run('set_view', { preset: btn.dataset.view });
    audio.uiClick?.();
  }));

  // keyboard
  document.addEventListener('keydown', e => {
    const tag = document.activeElement?.tagName?.toLowerCase();
    const editing = tag === 'input' || tag === 'textarea' || document.activeElement?.isContentEditable;
    if (editing) {
      if (e.key === 'Escape') document.activeElement.blur();
      return;
    }
    if (e.key === '/' && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      $('#part-search').focus();
      return;
    }
    const key = e.key.toLowerCase();
    if (key === 'escape') {
      if (sim.active) { bus.run('abort'); return; }
      if ($('#help-modal').classList.contains('open')) { closeHelp(); return; }
      if (state.selectedPart) { clearSelection(); return; }
      closeMobilePanels();
      return;
    }
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    switch (key) {
      case 'e': e.preventDefault(); toggleExplodeAll(); break;
      case 'r': e.preventDefault(); resetStructure(); break;
      case 'i': e.preventDefault(); bus.run('ignite', { type: 'ignition' }); break;
      case 'l': e.preventDefault(); bus.run('ignite', { type: 'launch' }); break;
      case 'n': e.preventDefault(); toggleLabels(); break;
      case 't': e.preventDefault(); toggleTheme(); break;
      case 'm': e.preventDefault(); toggleSound(); break;
      case ' ': e.preventDefault(); toggleAutoRotate(); break;
      case 'h': e.preventDefault(); openHelp(); break;
      case 'f': e.preventDefault(); toggleFullscreen(); break;
      case '1': bus.run('set_view', { preset: 'overview' }); break;
      case '2': bus.run('set_view', { preset: 'nozzle' }); break;
      case '3': bus.run('set_view', { preset: 'reactor' }); break;
      case '4': bus.run('set_view', { preset: 'base' }); break;
      default: break;
    }
  });

  // restore theme from last session
  try {
    const stored = localStorage.getItem('se01-theme');
    if (stored === 'light') setTheme('light');
  } catch (_) {}

  // remove boot screen
  finishBoot();
}

/* ================================================================== */
/*  Boot                                                               */
/* ================================================================== */

let bootTimer = null;
const bootMessages = [
  '正在建立结构数据链…',
  '校验 M120 锚栓阵列…',
  '装载七联支撑桁架…',
  '同步超导磁约束参数…',
  '编译等离子体点火序列…',
  '三维档案就绪',
];

function startBoot() {
  let p = 0;
  let messageIndex = 0;
  const bar = $('#boot-bar');
  const pct = $('#boot-pct');
  const status = $('#boot-status');
  bootTimer = setInterval(() => {
    p += 2 + Math.random() * 5;
    if (p > 100) p = 100;
    if (bar) bar.style.width = `${p}%`;
    if (pct) pct.textContent = `${String(Math.floor(p)).padStart(2, '0')}%`;
    const idx = Math.min(bootMessages.length - 1, Math.floor(p / 17));
    if (idx !== messageIndex) {
      messageIndex = idx;
      if (status) status.textContent = bootMessages[idx];
    }
    if (p >= 100) {
      clearInterval(bootTimer);
      setTimeout(() => {
        const boot = $('#boot');
        if (boot) boot.classList.add('done');
      }, 420);
    }
  }, 90);
}

function finishBoot() {
  // let the boot sequence complete naturally after heavy init
  if (!bootTimer) startBoot();
}

function showBootError(message) {
  const status = $('#boot-status');
  if (status) status.textContent = message;
  const boot = $('#boot');
  if (boot) boot.style.background = '#120707';
}

/* ================================================================== */
/*  Resize / render                                                    */
/* ================================================================== */

function onResize() {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(w, h, false);
  composer.setSize(w, h);
  ssaoPass.setSize(w, h);
  outlinePass.setSize(w, h);
}

window.addEventListener('resize', onResize);
window.addEventListener('orientationchange', () => setTimeout(onResize, 160));

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  updateCameraTween(dt);
  updatePartAnimations(dt);
  updateSimulation(dt);
  effects.update(dt, elapsed);

  // additional engine highlight reactivity while powered
  if (sim.active) {
    const flicker = 0.96 + Math.sin(elapsed * 22) * 0.025;
    bloomPass.strength = lerp(bloomPass.strength, state.bloomBase + sim.power * (state.theme === 'light' ? 0.1 : 0.2), Math.min(1, dt * 3));
    renderer.toneMappingExposure = lerp(renderer.toneMappingExposure, state.exposureBase + sim.power * 0.05, Math.min(1, dt * 3));
    state.simBoost = lerp(state.simBoost, sim.power, Math.min(1, dt * 4));
    engine.reactorLight.intensity *= (0.99 + 0.01 * flicker);
  } else {
    bloomPass.strength = lerp(bloomPass.strength, state.bloomBase, Math.min(1, dt * 2));
    renderer.toneMappingExposure = lerp(renderer.toneMappingExposure, state.exposureBase, Math.min(1, dt * 2));
    state.simBoost = lerp(state.simBoost, 0, Math.min(1, dt * 3));
  }

  controls.update();
  updateLabels();
  raycastHover();

  if (state.shake > 0.002) {
    state.shake *= Math.exp(-dt * 2.3);
    const s = state.shake;
    const ox = (Math.random() - 0.5) * s;
    const oy = (Math.random() - 0.5) * s;
    const oz = (Math.random() - 0.5) * s;
    camera.position.x += ox;
    camera.position.y += oy;
    camera.position.z += oz;
    composer.render();
    camera.position.x -= ox;
    camera.position.y -= oy;
    camera.position.z -= oz;
  } else {
    state.shake = 0;
    composer.render();
  }
}

/* ================================================================== */
/*  Init                                                               */
/* ================================================================== */

startBoot();
requestAnimationFrame(() => {
  try {
    setupUI();
    animate();
    onResize();
    // AI 指挥台：面板 DOM 自建，会话 id 与 app.js 共用
    let deck = null;
    try {
      deck = mountAgentDeck(bus, { sessionId: SESSION_ID, onSync: scheduleSync });
    } catch (err) {
      // 面板挂不上不能拖垮主场景
      console.error('[agent] 指挥台挂载失败', err);
    }
    // §13.1：页面加载后立即同步一次，覆盖服务端可能残留的陈旧快照
    postSync(getState());
    // expose a small handle for debugging / power users
    window.__SE01 = { scene, camera, renderer, controls, engine, effects, sim, state, composer, bloomPass, outlinePass, ssaoPass, deck };
    // precompile shaders while the boot cover is still visible
    renderer.compile(scene, camera);
  } catch (err) {
    console.error(err);
    showBootError('结构档案载入失败，请查看浏览器控制台。');
  }
});
