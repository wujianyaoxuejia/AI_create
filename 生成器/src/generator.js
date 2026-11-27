/**
 * 本地程序化精灵生成器
 * ---------------------
 * 同一个输入永远得到同一只生物：
 *   字符串哈希 → 特征判定 → 对称轮廓 + 值噪声 + 细节规则
 * 所有随机决策都由 seeded PRNG 驱动，不使用 Math.random。
 */

const SOURCE_SIZE = 16;
const CENTER = SOURCE_SIZE / 2;

const SCHEMES = Object.freeze({
  toxic: {
    key: 'toxic',
    label: 'TOXIC',
    body: 11,
    shade: 3,
    light: 10,
    accent: 9,
    outline: 0,
  },
  slime: {
    key: 'slime',
    label: 'OOZE',
    body: 11,
    shade: 3,
    light: 6,
    accent: 10,
    outline: 0,
  },
  ember: {
    key: 'ember',
    label: 'EMBER',
    body: 8,
    shade: 2,
    light: 14,
    accent: 9,
    outline: 0,
  },
  cyber: {
    key: 'cyber',
    label: 'CYBER',
    body: 6,
    shade: 5,
    light: 7,
    accent: 12,
    outline: 0,
  },
  ghost: {
    key: 'ghost',
    label: 'SPECTRAL',
    body: 13,
    shade: 1,
    light: 7,
    accent: 14,
    outline: 0,
  },
  magma: {
    key: 'magma',
    label: 'MAGMA',
    body: 9,
    shade: 4,
    light: 10,
    accent: 8,
    outline: 0,
  },
  candy: {
    key: 'candy',
    label: 'CANDY',
    body: 14,
    shade: 2,
    light: 15,
    accent: 12,
    outline: 0,
  },
  frost: {
    key: 'frost',
    label: 'FROST',
    body: 12,
    shade: 1,
    light: 7,
    accent: 14,
    outline: 0,
  },
  void: {
    key: 'void',
    label: 'VOID',
    body: 5,
    shade: 1,
    light: 13,
    accent: 8,
    outline: 0,
  },
});

const SCHEME_KEYS = Object.keys(SCHEMES);

const KEYWORDS = {
  cat: ['猫', '喵', 'cat', 'kitty', 'feline', 'neko'],
  alien: ['外星', '异形', 'alien', 'ufo', 'xeno', 'cosmic'],
  cyber: ['赛博', '朋克', '机械', '机甲', '机器', '网络', 'cyber', 'robot', 'robotic', 'mecha', 'android', 'bionic'],
  slime: ['史莱姆', '黏液', '粘液', '软泥', 'slime', 'jelly', 'goo', 'gel'],
  ghost: ['幽灵', '鬼魂', '幽灵', 'ghost', 'spirit', 'phantom', 'boo'],
  dragon: ['龙', 'dragon', 'dino', '恐龙', 'lizard', '蜥蜴', 'reptile'],
  bird: ['鸟', '猫头鹰', '乌鸦', 'bird', 'owl', 'crow', 'raven', 'chick'],
};

const COLOR_HINTS = [
  { test: ['绿', 'green'], scheme: 'toxic' },
  { test: ['红', 'red', 'crimson'], scheme: 'ember' },
  { test: ['蓝', 'blue', 'azure'], scheme: 'frost' },
  { test: ['粉', 'pink', 'rose'], scheme: 'candy' },
  { test: ['紫', 'purple', 'violet'], scheme: 'ghost' },
  { test: ['金', '黄', 'gold', 'yellow'], scheme: 'magma' },
  { test: ['青', 'cyan', 'neon'], scheme: 'cyber' },
  { test: ['黑', 'black', 'dark'], scheme: 'void' },
  { test: ['白', 'white', 'silver'], scheme: 'frost' },
  { test: ['橙', '火', 'orange', 'fire', 'flame'], scheme: 'magma' },
];

