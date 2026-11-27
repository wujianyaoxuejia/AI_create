import {
  CUSTOM_INDEX,
  DEFAULT_CUSTOM_HEX,
  PICO8_HEX,
  TRANSPARENT,
  isColorIndex,
  normalizeHex,
} from './palette.js';

export const TOOLS = Object.freeze({
  PAINT: 'paint',
  ERASER: 'eraser',
  FILL: 'fill',
  EYEDROPPER: 'eyedropper',
});

export const GRID_SIZES = Object.freeze([16, 32]);
const MAX_HISTORY = 80;

function assertSize(size) {
  if (!GRID_SIZES.includes(size)) {
    throw new Error(`Unsupported canvas size: ${size}`);
  }
  return size;
}

function blankPixels(size) {
  return new Int16Array(size * size).fill(TRANSPARENT);
}

/**
 * 单向状态仓库：只负责数据与状态变更，不知道 DOM / Canvas 的存在。
 * - 'cells'：局部像素变化，Renderer 只重绘这些格子。
 * - 'all'：全量变化（撤销、缩放、生成、调色板修改等）。
 * - 'ui'：选中工具 / 网格开关等 UI 状态。
 */
export class PixelStore {
  #listeners = new Set();
  #history = [];
  #future = [];
  #strokeOpen = false;
  #strokeHasSnapshot = false;

  constructor({ size = 16 } = {}) {
    this.size = assertSize(size);
    this.pixels = blankPixels(this.size);
    this.palette = [...PICO8_HEX, DEFAULT_CUSTOM_HEX];
    this.selectedIndex = 7;
    this.tool = TOOLS.PAINT;
    this.showGrid = true;
    this.mirror = false;
    this.meta = null;
  }

  get selectedColor() {
    return this.palette[this.selectedIndex] ?? this.palette[7];
  }

  get customColor() {
    return this.palette[CUSTOM_INDEX];
  }

  get canUndo() {
    return this.#history.length > 0;
  }

  get canRedo() {
    return this.#future.length > 0;
  }

  get pixelCount() {
    let count = 0;
    for (let i = 0; i < this.pixels.length; i += 1) {
      if (this.pixels[i] !== TRANSPARENT) count += 1;
    }
    return count;
  }

  subscribe(listener) {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  }

  #emit(event) {
    for (const listener of this.#listeners) listener(event);
  }

