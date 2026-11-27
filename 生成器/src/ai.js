/**
 * LLM 接口层（模式 B，预留）
 * =========================
 * ⚠️ 请只在你自己的开发环境填写 API Key。
 * 浏览器端代码对任何访客都是可见的，把长期 Key 直接写进前端会泄露。
 * 生产环境请让后端 / Serverless Function 代理请求，前端只调用自己的代理地址。
 *
 * 这个请求体兼容 OpenAI Chat Completions 协议，可切换为：
 *   - DeepSeek: https://api.deepseek.com/chat/completions   model: deepseek-chat
 *   - OpenAI:   https://api.openai.com/v1/chat/completions  model: 你的模型名
 * 若服务端未开放 CORS，也需要使用代理。
 */

export const AI_CONFIG = Object.freeze({
  endpoint: 'https://api.deepseek.com/chat/completions',
  model: 'deepseek-chat',
  apiKey: '', // TODO: 在这里填入你的 API Key（务必先阅读上面的安全提示）
});

export function isAIConfigured() {
  return typeof AI_CONFIG.apiKey === 'string' && AI_CONFIG.apiKey.trim().length > 0;
}

export function getAIEndpointLabel() {
  try {
    return new URL(AI_CONFIG.endpoint).host;
  } catch {
    return '自定义接口';
  }
}

const SYSTEM_PROMPT = `You are an expert 8-bit pixel artist and game sprite designer.
Return ONLY a raw JSON two-dimensional array. Do not wrap it in markdown, do not add comments, and do not include any explanation.

The sprite canvas is exactly 16 columns wide and 16 rows tall (rows are top to bottom).
Every cell must be an integer palette index:
-1 = transparent
0 = black (#000000)
1 = dark blue (#1D2B53)
2 = dark purple (#7E2553)
3 = dark green (#008751)
4 = brown (#AB5236)
5 = dark gray (#5F574F)
6 = light gray (#C2C3C7)
7 = white (#FFF1E8)
8 = red (#FF004D)
9 = orange (#FFA300)
10 = yellow (#FFEC27)
11 = green (#00E436)
12 = blue (#29ADFF)
13 = lavender (#83769C)
14 = pink (#FF77A8)
15 = peach (#FFCCAA)

Rules:
- Make a readable, centered creature with a transparent background.
- Use a dark outline around the main silhouette.
- Make the creature exactly left-right mirror-symmetric.
- Leave at least a 1-cell transparent margin around the sprite.
- Use no more than 6 palette colors for a cohesive look.
- Fill roughly 30–55% of the canvas.
- Keep faces readable at 16×16: large eyes or a clear visor, and a simple mouth.
- Output 16 arrays, each containing 16 integers.`;

function coerceMatrix(raw, expectedSize) {
  const text = String(raw ?? '').trim();
  if (!text) throw new Error('LLM 返回了空内容');

  const cleaned = text
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  let parsed;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    // 兜底：从代码块/说明文字中截取第一个 JSON 数组或对象。
    const arrayMatch = cleaned.match(/\[[\s\S]*\]/);
    const objectMatch = cleaned.match(/\{[\s\S]*\}/);
    const candidate = arrayMatch?.[0] ?? objectMatch?.[0];
    if (!candidate) throw new Error('LLM 响应不是可解析的 JSON');
    try {
      parsed = JSON.parse(candidate);
    } catch {
      throw new Error('LLM 返回的 JSON 格式有误');
    }
  }

  const matrix = Array.isArray(parsed) ? parsed : parsed?.pixels ?? parsed?.matrix;
  if (!Array.isArray(matrix) || matrix.length !== expectedSize) {
    throw new Error(`LLM 矩阵应为 ${expectedSize}×${expectedSize}，实际行数不符`);
  }

  return matrix.map((row, rowIndex) => {
    if (!Array.isArray(row) || row.length !== expectedSize) {
      throw new Error(`LLM 第 ${rowIndex + 1} 行长度不是 ${expectedSize}`);
    }
    return row.map((cell, cellIndex) => {
      const value = typeof cell === 'string' ? Number(cell) : cell;
      if (!Number.isInteger(value) || value < -1 || value > 15) {
        throw new Error(`LLM 在 (${cellIndex}, ${rowIndex}) 返回了非法颜色索引：${cell}`);
      }
      return value;
    });
  });
}

/**
 * 请求 LLM 生成 16×16 调色板索引矩阵。
 * @param {string} prompt 用户输入
 * @param {{ signal?: AbortSignal, size?: number }} options
 * @returns {Promise<{ matrix: number[][], meta: object }>}
 */
export async function generateWithLLM(prompt, { signal, size = 16 } = {}) {
  if (!isAIConfigured()) {
    throw new Error('AI 接口未配置：请先在 src/ai.js 中填写 apiKey');
  }

  const userPrompt = String(prompt ?? '').trim();
  if (!userPrompt) throw new Error('请输入生成提示词');

  const response = await fetch(AI_CONFIG.endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${AI_CONFIG.apiKey}`,
    },
    body: JSON.stringify({
      model: AI_CONFIG.model,
      temperature: 0.85,
      max_tokens: 1300,
      messages: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: `Create a 16×16 pixel creature for this concept: "${userPrompt}". Return only the JSON 2D array.`,
        },
      ],
    }),
    signal,
  });

  if (!response.ok) {
    let detail = '';
    try {
      const payload = await response.json();
      detail = payload?.error?.message || payload?.message || '';
    } catch {
      // 忽略错误体解析失败，仅返回 HTTP 状态。
    }
    throw new Error(`LLM 请求失败（HTTP ${response.status}）${detail ? `：${detail}` : ''}`);
  }

  const payload = await response.json();
  const content = payload?.choices?.[0]?.message?.content;
  const matrix = coerceMatrix(content, size);

  return {
    matrix,
    meta: {
      prompt: userPrompt,
      seed: 'LLM',
      scheme: 'NEURAL',
      species: 'AI SPECIMEN',
      form: 'GENERATED',
      eyes: '—',
      symmetric: true,
      generator: 'LLM',
      model: AI_CONFIG.model,
    },
  };
}
