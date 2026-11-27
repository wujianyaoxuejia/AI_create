import { TRANSPARENT, hexToRgba } from './palette.js';

const DISPLAY_SIZE = 640;

/**
 * 画布渲染器
 * ----------
 * - 只在 Store 变化时绘制，不跑 RAF / setInterval。
 * - 像素本身先画到 1:1 的离屏 Canvas，再最近邻放大；
 * - 拖拽绘制时只向离屏 Canvas / 主 Canvas 贴当前格子，避免整屏重绘。
 * - 网格与 hover 放在第二层透明 Canvas，互不干扰。
 */
export class PixelRenderer {
  constructor({ store, canvas, overlay, screen }) {
    this.store = store;
    this.canvas = canvas;
    this.overlay = overlay;
    this.screen = screen;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.overlayCtx = overlay.getContext('2d', { alpha: true });
    this.hover = null;

    this.canvas.width = DISPLAY_SIZE;
    this.canvas.height = DISPLAY_SIZE;
    this.overlay.width = DISPLAY_SIZE;
    this.overlay.height = DISPLAY_SIZE;

    this.ctx.imageSmoothingEnabled = false;
    this.overlayCtx.imageSmoothingEnabled = false;

    this.source = document.createElement('canvas');
    this.sourceCtx = this.source.getContext('2d', { alpha: true });
    this.source.width = store.size;
    this.source.height = store.size;
    this.sourceCtx.imageSmoothingEnabled = false;

    this.store.subscribe((event) => this.#handleEvent(event));
    this.renderAll();
  }

  #handleEvent(event) {
    if (event.type === 'cells') {
      // 泛洪填充可能一次改很多格，直接全量更新更划算。
      if (event.cells.length > (this.store.size * this.store.size) / 3) {
        this.renderAll();
      } else {
        this.#stampCells(event.cells);
      }
      return;
    }

    if (event.type === 'all') {
      this.renderAll();
      return;
    }

    if (event.type === 'ui') {
      this.drawOverlay();
    }
  }

  #ensureSourceSize() {
    if (this.source.width !== this.store.size || this.source.height !== this.store.size) {
      this.source.width = this.store.size;
      this.source.height = this.store.size;
      this.sourceCtx.imageSmoothingEnabled = false;
    }
  }

  #colorFor(index) {
    if (index === TRANSPARENT) return null;
    return this.store.palette[index] ?? null;
  }

  #stampCells(cells) {
    this.#ensureSourceSize();
    const size = this.store.size;
    const cellSize = DISPLAY_SIZE / size;
    const ctx = this.ctx;
    const sourceCtx = this.sourceCtx;
    ctx.imageSmoothingEnabled = false;

    for (const { x, y, index } of cells) {
      const color = this.#colorFor(index);
      sourceCtx.clearRect(x, y, 1, 1);
      if (color) {
        sourceCtx.fillStyle = color;
        sourceCtx.fillRect(x, y, 1, 1);
      }

      const dx = x * cellSize;
      const dy = y * cellSize;
      ctx.clearRect(dx, dy, cellSize, cellSize);
      if (color) {
        ctx.drawImage(this.source, x, y, 1, 1, dx, dy, cellSize, cellSize);
      }
    }

    this.drawOverlay();
  }

  renderAll() {
    this.#ensureSourceSize();
    const size = this.store.size;
    const sourceCtx = this.sourceCtx;

    sourceCtx.clearRect(0, 0, size, size);
    for (let y = 0; y < size; y += 1) {
      for (let x = 0; x < size; x += 1) {
        const index = this.store.pixels[y * size + x];
        const color = this.#colorFor(index);
        if (!color) continue;
        sourceCtx.fillStyle = color;
        sourceCtx.fillRect(x, y, 1, 1);
      }
    }

    this.ctx.clearRect(0, 0, DISPLAY_SIZE, DISPLAY_SIZE);
    this.ctx.imageSmoothingEnabled = false;
    this.ctx.drawImage(this.source, 0, 0, size, size, 0, 0, DISPLAY_SIZE, DISPLAY_SIZE);

    this.drawOverlay();
  }

  setHover(cell) {
    const previous = this.hover;
    if (previous?.x === cell?.x && previous?.y === cell?.y) return;
    this.hover = cell;
    this.drawOverlay();
  }

  cellFromClient(clientX, clientY) {
    const rect = this.screen.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const fx = (clientX - rect.left) / rect.width;
    const fy = (clientY - rect.top) / rect.height;
    if (fx < 0 || fy < 0 || fx >= 1 || fy >= 1) return null;

    const size = this.store.size;
    return {
      x: Math.min(size - 1, Math.floor(fx * size)),
      y: Math.min(size - 1, Math.floor(fy * size)),
    };
  }

  drawOverlay() {
    const size = this.store.size;
    const cell = DISPLAY_SIZE / size;
    const ctx = this.overlayCtx;

    ctx.clearRect(0, 0, DISPLAY_SIZE, DISPLAY_SIZE);

    if (this.store.showGrid) {
      // 1px 单元格辅助线 + 每 4 格一条稍亮的 major line
      for (let i = 1; i < size; i += 1) {
        const position = i * cell;
        const alpha = i % 4 === 0 ? 0.16 : 0.07;
        ctx.fillStyle = `rgba(224, 255, 236, ${alpha})`;
        ctx.fillRect(position, 0, 1, DISPLAY_SIZE);
        ctx.fillRect(0, position, DISPLAY_SIZE, 1);
      }
    }

    if (this.hover) {
      const { x, y } = this.hover;
      if (x >= 0 && x < size && y >= 0 && y < size) {
        const x0 = x * cell;
        const y0 = y * cell;
        const selected = this.store.selectedColor;
        const toolIsEraser = this.store.tool === 'eraser';

        ctx.fillStyle = toolIsEraser ? 'rgba(255, 255, 255, 0.10)' : hexToRgba(selected, 0.22);
        ctx.fillRect(x0, y0, cell, cell);

        ctx.lineWidth = 2;
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.strokeRect(x0 + 1, y0 + 1, cell - 2, cell - 2);

        if (this.store.mirror) {
          const mirroredX = size - 1 - x;
          if (mirroredX !== x) {
            const mx = mirroredX * cell;
            ctx.strokeStyle = 'rgba(105, 238, 255, 0.55)';
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);
            ctx.strokeRect(mx + 0.5, y0 + 0.5, cell - 1, cell - 1);
            ctx.setLineDash([]);
          }
        }
      }
    }
  }

  exportDataURL(scale = 16) {
    const safeScale = Math.max(1, Math.min(64, Math.floor(scale) || 1));
    const size = this.store.size;
    const output = document.createElement('canvas');
    output.width = size * safeScale;
    output.height = size * safeScale;

    const ctx = output.getContext('2d', { alpha: true });
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, output.width, output.height);
    // source 只包含程序生成/手绘像素，不加载跨域图片，toDataURL 不会被污染。
    ctx.drawImage(this.source, 0, 0, size, size, 0, 0, output.width, output.height);
    return output.toDataURL('image/png');
  }
}