const FORM_LABELS = {
  beast: 'BEAST',
  blob: 'BLOB',
  wisp: 'WISP',
  chrome: 'MACHINE',
  alien: 'XENO',
  brute: 'BRUTE',
};

const TAG_LABELS = {
  cat: 'NEKO',
  alien: 'ALIEN',
  cyber: 'CYBER',
  slime: 'SLIME',
  ghost: 'GHOST',
  dragon: 'DRAGON',
  bird: 'AVIAN',
};

export function hashString(value) {
  let hash = 2166136261;
  for (const char of String(value)) {
    hash ^= char.codePointAt(0);
    hash = Math.imul(hash, 16777619);
  }
  hash += hash << 13;
  hash ^= hash >>> 7;
  hash += hash << 3;
  hash ^= hash >>> 17;
  hash += hash << 5;
  return hash >>> 0;
}

function mulberry32(seed) {
  let state = seed >>> 0;
  return function random() {
    state = (state + 0x6d2b79f5) | 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(x, y, seed) {
  let hash = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 4294967295;
}

/** 平滑二维值噪声，用来让轮廓和纹理不再像机械椭圆。 */
function valueNoise(x, y, seed) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const n00 = hash2D(x0, y0, seed);
  const n10 = hash2D(x0 + 1, y0, seed);
  const n01 = hash2D(x0, y0 + 1, seed);
  const n11 = hash2D(x0 + 1, y0 + 1, seed);

  const top = n00 + (n10 - n00) * sx;
  const bottom = n01 + (n11 - n01) * sx;
  return top + (bottom - top) * sy;
}

function detectFeatures(prompt) {
  const haystack = prompt.toLowerCase();
  const features = {};

  for (const [key, words] of Object.entries(KEYWORDS)) {
    features[key] = words.some((word) => haystack.includes(word));
  }

  const colorHint = COLOR_HINTS.find((hint) => hint.test.some((word) => haystack.includes(word)));
  features.colorScheme = colorHint?.scheme ?? null;

  return features;
}

function pickScheme(features, random) {
  if (features.colorScheme) return SCHEMES[features.colorScheme];

  if (features.cyber) return SCHEMES.cyber;
  if (features.alien) return SCHEMES.toxic;
  if (features.ghost) return SCHEMES.ghost;
  if (features.dragon) return SCHEMES.magma;
  if (features.slime) return SCHEMES.slime;
  if (features.cat) return SCHEMES.ember;
  if (features.bird) return SCHEMES.frost;

  return SCHEMES[SCHEME_KEYS[Math.floor(random() * SCHEME_KEYS.length)]];
}

function pickForm(features, random) {
  if (features.cat) return 'beast';
  if (features.slime) return 'blob';
  if (features.ghost) return 'wisp';
  if (features.cyber) return 'chrome';
  if (features.alien) return random() < 0.6 ? 'alien' : 'blob';
  if (features.dragon) return 'brute';
  if (features.bird) return 'beast';

  return ['beast', 'blob', 'brute', 'wisp'][Math.floor(random() * 4)];
}

function buildPlan(features, random) {
  const scheme = pickScheme(features, random);
  const form = pickForm(features, random);

  const ears = features.cat || (!features.alien && !features.slime && random() < 0.2);
  const horns = !ears && (features.dragon || random() < 0.18);
  const antenna =
    !ears &&
    !horns &&
    (features.cyber || features.alien || random() < 0.22);
  const visor =
    features.cyber && (features.cat ? random() < 0.32 : random() < 0.72);

  let eyes = 2;
  if (!visor) {
    if (features.alien) eyes = random() < 0.72 ? 3 : 1;
    else if (features.slime) eyes = random() < 0.65 ? 1 : 2;
    else if (features.cat) eyes = 2;
    else if (features.ghost) eyes = random() < 0.32 ? 3 : 2;
    else eyes = random() < 0.14 ? 1 : random() < 0.25 ? 3 : 2;
  }

  const mouth = features.cat || features.dragon
    ? 'fang'
    : features.ghost
      ? 'wavy'
      : random() < 0.48
        ? 'fang'
        : 'smile';

  const tags = [];
  for (const [key, label] of Object.entries(TAG_LABELS)) {
    if (features[key]) tags.push(label);
  }
  if (tags.length === 0) tags.push(FORM_LABELS[form] ?? 'SPECIMEN');

  return {
    scheme,
    form,
    ears,
    horns,
    antenna,
    wings: features.bird,
    visor,
    eyes,
    mouth,
    tags,
    angular: features.cyber ? 2.8 : form === 'chrome' ? 3.1 : 2,
  };
}

function createGeometry(plan, random) {
  const isBlob = plan.form === 'blob';
  const isAlien = plan.form === 'alien';
  const isWisp = plan.form === 'wisp';
  const isChrome = plan.form === 'chrome' || plan.angular > 2.5;

  const topRoom = plan.ears || plan.horns || plan.antenna ? 0.55 : 0.2;

  return {
    headCY: 5.75 + random() * 0.65 + (isBlob ? 0.5 : 0),
    headRX: (isAlien ? 3.65 : 3.85) + random() * 0.65,
    headRY: (isChrome ? 3.0 : 3.1) + random() * 0.55 - topRoom * 0.15,
    bodyCY: 10.0 + random() * 0.55,
    bodyRX: (isBlob ? 4.55 : 4.25) + random() * 0.6,
    bodyRY: 3.05 + random() * 0.6 + (isWisp ? 0.25 : 0),
    footY: 14,
  };
}

function makeSymmetricSetter(mask, special) {
  return function set(x, y, tag = null) {
    for (const px of [x, SOURCE_SIZE - 1 - x]) {
      if (px < 0 || px >= SOURCE_SIZE || y < 0 || y >= SOURCE_SIZE) continue;
      const index = y * SOURCE_SIZE + px;
      mask[index] = 1;
      if (tag) special[index] = tag;
    }
  };
}

function carve(mask, x, y) {
  for (const px of [x, SOURCE_SIZE - 1 - x]) {
    if (px < 0 || px >= SOURCE_SIZE || y < 0 || y >= SOURCE_SIZE) continue;
    mask[y * SOURCE_SIZE + px] = 0;
  }
}

function addAppendages(plan, geometry, mask, special, random, setSym) {
  const headLeft = Math.max(2, Math.round(CENTER - geometry.headRX));
  const headTop = Math.max(1, Math.round(geometry.headCY - geometry.headRY));
  const baseY = Math.min(5, Math.max(3, headTop + 1));

  if (plan.ears) {
    // 更明显的三角猫耳：宽底 + 向上收窄，尖端略微向外探出。
    const earBaseY = Math.min(6, Math.max(3, baseY + 1));
    const earOuter = Math.max(1, headLeft - 1);
    for (let level = 0; level < 4; level += 1) {
      const y = earBaseY - level;
      for (let x = earOuter; x <= earOuter + (3 - level); x += 1) {
        setSym(x, y, 'ear');
      }
    }
  }

  if (plan.horns) {
    const hornX = Math.max(2, headLeft - 1);
    const hornY = Math.max(2, baseY);
    setSym(hornX, hornY, 'horn');
    setSym(hornX, hornY - 1, 'horn');
    setSym(hornX + 1, hornY - 1, 'horn');
    setSym(hornX + 1, hornY - 2, 'horn');
    setSym(hornX, hornY - 2, 'horn');
  }

  if (plan.antenna) {
    const antennaX = Math.min(6, headLeft + 2);
    const stemTop = Math.max(0, headTop - 2);
    for (let y = stemTop; y <= headTop + 1; y += 1) setSym(antennaX, y, 'antenna');
    setSym(antennaX, stemTop, 'bulb');
    if (antennaX - 1 >= 0) setSym(antennaX - 1, stemTop, 'bulb');
  }

  if (plan.wings) {
    const wingOuter = Math.max(1, Math.round(CENTER - geometry.bodyRX));
    const wingY = Math.round(geometry.bodyCY) - 2;
    for (let level = 0; level < 3; level += 1) {
      setSym(Math.max(1, wingOuter - level), wingY + level, 'wing');
    }
  }

  if (plan.form === 'wisp') {
    // 参差的幽灵下摆
    const bottom = Math.min(SOURCE_SIZE - 1, Math.round(geometry.bodyCY + geometry.bodyRY));
    for (let x = 1; x < 7; x += 1) {
      if ((x + Math.round(random() * 2)) % 3 === 0) carve(mask, x, bottom);
      if (random() < 0.28) carve(mask, x, Math.max(0, bottom - 1));
    }
  } else if (plan.form === 'blob') {
    // 史莱姆的滴落边缘
    const bottom = Math.min(SOURCE_SIZE - 1, Math.round(geometry.bodyCY + geometry.bodyRY));
    setSym(3, Math.min(SOURCE_SIZE - 1, bottom + 1), 'drip');
    if (random() < 0.65) setSym(5, Math.min(SOURCE_SIZE - 1, bottom + 1), 'drip');
    if (random() < 0.35) setSym(4, Math.min(SOURCE_SIZE - 1, bottom + 2), 'drip');
  } else {
    // 厚重的小脚，和身体之间留出中央缺口
    const footWidth = 2 + (random() < 0.55 ? 1 : 0);
    const footX = 3 + (random() < 0.5 ? 0 : 1);
    for (let x = footX; x < footX + footWidth; x += 1) {
      setSym(x, geometry.footY, 'foot');
      if (random() < 0.5) setSym(x, geometry.footY - 1, 'foot');
    }
  }

  if (plan.form === 'chrome') {
    // 机械种族的肩甲：给主体加一点硬朗的方肩
    setSym(headLeft, Math.round(geometry.bodyCY) - 1, 'armor');
    setSym(headLeft, Math.round(geometry.bodyCY), 'armor');
    setSym(headLeft - 1, Math.round(geometry.bodyCY), 'armor');
  }
}

function buildMask(plan, geometry, seed, mask, special, setSym) {
  const noiseSeed = seed ^ 0x9e3779b9;
  const power = Math.max(2, plan.angular);
  const wobbleAmount = plan.form === 'chrome' ? 0.12 : 0.2;

  for (let y = 0; y < SOURCE_SIZE; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const nx = x + 0.5;
      const ny = y + 0.5;
      const dx = Math.abs(nx - CENTER);

      const noise = valueNoise(x * 0.72, y * 0.72, noiseSeed);
      const wobble = (noise - 0.5) * wobbleAmount;

      const headField =
        Math.pow(dx / geometry.headRX, power) +
        Math.pow(Math.abs(ny - geometry.headCY) / geometry.headRY, power);
      const bodyField =
        Math.pow(dx / geometry.bodyRX, power) +
        Math.pow(Math.abs(ny - geometry.bodyCY) / geometry.bodyRY, power);

      if (headField <= 1 + wobble || bodyField <= 1 + wobble) {
        setSym(x, y);
      }
    }
  }

  addAppendages(plan, geometry, mask, special, mulberry32(seed ^ 0x51ed270b), setSym);
}

