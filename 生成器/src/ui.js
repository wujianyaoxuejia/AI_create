import { TOOLS } from './state.js';
import { CUSTOM_INDEX, PICO8, TRANSPARENT, colorName } from './palette.js';
import { fitMatrix, generateLocalSprite } from './generator.js';
import {
  AI_CONFIG,
  generateWithLLM,
  getAIEndpointLabel,
  isAIConfigured,
} from './ai.js';

const TOOL_INFO = {
  [TOOLS.PAINT]: { label: 'PAINT', name: '画笔' },
  [TOOLS.ERASER]: { label: 'ERASER', name: '橡皮擦' },
  [TOOLS.FILL]: { label: 'FILL', name: '油漆桶' },
  [TOOLS.EYEDROPPER]: { label: 'PICKER', name: '吸管' },
};

const MODE_HINTS = {
  local: '哈希驱动的对称生物算法 · 无需联网 · 输入不同词语会得到不同物种',
};

function byId(id) {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing required element #${id}`);
  return element;
}

function makeFilename(prompt, fallback = 'PIXEL_SPRITE') {
  const safe = String(prompt || fallback)
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, '_')
    .slice(0, 24);
  return safe || fallback;
}

export class EditorUI {
  constructor({ store, renderer }) {
    this.store = store;
    this.renderer = renderer;
    this.mode = 'local';
    this.isGenerating = false;
    this.pointerActive = false;
    this.activePointerId = null;
    this.lastPaintCell = null;
    this.toastTimer = null;
    this.flashTimer = null;
    this.paletteButtons = [];

    this.dom = {
      canvasScreen: byId('canvas-screen'),
      pixelCanvas: byId('pixel-canvas'),
      overlayCanvas: byId('overlay-canvas'),
      monitor: byId('monitor'),
      spriteName: byId('sprite-name'),
      screenResolution: byId('screen-resolution'),
      coordReadout: byId('coord-readout'),
      hexReadout: byId('hex-readout'),
      toolReadout: byId('tool-readout'),
      pixelCount: byId('pixel-count'),
      currentColorSwatch: byId('current-color-swatch'),
      undoButton: byId('undo-button'),
      redoButton: byId('redo-button'),
      toolGrid: byId('tool-grid'),
      toolButtons: [...document.querySelectorAll('[data-tool]')],
      paletteGrid: byId('palette-grid'),
      customColorRow: byId('custom-color-row'),
      customColorInput: byId('custom-color-input'),
      customColorPreview: byId('custom-color-preview'),
      customHex: byId('custom-hex'),
      gridToggle: byId('grid-toggle'),
      mirrorToggle: byId('mirror-toggle'),
      sizeSwitch: byId('size-switch'),
      sizeButtons: [...document.querySelectorAll('[data-size]')],
      exportScale: byId('export-scale'),
      exportButton: byId('export-button'),
      exportNote: byId('export-note'),
      clearButton: byId('clear-button'),
      modeButtons: [...document.querySelectorAll('[data-mode]')],
      modeLocal: byId('mode-local'),
      modeAi: byId('mode-ai'),
      promptInput: byId('prompt-input'),
      suggestionRow: byId('suggestion-row'),
      generateButton: byId('generate-button'),
      generateLabel: byId('generate-label'),
      genStatus: byId('gen-status'),
      genMeta: byId('gen-meta'),
      generatorHint: byId('generator-hint'),
      engineDot: byId('engine-dot'),
      toast: byId('toast'),
      liveRegion: byId('live-region'),
    };
  }

  mount() {
    this.#buildPalette();
    this.#bindEvents();
    this.store.subscribe((event) => this.syncUI(event));
    this.syncUI();
    this.#refreshModeUI();
    this.#updateExportNote();
  }

  #buildPalette() {
    const fragment = document.createDocumentFragment();

