import { PixelStore } from './state.js';
import { PixelRenderer } from './renderer.js';
import { EditorUI } from './ui.js';
import { generateLocalSprite } from './generator.js';

const store = new PixelStore({ size: 16 });

const renderer = new PixelRenderer({
  store,
  canvas: document.getElementById('pixel-canvas'),
  overlay: document.getElementById('overlay-canvas'),
  screen: document.getElementById('canvas-screen'),
});

const ui = new EditorUI({ store, renderer });
ui.mount();

// 首次进入时展示一只示例生物；不会写入 undo 历史，随时可以清空。
const starter = generateLocalSprite('CYBER NEKO', { size: store.size });
store.loadPixels(
  starter.matrix,
  { ...starter.meta, prompt: 'CYBER NEKO', demo: true },
  { recordHistory: false },
);

// 方便在开发者工具中检查状态，同时避免污染全局函数命名。
window.PIXELFORGE = Object.freeze({ store, renderer, ui });