function neighborIsBody(mask, x, y) {
  if (x < 0 || y < 0 || x >= SOURCE_SIZE || y >= SOURCE_SIZE) return false;
  return mask[y * SOURCE_SIZE + x] === 1;
}

function surroundsBody(mask, x, y) {
  // 4 邻域描边比 8 邻域更轻，16px 画布上不会把凹角糊成一大块黑边。
  return (
    neighborIsBody(mask, x - 1, y) ||
    neighborIsBody(mask, x + 1, y) ||
    neighborIsBody(mask, x, y - 1) ||
    neighborIsBody(mask, x, y + 1)
  );
}

function paintBody(plan, geometry, matrix, mask, special, seed, random) {
  const scheme = plan.scheme;
  const topBand = Math.max(1, Math.round(geometry.headCY - geometry.headRY) + 1);
  const bellyTop = Math.round(geometry.bodyCY);
  const bellyBottom = Math.min(13, Math.round(geometry.bodyCY) + 1);
  const noiseSeed = seed ^ 0x85ebca6b;
  const eyeZoneTop = Math.max(2, Math.round(geometry.headCY - 2));
  const eyeZoneBottom = Math.round(geometry.headCY + 1);

  const put = (x, y, color) => {
    for (const px of [x, SOURCE_SIZE - 1 - x]) {
      if (px >= 0 && px < SOURCE_SIZE && y >= 0 && y < SOURCE_SIZE) {
        matrix[y][px] = color;
      }
    }
  };

  for (let y = 0; y < SOURCE_SIZE; y += 1) {
    for (let x = 0; x < 8; x += 1) {
      const index = y * SOURCE_SIZE + x;
      if (!mask[index] && !mask[y * SOURCE_SIZE + SOURCE_SIZE - 1 - x]) continue;

      const dx = Math.abs(x + 0.5 - CENTER);
      const isEdge =
        !neighborIsBody(mask, x - 1, y) ||
        !neighborIsBody(mask, x + 1, y) ||
        !neighborIsBody(mask, x, y - 1) ||
        !neighborIsBody(mask, x, y + 1);

      let color = isEdge ? scheme.shade : scheme.body;

      if (!isEdge && y === topBand && dx < geometry.headRX * 0.58) {
        color = scheme.light;
      }

      if (
        !isEdge &&
        y >= bellyTop &&
        y <= bellyBottom &&
        dx < Math.max(1.9, geometry.bodyRX * 0.3)
      ) {
        color = scheme.light;
      }

      const texture = valueNoise(x * 0.85 + 5, y * 0.85 + 9, noiseSeed);
      if (
        !isEdge &&
        texture > 0.78 &&
        !(y >= eyeZoneTop && y <= eyeZoneBottom)
      ) {
        color = scheme.shade;
      }

      if (special[index] === 'wing') color = scheme.shade;
      if (special[index] === 'foot' || special[index] === 'drip') color = scheme.shade;
      if (special[index] === 'armor') color = scheme.light;
      put(x, y, color);
    }
  }

  // 对称的小斑点，打破纯色块
  const spotCount = random() < 0.5 ? 1 : 2;
  for (let i = 0; i < spotCount; i += 1) {
    const sx = 3 + Math.floor(random() * 3);
    const sy = 9 + Math.floor(random() * 3);
    const color = random() < 0.45 ? scheme.accent : scheme.light;
    for (const [ox, oy] of [[0, 0], [1, 0], [0, 1]]) {
      const px = sx + ox;
      const py = sy + oy;
      for (const pairX of [px, SOURCE_SIZE - 1 - px]) {
        if (
          pairX >= 0 &&
          pairX < SOURCE_SIZE &&
          py >= 0 &&
          py < SOURCE_SIZE &&
          mask[py * SOURCE_SIZE + pairX] &&
          matrix[py][pairX] !== scheme.shade
        ) {
          matrix[py][pairX] = color;
        }
      }
    }
  }

  for (let y = 0; y < SOURCE_SIZE; y += 1) {
    for (let x = 0; x < SOURCE_SIZE; x += 1) {
      if (mask[y * SOURCE_SIZE + x]) continue;
      if (surroundsBody(mask, x, y)) matrix[y][x] = scheme.outline;
    }
  }

  // 角 / 触角 / 耳朵细节
  for (let y = 0; y < SOURCE_SIZE; y += 1) {
    for (let x = 0; x < SOURCE_SIZE; x += 1) {
      const tag = special[y * SOURCE_SIZE + x];
      if (!tag || !mask[y * SOURCE_SIZE + x]) continue;
      if (tag === 'horn') matrix[y][x] = scheme.accent;
      if (tag === 'bulb') matrix[y][x] = scheme.light;
      if (tag === 'ear' && y < topBand) matrix[y][x] = scheme.shade;
    }
  }
}