    PICO8.forEach((color, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'swatch';
      button.dataset.index = String(index);
      button.style.setProperty('--swatch', color.hex);
      button.title = `${String(index).padStart(2, '0')} · ${color.name} · ${color.hex}`;
      button.setAttribute('aria-label', `${color.name}，色号 ${index}`);
      button.setAttribute('aria-pressed', 'false');
      button.addEventListener('click', () => this.store.setSelectedIndex(index));
      fragment.append(button);
      this.paletteButtons.push(button);
    });

    this.dom.paletteGrid.append(fragment);
  }

  #bindEvents() {
    this.dom.toolGrid.addEventListener('click', (event) => {
      const button = event.target.closest('[data-tool]');
      if (!button) return;
      this.store.setTool(button.dataset.tool);
    });

    this.dom.gridToggle.addEventListener('click', () => {
      this.store.setShowGrid(!this.store.showGrid);
    });

    this.dom.mirrorToggle.addEventListener('click', () => {
      this.store.setMirror(!this.store.mirror);
    });

    this.dom.customColorInput.addEventListener('input', () => {
      this.store.setCustomColor(this.dom.customColorInput.value);
      this.store.setSelectedIndex(CUSTOM_INDEX);
    });

    this.dom.sizeSwitch.addEventListener('click', (event) => {
      const button = event.target.closest('[data-size]');
      if (!button) return;
      const nextSize = Number(button.dataset.size);
      if (nextSize === this.store.size) return;
      this.renderer.setHover(null);
      this.#resetCoords();
      this.store.setSize(nextSize);
      this.showToast(`${nextSize}×${nextSize} 网格已启用 · 像素已重采样，可撤销`);
    });

    this.dom.exportScale.addEventListener('change', () => this.#updateExportNote());

    this.dom.clearButton.addEventListener('click', () => {
      if (this.isGenerating) return;
      if (this.store.pixelCount === 0 && !this.store.meta) {
        this.showToast('画布已经是空的');
        return;
      }
      this.store.clear();
      this.showToast('画布已清空 · Ctrl+Z 可撤销');
    });

    this.dom.exportButton.addEventListener('click', () => this.#exportPNG());

    this.dom.undoButton.addEventListener('click', () => {
      this.store.undo();
    });

    this.dom.redoButton.addEventListener('click', () => {
      this.store.redo();
    });

    this.dom.modeButtons.forEach((button) => {
      button.addEventListener('click', () => {
        if (this.isGenerating) return;
        this.#setMode(button.dataset.mode);
      });
    });

    this.dom.generateButton.addEventListener('click', () => this.#generate());
    this.dom.promptInput.addEventListener('keydown', (event) => {
      if (event.key !== 'Enter' || event.isComposing) return;
      event.preventDefault();
      this.#generate();
    });

    this.dom.suggestionRow.addEventListener('click', (event) => {
      const button = event.target.closest('[data-prompt]');
      if (!button || this.isGenerating) return;
      this.dom.promptInput.value = button.dataset.prompt;
      this.#generate();
    });

    const screen = this.dom.canvasScreen;
    screen.addEventListener('pointerdown', (event) => this.#pointerDown(event));
    screen.addEventListener('pointermove', (event) => this.#pointerMove(event));
    screen.addEventListener('pointerup', (event) => this.#pointerUp(event));
    screen.addEventListener('pointercancel', (event) => this.#pointerUp(event));
    screen.addEventListener('pointerleave', () => {
      if (!this.pointerActive) {
        this.renderer.setHover(null);
        this.#resetCoords();
      }
    });
    screen.addEventListener('contextmenu', (event) => event.preventDefault());
    window.addEventListener('pointerup', (event) => this.#pointerUp(event));
    window.addEventListener('blur', () => this.#stopPointer());

    document.addEventListener('keydown', (event) => this.#handleShortcut(event));
  }

  syncUI(event = { type: 'all' }) {
    const state = this.store;

    // 单个笔触的每一格更新只刷新必要指标；完整 UI 同步留给 pointerup。
    if (event.type === 'cells') {
      this.dom.undoButton.disabled = !state.canUndo;
      this.dom.redoButton.disabled = !state.canRedo;
      this.dom.pixelCount.textContent = String(state.pixelCount).padStart(3, '0');
      return;
    }
    const selected = state.selectedColor;

    this.dom.hexReadout.textContent = selected.toUpperCase();
    this.dom.currentColorSwatch.style.background = selected;
    this.dom.toolReadout.textContent = TOOL_INFO[state.tool]?.label ?? 'PAINT';
    this.dom.pixelCount.textContent = String(state.pixelCount).padStart(3, '0');
    this.dom.undoButton.disabled = !state.canUndo;
    this.dom.redoButton.disabled = !state.canRedo;
    this.dom.spriteName.textContent = this.#spriteFilename();

    this.dom.toolButtons.forEach((button) => {
      const active = button.dataset.tool === state.tool;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    this.paletteButtons.forEach((button) => {
      const active = Number(button.dataset.index) === state.selectedIndex;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    this.dom.customColorRow.classList.toggle('is-active', state.selectedIndex === CUSTOM_INDEX);
    this.dom.customColorPreview.style.background = state.customColor;
    this.dom.customHex.textContent = state.customColor;
    if (this.dom.customColorInput.value.toLowerCase() !== state.customColor.toLowerCase()) {
      this.dom.customColorInput.value = state.customColor.toLowerCase();
    }

    this.dom.gridToggle.classList.toggle('is-on', state.showGrid);
    this.dom.gridToggle.setAttribute('aria-pressed', String(state.showGrid));
    this.dom.mirrorToggle.classList.toggle('is-on', state.mirror);
    this.dom.mirrorToggle.setAttribute('aria-pressed', String(state.mirror));

    this.dom.sizeButtons.forEach((button) => {
      const active = Number(button.dataset.size) === state.size;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', String(active));
    });

    this.dom.screenResolution.textContent = `${state.size}×${state.size}`;
    this.dom.canvasScreen.setAttribute(
      'aria-label',
      `${state.size} 乘 ${state.size} 像素绘图画布。使用画笔拖动绘制，可用油漆桶填充，吸管取色。`,
    );

    const meta = state.meta;
    if (meta) {
      this.dom.genMeta.textContent =
        meta.generator === 'LLM'
          ? `MODEL ${String(meta.model || 'LLM').toUpperCase()}`
          : `SEED ${meta.seed}`;
    } else {
      this.dom.genMeta.textContent = 'SEED ----';
    }

    this.#updateExportNote();
  }

  #spriteFilename() {
    const meta = this.store.meta;
    if (!meta) return 'UNTITLED_01.PXL';
    return `${makeFilename(meta.prompt, meta.species || 'SPRITE')}.PXL`;
  }

  #updateExportNote() {
    const scale = Number(this.dom.exportScale.value) || 16;
    const output = this.store.size * scale;
    this.dom.exportNote.textContent = `透明背景 · ${output} × ${output} px`;
  }

  #handleShortcut(event) {
    if (event.repeat) return;

    const target = event.target;
    const isEditable =
      target instanceof HTMLElement &&
      (target.matches('input, textarea, select') || target.isContentEditable);
    if (isEditable) return;

    const modifier = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();

    if (modifier) {
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) this.store.redo();
        else this.store.undo();
      } else if (key === 'y') {
        event.preventDefault();
        this.store.redo();
      }
      return;
    }

    if (event.altKey) return;

    switch (key) {
      case 'b':
        this.store.setTool(TOOLS.PAINT);
        break;
      case 'e':
        this.store.setTool(TOOLS.ERASER);
        break;
      case 'f':
        this.store.setTool(TOOLS.FILL);
        break;
      case 'i':
        this.store.setTool(TOOLS.EYEDROPPER);
        break;
      case 'g':
        this.store.setShowGrid(!this.store.showGrid);
        break;
      case 'm':
        this.store.setMirror(!this.store.mirror);
        break;
      default:
        return;
    }

    event.preventDefault();
  }

  #pointerDown(event) {
    if (this.isGenerating) return;
    if (event.button !== 0) return;

    const cell = this.renderer.cellFromClient(event.clientX, event.clientY);
    if (!cell) return;

    event.preventDefault();
    this.dom.canvasScreen.focus({ preventScroll: true });
    this.renderer.setHover(cell);
    this.#updateCoords(cell);

    const tool = this.store.tool;
    if (tool === TOOLS.EYEDROPPER) {
      this.#pickColor(cell);
      return;
    }

    if (tool === TOOLS.FILL) {
      const count = this.store.floodFill(cell.x, cell.y, this.store.selectedIndex);
      if (count > 0) {
        this.showToast(`油漆桶填充 ${count} 像素`);
        this.#flashScreen();
      }
      return;
    }

    this.pointerActive = true;
    this.activePointerId = event.pointerId;
    this.lastPaintCell = cell;
    try {
      this.dom.canvasScreen.setPointerCapture(event.pointerId);
    } catch {
      // 某些触摸实现不支持捕获；window 上的 pointerup 仍会负责收尾。
    }

    this.store.beginStroke();
    const colorIndex = tool === TOOLS.ERASER ? TRANSPARENT : this.store.selectedIndex;
    this.store.paint(cell.x, cell.y, colorIndex);
  }

  #pointerMove(event) {
    const cell = this.renderer.cellFromClient(event.clientX, event.clientY);
    this.renderer.setHover(cell);

    if (cell) this.#updateCoords(cell);
    else this.#resetCoords();

    if (!this.pointerActive || this.isGenerating) return;
    if (event.pointerId !== this.activePointerId) return;
    if (!cell || !this.lastPaintCell) return;
    if (cell.x === this.lastPaintCell.x && cell.y === this.lastPaintCell.y) return;

    const tool = this.store.tool;
    if (tool !== TOOLS.PAINT && tool !== TOOLS.ERASER) return;
    const colorIndex = tool === TOOLS.ERASER ? TRANSPARENT : this.store.selectedIndex;

    this.#paintLine(this.lastPaintCell, cell, colorIndex);
    this.lastPaintCell = cell;
  }

  #pointerUp(event) {
    if (this.activePointerId !== null && event.pointerId !== this.activePointerId) return;
    this.#stopPointer();
    if (event.pointerType && event.pointerType !== 'mouse') {
      this.renderer.setHover(null);
      this.#resetCoords();
    }
  }

  #stopPointer() {
    if (!this.pointerActive && this.activePointerId === null) return;
    this.pointerActive = false;
    this.lastPaintCell = null;
    if (this.activePointerId !== null) {
      try {
        this.dom.canvasScreen.releasePointerCapture(this.activePointerId);
      } catch {
        // 指针捕获可能已经由浏览器释放。
      }
    }
    this.activePointerId = null;
    this.store.endStroke();
  }

  #paintLine(from, to, colorIndex) {
    let x0 = from.x;
    let y0 = from.y;
    const x1 = to.x;
    const y1 = to.y;
    const dx = Math.abs(x1 - x0);
    const stepX = x0 < x1 ? 1 : -1;
    const dy = -Math.abs(y1 - y0);
    const stepY = y0 < y1 ? 1 : -1;
    let error = dx + dy;
    const points = [];

    while (true) {
      points.push({ x: x0, y: y0 });
      if (x0 === x1 && y0 === y1) break;
      const doubled = 2 * error;
      if (doubled >= dy) {
        error += dy;
        x0 += stepX;
      }
      if (doubled <= dx) {
        error += dx;
        y0 += stepY;
      }
    }

    // 用一次批量提交代替逐个格子触发事件，快速拖拽时更省。
    this.store.paintMany(points, colorIndex);
  }

  #pickColor(cell) {
    const index = this.store.getPixel(cell.x, cell.y);
    if (index === null) return;
    if (index === TRANSPARENT) {
      this.showToast('这个像素是透明的 · 使用橡皮擦可回到透明');
      return;
    }

    this.store.setSelectedIndex(index);
    const color = this.store.palette[index];
    this.showToast(`吸管取色 · ${colorName(index)} ${color}`, 'success', 1500);
  }

  #updateCoords(cell) {
    this.dom.coordReadout.textContent = `${String(cell.x).padStart(2, '0')},${String(cell.y).padStart(2, '0')}`;
  }

  #resetCoords() {
    this.dom.coordReadout.textContent = '--,--';
  }

  #exportPNG() {
    try {
      const scale = Number(this.dom.exportScale.value) || 16;
      const dataUrl = this.renderer.exportDataURL(scale);
      const meta = this.store.meta;
      const seed = meta?.seed && meta.seed !== 'LLM' ? meta.seed : 'LLM';
      const base = makeFilename(meta?.prompt, 'PIXEL_SPRITE');
      const outputSize = this.store.size * scale;
      const link = document.createElement('a');
      link.href = dataUrl;
      link.download = `pixelforge_${base}_${this.store.size}px@${scale}x_${seed}.png`;
      link.rel = 'noopener';
      link.click();
      this.showToast(`PNG 已导出 · ${outputSize} × ${outputSize} px · 透明背景`, 'success', 3200);
    } catch (error) {
      this.showToast(`导出失败：${error.message}`, 'error', 4000);
    }
  }

  #setMode(mode) {
    if (mode !== 'local' && mode !== 'ai') return;
    this.mode = mode;
    this.#refreshModeUI();
  }

  #refreshModeUI() {
    const isAI = this.mode === 'ai';
    this.dom.modeLocal.classList.toggle('is-active', !isAI);
    this.dom.modeLocal.setAttribute('aria-pressed', String(!isAI));
    this.dom.modeAi.classList.toggle('is-active', isAI);
    this.dom.modeAi.setAttribute('aria-pressed', String(isAI));
    this.dom.engineDot.classList.remove('is-error');
    this.dom.engineDot.classList.toggle('is-ai', isAI);
    this.dom.generatorHint.classList.remove('is-error', 'is-warning');
    this.dom.generateLabel.textContent = isAI ? '调用 LLM 生成' : '锻造像素生物';

    if (!isAI) {
      this.dom.genStatus.textContent = 'LOCAL ENGINE · READY';
      this.dom.generatorHint.textContent = MODE_HINTS.local;
      return;
    }

    if (isAIConfigured()) {
      this.dom.genStatus.textContent = 'LLM LINK · READY';
      this.dom.generatorHint.textContent = `接口就绪：${AI_CONFIG.model} via ${getAIEndpointLabel()}。输出会被校验为严格的 16×16 调色板矩阵。`;
    } else {
      this.dom.genStatus.textContent = 'LLM LINK · KEY REQUIRED';
      this.dom.generatorHint.classList.add('is-warning');
      this.dom.generatorHint.textContent =
        '在线模式需要 API Key：编辑 src/ai.js 的 AI_CONFIG.apiKey。浏览器直连可能暴露密钥并触发 CORS，生产环境请使用服务端代理。';
    }
  }

  #setStatus(text, { error = false, ai = this.mode === 'ai' } = {}) {
    this.dom.genStatus.textContent = text;
    this.dom.engineDot.classList.toggle('is-error', error);
    this.dom.engineDot.classList.toggle('is-ai', ai && !error);
  }

  #setGenerating(loading) {
    this.isGenerating = loading;
    this.dom.generateButton.disabled = loading;
    this.dom.generateButton.classList.toggle('is-loading', loading);
    this.dom.generateButton.setAttribute('aria-busy', String(loading));
    this.dom.modeButtons.forEach((button) => {
      button.disabled = loading;
    });

    if (loading) {
      this.dom.generateLabel.textContent = this.mode === 'ai' ? '正在呼叫模型…' : '正在合成…';
    } else {
      this.dom.generateLabel.textContent = this.mode === 'ai' ? '调用 LLM 生成' : '锻造像素生物';
    }
  }

  async #generate() {
    if (this.isGenerating) return;

    const prompt = this.dom.promptInput.value.trim();
    if (!prompt) {
      this.dom.promptInput.focus();
      this.showToast('先输入一个生物代号，例如：赛博朋克猫', 'error');
      return;
    }

    if (this.mode === 'ai' && !isAIConfigured()) {
      this.#setStatus('LLM LINK · KEY REQUIRED', { error: true });
      this.dom.generatorHint.classList.remove('is-error');
      this.dom.generatorHint.classList.add('is-warning');
      this.dom.generatorHint.textContent =
        'API Key 为空。打开 src/ai.js，填写 AI_CONFIG.apiKey；同时注意浏览器端密钥安全与接口 CORS 限制。';
      this.showToast('AI 接口尚未配置：请在 src/ai.js 填写 API Key', 'error', 5000);
      return;
    }

    this.#setGenerating(true);
    this.dom.generatorHint.classList.remove('is-warning', 'is-error');

    try {
      if (this.mode === 'local') {
        const result = generateLocalSprite(prompt, { size: 16 });
        const matrix = fitMatrix(result.matrix, this.store.size);
        this.store.loadPixels(matrix, result.meta);
        this.#setStatus('LOCAL ENGINE · SPRITE FORGED', { ai: false });
        this.dom.generatorHint.textContent = `${result.meta.species} · ${result.meta.form} · ${result.meta.eyes === 'VISOR' ? 'VISOR' : `${result.meta.eyes} ${result.meta.eyes === 1 ? 'EYE' : 'EYES'}`} · 左右对称`;
        this.#flashScreen();
        this.showToast(`锻造完成 · ${prompt} · SEED ${result.meta.seed}`, 'success', 2800);
        this.#announce(`已生成像素生物：${prompt}，种子 ${result.meta.seed}`);
      } else {
        this.#setStatus('LLM LINK · FORGING…', { ai: true });
        const controller = new AbortController();
        const timeoutId = window.setTimeout(() => controller.abort(), 30000);

        try {
          const result = await generateWithLLM(prompt, { signal: controller.signal, size: 16 });
          const matrix = fitMatrix(result.matrix, this.store.size);
          this.store.loadPixels(matrix, result.meta);
          this.#setStatus('LLM LINK · SPRITE RECEIVED', { ai: true });
          this.dom.generatorHint.textContent = `已通过 ${AI_CONFIG.model} 获取 16×16 矩阵 · ${AI_CONFIG.endpoint}`;
          this.#flashScreen();
          this.showToast(`AI 生物已接入 · ${prompt}`, 'success', 3000);
          this.#announce(`AI 已生成像素生物：${prompt}`);
        } catch (error) {
          if (error?.name === 'AbortError') {
            throw new Error('LLM 请求超时（30 秒）或已取消');
          }
          throw error;
        } finally {
          window.clearTimeout(timeoutId);
        }
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : '生成失败';
      this.#setStatus(this.mode === 'ai' ? 'LLM LINK · ERROR' : 'LOCAL ENGINE · ERROR', {
        error: true,
        ai: this.mode === 'ai',
      });
      this.dom.generatorHint.textContent = message;
      this.dom.generatorHint.classList.add('is-error');
      this.showToast(message, 'error', 5200);
      this.#announce(`生成失败：${message}`);
    } finally {
      this.#setGenerating(false);
    }
  }

  #flashScreen() {
    const screen = this.dom.canvasScreen;
    screen.classList.remove('is-forging');
    void screen.offsetWidth;
    screen.classList.add('is-forging');
    window.clearTimeout(this.flashTimer);
    this.flashTimer = window.setTimeout(() => screen.classList.remove('is-forging'), 700);
  }

  showToast(message, type = 'info', duration = 2600) {
    window.clearTimeout(this.toastTimer);
    this.dom.toast.textContent = message;
    this.dom.toast.className = `toast is-visible${type === 'error' ? ' is-error' : ''}`;
    this.toastTimer = window.setTimeout(() => {
      this.dom.toast.classList.remove('is-visible');
    }, duration);
  }

  #announce(message) {
    this.dom.liveRegion.textContent = '';
    window.setTimeout(() => {
      this.dom.liveRegion.textContent = message;
    }, 20);
  }
}