  #snapshot() {
    return {
      size: this.size,
      pixels: this.pixels.slice(),
      meta: this.meta ? { ...this.meta } : null,
    };
  }

  #pushHistory() {
    this.#history.push(this.#snapshot());
    if (this.#history.length > MAX_HISTORY) this.#history.shift();
    this.#future.length = 0;
  }

  #ensureStrokeSnapshot() {
    if (!this.#strokeHasSnapshot) {
      this.#pushHistory();
      this.#strokeHasSnapshot = true;
    }
  }

  #applySnapshot(snapshot) {
    this.size = snapshot.size;
    this.pixels = snapshot.pixels.slice();
    this.meta = snapshot.meta ? { ...snapshot.meta } : null;
  }

  #abortOpenStroke() {
    this.#strokeOpen = false;
    this.#strokeHasSnapshot = false;
  }

  getPixel(x, y) {
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= this.size || y >= this.size) {
      return null;
    }
    return this.pixels[y * this.size + x];
  }

  beginStroke() {
    if (this.#strokeOpen) return;
    this.#strokeOpen = true;
    this.#strokeHasSnapshot = false;
  }

  endStroke() {
    this.#abortOpenStroke();
    this.#emit({ type: 'ui' });
  }

  /**
   * 批量绘制一次指针移动经过的格子。
   * 镜像模式会同时处理左右对称点；一次调用只发一个事件、一个 undo 快照。
   */
  paintMany(points, colorIndex = this.selectedIndex) {
    if (!isColorIndex(colorIndex) || !Array.isArray(points) || points.length === 0) {
      return 0;
    }

    if (!this.#strokeOpen) this.beginStroke();

    const seen = new Set();
    const changed = [];

    for (const point of points) {
      if (!point || !Number.isInteger(point.x) || !Number.isInteger(point.y)) continue;
      if (point.x < 0 || point.y < 0 || point.x >= this.size || point.y >= this.size) continue;

      for (const px of this.mirror ? [point.x, this.size - 1 - point.x] : [point.x]) {
        const offset = point.y * this.size + px;
        if (seen.has(offset) || this.pixels[offset] === colorIndex) continue;
        seen.add(offset);
        changed.push({ x: px, y: point.y, index: colorIndex, offset });
      }
    }

    if (changed.length === 0) return 0;
    this.#ensureStrokeSnapshot();

    for (const cell of changed) {
      this.pixels[cell.offset] = colorIndex;
    }

    this.#emit({
      type: 'cells',
      cells: changed.map(({ x, y, index }) => ({ x, y, index })),
      action: 'paint',
    });
    return changed.length;
  }

  /** 单点绘制是 paintMany 的便捷包装。 */
  paint(x, y, colorIndex = this.selectedIndex) {
    return this.paintMany([{ x, y }], colorIndex);
  }

  /**
   * 迭代式四邻域泛洪填充，避免大画布上的递归栈问题。
   */
  floodFill(x, y, colorIndex = this.selectedIndex) {
    if (!isColorIndex(colorIndex)) return 0;
    if (!Number.isInteger(x) || !Number.isInteger(y) || x < 0 || y < 0 || x >= this.size || y >= this.size) {
      return 0;
    }

    const target = this.pixels[y * this.size + x];
    if (target === colorIndex) return 0;

    this.#abortOpenStroke();

    const stack = [y * this.size + x];
    const visited = new Uint8Array(this.pixels.length);
    const changed = [];

    while (stack.length > 0) {
      const offset = stack.pop();
      if (visited[offset]) continue;
      visited[offset] = 1;
      if (this.pixels[offset] !== target) continue;

      changed.push(offset);
      const px = offset % this.size;
      const py = (offset / this.size) | 0;

      if (px > 0) stack.push(offset - 1);
      if (px < this.size - 1) stack.push(offset + 1);
      if (py > 0) stack.push(offset - this.size);
      if (py < this.size - 1) stack.push(offset + this.size);
    }

    if (changed.length === 0) return 0;
    this.#pushHistory();
    for (const offset of changed) this.pixels[offset] = colorIndex;

    this.#emit({
      type: 'cells',
      cells: changed.map((offset) => ({
        x: offset % this.size,
        y: (offset / this.size) | 0,
        index: colorIndex,
      })),
      action: 'fill',
    });
    return changed.length;
  }

  setTool(tool) {
    if (!Object.values(TOOLS).includes(tool) || tool === this.tool) return;
    this.tool = tool;
    this.#emit({ type: 'ui' });
  }

  setSelectedIndex(index) {
    if (!Number.isInteger(index) || index < 0 || index > CUSTOM_INDEX || index === this.selectedIndex) return;
    this.selectedIndex = index;
    this.#emit({ type: 'ui' });
  }

  setCustomColor(hex) {
    const normalized = normalizeHex(hex);
    if (!normalized || normalized === this.palette[CUSTOM_INDEX]) return;
    this.palette[CUSTOM_INDEX] = normalized;
    // 已有自定义色像素也可能需要刷新，因此全量重绘。
    this.#emit({ type: 'all', reason: 'palette' });
  }

  setShowGrid(show) {
    const next = Boolean(show);
    if (next === this.showGrid) return;
    this.showGrid = next;
    this.#emit({ type: 'ui' });
  }

  setMirror(mirror) {
    const next = Boolean(mirror);
    if (next === this.mirror) return;
    this.mirror = next;
    this.#emit({ type: 'ui' });
  }

  setSize(nextSize) {
    const size = assertSize(nextSize);
    if (size === this.size) return;

    this.#abortOpenStroke();
    this.#pushHistory();

    const oldSize = this.size;
    const oldPixels = this.pixels;
    const nextPixels = blankPixels(size);

    // 最近邻缩放：保留硬边像素感，16 → 32 时每个点变成 2×2 块。
    for (let y = 0; y < size; y += 1) {
      const sourceY = Math.min(oldSize - 1, Math.floor((y * oldSize) / size));
      for (let x = 0; x < size; x += 1) {
        const sourceX = Math.min(oldSize - 1, Math.floor((x * oldSize) / size));
        nextPixels[y * size + x] = oldPixels[sourceY * oldSize + sourceX];
      }
    }

    this.size = size;
    this.pixels = nextPixels;
    this.#emit({ type: 'all', reason: 'resize' });
  }

  loadPixels(matrix, meta = null, { recordHistory = true } = {}) {
    if (!Array.isArray(matrix) || matrix.length !== this.size) {
      throw new Error('像素矩阵尺寸与当前画布不一致');
    }

    this.#abortOpenStroke();
    if (recordHistory) this.#pushHistory();

    const next = blankPixels(this.size);
    for (let y = 0; y < this.size; y += 1) {
      const row = matrix[y];
      if (!Array.isArray(row) || row.length !== this.size) {
        throw new Error('像素矩阵必须是完整的正方形二维数组');
      }
      for (let x = 0; x < this.size; x += 1) {
        const value = row[x];
        next[y * this.size + x] = isColorIndex(value) ? value : TRANSPARENT;
      }
    }

    this.pixels = next;
    this.meta = meta ? { ...meta } : null;
    this.#emit({ type: 'all', reason: 'load' });
  }

  clear() {
    const hasContent = this.pixels.some((value) => value !== TRANSPARENT);
    if (!hasContent && !this.meta) return;

    this.#abortOpenStroke();
    this.#pushHistory();
    this.pixels.fill(TRANSPARENT);
    this.meta = null;
    this.#emit({ type: 'all', reason: 'clear' });
  }

  undo() {
    this.#abortOpenStroke();
    const snapshot = this.#history.pop();
    if (!snapshot) return false;
    this.#future.push(this.#snapshot());
    this.#applySnapshot(snapshot);
    this.#emit({ type: 'all', reason: 'undo' });
    return true;
  }

  redo() {
    this.#abortOpenStroke();
    const snapshot = this.#future.pop();
    if (!snapshot) return false;
    this.#history.push(this.#snapshot());
    this.#applySnapshot(snapshot);
    this.#emit({ type: 'all', reason: 'redo' });
    return true;
  }

  /** 供调色板 UI 使用，避免 UI 直接改数组。 */
  getPalette() {
    return [...PICO8_HEX, this.palette[CUSTOM_INDEX]];
  }
}