function setIfBody(matrix, mask, x, y, color) {
  if (x < 0 || y < 0 || x >= SOURCE_SIZE || y >= SOURCE_SIZE) return;
  if (mask[y * SOURCE_SIZE + x]) matrix[y][x] = color;
}

function putEyeBlock(matrix, mask, scheme, leftX, topY, width, height, pupilSpec) {
  // 只画眼白 + 瞳孔。满框黑边会让 16px 的脸变成一副护目镜。
  for (let y = topY; y < topY + height; y += 1) {
    for (let x = leftX; x < leftX + width; x += 1) {
      for (const px of [x, SOURCE_SIZE - 1 - x]) {
        setIfBody(matrix, mask, px, y, 7);
      }
    }
  }

  for (const [dx, dy] of pupilSpec) {
    for (const px of [leftX + dx, SOURCE_SIZE - 1 - (leftX + dx)]) {
      setIfBody(matrix, mask, px, topY + dy, scheme.outline);
    }
  }
}

function putCentralEye(matrix, mask, scheme, leftX, topY, width, height) {
  for (let y = topY; y < topY + height; y += 1) {
    for (let x = leftX; x < leftX + width; x += 1) {
      setIfBody(matrix, mask, x, y, 7);
    }
  }

  const pupilTop = topY + Math.max(1, height - 2);
  const pupilLeft =
    width <= 2 ? leftX : leftX + Math.floor((width - 2) / 2);
  for (let y = pupilTop; y < topY + height; y += 1) {
    for (let x = pupilLeft; x < pupilLeft + Math.min(2, width); x += 1) {
      setIfBody(matrix, mask, x, y, scheme.outline);
    }
  }
}

