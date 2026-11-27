# PIXELFORGE // 8-BIT PIXEL LAB

一台带 CRT 外发光质感的 **8-bit 像素画编辑器 + 程序化像素生物生成器**。
原生 HTML5 Canvas、ES Modules、CSS，无 UI 框架、无运行时依赖。

## 运行（Windows 一键启动）

安装 Node.js 18+ 后，直接双击项目根目录的 **`start.bat`**。
它会启动本地服务并自动用默认浏览器打开 <http://127.0.0.1:5173/>。

关闭弹出的黑色服务器窗口即可停止服务。

也可以手动启动：

```bash
cd 生成器
npm run dev
```

不使用 npm 时：

```bash
node serve.mjs
# 或
python -m http.server 5173
```

> 不要直接双击 `index.html`。浏览器会拦截 `file://` 下的 ES Module 请求，必须通过本地 HTTP 服务访问。

## 功能

- **16×16 / 32×32** 像素画布，CRT 扫描线、像素网格与外发光。
- 画笔、橡皮擦、油漆桶（迭代式泛洪填充）、吸管。
- 指针拖拽时使用 Bresenham 插值，快速移动也不会断线。
- 左右镜像绘制、可选辅助网格、撤销 / 重做。
- PICO-8 16 色预设 + 自定义颜色。
- 导出透明背景 PNG，1× / 8× / 16× / 32× 最近邻放大。
- **本地生成算法**：输入字符串 → 稳定哈希 → 对称轮廓 + 值噪声 + 特征细节。同一个词永远得到同一只生物。
- **LLM 接口预留**：提供 OpenAI Chat Completions 兼容的 `fetch` 结构，可接 DeepSeek / OpenAI；返回的 16×16 JSON 矩阵会经过严格校验。

首次打开会生成一只示例生物，点击「清空」或直接绘制即可开始。

## 快捷键

| 键 | 功能 |
| --- | --- |
| `B` | 画笔 |
| `E` | 橡皮擦 |
| `F` | 油漆桶 |
| `I` | 吸管 |
| `G` | 显示 / 隐藏网格 |
| `M` | 左右镜像绘制 |
| `Ctrl/Cmd + Z` | 撤销 |
| `Ctrl/Cmd + Shift + Z` 或 `Ctrl/Cmd + Y` | 重做 |
| `Enter`（输入框内） | 生成 |

## 接入 LLM（可选）

打开 `src/ai.js`，填写：

```js
export const AI_CONFIG = Object.freeze({
  endpoint: 'https://api.deepseek.com/chat/completions',
  model: 'deepseek-chat',
  apiKey: '', // 在这里填入 Key
});
```

换成 OpenAI 兼容接口时，同时修改 `endpoint` 和 `model` 即可。

> **安全提示**：这是前端直连示例。API Key 会随静态文件发送给访问者，绝不能把生产环境长期密钥放在这里。正式部署时请通过你自己的后端 / Serverless Function 代理请求，并在服务端保存密钥。部分厂商的 API 也不允许浏览器跨域直连，同样需要代理。

## 代码结构

```text
.
├── index.html        # 页面结构与可访问性标记
├── styles.css        # CRT / 复古游戏机 UI
├── start.bat         # Windows 一键启动脚本
├── serve.mjs         # 零依赖本地静态服务器
└── src/
    ├── main.js       # 组装 Store / Renderer / UI
    ├── state.js      # 像素数据、工具、历史记录、状态订阅
    ├── renderer.js   # 离屏 Canvas、增量绘制、网格、hover、PNG 导出
    ├── generator.js  # 本地对称生物算法（哈希 + PRNG + 值噪声）
    ├── ai.js         # LLM 请求、16×16 矩阵解析与校验
    ├── palette.js    # PICO-8 调色板与颜色工具
    └── ui.js         # DOM 事件、快捷键、模式切换
```

### 性能说明

编辑器不运行 `requestAnimationFrame` / `setInterval` 重绘循环：

- 像素先绘制到与网格 1:1 的离屏 Canvas，再最近邻放大到显示 Canvas；
- 拖拽时仅对发生变化的格子做局部贴图，不整屏重绘；
- 网格 / hover 位于独立透明 Canvas，只在指针移动与视图状态变化时刷新；
- 大范围变化（生成、撤销、缩放）才触发一次全量重绘；
- 导出使用 `canvas.toDataURL("image/png")`，画面完全由本地像素数据构成，没有跨域图片，因此不会被 Canvas 污染。
