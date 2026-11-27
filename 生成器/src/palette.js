/**
 * PICO-8 调色板 —— 整个应用共享的颜色数据。
 * 像素数据只保存调色板索引；颜色变更时重新渲染即可。
 */
export const PICO8 = Object.freeze([
  { name: 'BLACK', hex: '#000000' },
  { name: 'DARK BLUE', hex: '#1D2B53' },
  { name: 'DARK PURPLE', hex: '#7E2553' },
  { name: 'DARK GREEN', hex: '#008751' },
  { name: 'BROWN', hex: '#AB5236' },
  { name: 'DARK GRAY', hex: '#5F574F' },
  { name: 'LIGHT GRAY', hex: '#C2C3C7' },
  { name: 'WHITE', hex: '#FFF1E8' },
  { name: 'RED', hex: '#FF004D' },
  { name: 'ORANGE', hex: '#FFA300' },
  { name: 'YELLOW', hex: '#FFEC27' },
  { name: 'GREEN', hex: '#00E436' },
  { name: 'BLUE', hex: '#29ADFF' },
  { name: 'LAVENDER', hex: '#83769C' },
  { name: 'PINK', hex: '#FF77A8' },
  { name: 'PEACH', hex: '#FFCCAA' },
]);

export const PICO8_HEX = Object.freeze(PICO8.map((color) => color.hex));

/** PICO-8 为 0–15，自定义色占用索引 16。 */
export const CUSTOM_INDEX = 16;
export const TRANSPARENT = -1;
export const DEFAULT_CUSTOM_HEX = '#FF9DE2';

export function normalizeHex(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(trimmed)) return trimmed.toUpperCase();
  if (/^#[0-9a-f]{3}$/i.test(trimmed)) {
    return `#${trimmed[1]}${trimmed[1]}${trimmed[2]}${trimmed[2]}${trimmed[3]}${trimmed[3]}`.toUpperCase();
  }
  return null;
}

export function isColorIndex(value) {
  return Number.isInteger(value) && value >= TRANSPARENT && value <= CUSTOM_INDEX;
}

export function hexToRgba(hex, alpha = 1) {
  const normalized = normalizeHex(hex) || '#000000';
  const value = Number.parseInt(normalized.slice(1), 16);
  const r = (value >> 16) & 255;
  const g = (value >> 8) & 255;
  const b = value & 255;
  return `rgba(${r}, ${g}, ${b}, ${Math.max(0, Math.min(1, alpha))})`;
}

export function colorName(index) {
  if (index === CUSTOM_INDEX) return 'CUSTOM';
  return PICO8[index]?.name ?? 'TRANSPARENT';
}