function drawFace(plan, geometry, matrix, mask) {
  const scheme = plan.scheme;
  const eyeTop = Math.max(3, Math.round(geometry.headCY) - 1);
  const faceLeft = 4;

  if (plan.visor) {
    const visorTop = Math.min(7, eyeTop + 1);
    for (let y = visorTop; y < visorTop + 2; y += 1) {
      for (let x = 3; x <= 7; x += 1) {
        for (const px of [x, SOURCE_SIZE - 1 - x]) {
          setIfBody(matrix, mask, px, y, scheme.outline);
        }
      }
    }
    for (const x of [4, 5, 6]) {
      for (const px of [x, SOURCE_SIZE - 1 - x]) {
        setIfBody(matrix, mask, px, visorTop + 1, scheme.accent);
      }
    }
    // 中央两格也点亮，让 16px 画布上的 visor 连成一条，而不是断开。
    setIfBody(matrix, mask, 7, visorTop + 1, scheme.accent);
    setIfBody(matrix, mask, 8, visorTop + 1, scheme.accent);
  } else if (plan.eyes === 1) {
    putCentralEye(matrix, mask, scheme, 6, eyeTop, 4, 3);
  } else if (plan.eyes === 3) {
    putEyeBlock(matrix, mask, scheme, faceLeft, eyeTop + 1, 2, 2, [[1, 1]]);
    putCentralEye(matrix, mask, scheme, 7, Math.max(2, eyeTop - 2), 2, 2);
  } else {
    putEyeBlock(matrix, mask, scheme, faceLeft, eyeTop, 2, 2, [[1, 1]]);
  }

  const mouthY = Math.min(11, Math.round(geometry.headCY + 2.2));
  const mouth = plan.mouth;

  if (mouth === 'fang') {
    for (let x = 6; x <= 9; x += 1) setIfBody(matrix, mask, x, mouthY, scheme.outline);
    for (const x of [6, 9]) {
      setIfBody(matrix, mask, x, mouthY + 1, 7);
    }
    setIfBody(matrix, mask, 7, mouthY + 1, scheme.accent);
    setIfBody(matrix, mask, 8, mouthY + 1, scheme.accent);
  } else if (mouth === 'wavy') {
    for (const [x, y] of [[5, mouthY], [6, mouthY - 1], [7, mouthY], [8, mouthY], [9, mouthY - 1], [10, mouthY]]) {
      setIfBody(matrix, mask, x, y, scheme.outline);
    }
  } else {
    for (const [x, y] of [[6, mouthY], [7, mouthY], [8, mouthY], [9, mouthY]]) {
      setIfBody(matrix, mask, x, y, scheme.outline);
    }
    for (const x of [7, 8]) setIfBody(matrix, mask, x, mouthY + 1, scheme.accent);
  }

  if (mouth === 'fang' && plan.tags.includes('NEKO')) {
    setIfBody(matrix, mask, 7, mouthY - 2, scheme.outline);
    setIfBody(matrix, mask, 8, mouthY - 2, scheme.outline);
  }

  // 腮红 / 侧脸高光
  for (const px of [2, 3]) {
    for (const x of [px, SOURCE_SIZE - 1 - px]) {
      setIfBody(matrix, mask, x, Math.min(9, mouthY - 1), scheme.accent);
    }
  }
}

function generateMatrix(plan, geometry, seed, random) {
  const matrix = Array.from({ length: SOURCE_SIZE }, () =>
    Array.from({ length: SOURCE_SIZE }, () => -1),
  );
  const mask = new Uint8Array(SOURCE_SIZE * SOURCE_SIZE);
  const special = new Array(SOURCE_SIZE * SOURCE_SIZE).fill(null);
  const setSym = makeSymmetricSetter(mask, special);

  buildMask(plan, geometry, seed, mask, special, setSym);
  paintBody(plan, geometry, matrix, mask, special, seed, random);
  drawFace(plan, geometry, matrix, mask);

  return matrix;
}

export function fitMatrix(source, size) {
  if (!Number.isInteger(size) || size <= 0) {
    throw new Error('目标尺寸无效');
  }

  const sourceSize = source.length;
  if (sourceSize === size) return source.map((row) => row.slice());

  const output = Array.from({ length: size }, () => Array.from({ length: size }, () => -1));
  for (let y = 0; y < size; y += 1) {
    const sourceY = Math.min(sourceSize - 1, Math.floor((y * sourceSize) / size));
    for (let x = 0; x < size; x += 1) {
      const sourceX = Math.min(sourceSize - 1, Math.floor((x * sourceSize) / size));
      output[y][x] = source[sourceY][sourceX];
    }
  }
  return output;
}

export function generateLocalSprite(prompt, { size = SOURCE_SIZE } = {}) {
  const cleanPrompt = String(prompt ?? '').trim().slice(0, 80);
  const seedText = cleanPrompt || 'nameless specimen';
  const seed = hashString(seedText);
  const random = mulberry32(seed);
  const features = detectFeatures(seedText);
  const plan = buildPlan(features, random);
  const geometry = createGeometry(plan, random);
  const matrix = generateMatrix(plan, geometry, seed, random);

  return {
    matrix: fitMatrix(matrix, size),
    meta: {
      prompt: cleanPrompt,
      seed: seed.toString(16).toUpperCase().padStart(8, '0'),
      scheme: plan.scheme.label,
      species: plan.tags.slice(0, 3).join(' / '),
      form: FORM_LABELS[plan.form] ?? plan.form.toUpperCase(),
      eyes: plan.visor ? 'VISOR' : plan.eyes,
      symmetric: true,
      generator: 'LOCAL',
    },
  };
}
