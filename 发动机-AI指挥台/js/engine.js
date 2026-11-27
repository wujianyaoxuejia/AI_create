import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { PART_MAP, PARTS } from './data.js';

const TAU = Math.PI * 2;
const Y_AXIS = new THREE.Vector3(0, 1, 0);
const Z_AXIS = new THREE.Vector3(0, 0, 1);

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeInOutCubic = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const rand = (() => {
  let seed = 42;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
})();

/* ------------------------------------------------------------------ */
/*  Material library — every role has a dark and a white-model look.  */
/* ------------------------------------------------------------------ */

const MAT_DEFS = {
  armor: {
    dark: { color: 0x2d3640, metalness: 0.8, roughness: 0.45, envMapIntensity: 0.7 },
    light: { color: 0xa6afb7, metalness: 0.12, roughness: 0.7, envMapIntensity: 0.45 },
  },
  armorAlt: {
    dark: { color: 0x43505c, metalness: 0.78, roughness: 0.39, envMapIntensity: 0.8 },
    light: { color: 0x929da6, metalness: 0.08, roughness: 0.66, envMapIntensity: 0.4 },
  },
  armorDark: {
    dark: { color: 0x1a222a, metalness: 0.72, roughness: 0.53, envMapIntensity: 0.55 },
    light: { color: 0x77838c, metalness: 0.06, roughness: 0.8, envMapIntensity: 0.34 },
  },
  machined: {
    dark: { color: 0x77838e, metalness: 0.93, roughness: 0.31, envMapIntensity: 0.95 },
    light: { color: 0xc8ced3, metalness: 0.24, roughness: 0.4, envMapIntensity: 0.7 },
  },
  titanium: {
    dark: { color: 0x5b6671, metalness: 0.88, roughness: 0.41, envMapIntensity: 0.85 },
    light: { color: 0x97a1a9, metalness: 0.12, roughness: 0.6, envMapIntensity: 0.55 },
  },
  dark: {
    dark: { color: 0x070b0f, metalness: 0.52, roughness: 0.66, envMapIntensity: 0.24 },
    light: { color: 0x424b53, metalness: 0.06, roughness: 0.86, envMapIntensity: 0.24 },
  },
  recess: {
    dark: { color: 0x0d1319, metalness: 0.5, roughness: 0.73, envMapIntensity: 0.22 },
    light: { color: 0x5c666f, metalness: 0.05, roughness: 0.9, envMapIntensity: 0.22 },
  },
  copper: {
    dark: { color: 0x8c4f2f, metalness: 0.9, roughness: 0.4, envMapIntensity: 0.8 },
    light: { color: 0x88654c, metalness: 0.18, roughness: 0.52, envMapIntensity: 0.52 },
  },
  pipeCopper: {
    dark: { color: 0x68402b, metalness: 0.84, roughness: 0.47, envMapIntensity: 0.7 },
    light: { color: 0x776554, metalness: 0.12, roughness: 0.66, envMapIntensity: 0.44 },
  },
  concrete: {
    dark: { color: 0x1b2026, metalness: 0.12, roughness: 0.9, envMapIntensity: 0.28 },
    light: { color: 0xb7bec4, metalness: 0.02, roughness: 0.95, envMapIntensity: 0.24 },
  },
  rubber: {
    dark: { color: 0x080b0e, metalness: 0.08, roughness: 0.94, envMapIntensity: 0.15 },
    light: { color: 0x838c95, metalness: 0.02, roughness: 0.96, envMapIntensity: 0.15 },
  },
  hazard: {
    dark: { color: 0xffffff, metalness: 0.3, roughness: 0.57, envMapIntensity: 0.5 },
    light: { color: 0xffffff, metalness: 0.05, roughness: 0.7, envMapIntensity: 0.35 },
  },
  grating: {
    dark: { color: 0x2b343e, metalness: 0.76, roughness: 0.53, envMapIntensity: 0.6 },
    light: { color: 0x737d85, metalness: 0.1, roughness: 0.72, envMapIntensity: 0.38 },
  },
  glass: {
    dark: { color: 0x071b22, metalness: 0.15, roughness: 0.12, emissive: 0x103e4d, emissiveIntensity: 0.8, transparent: true, opacity: 0.68, envMapIntensity: 1.2 },
    light: { color: 0x9bc5d0, metalness: 0.05, roughness: 0.18, emissive: 0x2e7a8a, emissiveIntensity: 0.35, transparent: true, opacity: 0.72, envMapIntensity: 0.8 },
  },
  glowCyan: {
    dark: { color: 0x06232e, emissive: 0x3ddcff, emissiveIntensity: 1.25, roughness: 0.3, metalness: 0.1, toneMapped: true },
    light: { color: 0x8edee9, emissive: 0x00a7c4, emissiveIntensity: 1.5, roughness: 0.3, metalness: 0.05, toneMapped: true },
  },
  glowBlue: {
    dark: { color: 0x0b1734, emissive: 0x4d8dff, emissiveIntensity: 1.0, roughness: 0.3, metalness: 0.1 },
    light: { color: 0xa8c5ef, emissive: 0x2b6dd8, emissiveIntensity: 1.2, roughness: 0.3, metalness: 0.05 },
  },
  glowAmber: {
    dark: { color: 0x2a1605, emissive: 0xff9a32, emissiveIntensity: 1.15, roughness: 0.4, metalness: 0.1 },
    light: { color: 0xf0c79f, emissive: 0xd56900, emissiveIntensity: 1.4, roughness: 0.4, metalness: 0.05 },
  },
  glowRed: {
    dark: { color: 0x2c0705, emissive: 0xff4a2e, emissiveIntensity: 1.4, roughness: 0.3, metalness: 0.05 },
    light: { color: 0xeab1a3, emissive: 0xd52b12, emissiveIntensity: 1.5, roughness: 0.3, metalness: 0.05 },
  },
  glowWhite: {
    dark: { color: 0x8ea9b3, emissive: 0xd8f7ff, emissiveIntensity: 1.15, roughness: 0.25, metalness: 0.05 },
    light: { color: 0xffffff, emissive: 0x94d9e8, emissiveIntensity: 1.1, roughness: 0.25, metalness: 0.05 },
  },
  nozzleInner: {
    dark: { color: 0x0c181e, emissive: 0x1ca7c9, emissiveIntensity: 0.5, roughness: 0.4, metalness: 0.55, side: THREE.BackSide },
    light: { color: 0x9fb4bb, emissive: 0x009ec2, emissiveIntensity: 0.7, roughness: 0.4, metalness: 0.1, side: THREE.BackSide },
  },
  terrain: {
    dark: { color: 0x070d12, metalness: 0.03, roughness: 1, envMapIntensity: 0.1, vertexColors: true },
    light: { color: 0xd9dde1, metalness: 0.01, roughness: 1, envMapIntensity: 0.1, vertexColors: true },
  },
  terrainFar: {
    dark: { color: 0x070b10, metalness: 0.02, roughness: 1, envMapIntensity: 0.08, flatShading: true },
    light: { color: 0xc9d0d6, metalness: 0.01, roughness: 1, envMapIntensity: 0.1, flatShading: true },
  },
  rock: {
    dark: { color: 0x0f151a, metalness: 0.04, roughness: 0.96, envMapIntensity: 0.1, flatShading: true },
    light: { color: 0xb9c0c7, metalness: 0.01, roughness: 1, envMapIntensity: 0.1, flatShading: true },
  },
};

export class PlanetaryEngine {
  constructor(scene, renderer, options = {}) {
    this.scene = scene;
    this.renderer = renderer;
    this.quality = options.quality || 'high';
    this.theme = 'dark';
    this.power = 0;
    this.time = 0;
    this.parts = new Map();
    this.pickables = [];
    this.labelAnchors = [];
    this.nozzleMouths = [];
    this.pumpRotors = [];
    this.ignitionRings = [];
    this.coreFlickerMats = [];
    this.beaconSprites = [];
    this.beaconMeshes = [];
    this.heatLights = [];
    this.ventGlowMats = [];
    this.shellPanels = [];
    this.nozzlePods = [];
    this.veneer = null;

    this.root = new THREE.Group();
    this.root.name = 'PlanetaryEngine_SE01';
    this.scene.add(this.root);

    this._createTextures();
    this._createMaterials();
    this._createEnvironment();
    this._createAtmosphere();
    this._createLights();
    this._build();
    this._createAnchors();
    this.setTheme('dark');
    this.setPower(0);
  }

  /* ------------------------------------------------------------------ */
  /*  Textures                                                           */
  /* ------------------------------------------------------------------ */

  _createTextures() {
    this.textures = {};

    const hazard = document.createElement('canvas');
    hazard.width = 512;
    hazard.height = 128;
    const hctx = hazard.getContext('2d');
    hctx.fillStyle = '#161a1d';
    hctx.fillRect(0, 0, 512, 128);
    hctx.strokeStyle = '#d9a12c';
    hctx.lineWidth = 32;
    for (let x = -128; x < 640; x += 96) {
      hctx.beginPath();
      hctx.moveTo(x, 128);
      hctx.lineTo(x + 128, 0);
      hctx.stroke();
    }
    // scuffs + rivets so it does not read as a flat CSS pattern
    hctx.fillStyle = 'rgba(0,0,0,.24)';
    for (let i = 0; i < 70; i++) hctx.fillRect(rand() * 512, rand() * 128, rand() * 20 + 2, rand() * 5 + 1);
    hctx.fillStyle = 'rgba(255,255,255,.25)';
    for (let x = 24; x < 512; x += 74) {
      hctx.beginPath(); hctx.arc(x, 18, 2.3, 0, TAU); hctx.fill();
      hctx.beginPath(); hctx.arc(x, 111, 2.3, 0, TAU); hctx.fill();
    }
    const hazardTex = new THREE.CanvasTexture(hazard);
    hazardTex.colorSpace = THREE.SRGBColorSpace;
    hazardTex.wrapS = hazardTex.wrapT = THREE.RepeatWrapping;
    hazardTex.repeat.set(3, 1);
    hazardTex.anisotropy = 4;
    this.textures.hazard = hazardTex;

    const grating = document.createElement('canvas');
    grating.width = grating.height = 256;
    const gctx = grating.getContext('2d');
    gctx.fillStyle = '#242b32';
    gctx.fillRect(0, 0, 256, 256);
    gctx.strokeStyle = '#65707b';
    gctx.lineWidth = 4;
    for (let i = 0; i <= 256; i += 32) {
      gctx.beginPath(); gctx.moveTo(i, 0); gctx.lineTo(i, 256); gctx.stroke();
      gctx.beginPath(); gctx.moveTo(0, i); gctx.lineTo(256, i); gctx.stroke();
    }
    gctx.strokeStyle = 'rgba(0,0,0,.55)';
    gctx.lineWidth = 2;
    for (let i = 16; i <= 256; i += 32) {
      gctx.beginPath(); gctx.moveTo(i, 0); gctx.lineTo(i, 256); gctx.stroke();
    }
    const gratingTex = new THREE.CanvasTexture(grating);
    gratingTex.colorSpace = THREE.SRGBColorSpace;
    gratingTex.wrapS = gratingTex.wrapT = THREE.RepeatWrapping;
    gratingTex.repeat.set(22, 3);
    gratingTex.anisotropy = 8;
    this.textures.grating = gratingTex;

    const glow = document.createElement('canvas');
    glow.width = glow.height = 128;
    const c = glow.getContext('2d');
    const grd = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    grd.addColorStop(0, 'rgba(255,255,255,1)');
    grd.addColorStop(0.12, 'rgba(255,255,255,.95)');
    grd.addColorStop(0.34, 'rgba(255,255,255,.38)');
    grd.addColorStop(0.7, 'rgba(255,255,255,.06)');
    grd.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = grd;
    c.fillRect(0, 0, 128, 128);
    this.textures.glow = new THREE.CanvasTexture(glow);
    this.textures.glow.colorSpace = THREE.SRGBColorSpace;

    this.textures.decals = {
      main: this._makeDecal('UEG', '行星发动机  ·  SE-01', '#dce9ef', '#ffb24a', 1024, 384, false),
      base: this._makeDecal('01', '联合地球政府  ·  北半球推进阵列', '#d5e2e9', '#ffb24a', 1024, 320, false),
      warning: this._makeDecal('⚠', '高压等离子体  ·  PLASMA HAZARD', '#ffcb70', '#ff8a3c', 512, 128, true),
      access: this._makeDecal('A-07', '检修通道  MAINTENANCE ACCESS', '#aebfc9', '#66d8ef', 512, 160, true),
    };
  }

  _makeDecal(big, small, color, accent, w, h, transparentBg) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!transparentBg) {
      ctx.fillStyle = 'rgba(9,14,18,.0)';
      ctx.fillRect(0, 0, w, h);
    }
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2;
    ctx.strokeRect(10, 10, w - 20, h - 20);
    ctx.fillStyle = accent;
    ctx.fillRect(10, 10, 120, 4);
    ctx.fillRect(w - 130, h - 14, 120, 4);
    ctx.fillStyle = color;
    ctx.font = `700 ${Math.round(h * 0.46)}px "Bahnschrift", "Arial Narrow", sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(big, 38, h * 0.43);
    ctx.fillStyle = accent;
    ctx.font = `500 ${Math.round(h * 0.095)}px "Microsoft YaHei", sans-serif`;
    ctx.fillText(small, 42, h * 0.79);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    return tex;
  }

  _createMaterials() {
    this.materials = {};
    for (const [role, def] of Object.entries(MAT_DEFS)) {
      const props = { ...def.dark };
      if (role === 'hazard') {
        props.map = this.textures.hazard;
        props.side = THREE.DoubleSide;
      }
      if (role === 'grating') {
        props.map = this.textures.grating;
        props.side = THREE.DoubleSide;
      }
      const mat = new THREE.MeshStandardMaterial(props);
      mat.userData.role = role;
      mat.userData.themeDark = def.dark;
      mat.userData.themeLight = def.light;
      this.materials[role] = mat;
    }

    // Separate materials for the most animation-sensitive glow surfaces.
    this.mats = {
      ...this.materials,
      coreGlow: new THREE.MeshStandardMaterial({
        color: 0x9beaff,
        emissive: 0x62e8ff,
        emissiveIntensity: 0.9,
        roughness: 0.2,
        metalness: 0.1,
        transparent: true,
        opacity: 0.82,
      }),
      coreShell: new THREE.MeshStandardMaterial({
        color: 0x121e25,
        emissive: 0x0b5c70,
        emissiveIntensity: 0.55,
        metalness: 0.68,
        roughness: 0.3,
      }),
      heatGlow: new THREE.MeshStandardMaterial({
        color: 0x2a1407,
        emissive: 0xff7a26,
        emissiveIntensity: 0.18,
        roughness: 0.6,
        metalness: 0.1,
      }),
      beacon: new THREE.MeshStandardMaterial({
        color: 0x5d180d,
        emissive: 0xff4c2a,
        emissiveIntensity: 1.1,
        roughness: 0.2,
        metalness: 0.05,
      }),
      decal: {},
      groundLine: new THREE.LineDashedMaterial({
        color: 0x4b899a,
        dashSize: 1.3,
        gapSize: 1.7,
        transparent: true,
        opacity: 0.28,
        depthWrite: false,
      }),
      groundLineWarm: new THREE.LineDashedMaterial({
        color: 0xd49742,
        dashSize: 0.8,
        gapSize: 1.4,
        transparent: true,
        opacity: 0.4,
        depthWrite: false,
      }),
    };

    for (const [key, tex] of Object.entries(this.textures.decals)) {
      this.mats.decal[key] = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0.78,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        side: THREE.DoubleSide,
      });
    }

    this.mats.star = new THREE.PointsMaterial({
      map: this.textures.glow,
      color: 0x9ecee0,
      size: 2.4,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
  }

  _createEnvironment() {
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = new RoomEnvironment(this.renderer);
    this.envMap = pmrem.fromScene(env, 0.03).texture;
    this.scene.environment = this.envMap;
    env.dispose?.();
    pmrem.dispose();
  }

  /* ------------------------------------------------------------------ */
  /*  Atmosphere / terrain                                               */
  /* ------------------------------------------------------------------ */

  _createAtmosphere() {
    const skyGeo = new THREE.SphereGeometry(780, 48, 24);
    const skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        topColor: { value: new THREE.Color('#02050a') },
        midColor: { value: new THREE.Color('#07121a') },
        horizonColor: { value: new THREE.Color('#183440') },
        offset: { value: 12 },
        exponent: { value: 0.78 },
      },
      vertexShader: `
        varying vec3 vWorldPosition;
        void main() {
          vec4 worldPosition = modelMatrix * vec4(position, 1.0);
          vWorldPosition = worldPosition.xyz;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        uniform vec3 topColor;
        uniform vec3 midColor;
        uniform vec3 horizonColor;
        uniform float offset;
        uniform float exponent;
        varying vec3 vWorldPosition;
        void main() {
          float h = normalize(vWorldPosition + vec3(0.0, offset, 0.0)).y;
          float up = pow(clamp(h, 0.0, 1.0), exponent);
          vec3 col = mix(midColor, topColor, up);
          float horizon = exp(-abs(h) * 9.0);
          col = mix(col, horizonColor, horizon * 0.6);
          float below = smoothstep(0.0, -0.25, h);
          col = mix(col, horizonColor * 0.45, below * 0.5);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    this.skyMat = skyMat;
    this.sky = new THREE.Mesh(skyGeo, skyMat);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    // Star field
    const starCount = 1400;
    const starPos = new Float32Array(starCount * 3);
    const starSize = new Float32Array(starCount);
    for (let i = 0; i < starCount; i++) {
      const theta = rand() * TAU;
      const y = 0.03 + Math.pow(rand(), 0.7) * 0.94;
      const r = Math.sqrt(1 - y * y);
      const radius = 420 + rand() * 240;
      starPos[i * 3] = Math.cos(theta) * r * radius;
      starPos[i * 3 + 1] = y * radius;
      starPos[i * 3 + 2] = Math.sin(theta) * r * radius;
      starSize[i] = rand();
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    this.stars = new THREE.Points(starGeo, this.mats.star);
    this.stars.frustumCulled = false;
    this.scene.add(this.stars);

    // Ground
    const groundGeo = new THREE.PlaneGeometry(900, 900, 140, 140);
    groundGeo.rotateX(-Math.PI / 2);
    const pos = groundGeo.attributes.position;
    const colors = [];
    const low = new THREE.Color(0x6f7981);
    const high = new THREE.Color(0xd4dbe0);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const z = pos.getZ(i);
      const r = Math.hypot(x, z);
      let h = 0;
      if (r > 21) {
        const fade = clamp((r - 21) / 50, 0, 1);
        h = (Math.sin(x * 0.12) * Math.cos(z * 0.09) * 0.7 +
          Math.sin(x * 0.31 + z * 0.24) * 0.24 +
          Math.sin(x * 0.77 - z * 0.58) * 0.08) * fade;
      }
      pos.setY(i, h);
      const k = clamp((h + 0.9) / 2.1, 0, 1);
      const col = low.clone().lerp(high, k * 0.8);
      colors.push(col.r, col.g, col.b);
    }
    groundGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    groundGeo.computeVertexNormals();
    this.mats.terrain.vertexColors = true;
    this.ground = new THREE.Mesh(groundGeo, this.mats.terrain);
    this.ground.receiveShadow = true;
    this.scene.add(this.ground);
    this.groundLines = new THREE.Group();
    this.scene.add(this.groundLines);

    this._buildGroundMarkings();
    this._buildDistantRocks();
    this._buildMountains();
  }

  _buildGroundMarkings() {
    const radii = [26, 33, 43, 57, 74];
    radii.forEach((radius, i) => {
      const pts = [];
      const segments = 128;
      for (let s = 0; s <= segments; s++) {
        const a = (s / segments) * TAU;
        pts.push(new THREE.Vector3(Math.cos(a) * radius, 0.06, Math.sin(a) * radius));
      }
      const geo = new THREE.BufferGeometry().setFromPoints(pts);
      const mat = i === 1 ? this.mats.groundLineWarm : this.mats.groundLine;
      const line = new THREE.Line(geo, mat);
      line.computeLineDistances();
      this.groundLines.add(line);
    });

    const segmentGroup = new THREE.Group();
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      const p1 = new THREE.Vector3(Math.cos(a) * 24.2, 0.055, Math.sin(a) * 24.2);
      const p2 = new THREE.Vector3(Math.cos(a) * 40, 0.055, Math.sin(a) * 40);
      const geo = new THREE.BufferGeometry().setFromPoints([p1, p2]);
      const mat = new THREE.LineDashedMaterial({
        color: 0x527e8d,
        dashSize: 0.8,
        gapSize: 1.1,
        transparent: true,
        opacity: 0.18,
        depthWrite: false,
      });
      const line = new THREE.Line(geo, mat);
      line.computeLineDistances();
      line.material.userData.isGround = true;
      segmentGroup.add(line);
    }
    this.groundLines.add(segmentGroup);

    // Radial hazard tiles hugging the foundation
    const tileGeo = new THREE.BoxGeometry(1.35, 0.09, 0.24);
    const tiles = new THREE.InstancedMesh(tileGeo, this.mats.hazard, 72);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < 72; i++) {
      const a = (i / 72) * TAU;
      const r = 23.1;
      q.setFromAxisAngle(Y_AXIS, -a + Math.PI / 2);
      m.compose(new THREE.Vector3(Math.sin(a) * r, 0.08, Math.cos(a) * r), q, new THREE.Vector3(1, 1, 1));
      tiles.setMatrixAt(i, m);
    }
    tiles.receiveShadow = false;
    this.groundLines.add(tiles);
  }

  _buildDistantRocks() {
    const geo = new THREE.DodecahedronGeometry(1, 0);
    const mesh = new THREE.InstancedMesh(geo, this.mats.rock, 54);
    const matrix = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const scale = new THREE.Vector3();
    for (let i = 0; i < 54; i++) {
      const a = rand() * TAU;
      const r = 30 + rand() * 110;
      const s = 0.5 + rand() * 3.1;
      q.setFromEuler(new THREE.Euler(rand() * TAU, rand() * TAU, rand() * TAU));
      scale.set(s * (0.7 + rand() * 0.8), s * (0.35 + rand() * 0.7), s * (0.7 + rand() * 0.7));
      matrix.compose(new THREE.Vector3(Math.cos(a) * r, s * 0.12 - 0.25, Math.sin(a) * r), q, scale);
      mesh.setMatrixAt(i, matrix);
    }
    mesh.receiveShadow = true;
    mesh.castShadow = true;
    this.scene.add(mesh);
  }

  _buildMountains() {
    this.mountains = new THREE.Group();
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * TAU + rand() * 0.08;
      const r = 115 + rand() * 155;
      const h = 12 + rand() * 48;
      const rad = 9 + rand() * 28;
      const geo = new THREE.ConeGeometry(rad, h, 4 + Math.floor(rand() * 4), 1);
      const mesh = new THREE.Mesh(geo, this.mats.terrainFar);
      mesh.position.set(Math.cos(a) * r, h * 0.5 - 5, Math.sin(a) * r);
      mesh.rotation.y = rand() * TAU;
      mesh.scale.set(0.7 + rand() * 1.2, 0.8 + rand() * 1.6, 0.7 + rand() * 1.2);
      mesh.receiveShadow = false;
      this.mountains.add(mesh);
    }
    this.scene.add(this.mountains);
  }

  /* ------------------------------------------------------------------ */
  /*  Lighting                                                           */
  /* ------------------------------------------------------------------ */

  _createLights() {
    this.lights = new THREE.Group();
    this.scene.add(this.lights);

    this.hemi = new THREE.HemisphereLight(0x99c4d8, 0x070b0f, 0.58);
    this.lights.add(this.hemi);

    this.key = new THREE.DirectionalLight(0xffe4c7, 2.95);
    this.key.position.set(36, 56, 30);
    this.key.castShadow = true;
    this.key.shadow.mapSize.set(this.quality === 'low' ? 1024 : 2048, this.quality === 'low' ? 1024 : 2048);
    this.key.shadow.camera.left = -44;
    this.key.shadow.camera.right = 44;
    this.key.shadow.camera.top = 48;
    this.key.shadow.camera.bottom = -26;
    this.key.shadow.camera.near = 1;
    this.key.shadow.camera.far = 150;
    this.key.shadow.bias = -0.00035;
    this.key.shadow.normalBias = 0.05;
    this.key.target.position.set(0, 15, 0);
    this.lights.add(this.key, this.key.target);

    this.fill = new THREE.DirectionalLight(0x4e8dff, 0.95);
    this.fill.position.set(-32, 22, -26);
    this.lights.add(this.fill);

    this.rim = new THREE.DirectionalLight(0x6be3ff, 0.85);
    this.rim.position.set(14, 18, -42);
    this.lights.add(this.rim);

    this.reactorLight = new THREE.PointLight(0x52dfff, 65, 32, 2);
    this.reactorLight.position.set(0, 15.5, 0);
    this.lights.add(this.reactorLight);

    this.topLight = new THREE.PointLight(0x3ecaff, 0, 70, 2);
    this.topLight.position.set(0, 34, 0);
    this.lights.add(this.topLight);

    this.baseGlowLight = new THREE.PointLight(0xff8d3c, 70, 30, 2);
    this.baseGlowLight.position.set(10, 3.5, 10);
    this.lights.add(this.baseGlowLight);

    this.moonLight = new THREE.DirectionalLight(0x8ccfff, 0.4);
    this.moonLight.position.set(-20, 50, 44);
    this.lights.add(this.moonLight);

    // broad, low front fill keeps the dark steel readable without flattening it
    this.frontFill = new THREE.DirectionalLight(0xbfd9e8, 0.7);
    this.frontFill.position.set(26, 10, 42);
    this.frontFill.target.position.set(0, 12, 0);
    this.lights.add(this.frontFill, this.frontFill.target);
  }

  /* ------------------------------------------------------------------ */
  /*  Geometry helpers                                                   */
  /* ------------------------------------------------------------------ */

  _mesh(parent, geo, mat, position = [0, 0, 0], rotation = [0, 0, 0], opts = {}) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.fromArray(position);
    mesh.rotation.set(rotation[0] || 0, rotation[1] || 0, rotation[2] || 0);
    if (opts.scale) mesh.scale.fromArray(opts.scale);
    mesh.castShadow = opts.cast !== undefined ? opts.cast : false;
    mesh.receiveShadow = opts.receive !== undefined ? opts.receive : true;
    if (opts.noPick) mesh.userData.noPick = true;
    if (opts.name) mesh.name = opts.name;
    parent.add(mesh);
    return mesh;
  }

  _box(parent, size, mat, position, rotation, opts = {}) {
    return this._mesh(parent, new THREE.BoxGeometry(...size), mat, position, rotation, opts);
  }

  _cylinder(parent, rt, rb, h, seg, mat, position, rotation, opts = {}) {
    return this._mesh(parent, new THREE.CylinderGeometry(rt, rb, h, seg, 1, !!opts.open, opts.thetaStart, opts.thetaLength), mat, position, rotation, opts);
  }

  _beam(parent, a, b, width, depth, mat, opts = {}) {
    const dir = new THREE.Vector3().subVectors(b, a);
    const len = dir.length();
    if (len < 0.0001) return null;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, len, depth), mat);
    mesh.position.copy(a).add(b).multiplyScalar(0.5);
    mesh.quaternion.setFromUnitVectors(Y_AXIS, dir.normalize());
    mesh.castShadow = opts.cast !== undefined ? opts.cast : false;
    mesh.receiveShadow = opts.receive !== undefined ? opts.receive : true;
    if (opts.noPick) mesh.userData.noPick = true;
    parent.add(mesh);
    return mesh;
  }

  _pipe(parent, points, radius, mat, opts = {}) {
    const vecs = points.map(p => p.isVector3 ? p.clone() : new THREE.Vector3(...p));
    const curve = new THREE.CatmullRomCurve3(vecs, false, 'catmullrom', opts.tension ?? 0.35);
    const geo = new THREE.TubeGeometry(curve, opts.segments ?? 52, radius, opts.radialSegments ?? 8, false);
    const mesh = this._mesh(parent, geo, mat, [0, 0, 0], [0, 0, 0], {
      cast: opts.cast || false,
      receive: true,
      noPick: opts.noPick,
    });
    if (opts.flanges) {
      const n = opts.flanges;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const p = curve.getPointAt(t);
        const tangent = curve.getTangentAt(t).normalize();
        const ring = new THREE.Mesh(new THREE.TorusGeometry(radius * 1.7, radius * 0.32, 6, 18), mat);
        ring.position.copy(p);
        ring.quaternion.setFromUnitVectors(Z_AXIS, tangent);
        ring.castShadow = false;
        parent.add(ring);
      }
    }
    return { mesh, curve };
  }

  _boltRing(parent, center, radius, count, size, mat = this.mats.machined, opts = {}) {
    const headGeo = new THREE.CylinderGeometry(0.5, 0.5, 0.48, 6);
    const washerGeo = new THREE.CylinderGeometry(0.8, 0.8, 0.16, 10);
    const heads = new THREE.InstancedMesh(headGeo, mat, count);
    const washers = new THREE.InstancedMesh(washerGeo, mat, count);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const pos = new THREE.Vector3();
    const scl = new THREE.Vector3();
    const axis = opts.axis || 'y';
    for (let i = 0; i < count; i++) {
      const a = (i / count) * TAU + (opts.offset || 0);
      pos.set(
        (center[0] || 0) + Math.cos(a) * radius,
        (center[1] || 0),
        (center[2] || 0) + Math.sin(a) * radius
      );
      q.identity();
      if (axis === 'x') q.setFromEuler(new THREE.Euler(0, 0, Math.PI / 2));
      if (axis === 'radial') q.setFromAxisAngle(Y_AXIS, -a);
      scl.setScalar(size);
      m.compose(pos, q, scl);
      heads.setMatrixAt(i, m);
      pos.y += (opts.washerOffset ?? -0.12) * size;
      scl.setScalar(size * 1.2);
      m.compose(pos, q, scl);
      washers.setMatrixAt(i, m);
    }
    heads.castShadow = false;
    washers.castShadow = false;
    parent.add(heads, washers);
    return { heads, washers };
  }

  _glowSprite(parent, color, size, position, opacity = 1) {
    const mat = new THREE.SpriteMaterial({
      map: this.textures.glow,
      color,
      transparent: true,
      opacity,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    const sprite = new THREE.Sprite(mat);
    sprite.position.fromArray(position);
    sprite.scale.setScalar(size);
    sprite.userData.noPick = true;
    parent.add(sprite);
    return sprite;
  }

  _patternPanel(parent, width, height, pos, rotation, opts = {}) {
    const group = new THREE.Group();
    group.position.fromArray(pos);
    group.rotation.set(rotation[0] || 0, rotation[1] || 0, rotation[2] || 0);
    this._box(group, [width, height, 0.1], this.mats.recess, [0, 0, 0], [0, 0, 0], { noPick: opts.noPick });
    const rows = opts.rows || 7;
    for (let i = 0; i < rows; i++) {
      const y = -height / 2 + (i + 0.6) * (height / rows);
      this._box(group, [width * 0.9, 0.055, 0.04], opts.material || this.mats.dark, [0, y, 0.08], [0, 0, 0], { noPick: opts.noPick });
    }
    this._box(group, [width, 0.08, 0.14], this.mats.machined, [0, height / 2, 0.05], [0, 0, 0], { noPick: opts.noPick });
    this._box(group, [width, 0.08, 0.14], this.mats.machined, [0, -height / 2, 0.05], [0, 0, 0], { noPick: opts.noPick });
    parent.add(group);
    return group;
  }

  _decal(parent, key, size, position, rotation) {
    const geo = new THREE.PlaneGeometry(size[0], size[1]);
    return this._mesh(parent, geo, this.mats.decal[key], position, rotation, { noPick: true, cast: false, receive: false });
  }

  _newPart(id) {
    const def = PART_MAP[id];
    if (!def) throw new Error(`Unknown part ${id}`);
    const group = new THREE.Group();
    group.name = id;
    group.userData.partId = id;
    group.userData.basePosition = new THREE.Vector3();
    group.userData.fan = [];
    group.userData.spinGroups = [];
    group.userData.baseRotation = group.rotation.clone();
    const explode = new THREE.Vector3(...(def.explode || [0, 0, 0]));
    group.userData.explode = explode;
    this.root.add(group);
    this.parts.set(id, {
      id,
      def,
      group,
      explode,
      base: new THREE.Vector3(),
      progress: 0,
      target: 0,
      delay: 0,
      pendingDelay: 0,
    });
    return group;
  }

  _fanify(group, children, distance, rise = 0, spin = 0, baseRotationFn = null) {
    for (const child of children) {
      child.userData.dynamic = true;
      const a = child.rotation.y;
      const dir = new THREE.Vector3(Math.cos(a), 0, -Math.sin(a));
      group.userData.fan.push({
        obj: child,
        basePos: child.position.clone(),
        baseRot: child.rotation.clone(),
        vec: dir.multiplyScalar(distance).add(new THREE.Vector3(0, rise, 0)),
        spin,
        rotationFn: baseRotationFn,
      });
    }
  }

  _finalizePickables() {
    for (const [id, part] of this.parts) {
      part.group.traverse(obj => {
        if (obj.isMesh && !obj.userData.noPick) {
          obj.userData.partId = id;
          this.pickables.push(obj);
        }
      });
    }
  }

  /* ------------------------------------------------------------------ */
  /*  Part builders                                                      */
  /* ------------------------------------------------------------------ */

  _build() {
    this._buildFoundation();
    this._buildAnchorBolts();
    this._buildLoadRing();
    this._buildSupportLegs();
    this._buildShell();
    this._buildUpperThroat();
    this._buildReactorCore();
    this._buildIgnitionGate();
    this._buildMagneticRings();
    this._buildInjector();
    this._buildCombustion();
    this._buildIgniters();
    this._buildHeatVents();
    this._buildTurbopumps();
    this._buildFuelLines();
    this._buildCryoLines();
    this._buildPreheater();
    this._buildNozzles();
    this._buildNozzleCooling();
    this._buildGimbal();
    this._buildVectorVanes();
    this._buildDeflector();
    this._buildControl();
    this._buildCatwalk();
    this._buildSensorMast();
    this._buildAux();
    this._buildBeacons();
    this._optimizeGeometry();
    this._finalizePickables();
  }

  /**
   * The model is built from several thousand individual primitives so it can be
   * authored at screw-level detail. For rendering, static geometry is merged by
   * material inside each independently-animated assembly. This preserves every
   * moving sub-assembly while collapsing the draw-call count by an order of
   * magnitude.
   */
  _optimizeGeometry() {
    this.root.updateMatrixWorld(true);

    for (const part of this.parts.values()) {
      const buckets = new Map();
      const sources = [];

      part.group.traverse(obj => {
        if (!obj.isMesh) return;
        if (obj.isSprite || obj.isPoints || obj.isLine) return;
        if (obj.userData.dynamic) return;
        if (!obj.geometry || !obj.material || Array.isArray(obj.material)) return;
        if (obj.material.transparent) return;
        if (obj.children.length > 0) return;

        // Find the nearest independently animated ancestor. Static geometry is
        // merged into that assembly so its transform animation stays intact.
        let anchor = part.group;
        let ancestor = obj.parent;
        while (ancestor && ancestor !== part.group) {
          if (ancestor.userData.dynamic) {
            anchor = ancestor;
            break;
          }
          ancestor = ancestor.parent;
        }
        if (!anchor.matrixWorld) return;
        const inv = new THREE.Matrix4().copy(anchor.matrixWorld).invert();
        const localMatrix = new THREE.Matrix4().multiplyMatrices(inv, obj.matrixWorld);
        const material = obj.material;
        const geo = obj.geometry;
        const attrs = Object.keys(geo.attributes).sort().join(',');
        const instanced = obj.isInstancedMesh;

        if (!instanced) {
          const key = `${anchor.uuid}|${material.uuid}|${attrs}|${geo.index ? 'i' : 'n'}`;
          const clone = geo.clone();
          clone.applyMatrix4(localMatrix);
          if (!buckets.has(key)) {
            buckets.set(key, {
              anchor, material, geometries: [],
              cast: false, receive: false, sources: [],
            });
          }
          const bucket = buckets.get(key);
          bucket.geometries.push(clone);
          bucket.cast ||= obj.castShadow;
          bucket.receive ||= obj.receiveShadow;
          bucket.sources.push(obj);
        } else {
          const matrix = new THREE.Matrix4();
          const world = new THREE.Matrix4();
          const instLocal = new THREE.Matrix4();
          for (let i = 0; i < obj.count; i++) {
            obj.getMatrixAt(i, matrix);
            world.multiplyMatrices(obj.matrixWorld, matrix);
            instLocal.multiplyMatrices(inv, world);
            const clone = geo.clone();
            clone.applyMatrix4(instLocal);
            const key = `${anchor.uuid}|${material.uuid}|${attrs}|${geo.index ? 'i' : 'n'}`;
            if (!buckets.has(key)) {
              buckets.set(key, {
                anchor, material, geometries: [],
                cast: false, receive: false, sources: [],
              });
            }
            const bucket = buckets.get(key);
            bucket.geometries.push(clone);
            bucket.cast ||= obj.castShadow;
            bucket.receive ||= obj.receiveShadow;
            bucket.sources.push(obj);
          }
        }
      });

      for (const bucket of buckets.values()) {
        if (bucket.geometries.length < 2) {
          bucket.geometries.forEach(g => g.dispose());
          continue;
        }
        let merged;
        try {
          merged = mergeGeometries(bucket.geometries, false);
        } catch (err) {
          console.warn('Geometry merge skipped', err);
          merged = null;
        }
        bucket.geometries.forEach(g => g.dispose());
        if (!merged) continue;

        const mesh = new THREE.Mesh(merged, bucket.material);
        mesh.castShadow = bucket.cast;
        mesh.receiveShadow = bucket.receive;
        mesh.userData.merged = true;
        bucket.anchor.add(mesh);

        // Remove the primitives only after the merged copy has been created.
        const uniqueSources = new Set(bucket.sources);
        for (const source of uniqueSources) {
          if (source.parent) source.parent.remove(source);
        }
      }
    }

    this.root.updateMatrixWorld(true);
  }

  _registerLabelAnchor(id, position) {
    const part = this.parts.get(id);
    if (!part) return;
    const anchor = new THREE.Object3D();
    anchor.position.fromArray(position);
    anchor.userData.labelAnchor = id;
    part.group.add(anchor);
    this.labelAnchors.push({ id, anchor });
  }

  _buildFoundation() {
    const g = this._newPart('foundation');
    const hazard = this.mats.hazard;
    const A = this.mats.armor;
    const D = this.mats.armorDark;
    const C = this.mats.concrete;

    // stepped octagonal plinth
    this._cylinder(g, 21.8, 22.8, 0.75, 16, C, [0, 0.37, 0], [0, 0, 0], { receive: true });
    this._cylinder(g, 20.3, 21.3, 1.15, 16, D, [0, 1.3, 0], [0, 0, 0], { cast: true });
    this._cylinder(g, 18.4, 20.1, 0.55, 16, A, [0, 2.12, 0], [0, 0, 0], { cast: true });
    this._cylinder(g, 16.4, 18.0, 0.8, 16, C, [0, 2.75, 0], [0, 0, 0]);

    // hazard band
    const band = this._cylinder(g, 20.65, 20.65, 0.6, 64, hazard, [0, 1.32, 0], [0, 0, 0], { open: true, receive: false });
    band.material.side = THREE.DoubleSide;

    // top embedded light ring
    for (let i = 0; i < 48; i++) {
      if (i % 3 === 0) continue;
      const a = (i / 48) * TAU;
      const x = Math.cos(a) * 18.9;
      const z = Math.sin(a) * 18.9;
      this._box(g, [0.42, 0.05, 0.14], this.mats.glowCyan, [x, 3.17, z], [0, -a, 0], { noPick: false, receive: false });
    }

    // outer buttresses / access ribs
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + Math.PI / 16;
      const x = Math.cos(a) * 18.8;
      const z = Math.sin(a) * 18.8;
      this._box(g, [0.55, 1.0, 2.3], this.mats.titanium, [x, 2.45, z], [0, -a, 0], { cast: true });
      this._box(g, [0.34, 0.3, 1.65], this.mats.dark, [x, 2.86, z], [0, -a, Math.PI / 2], { noPick: true });
    }

    // seven mounting feet under the legs
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + Math.PI / 7 + (i / 7) * TAU;
      const x = Math.cos(a) * 17.0;
      const z = Math.sin(a) * 17.0;
      const group = new THREE.Group();
      group.position.set(x, 3.1, z);
      group.rotation.y = -a;
      this._box(group, [3.8, 0.38, 3.1], this.mats.machined, [0, 0, 0], [0, 0, 0], { cast: true });
      this._box(group, [2.8, 0.24, 2.2], this.mats.hazard, [0, 0.26, 0], [0, 0, 0], { noPick: true });
      this._boltRing(group, [0, 0.3, 0], 1.25, 8, 0.065, this.mats.machined);
      g.add(group);
    }

    // ground-level access trenches and light strips
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + Math.PI / 4;
      const x = Math.cos(a) * 21.2;
      const z = Math.sin(a) * 21.2;
      this._box(g, [0.4, 0.22, 4.1], this.mats.dark, [x, 0.32, z], [0, -a, 0], { noPick: true });
      this._box(g, [0.12, 0.03, 3.2], this.mats.glowAmber, [x - Math.sin(a) * 0.1, 0.44, z - Math.cos(a) * 0.1], [0, -a, 0], { noPick: true });
    }

    // panel seams on the plinth
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      const x = Math.cos(a) * 19.9;
      const z = Math.sin(a) * 19.9;
      this._box(g, [0.14, 0.65, 2.1], this.mats.dark, [x, 1.75, z], [0, -a, 0], { noPick: true });
    }

    // giant base identity decal
    this._decal(g, 'base', [7.8, 2.45], [17.6, 1.75, 11.8], [0, Math.PI * 0.18, 0]);

    // foundation bolt rows
    this._boltRing(g, [0, 3.18, 0], 17.75, 40, 0.12, this.mats.machined);
    this._boltRing(g, [0, 3.18, 0], 15.9, 24, 0.1, this.mats.titanium);
  }

  _buildAnchorBolts() {
    // included in the anchor-bolts part, built separately because it animates
    const g = this._newPart('anchor-bolts');
    this._boltRing(g, [0, 3.12, 0], 18.55, 84, 0.17, this.mats.machined);
    this._boltRing(g, [0, 3.12, 0], 16.55, 84, 0.13, this.mats.machined, { offset: Math.PI / 84 });
    const washer = new THREE.CylinderGeometry(0.55, 0.8, 0.12, 14);
    const collar = new THREE.InstancedMesh(washer, this.mats.titanium, 168);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < 168; i++) {
      const ring = i < 84 ? 18.55 : 16.55;
      const index = i < 84 ? i : i - 84;
      const a = (index / 84) * TAU + (i < 84 ? 0 : Math.PI / 84);
      m.compose(
        new THREE.Vector3(Math.cos(a) * ring, 3.06, Math.sin(a) * ring),
        q,
        new THREE.Vector3(1, 1, 1)
      );
      collar.setMatrixAt(i, m);
    }
    collar.userData.noPick = true;
    g.add(collar);
  }

  _buildLoadRing() {
    const g = this._newPart('load-ring');
    const A = this.mats.armor;
    const D = this.mats.armorDark;
    const M = this.mats.machined;

    this._cylinder(g, 12.2, 13.6, 4.9, 12, A, [0, 5.35, 0], [0, 0, 0], { cast: true });
    this._cylinder(g, 12.55, 12.55, 0.45, 12, M, [0, 7.65, 0], [0, 0, 0], { cast: true });
    this._cylinder(g, 13.75, 13.75, 0.35, 12, A, [0, 3.2, 0], [0, 0, 0], { cast: true });
    this._cylinder(g, 13.35, 13.35, 0.55, 12, this.mats.hazard, [0, 2.95, 0], [0, 0, 0], { open: true, receive: false });

    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + Math.PI / 12;
      const x = Math.cos(a) * 12.9;
      const z = Math.sin(a) * 12.9;
      this._box(g, [0.8, 4.2, 1.2], D, [x, 5.35, z], [0, -a, 0], { cast: true });
      this._box(g, [0.18, 2.9, 0.5], M, [x * 1.035, 5.5, z * 1.035], [0, -a, 0], { noPick: true });
      this._patternPanel(g, 1.15, 2.1, [x * 1.025, 5.0, z * 1.025], [0, -a + Math.PI / 2, 0], { rows: 6, noPick: true });
      const wheel = new THREE.Group();
      wheel.position.set(x, 4.25, z);
      wheel.rotation.y = -a;
      this._valveWheel(wheel, [0, 0, 0], 0.36, this.mats.copper);
      g.add(wheel);
    }

    // lower service band + tiny greebles
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      const r = 13.0;
      this._box(g, [0.25, 0.35, 0.7], i % 4 === 0 ? this.mats.glowAmber : M,
        [Math.cos(a) * r, 3.45 + (i % 2) * 0.3, Math.sin(a) * r], [0, -a, 0], { noPick: i % 4 !== 0 });
    }

    this._pipe(g, [
      [-13.1, 3.45, 2.2], [-13.9, 4.0, 2.2], [-13.9, 5.9, 2.2], [-13.2, 6.5, 2.2],
    ], 0.17, this.mats.pipeCopper, { flanges: 3, segments: 28 });
    this._boltRing(g, [0, 7.93, 0], 12.45, 84, 0.085, M);
  }

  _valveWheel(parent, pos, radius, material) {
    const group = new THREE.Group();
    group.position.fromArray(pos);
    const torus = new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.12, 6, 16), material);
    group.add(torus);
    for (let i = 0; i < 6; i++) {
      const spoke = new THREE.Mesh(new THREE.BoxGeometry(radius * 1.85, radius * 0.08, radius * 0.08), material);
      spoke.rotation.z = (i / 6) * Math.PI;
      group.add(spoke);
    }
    const hub = new THREE.Mesh(new THREE.CylinderGeometry(radius * 0.2, radius * 0.2, radius * 0.5, 10), material);
    hub.rotation.x = Math.PI / 2;
    group.add(hub);
    group.userData.noPick = true;
    parent.add(group);
    return group;
  }

  _buildSupportLegs() {
    const g = this._newPart('support-legs');
    const legs = [];
    const A = this.mats.armor;
    const M = this.mats.machined;
    const D = this.mats.armorDark;
    const T = this.mats.titanium;

    for (let i = 0; i < 7; i++) {
      const angle = -Math.PI / 2 + Math.PI / 7 + (i / 7) * TAU;
      const leg = new THREE.Group();
      leg.rotation.y = angle;
      legs.push(leg);
      g.add(leg);

      const foot = new THREE.Vector3(16.7, 2.9, 0);
      const shoulder = new THREE.Vector3(9.45, 23.1, 0);
      const railOffset = 0.9;

      // foot hinge and shoulder hinge
      this._cylinder(leg, 1.0, 1.0, 2.6, 16, M, [foot.x, foot.y, 0], [Math.PI / 2, 0, 0], { cast: true });
      this._cylinder(leg, 0.98, 0.98, 0.22, 16, this.mats.hazard, [foot.x + 1.35, foot.y, 0], [Math.PI / 2, 0, 0], { noPick: true });
      this._cylinder(leg, 0.98, 0.98, 0.22, 16, this.mats.hazard, [foot.x - 1.35, foot.y, 0], [Math.PI / 2, 0, 0], { noPick: true });

      // foot boot
      this._box(leg, [3.5, 0.7, 4.2], D, [foot.x + 0.4, 2.65, 0], [0, 0, 0], { cast: true });
      this._box(leg, [2.7, 0.22, 3.3], this.mats.hazard, [foot.x + 0.5, 3.04, 0], [0, 0, 0], { noPick: true });
      this._boltRing(leg, [foot.x + 0.4, 3.17, 0], 1.35, 10, 0.07, M);

      // twin main rails
      const a1 = foot.clone().add(new THREE.Vector3(0, 0.5, railOffset));
      const a2 = shoulder.clone().add(new THREE.Vector3(0, 0, railOffset));
      const a3 = foot.clone().add(new THREE.Vector3(0, 0.5, -railOffset));
      const a4 = shoulder.clone().add(new THREE.Vector3(0, 0, -railOffset));
      this._beam(leg, a1, a2, 0.72, 0.62, A, { cast: true });
      this._beam(leg, a3, a4, 0.72, 0.62, A, { cast: true });
      this._beam(leg, a1, a3, 0.5, 0.4, D);
      this._beam(leg, a2, a4, 0.6, 0.5, D);

      // cross bracing
      const steps = 9;
      for (let s = 0; s < steps; s++) {
        const t1 = s / steps;
        const t2 = (s + 1) / steps;
        const l1 = foot.clone().lerp(shoulder, t1);
        const l2 = foot.clone().lerp(shoulder, t2);
        const b1 = l1.clone(); b1.z = railOffset;
        const b2 = l1.clone(); b2.z = -railOffset;
        const c1 = l2.clone(); c1.z = railOffset;
        const c2 = l2.clone(); c2.z = -railOffset;
        this._beam(leg, b1, c2, 0.22, 0.2, M);
        this._beam(leg, b2, c1, 0.22, 0.2, M);
        this._beam(leg, b1, b2, 0.2, 0.16, T);
      }

      // hydraulic actuator
      const p1 = new THREE.Vector3(14.4, 7.1, 1.4);
      const p2 = new THREE.Vector3(11.5, 17.4, 1.4);
      this._beam(leg, p1, p2, 0.36, 0.36, M);
      this._cylinder(leg, 0.17, 0.17, 1.3, 10, this.mats.copper, [p2.x, p2.y - 0.5, p2.z], [0.2, 0, 0.42], { noPick: true });

      // ladder + cable rail along the inner rail
      for (let s = 0; s < 18; s++) {
        const t = 0.12 + (s / 18) * 0.68;
        const p = foot.clone().lerp(shoulder, t);
        this._cylinder(leg, 0.035, 0.035, 0.85, 5, M, [p.x - 0.85, p.y, 0.94], [0, 0, Math.PI / 2], { noPick: true });
      }
      this._tubeAlong(leg, foot.clone().add(new THREE.Vector3(-0.95, 1.3, 1.05)), shoulder.clone().add(new THREE.Vector3(-0.85, -0.5, 1.05)), 0.06, this.mats.glowCyan);

      // warning paint + number decal near foot
      this._box(leg, [0.82, 1.2, 0.68], this.mats.hazard, [foot.x - 0.75, 4.4, 0.9], [0, 0, 0.2], { noPick: true });
      this._box(leg, [0.72, 0.8, 0.68], this.mats.hazard, [foot.x - 1.45, 5.6, -0.9], [0, 0, -0.2], { noPick: true });

      // shoulder gussets
      this._cylinder(leg, 1.06, 1.06, 2.1, 16, M, [shoulder.x, shoulder.y, 0], [Math.PI / 2, 0, 0], { cast: true });
      this._box(leg, [1.3, 2.6, 2.3], D, [shoulder.x + 0.6, shoulder.y - 1.2, 0], [0, 0, -0.28], { cast: true });
      this._boltRing(leg, [shoulder.x, shoulder.y, 1.4], 0.62, 8, 0.06, M, { axis: 'radial' });
    }

    this._fanify(g, legs, 6.2, 1.0, 0.018);
  }

  _tubeAlong(parent, a, b, radius, mat) {
    const curve = new THREE.CatmullRomCurve3([a, a.clone().lerp(b, 0.5).add(new THREE.Vector3(-0.2, 0, 0)), b]);
    const geo = new THREE.TubeGeometry(curve, 22, radius, 6, false);
    return this._mesh(parent, geo, mat, [0, 0, 0], [0, 0, 0], { receive: false });
  }

  _buildShell() {
    const g = this._newPart('shell');
    const panels = [];
    const panelCount = 8;
    const gap = 0.035;
    const arc = TAU / panelCount - gap;
    const half = arc / 2;

    for (let i = 0; i < panelCount; i++) {
      const angle = (i / panelCount) * TAU + Math.PI / 8;
      const panel = new THREE.Group();
      panel.rotation.y = angle;
      g.add(panel);
      panels.push(panel);

      const outer = new THREE.CylinderGeometry(8.45, 11.6, 12.1, 12, 4, true, Math.PI / 2 - half, arc);
      const outerMesh = this._mesh(panel, outer, this.mats.armor, [0, 13.7, 0], [0, 0, 0], { cast: true });
      outerMesh.material.side = THREE.DoubleSide;

      const inner = new THREE.CylinderGeometry(7.9, 10.9, 11.8, 10, 2, true, Math.PI / 2 - half + 0.02, arc - 0.04);
      const innerMesh = this._mesh(panel, inner, this.mats.armorDark, [0, 13.7, 0], [0, 0, 0], { receive: true });
      innerMesh.material.side = THREE.DoubleSide;

      // top and bottom lips
      const bottomLip = new THREE.Mesh(new THREE.TorusGeometry(11.0, 0.16, 6, 22, arc), this.mats.machined);
      bottomLip.rotation.x = Math.PI / 2;
      bottomLip.rotation.z = Math.PI / 2 - half;
      bottomLip.position.y = 7.68;
      panel.add(bottomLip);
      const topLip = new THREE.Mesh(new THREE.TorusGeometry(8.35, 0.12, 6, 22, arc), this.mats.machined);
      topLip.rotation.x = Math.PI / 2;
      topLip.rotation.z = Math.PI / 2 - half;
      topLip.position.y = 19.75;
      panel.add(topLip);

      // edge ribs
      const ribAngles = [-half + 0.035, 0, half - 0.035];
      ribAngles.forEach((a, idx) => {
        const rb = new THREE.Vector3(Math.cos(a) * 11.55, 7.7, -Math.sin(a) * 11.55);
        const rt = new THREE.Vector3(Math.cos(a) * 8.45, 19.75, -Math.sin(a) * 8.45);
        this._beam(panel, rb, rt, idx === 1 ? 0.2 : 0.38, 0.36, idx === 1 ? this.mats.titanium : this.mats.machined, { cast: false });
      });

      // inset panel and vents
      const faceAngle = 0;
      const face = new THREE.Group();
      face.position.set(Math.cos(faceAngle) * 10.45, 13.8, -Math.sin(faceAngle) * 10.45);
      face.rotation.y = Math.PI / 2;
      this._box(face, [3.45, 3.25, 0.16], this.mats.recess, [0, 0, 0], [0, 0, 0], { noPick: true });
      for (let v = 0; v < 7; v++) {
        this._box(face, [2.9, 0.08, 0.19], v % 2 === 0 ? this.mats.titanium : this.mats.dark, [0, -1.2 + v * 0.4, 0.13], [0, 0, 0], { noPick: true });
      }
      this._box(face, [0.22, 3.3, 0.22], this.mats.machined, [-1.7, 0, 0.02], [0, 0, 0], { noPick: true });
      this._box(face, [0.22, 3.3, 0.22], this.mats.machined, [1.7, 0, 0.02], [0, 0, 0], { noPick: true });
      panel.add(face);

      // one large decal on the +X facing panel
      if (i === 0) {
        const decalGroup = new THREE.Group();
        decalGroup.position.set(10.62, 14.0, 0);
        decalGroup.rotation.y = Math.PI / 2;
        this._decal(decalGroup, 'main', [5.8, 2.2], [0, 0, 0], [0, 0, 0]);
        panel.add(decalGroup);
        const warn = new THREE.Group();
        warn.position.set(10.15, 10.1, 0);
        warn.rotation.y = Math.PI / 2;
        this._decal(warn, 'warning', [3.0, 0.75], [0, 0, 0], [0, 0, 0]);
        panel.add(warn);
      }

      // small tech greebles around each panel
      for (let k = 0; k < 3; k++) {
        const a = -half * 0.6 + k * half * 0.6;
        const x = Math.cos(a) * 10.6;
        const z = -Math.sin(a) * 10.6;
        this._box(panel, [0.9, 0.3, 0.35], k % 2 ? this.mats.titanium : this.mats.machined,
          [x, 17.6 + k * 0.1, z], [0, Math.PI / 2 + a, 0], { noPick: true });
      }

      // each panel gets a short arc of captive fasteners rather than a full ring
      const arcBoltCount = 6;
      for (let b = 0; b < arcBoltCount; b++) {
        const aa = Math.PI / 2 - half * 0.75 + (b / (arcBoltCount - 1)) * half * 1.5;
        this._cylinder(panel, 0.045, 0.045, 0.09, 6, this.mats.machined,
          [Math.cos(aa) * 8.38, 19.85, -Math.sin(aa) * 8.38], [0, 0, 0], { noPick: true });
      }
    }

    this._fanify(g, panels, 3.1, 0.35, 0.035, null);

    // shoulder transition ring (stays with shell)
    this._cylinder(g, 8.1, 8.8, 1.1, 12, this.mats.armorAlt, [0, 20.2, 0], [0, 0, 0], { cast: true });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      this._box(g, [0.55, 1.2, 1.1], this.mats.machined,
        [Math.cos(a) * 8.7, 20.25, Math.sin(a) * 8.7], [0, -a, 0]);
    }
    this._boltRing(g, [0, 20.82, 0], 8.15, 48, 0.07, this.mats.machined);
  }

  _buildUpperThroat() {
    const g = this._newPart('upper-throat');
    // Open-ended cone: the plasma channel must remain visible when the
    // assembly is opened for inspection.
    this._cylinder(g, 6.95, 8.15, 4.35, 12, this.mats.armor, [0, 22.75, 0], [0, 0, 0], { cast: true, open: true });
    this._cylinder(g, 7.35, 7.35, 0.35, 12, this.mats.machined, [0, 24.2, 0], [0, 0, 0], { cast: false });
    this._cylinder(g, 8.35, 8.35, 0.28, 12, this.mats.armorDark, [0, 21.55, 0], [0, 0, 0], { cast: false });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + Math.PI / 12;
      const x = Math.cos(a) * 7.7;
      const z = Math.sin(a) * 7.7;
      this._box(g, [0.42, 3.4, 0.95], this.mats.armorAlt, [x, 22.7, z], [0, -a, 0], { cast: true });
      this._box(g, [0.12, 2.0, 0.5], this.mats.glowCyan, [x * 1.04, 22.5, z * 1.04], [0, -a, 0], { noPick: true });
      this._patternPanel(g, 0.9, 1.25, [x * 1.04, 23.65, z * 1.04], [0, -a + Math.PI / 2, 0], { rows: 5, noPick: true });
    }
    this._boltRing(g, [0, 24.42, 0], 7.28, 36, 0.06, this.mats.machined);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.35;
      this._pipe(g, [
        [Math.cos(a) * 8.2, 20.5, Math.sin(a) * 8.2],
        [Math.cos(a) * 7.7, 22.4, Math.sin(a) * 7.7],
        [Math.cos(a) * 7.15, 24.3, Math.sin(a) * 7.15],
      ], 0.09, this.mats.glowCyan, { segments: 18, radialSegments: 6, noPick: true });
    }
    // inner cowling visible through the open throat
    this._cylinder(g, 5.2, 6.2, 3.0, 16, this.mats.armorDark, [0, 22.6, 0], [0, 0, 0], { open: true, noPick: true });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      this._box(g, [0.18, 2.7, 0.48], this.mats.glowBlue,
        [Math.cos(a) * 5.65, 22.5, Math.sin(a) * 5.65], [0, -a, 0], { noPick: true });
    }
  }

  _buildReactorCore() {
    const g = this._newPart('reactor-core');
    const A = this.mats.armorDark;
    const M = this.mats.machined;
    const C = this.mats.copper;

    // vacuum vessel
    this._cylinder(g, 3.85, 4.4, 12.8, 24, this.mats.coreShell, [0, 14.3, 0], [0, 0, 0], { cast: true });
    this._cylinder(g, 4.45, 4.65, 0.55, 24, A, [0, 8.0, 0], [0, 0, 0], { cast: true });
    this._cylinder(g, 4.16, 4.35, 0.7, 24, M, [0, 20.55, 0], [0, 0, 0], { cast: true });
    this._cylinder(g, 3.05, 3.95, 1.4, 24, A, [0, 21.45, 0], [0, 0, 0], { cast: true });
    this._cylinder(g, 2.25, 2.55, 1.0, 16, M, [0, 22.2, 0], [0, 0, 0], { cast: true });

    // central plasma column, visible through the inspection slits
    const core = this._cylinder(g, 1.3, 1.3, 9.2, 20, this.mats.coreGlow, [0, 14.3, 0], [0, 0, 0], { noPick: false, receive: false });
    core.userData.core = true;
    core.userData.dynamic = true;
    this.coreMesh = core;

    // vertical inspection windows
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + Math.PI / 8;
      const x = Math.cos(a) * 4.22;
      const z = Math.sin(a) * 4.22;
      this._box(g, [0.28, 6.8, 0.65], this.mats.recess, [x, 14.1, z], [0, -a, 0], { noPick: true });
      this._box(g, [0.1, 6.4, 0.31], this.mats.glowCyan, [x * 1.012, 14.1, z * 1.012], [0, -a, 0], { noPick: true });
    }

    // coolant manifold bands
    for (let i = 0; i < 5; i++) {
      const y = 9.5 + i * 2.5;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(4.65, 0.13, 7, 34), i % 2 ? this.mats.glowCyan : C);
      ring.position.y = y;
      ring.rotation.x = Math.PI / 2;
      ring.userData.noPick = true;
      g.add(ring);
      this._boltRing(g, [0, y, 0], 4.9, 24, 0.055, M);
    }

    // lower support cage
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      this._beam(g,
        new THREE.Vector3(Math.cos(a) * 4.5, 8.2, Math.sin(a) * 4.5),
        new THREE.Vector3(Math.cos(a) * 2.7, 4.6, Math.sin(a) * 2.7),
        0.35, 0.35, M);
      this._box(g, [0.8, 1.2, 0.8], C, [Math.cos(a) * 3.1, 5.1, Math.sin(a) * 3.1], [0, -a, 0], { noPick: true });
    }

    // glowing core points for the bloom
    this._glowSprite(g, 0x7aeaff, 9, [0, 14.2, 0], 0.28);
    this._glowSprite(g, 0x54cfff, 18, [0, 14.2, 0], 0.09);
  }

  _buildIgnitionGate() {
    const g = this._newPart('ignition-gate');
    const M = this.mats.machined;
    const A = this.mats.armor;
    const angle = -0.55;
    const radial = 13.8;
    const group = new THREE.Group();
    group.rotation.y = -angle;
    g.add(group);

    const x = radial;
    const y = 5.85;
    this._cylinder(group, 2.45, 2.45, 0.7, 32, this.mats.armorDark, [x, y, 0], [0, 0, Math.PI / 2], { cast: true });
    this._cylinder(group, 2.18, 2.18, 0.24, 32, M, [x + 0.45, y, 0], [0, 0, Math.PI / 2], { cast: false });
    this._cylinder(group, 1.55, 1.55, 0.2, 32, this.mats.recess, [x + 0.63, y, 0], [0, 0, Math.PI / 2], { cast: false });
    const wheel = new THREE.Group();
    wheel.userData.dynamic = true;
    wheel.position.set(x + 0.75, y, 0);
    wheel.rotation.y = Math.PI / 2;
    this._cylinder(wheel, 1.3, 1.3, 0.2, 24, this.mats.dark, [0, 0, 0], [Math.PI / 2, 0, 0], { noPick: true });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU;
      this._box(wheel, [0.18, 2.1, 0.25], this.mats.titanium, [Math.cos(a) * 0.55, Math.sin(a) * 0.55, 0.16], [0, 0, a], { noPick: true });
    }
    this._cylinder(wheel, 0.45, 0.45, 0.38, 16, this.mats.glowAmber, [0, 0, 0.22], [Math.PI / 2, 0, 0], { noPick: true });
    group.add(wheel);
    this.ignitionRings.push(wheel);

    // hazard collar and bolts
    const ring = new THREE.Mesh(new THREE.TorusGeometry(2.42, 0.28, 8, 40), this.mats.hazard);
    ring.position.set(x + 0.2, y, 0);
    ring.rotation.y = Math.PI / 2;
    group.add(ring);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      this._cylinder(group, 0.1, 0.1, 0.2, 6, M, [x + 0.68, y + Math.sin(a) * 2.7, Math.cos(a) * 2.7], [0, 0, Math.PI / 2], { noPick: true });
    }

    // heavy conduit feeding the gate
    this._pipe(group, [
      [12.2, 4.1, 1.8], [12.9, 4.3, 1.8], [13.0, 5.7, 1.3], [12.45, 6.1, 0.5],
    ], 0.23, this.mats.pipeCopper, { flanges: 2, segments: 22 });
    this._box(group, [0.5, 1.1, 1.7], this.mats.dark, [13.1, 4.1, 2.2], [0, -0.35, 0], { noPick: true });
    this._glowSprite(group, 0xffa348, 3.0, [x + 0.9, y, 0], 0.45);
  }

  _buildMagneticRings() {
    const g = this._newPart('magnetic-rings');
    const ringObjs = [];
    for (let i = 0; i < 6; i++) {
      const extra = new THREE.Group();
      const y = 9.45 + i * 2.05;
      const radius = 4.75 + (i % 2) * 0.35;
      const main = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.2, 10, 48), this.mats.glowCyan);
      main.rotation.x = Math.PI / 2;
      main.userData.noPick = true;
      extra.add(main);
      const housing = new THREE.Mesh(new THREE.TorusGeometry(radius, 0.39, 8, 48), this.mats.armorDark);
      housing.rotation.x = Math.PI / 2;
      housing.scale.z = 0.6;
      housing.userData.noPick = true;
      extra.add(housing);
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * TAU;
        const node = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.7, 0.58), this.mats.machined);
        node.position.set(Math.cos(a) * (radius + 0.38), 0, Math.sin(a) * (radius + 0.38));
        node.rotation.y = -a;
        extra.add(node);
      }
      extra.userData.dynamic = true;
      extra.position.y = y;
      g.add(extra);
      ringObjs.push(extra);
      this.ignitionRings.push(extra);
    }
    this.magneticRings = ringObjs;
  }

  _buildInjector() {
    const g = this._newPart('injector');
    const M = this.mats.machined;
    const pods = [];
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i / 7) * TAU;
      const group = new THREE.Group();
      group.rotation.y = a;
      const x = 4.25;
      this._cylinder(group, 1.35, 1.15, 0.32, 20, M, [x, 24.45, 0], [0, 0, 0], { cast: false });
      this._cylinder(group, 1.0, 0.75, 0.3, 16, this.mats.copper, [x, 24.68, 0], [0, 0, 0], { noPick: true });
      for (let r = 0; r < 4; r++) {
        const rr = 0.23 + r * 0.22;
        for (let k = 0; k < 12; k++) {
          const aa = (k / 12) * TAU + r * 0.2;
          this._cylinder(group, 0.045, 0.045, 0.08, 5, this.mats.dark,
            [x + Math.cos(aa) * rr, 24.88, Math.sin(aa) * rr], [0, 0, 0], { noPick: true });
        }
      }
      this._cylinder(group, 0.28, 0.28, 0.18, 12, this.mats.glowCyan, [x, 24.93, 0], [0, 0, 0], { noPick: true });
      g.add(group);
      pods.push(group);
    }
    this._fanify(g, pods, 1.8, 0.2, 0.02);
  }

  _buildCombustion() {
    const g = this._newPart('combustion');
    const pods = [];
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i / 7) * TAU;
      const group = new THREE.Group();
      group.rotation.y = a;
      const x = 4.3;
      this._cylinder(group, 1.12, 1.42, 2.3, 18, this.mats.armorDark, [x, 25.8, 0], [0, 0, 0], { cast: true });
      this._cylinder(group, 1.47, 1.47, 0.22, 18, this.mats.copper, [x, 26.7, 0], [0, 0, 0], { noPick: true });
      this._cylinder(group, 1.3, 1.3, 0.3, 18, this.mats.glowAmber, [x, 26.94, 0], [0, 0, 0], { noPick: true });
      this._cylinder(group, 0.56, 0.75, 0.9, 12, this.mats.machined, [x, 24.5, 0], [0, 0, 0], { noPick: true });
      for (let k = 0; k < 8; k++) {
        const aa = (k / 8) * TAU;
        this._cylinder(group, 0.07, 0.07, 1.65, 6, this.mats.pipeCopper,
          [x + Math.cos(aa) * 0.35, 25.7, Math.sin(aa) * 0.35], [0, 0, 0], { noPick: true });
      }
      g.add(group);
      pods.push(group);
    }
    this._fanify(g, pods, 2.0, 0.1, 0.02);
  }

  _buildIgniters() {
    const g = this._newPart('igniters');
    const pods = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      const group = new THREE.Group();
      group.rotation.y = a;
      const x = 6.15;
      this._box(group, [0.55, 0.45, 0.55], this.mats.machined, [x, 24.1, 0], [0, 0, 0], { noPick: true });
      const rod = this._cylinder(group, 0.075, 0.075, 1.3, 8, this.mats.glowCyan, [x - 0.25, 24.6, 0], [0, 0, -0.55], { noPick: true });
      rod.userData.igniter = true;
      this._cylinder(group, 0.06, 0.06, 0.45, 6, this.mats.dark, [x - 0.25, 24.1, 0], [0, 0, 0], { noPick: true });
      g.add(group);
      pods.push(group);
    }
    this._fanify(g, pods, 1.4, 0.5, 0.02);
  }

  _buildHeatVents() {
    const g = this._newPart('heat-vents');
    const modules = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + Math.PI / 6;
      const mod = new THREE.Group();
      mod.rotation.y = a;
      g.add(mod);
      modules.push(mod);

      const x = 10.9;
      this._box(mod, [2.7, 9.1, 4.7], this.mats.armorDark, [x, 14.4, 0], [0, 0, 0], { cast: true });
      this._box(mod, [0.45, 8.2, 4.1], this.mats.titanium, [x + 1.5, 14.4, 0], [0, 0, 0], { cast: false });
      const glow = this._box(mod, [0.16, 7.4, 3.5], this.mats.heatGlow, [x + 1.79, 14.4, 0], [0, 0, 0], { noPick: true, receive: false });
      this.ventGlowMats.push(glow.material);
      for (let s = 0; s < 12; s++) {
        this._box(mod, [0.17, 0.18, 3.75], this.mats.recess, [x + 1.92, 10.6 + s * 0.64, 0], [0, 0, 0.28], { noPick: true });
      }
      this._box(mod, [0.7, 0.52, 4.65], this.mats.hazard, [x + 1.72, 9.65, 0], [0, 0, 0], { noPick: true });
      this._box(mod, [0.7, 0.52, 4.65], this.mats.hazard, [x + 1.72, 19.15, 0], [0, 0, 0], { noPick: true });

      // side edge beams and large cooling fins
      this._box(mod, [2.3, 9.6, 0.3], this.mats.machined, [x, 14.4, 2.4], [0, 0, 0], { cast: true });
      this._box(mod, [2.3, 9.6, 0.3], this.mats.machined, [x, 14.4, -2.4], [0, 0, 0], { cast: true });
      for (let f = 0; f < 5; f++) {
        this._box(mod, [1.9, 0.16, 1.6], f % 2 ? this.mats.copper : this.mats.titanium, [x + 0.4, 10.3 + f * 1.8, 3.15], [0, 0, 0], { noPick: true });
        this._box(mod, [1.9, 0.16, 1.6], f % 2 ? this.mats.copper : this.mats.titanium, [x + 0.4, 10.3 + f * 1.8, -3.15], [0, 0, 0], { noPick: true });
      }

      // duct elbow
      this._pipe(mod, [
        [x + 0.7, 19.0, 0.4], [x + 1.7, 20.2, 0.4], [x + 2.7, 20.5, 1.1], [x + 3.2, 21.7, 1.1],
      ], 0.55, this.mats.pipeCopper, { flanges: 2, segments: 26 });
      this._pipe(mod, [
        [x - 0.5, 9.7, -1.2], [x - 1.2, 8.4, -1.2], [x - 2.1, 7.7, -1.9],
      ], 0.32, this.mats.pipeCopper, { flanges: 2, segments: 20 });

      // sensor and warning plate
      this._box(mod, [0.22, 1.1, 1.9], this.mats.glowCyan, [x + 1.96, 7.1, 0], [0, 0, 0], { noPick: true, receive: false });
      this._boltRing(mod, [x + 1.93, 19.2, 0], 1.55, 12, 0.06, this.mats.machined);
      this._glowSprite(mod, 0xff8b36, 4.2, [x + 2.0, 14.2, 0], 0.16);
    }
    this._fanify(g, modules, 5.2, 0.8, 0.025);
  }

  _buildTurbopumps() {
    const g = this._newPart('turbopumps');
    const modules = [];
    const angles = [0.38, 0.38 + TAU / 3, 0.38 + TAU * 2 / 3];
    angles.forEach((a, index) => {
      const mod = new THREE.Group();
      mod.rotation.y = a;
      g.add(mod);
      modules.push(mod);
      const x = 14.9;
      const y = 4.4;

      this._box(mod, [2.8, 0.8, 3.7], this.mats.armorDark, [x, 3.15, 0], [0, 0, 0], { cast: true });
      this._box(mod, [2.35, 0.18, 3.2], this.mats.hazard, [x, 3.62, 0], [0, 0, 0], { noPick: true });

      // volute casing + motor
      this._cylinder(mod, 1.55, 1.7, 2.55, 20, this.mats.armor, [x, y + 1.0, 0], [Math.PI / 2, 0, 0], { cast: true });
      this._cylinder(mod, 1.75, 1.75, 0.32, 20, this.mats.machined, [x, y + 1.0, 1.35], [Math.PI / 2, 0, 0], { noPick: true });
      this._cylinder(mod, 1.24, 1.24, 2.4, 18, this.mats.armorDark, [x, y + 1.0, -1.55], [Math.PI / 2, 0, 0], { cast: true });
      this._cylinder(mod, 0.56, 0.56, 0.7, 16, this.mats.copper, [x, y + 1.0, -2.9], [Math.PI / 2, 0, 0], { noPick: true });
      this._cylinder(mod, 0.25, 0.25, 4.6, 10, this.mats.machined, [x + 0.1, y + 1.0, 0], [Math.PI / 2, 0, 0], { noPick: true });

      // spinner visible through the intake
      const rotor = new THREE.Group();
      rotor.userData.dynamic = true;
      rotor.position.set(x, y + 1.0, 1.5);
      for (let b = 0; b < 12; b++) {
        const aa = (b / 12) * TAU;
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.9, 0.18), this.mats.machined);
        blade.position.set(Math.cos(aa) * 0.78, Math.sin(aa) * 0.78, 0);
        blade.rotation.z = aa;
        rotor.add(blade);
      }
      mod.add(rotor);
      this.pumpRotors.push(rotor);
      this._cylinder(mod, 0.2, 0.2, 0.24, 10, this.mats.glowCyan, [0, 0, 0.2], [Math.PI / 2, 0, 0], { noPick: true });
      this._glowSprite(mod, 0x6ce6ff, 2.1, [x, y + 1.0, 2.0], 0.3);

      // outlet pipe and valve
      this._pipe(mod, [
        [x + 1.1, y + 1.0, 0.4], [x + 2.4, y + 1.7, 0.4], [x + 2.9, y + 4.0, 0.4], [x + 2.5, y + 5.7, 0.4],
      ], 0.44, this.mats.pipeCopper, { flanges: 3, segments: 34 });
      this._box(mod, [1.5, 1.1, 1.1], this.mats.machined, [x + 2.6, y + 5.9, 0.4], [0, 0, 0], { noPick: true });
      const wheel = new THREE.Group();
      wheel.position.set(x + 2.6, y + 6.6, 0.4);
      wheel.rotation.x = Math.PI / 2;
      this._valveWheel(wheel, [0, 0, 0], 0.52, this.mats.orange || this.mats.copper);
      mod.add(wheel);

      // pressure gauges + labels
      this._cylinder(mod, 0.3, 0.3, 0.15, 16, this.mats.glass, [x + 1.3, y + 2.3, 1.15], [Math.PI / 2, 0, 0], { noPick: true });
      this._box(mod, [1.2, 0.42, 0.12], this.mats.dark, [x - 1.2, y + 2.35, 1.1], [0, 0, 0], { noPick: true });
      this._box(mod, [0.7, 0.1, 0.03], this.mats.glowAmber, [x - 1.22, y + 2.35, 1.18], [0, 0, 0], { noPick: true });
      this._boltRing(mod, [x, 3.66, 0], 1.55, 8, 0.07, this.mats.machined);
    });
    this._fanify(g, modules, 4.8, 0.7, 0.035);
  }

  _buildFuelLines() {
    const g = this._newPart('fuel-lines');
    const routes = [];
    const angles = [0.38, 0.38 + TAU / 3, 0.38 + TAU * 2 / 3];
    angles.forEach((a, idx) => {
      const route = new THREE.Group();
      route.rotation.y = a;
      g.add(route);
      routes.push(route);
      const pts = [
        [17.0, 4.8, 0.4], [16.8, 7.0, 0.4], [14.3, 9.8, 0.2], [13.1, 13.0, -0.2],
        [11.2, 17.0, 0.0], [9.1, 21.4, 0.2], [6.8, 25.2, 0.1], [4.9, 26.9, 0.1],
      ];
      const { curve } = this._pipe(route, pts, 0.48, this.mats.pipeCopper, { flanges: 5, segments: 64, cast: false });
      const { curve: curve2 } = this._pipe(route, pts.map(p => [p[0] + 0.82, p[1] + 0.06, p[2] - 0.7]), 0.23, this.mats.copper, { flanges: 4, segments: 64, cast: false });
      // rings of bolts on each flange and a few inline valves
      for (let k = 1; k <= 5; k++) {
        const p = curve.getPointAt(k / 6);
        this._boltRing(route, [p.x, p.y, p.z], 0.75, 10, 0.055, this.mats.machined);
      }
      this._valveWheel(route, [13.8, 11.0, 0.2], 0.62, this.mats.machined);
      this._valveWheel(route, [10.3, 19.1, 0.0], 0.52, this.mats.copper);
      // brackets
      for (let k = 0; k < 5; k++) {
        const t = 0.15 + k * 0.16;
        const p = curve.getPointAt(t);
        this._box(route, [1.1, 0.28, 0.32], this.mats.titanium, [p.x - 0.3, p.y, p.z], [0, 0, 0], { noPick: true });
      }
      // small sensor clamps
      const p = curve.getPointAt(0.53);
      this._box(route, [0.3, 0.3, 0.3], this.mats.glowCyan, [p.x + 0.45, p.y + 0.4, p.z + 0.5], [0, 0, 0], { noPick: true });
      this._box(route, [0.28, 0.25, 0.3], this.mats.dark, [p.x + 0.45, p.y + 0.7, p.z + 0.5], [0, 0, 0], { noPick: true });
    });
    this._fanify(g, routes, 3.9, 0.4, 0.03);
  }

  _buildCryoLines() {
    const g = this._newPart('cryo-lines');
    const routes = [];
    for (let i = 0; i < 5; i++) {
      const angle = (i / 5) * TAU + 0.3;
      const route = new THREE.Group();
      route.rotation.y = angle;
      g.add(route);
      routes.push(route);
      this._pipe(route, [
        [18.8, 3.35, 0.9], [15.4, 4.8, 0.9], [13.4, 8.2, 0.7], [12.8, 11.3, -0.3],
        [10.5, 15.2, 0.0], [8.2, 18.7, 0.6], [5.9, 23.3, 0.4], [3.5, 26.1, 0.1],
      ], 0.115, this.mats.glowCyan, { flanges: 7, segments: 60, radialSegments: 6 });
      this._pipe(route, [
        [18.3, 3.3, 1.35], [15.0, 4.7, 1.35], [12.9, 8.1, 1.15], [12.2, 11.3, 0.9],
        [10.0, 15.0, 1.1], [7.8, 18.5, 1.2],
      ], 0.07, this.mats.glowBlue, { flanges: 5, segments: 46, radialSegments: 6 });
      // insulated clamps
      for (let k = 0; k < 6; k++) {
        const t = 0.1 + k * 0.14;
        const p = new THREE.Vector3().fromArray([
          18.8, 3.35, 0.9
        ]).lerp(new THREE.Vector3(3.5, 26.1, 0.1), t);
        this._box(route, [0.22, 0.18, 0.6], this.mats.recess, [p.x, p.y, 0.9], [0, 0, 0], { noPick: true });
      }
      this._glowSprite(route, 0x53e3ff, 1.5, [13.0, 9.5, 1.2], 0.3);
    }
    this._fanify(g, routes, 2.2, 0.7, 0.02);
  }

  _buildPreheater() {
    const g = this._newPart('preheater');
    const angle = 2.0;
    const group = new THREE.Group();
    group.rotation.y = angle;
    g.add(group);
    const x = 13.5;
    this._box(group, [3.2, 0.6, 3.4], this.mats.armorDark, [x, 3.1, 0], [0, 0, 0], { cast: true });
    this._cylinder(group, 1.7, 2.0, 8.4, 18, this.mats.armor, [x, 7.7, 0], [0, 0, 0], { cast: true });
    this._cylinder(group, 1.2, 1.9, 1.2, 18, this.mats.armorDark, [x, 12.5, 0], [0, 0, 0], { cast: true });
    this._cylinder(group, 1.15, 1.15, 0.5, 18, this.mats.glowAmber, [x, 11.6, 0], [0, 0, 0], { noPick: true });
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.85 - i * 0.06, 0.12, 7, 26), this.mats.copper);
      ring.position.set(x, 4.7 + i * 1.7, 0);
      ring.rotation.x = Math.PI / 2;
      group.add(ring);
    }
    this._pipe(group, [
      [x - 1.0, 3.4, 0.8], [x - 1.4, 4.2, 1.1], [x - 1.4, 9.5, 1.1], [x - 0.8, 11.5, 0.7],
    ], 0.28, this.mats.pipeCopper, { flanges: 3, segments: 30 });
    this._pipe(group, [
      [x + 1.1, 12.9, 0.2], [x + 2.3, 13.4, 0.4], [x + 2.8, 15.7, 0.4],
    ], 0.23, this.mats.pipeCopper, { flanges: 2, segments: 24 });
    this._box(group, [2.2, 0.16, 2.2], this.mats.hazard, [x, 3.45, 0], [0, 0, 0], { noPick: true });
    this._decal(group, 'access', [2.2, 0.7], [x, 10.0, 1.94], [0, 0, 0]);
    // ladder
    for (let i = 0; i < 8; i++) {
      this._cylinder(group, 0.03, 0.03, 0.8, 5, this.mats.titanium, [x - 1.8, 3.8 + i * 0.7, 1.1], [0, 0, Math.PI / 2], { noPick: true });
    }
    this._box(group, [0.14, 6.0, 0.14], this.mats.titanium, [x - 2.2, 6.6, 1.1], [0, 0, 0], { noPick: true });
    this._box(group, [0.14, 6.0, 0.14], this.mats.titanium, [x - 1.4, 6.6, 1.1], [0, 0, 0], { noPick: true });
  }

  _buildNozzles() {
    const g = this._newPart('nozzles');
    const pods = [];
    const M = this.mats.machined;
    const A = this.mats.armor;
    const D = this.mats.armorDark;

    // nozzle deck / thrust ring
    this._cylinder(g, 8.7, 9.6, 1.15, 24, A, [0, 25.35, 0], [0, 0, 0], { cast: true });
    this._cylinder(g, 8.25, 8.25, 0.32, 24, M, [0, 26.02, 0], [0, 0, 0], { cast: false });
    this._cylinder(g, 6.6, 6.6, 0.18, 24, this.mats.dark, [0, 26.18, 0], [0, 0, 0], { noPick: true });
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      this._box(g, [0.32, 0.5, 1.6], i % 4 === 0 ? this.mats.glowAmber : D,
        [Math.cos(a) * 8.0, 26.35, Math.sin(a) * 8.0], [0, -a, 0], { noPick: true });
    }
    this._boltRing(g, [0, 26.22, 0], 8.05, 48, 0.07, M);

    for (let i = 0; i < 7; i++) {
      const angle = -Math.PI / 2 + Math.PI / 7 + (i / 7) * TAU;
      const unit = new THREE.Group();
      unit.rotation.y = angle;
      g.add(unit);
      const pod = new THREE.Group();
      pod.position.set(4.65, 26.75, 0);
      pod.rotation.z = -0.075;
      unit.add(pod);
      pods.push(pod);
      this.nozzlePods.push(pod);

      const bellHeight = 6.5;
      const profile = [
        new THREE.Vector2(0.75, 0),
        new THREE.Vector2(0.9, 0.22),
        new THREE.Vector2(1.05, 0.8),
        new THREE.Vector2(1.26, 1.65),
        new THREE.Vector2(1.48, 2.8),
        new THREE.Vector2(1.65, 4.1),
        new THREE.Vector2(1.78, 5.35),
        new THREE.Vector2(1.9, 6.15),
        new THREE.Vector2(1.92, 6.45),
      ];
      const lathe = new THREE.LatheGeometry(profile, 28);
      this._mesh(pod, lathe, A, [0, 0, 0], [0, 0, 0], { cast: true });
      const inner = new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p.x * 0.93, p.y)), 28);
      this._mesh(pod, inner, this.mats.nozzleInner, [0, 0, 0], [0, 0, 0], { noPick: false, receive: false });

      // lip and throat rings + bolt detail
      const lip = new THREE.Mesh(new THREE.TorusGeometry(1.92, 0.08, 6, 36), this.mats.machined);
      lip.position.y = 6.45;
      lip.rotation.x = Math.PI / 2;
      pod.add(lip);
      this._boltRing(pod, [0, 6.52, 0], 1.72, 20, 0.038, M);
      const throat = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.08, 5, 24), this.mats.glowCyan);
      throat.position.y = 0.22;
      throat.rotation.x = Math.PI / 2;
      throat.userData.noPick = true;
      pod.add(throat);

      // regeneration ribs / coolant tubes around the bell
      for (let r = 0; r < 10; r++) {
        const a = (r / 10) * TAU;
        const pts = profile.slice(1, 6).map(p => new THREE.Vector3(
          Math.cos(a) * (p.x + 0.045),
          p.y,
          Math.sin(a) * (p.x + 0.045)
        ));
        this._pipe(pod, pts, 0.035, r % 3 === 0 ? this.mats.pipeCopper : M, { segments: 16, radialSegments: 5, noPick: true });
      }
      // stiffener rings
      for (let s = 0; s < 3; s++) {
        const y = [1.9, 3.9, 5.8][s];
        const p = profile.reduce((best, cur) => Math.abs(cur.y - y) < Math.abs(best.y - y) ? cur : best, profile[0]);
        const ring = new THREE.Mesh(new THREE.TorusGeometry(p.x + 0.04, 0.055, 5, 26), this.mats.titanium);
        ring.position.y = p.y;
        ring.rotation.x = Math.PI / 2;
        ring.userData.noPick = true;
        pod.add(ring);
      }

      // gimbal actuator lugs on the bell base
      this._box(pod, [0.42, 0.26, 0.5], M, [0.9, 0.15, 0], [0, 0, 0], { noPick: true });
      this._box(pod, [0.42, 0.26, 0.5], M, [-0.9, 0.15, 0], [0, 0, 0], { noPick: true });

      const mouth = new THREE.Object3D();
      mouth.position.set(0, bellHeight + 0.12, 0);
      pod.add(mouth);
      this.nozzleMouths.push(mouth);

      // faint idle light at the throat
      const spr = this._glowSprite(pod, 0x68e8ff, 2.1, [0, 1.9, 0], 0.2);
      spr.userData.nozzleGlow = true;
      this.nozzleGlowSprites = this.nozzleGlowSprites || [];
      this.nozzleGlowSprites.push(spr);
    }

    // ring truss under the deck
    this._cylinder(g, 8.9, 8.9, 0.4, 24, D, [0, 24.75, 0], [0, 0, 0], { open: true, receive: false });
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU;
      this._beam(g,
        new THREE.Vector3(Math.cos(a) * 8.7, 24.8, Math.sin(a) * 8.7),
        new THREE.Vector3(Math.cos(a) * 7.2, 22.9, Math.sin(a) * 7.2),
        0.36, 0.3, M);
    }
    this._fanify(g, pods.map(p => p.parent), 2.8, 0.5, 0.03);
  }

  _buildNozzleCooling() {
    const g = this._newPart('nozzle-cooling');
    const modules = [];
    // big manifold around the cluster
    const manifold = new THREE.Mesh(new THREE.TorusGeometry(6.8, 0.28, 8, 48), this.mats.copper);
    manifold.rotation.x = Math.PI / 2;
    manifold.position.y = 28.2;
    g.add(manifold);
    const manifold2 = manifold.clone();
    manifold2.position.y = 31.1;
    manifold2.scale.setScalar(0.82);
    g.add(manifold2);
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i / 7) * TAU;
      const group = new THREE.Group();
      group.rotation.y = a;
      const feed = this._pipe(group, [
        [6.5, 27.0, 0], [6.45, 28.2, 0], [5.4, 29.0, 0], [4.9, 30.2, 0],
      ], 0.14, this.mats.glowCyan, { segments: 22, radialSegments: 6 });
      const coil = new THREE.Group();
      coil.position.set(4.65, 30.8, 0);
      const torus = new THREE.Mesh(new THREE.TorusGeometry(2.0, 0.11, 6, 24), this.mats.copper);
      torus.rotation.x = Math.PI / 2;
      coil.add(torus);
      for (let k = 0; k < 4; k++) {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(1.7 - k * 0.08, 0.065, 5, 20), this.mats.glowCyan);
        ring.position.y = -0.8 + k * 0.55;
        ring.rotation.x = Math.PI / 2;
        ring.userData.noPick = true;
        coil.add(ring);
      }
      group.add(coil);
      g.add(group);
      modules.push(group);
    }
    this._fanify(g, modules, 2.4, 0.9, 0.02);
  }

  _buildGimbal() {
    const g = this._newPart('gimbal');
    const modules = [];
    for (let i = 0; i < 7; i++) {
      const angle = -Math.PI / 2 + Math.PI / 7 + (i / 7) * TAU;
      const group = new THREE.Group();
      group.rotation.y = angle;
      const x = 4.65;
      const y = 26.6;
      this._cylinder(group, 1.1, 1.1, 0.45, 20, this.mats.machined, [x, y, 0], [0, 0, 0], { cast: true });
      const ring1 = new THREE.Mesh(new THREE.TorusGeometry(1.05, 0.1, 6, 24), this.mats.titanium);
      ring1.position.set(x, y + 0.3, 0);
      ring1.rotation.x = Math.PI / 2;
      group.add(ring1);
      const ring2 = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.08, 6, 22), this.mats.glowCyan);
      ring2.position.set(x, y + 0.52, 0);
      ring2.rotation.x = Math.PI / 2;
      ring2.userData.noPick = true;
      group.add(ring2);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TAU + Math.PI / 4;
        this._beam(group,
          new THREE.Vector3(x + Math.cos(a) * 0.45, y + 0.4, Math.sin(a) * 0.45),
          new THREE.Vector3(x + Math.cos(a) * 1.25, y + 1.25, Math.sin(a) * 1.25),
          0.17, 0.15, this.mats.machined);
      }
      this._cylinder(group, 0.17, 0.17, 1.2, 8, this.mats.copper, [x + 0.8, y + 0.8, 0.9], [0.3, 0, -0.45], { noPick: true });
      this._boltRing(group, [x, y + 0.08, 0], 0.82, 12, 0.045, this.mats.machined);
      g.add(group);
      modules.push(group);
    }
    this._fanify(g, modules, 2.1, 0.25, 0.04);
  }

  _buildVectorVanes() {
    const g = this._newPart('vector-vanes');
    const vanes = [];
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.quadraticCurveTo(1.5, 0.2, 2.65, 2.0);
    shape.quadraticCurveTo(3.0, 3.2, 2.55, 4.75);
    shape.lineTo(1.35, 5.35);
    shape.quadraticCurveTo(0.4, 3.0, 0, 0);
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth: 0.3,
      bevelEnabled: true,
      bevelSize: 0.05,
      bevelThickness: 0.05,
      bevelSegments: 1,
      curveSegments: 6,
    });
    geo.translate(0, 0, -0.15);
    const edgeGeo = new THREE.BoxGeometry(0.1, 4.9, 0.38);

    for (let i = 0; i < 12; i++) {
      const angle = (i / 12) * TAU + Math.PI / 12;
      const vane = new THREE.Group();
      vane.rotation.y = angle;
      const blade = new THREE.Mesh(geo, this.mats.armorAlt);
      blade.position.set(7.2, 25.0, 0);
      blade.castShadow = true;
      vane.add(blade);
      const spine = new THREE.Mesh(edgeGeo, this.mats.machined);
      spine.position.set(9.55, 27.6, 0);
      spine.rotation.z = 0.1;
      vane.add(spine);
      // orange tip block
      this._box(vane, [0.75, 0.18, 0.38], this.mats.glowAmber, [9.35, 30.0, 0], [0, 0, 0], { noPick: true });
      this._box(vane, [0.5, 0.12, 0.42], this.mats.hazard, [8.1, 25.35, 0], [0, 0, 0], { noPick: true });
      this._boltRing(vane, [7.6, 25.1, 0], 0.55, 6, 0.04, this.mats.machined);
      g.add(vane);
      vanes.push(vane);
    }
    this._fanify(g, vanes, 4.9, -0.2, 0.11);
  }

  _buildDeflector() {
    const g = this._newPart('deflector');
    const profile = [
      new THREE.Vector2(0.05, 0),
      new THREE.Vector2(0.62, 0.4),
      new THREE.Vector2(1.05, 1.4),
      new THREE.Vector2(1.25, 3.0),
      new THREE.Vector2(1.18, 4.9),
      new THREE.Vector2(0.9, 6.4),
      new THREE.Vector2(0.26, 8.0),
      new THREE.Vector2(0.02, 8.3),
    ];
    this._mesh(g, new THREE.LatheGeometry(profile, 28), this.mats.armorAlt, [0, 25.8, 0], [0, 0, 0], { cast: true });
    this._mesh(g, new THREE.LatheGeometry(profile.map(p => new THREE.Vector2(p.x * 0.96, p.y)), 28), this.mats.nozzleInner, [0, 25.82, 0], [0, 0, 0], { noPick: true });
    for (let i = 0; i < 4; i++) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry([1.0, 1.22, 1.12, 0.55][i], 0.08, 6, 24), this.mats.copper);
      ring.position.y = 27.3 + i * 1.6;
      ring.rotation.x = Math.PI / 2;
      g.add(ring);
    }
    this._glowSprite(g, 0x72e7ff, 6.2, [0, 30.5, 0], 0.35);
    this._cylinder(g, 0.33, 0.33, 0.8, 12, this.mats.glowCyan, [0, 26.0, 0], [0, 0, 0], { noPick: true });
    this._boltRing(g, [0, 26.7, 0], 1.0, 12, 0.05, this.mats.machined);
  }

  _buildControl() {
    const g = this._newPart('control');
    const group = new THREE.Group();
    group.rotation.y = 1.5;
    g.add(group);
    const x = 14.6;
    const y = 5.0;
    this._box(group, [4.5, 0.65, 4.0], this.mats.armorDark, [x, 2.95, 0], [0, 0, 0], { cast: true });
    // main pod with chamfered silhouette
    this._box(group, [4.1, 3.1, 5.6], this.mats.armor, [x, y, 0], [0, 0, 0], { cast: true });
    this._box(group, [3.55, 0.4, 5.1], this.mats.machined, [x, 6.75, 0], [0, 0, 0], { cast: true });
    this._box(group, [3.85, 0.45, 5.25], this.mats.hazard, [x, 3.65, 0], [0, 0, 0], { noPick: true });
    this._box(group, [0.18, 0.85, 4.3], this.mats.glass, [x + 2.08, y + 0.3, 0], [0, 0, 0], { noPick: true });
    for (let i = 0; i < 4; i++) {
      this._box(group, [0.25, 0.7, 0.12], this.mats.armorDark, [x + 2.2, y + 0.3, -1.8 + i * 1.2], [0, 0, 0], { noPick: true });
    }
    // roof antenna + dishes
    this._cylinder(group, 0.08, 0.08, 2.3, 6, this.mats.machined, [x - 1.2, 8.1, 1.3], [0, 0, 0], { noPick: true });
    this._cylinder(group, 0.05, 0.05, 1.4, 6, this.mats.machined, [x - 1.5, 8.6, 1.0], [0, 0, -0.5], { noPick: true });
    const dish = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 8, 0, TAU, 0, Math.PI / 2), this.mats.machined);
    dish.position.set(x + 1.5, 7.65, 1.4);
    dish.rotation.x = -1.1;
    group.add(dish);
    this._glowSprite(group, 0xffad4b, 1.3, [x - 1.5, 9.1, 1.0], 0.8);
    // side service door and steps
    this._box(group, [0.1, 1.7, 1.3], this.mats.dark, [x + 2.12, 4.65, -2.0], [0, 0, 0], { noPick: true });
    this._decal(group, 'access', [2.0, 0.62], [x + 2.18, 5.1, -2.0], [0, Math.PI / 2, 0]);
    for (let i = 0; i < 5; i++) {
      this._box(group, [0.75, 0.1, 1.3], this.mats.grating, [x + 2.5 + i * 0.22, 3.25 + i * 0.16, 0], [0, 0, 0], { noPick: true });
    }
    this._boltRing(group, [x, 6.98, 0], 2.0, 12, 0.07, this.mats.machined);
  }

  _buildCatwalk() {
    const g = this._newPart('catwalk');
    const A = this.mats.grating;
    const M = this.mats.machined;
    const y0 = 20.02;
    const inner = 9.25;
    const outer = 11.7;

    const ringGeo = new THREE.RingGeometry(inner, outer, 128);
    const ring = this._mesh(g, ringGeo, A, [0, y0, 0], [-Math.PI / 2, 0, 0], { receive: true });
    ring.material.side = THREE.DoubleSide;
    this._cylinder(g, outer - 0.03, outer - 0.03, 0.16, 96, this.mats.armorDark, [0, y0 - 0.12, 0], [0, 0, 0], { open: true, noPick: true });
    this._cylinder(g, inner + 0.03, inner + 0.03, 0.16, 96, this.mats.armorDark, [0, y0 - 0.12, 0], [0, 0, 0], { open: true, noPick: true });

    // cantilever brackets back to the upper hull
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      this._beam(g,
        new THREE.Vector3(Math.cos(a) * 8.2, y0 - 1.25, Math.sin(a) * 8.2),
        new THREE.Vector3(Math.cos(a) * (inner + 0.35), y0 - 0.16, Math.sin(a) * (inner + 0.35)),
        0.22, 0.2, M);
      this._box(g, [0.18, 0.6, 0.5], this.mats.dark,
        [Math.cos(a) * 8.35, y0 - 0.55, Math.sin(a) * 8.35], [0, -a, 0], { noPick: true });
    }

    // outer rail: top and mid
    for (const h of [0.65, 1.22]) {
      const rail = new THREE.Mesh(new THREE.TorusGeometry(outer - 0.05, 0.055, 5, 128), M);
      rail.position.y = y0 + h;
      rail.rotation.x = Math.PI / 2;
      g.add(rail);
    }
    const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.065, 0.065, 1.32, 6), M, 48);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    for (let i = 0; i < 48; i++) {
      const a = (i / 48) * TAU;
      m.compose(new THREE.Vector3(Math.cos(a) * (outer - 0.05), y0 + 0.7, Math.sin(a) * (outer - 0.05)), q, new THREE.Vector3(1, 1, 1));
      posts.setMatrixAt(i, m);
    }
    posts.castShadow = false;
    g.add(posts);
    // inner rail
    for (const h of [0.55, 1.05]) {
      const rail = new THREE.Mesh(new THREE.TorusGeometry(inner + 0.1, 0.045, 5, 128), this.mats.titanium);
      rail.position.y = y0 + h;
      rail.rotation.x = Math.PI / 2;
      g.add(rail);
    }

    // hatch platforms / radial extensions
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * TAU + 0.6;
      const platform = new THREE.Group();
      platform.rotation.y = -a;
      this._box(platform, [4.6, 0.22, 2.6], A, [13.0, y0 + 0.06, 0], [0, 0, 0], { receive: true });
      for (let p = 0; p < 6; p++) {
        this._box(platform, [0.08, 0.9, 0.08], M, [11.0 + p * 0.63, y0 + 0.72, 1.15], [0, 0, 0], { noPick: true });
      }
      this._box(platform, [3.9, 0.07, 0.07], M, [13.1, y0 + 1.17, 1.15], [0, 0, 0], { noPick: true });
      g.add(platform);
    }

    // a steep service stair spiralling up from the lower deck
    const stair = new THREE.Group();
    for (let i = 0; i < 26; i++) {
      const a = 0.8 + i * 0.055;
      const r = 13.9 - i * 0.1;
      const y = 9.0 + i * 0.425;
      this._box(stair, [0.85, 0.12, 1.65], this.mats.grating,
        [Math.cos(a) * r, y, Math.sin(a) * r], [0, -a, 0], { noPick: true });
      if (i % 3 === 0) {
        this._box(stair, [0.08, 1.0, 0.08], M, [Math.cos(a) * (r + 0.8), y + 0.5, Math.sin(a) * (r + 0.8)], [0, 0, 0], { noPick: true });
      }
    }
    g.add(stair);

    // hazard tail plates along the walkway
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU;
      this._box(g, [0.22, 0.05, 1.8], this.mats.glowAmber,
        [Math.cos(a) * (outer + 0.08), y0 + 0.12, Math.sin(a) * (outer + 0.08)], [0, -a, 0], { noPick: true });
    }
    this._decal(g, 'warning', [2.2, 0.6], [0, y0 + 0.19, outer - 0.1], [-Math.PI / 2, 0, 0]);
  }

  _buildSensorMast() {
    const g = this._newPart('sensor-mast');
    const mast = new THREE.Group();
    mast.rotation.y = 3.65;
    g.add(mast);
    const footX = 15.4;
    const baseY = 3.15;
    this._box(mast, [2.8, 0.65, 2.8], this.mats.armorDark, [footX, baseY, 0], [0, 0, 0], { cast: true });
    this._box(mast, [2.2, 0.2, 2.2], this.mats.hazard, [footX, baseY + 0.44, 0], [0, 0, 0], { noPick: true });

    const top = new THREE.Vector3(footX - 1.6, 28.2, 0);
    const base = new THREE.Vector3(footX, baseY + 0.4, 0);
    const dir = new THREE.Vector3().subVectors(top, base).normalize();
    const side = new THREE.Vector3(0, 0, 0.6);
    const side2 = new THREE.Vector3(-0.52, 0, -0.3);
    for (const offset of [side, side2, side.clone().multiplyScalar(-0.5).add(side2.clone().multiplyScalar(-1))]) {
      this._beam(mast, base.clone().add(offset), top.clone().add(offset), 0.16, 0.16, this.mats.titanium);
    }
    // diagonal lattice
    for (let i = 0; i < 9; i++) {
      const t1 = i / 9;
      const t2 = (i + 1) / 9;
      const p1 = base.clone().lerp(top, t1).add(side);
      const p2 = base.clone().lerp(top, t2).add(side2);
      const p3 = base.clone().lerp(top, t1).add(side2);
      const p4 = base.clone().lerp(top, t2).add(side.clone().multiplyScalar(-0.5));
      this._beam(mast, p1, p2, 0.075, 0.075, this.mats.machined);
      this._beam(mast, p3, p4, 0.075, 0.075, this.mats.machined);
    }
    // sensor dishes
    const dish = new THREE.Mesh(new THREE.SphereGeometry(1.05, 18, 10, 0, TAU, 0, Math.PI / 2), this.mats.machined);
    dish.position.set(footX - 1.5, 23.0, 1.3);
    dish.rotation.x = -1.2;
    mast.add(dish);
    this._cylinder(mast, 0.08, 0.08, 2.1, 6, this.mats.titanium, [footX - 1.6, 24.2, 1.25], [0, 0, 0.25], { noPick: true });
    const dish2 = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 8, 0, TAU, 0, Math.PI / 2), this.mats.armorAlt);
    dish2.position.set(footX - 1.1, 26.8, -1.0);
    dish2.rotation.x = 0.7;
    mast.add(dish2);
    // instruments
    this._box(mast, [0.9, 0.65, 0.7], this.mats.armorDark, [footX - 1.7, 19.7, 0.8], [0, 0, 0], { noPick: true });
    this._cylinder(mast, 0.32, 0.32, 0.12, 12, this.mats.glass, [footX - 1.7, 20.05, 1.22], [0, 0, 0], { noPick: true });
    this._box(mast, [0.55, 0.55, 0.55], this.mats.glowAmber, [footX - 1.6, 24.7, -0.9], [0, 0, 0], { noPick: true });
    // aviation beacon
    this._glowSprite(mast, 0xff5b3f, 1.8, [footX - 1.6, 28.45, 0], 1);
    this._cylinder(mast, 0.13, 0.13, 0.5, 8, this.mats.beacon, [footX - 1.6, 28.45, 0], [0, 0, 0], { noPick: true });
    this._decal(mast, 'access', [1.7, 0.5], [footX + 0.02, 7.0, 0], [0, Math.PI / 2, 0]);
    this._boltRing(mast, [footX, baseY + 0.48, 0], 1.3, 10, 0.065, this.mats.machined);
  }

  _buildAux() {
    const g = this._newPart('aux');
    const modules = [];
    const angles = [0.95, 2.95, 4.95, 5.92];
    angles.forEach((a, idx) => {
      const group = new THREE.Group();
      group.rotation.y = a;
      g.add(group);
      modules.push(group);
      const x = 14.1;
      this._box(group, [3.1, 2.6, 3.8], this.mats.armor, [x, 4.2, 0], [0, 0, 0], { cast: true });
      this._box(group, [3.4, 0.25, 4.1], this.mats.hazard, [x, 3.0, 0], [0, 0, 0], { noPick: true });
      this._box(group, [0.16, 0.55, 2.5], this.mats.glass, [x + 1.58, 5.0, 0], [0, 0, 0], { noPick: true });
      this._patternPanel(group, 1.3, 1.2, [x - 1.58, 4.0, 0], [0, -Math.PI / 2, 0], { rows: 5, noPick: true });
      this._box(group, [2.2, 0.2, 2.5], this.mats.machined, [x, 5.55, 0], [0, 0, 0], { noPick: true });
      this._pipe(group, [
        [x - 1.2, 5.0, 1.4], [x - 1.6, 6.2, 1.7], [x - 2.1, 6.4, 2.6],
      ], 0.19, this.mats.pipeCopper, { segments: 20, flanges: 1 });
      for (let i = 0; i < 3; i++) {
        this._box(group, [1.8, 0.08, 0.16], this.mats.dark, [x - 0.5, 3.5 + i * 0.5, 1.93], [0, 0, 0], { noPick: true });
      }
      this._boltRing(group, [x, 5.72, 0], 1.3, 8, 0.05, this.mats.machined);
    });
    this._fanify(g, modules, 5.6, 0.4, 0.03);
  }

  _buildBeacons() {
    const g = this._newPart('beacons');
    const positions = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + 0.2;
      positions.push([Math.cos(a) * 18.3, 3.45, Math.sin(a) * 18.3]);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + 0.35;
      positions.push([Math.cos(a) * 11.2, 18.5, Math.sin(a) * 11.2]);
    }
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU;
      positions.push([Math.cos(a) * 9.2, 4.2, Math.sin(a) * 9.2]);
    }
    for (const [x, y, z] of positions) {
      const base = this._cylinder(g, 0.18, 0.22, 0.22, 8, this.mats.dark, [x, y, z], [0, 0, 0], { noPick: true });
      const bulb = this._cylinder(g, 0.11, 0.11, 0.2, 8, this.mats.beacon, [x, y + 0.2, z], [0, 0, 0], { noPick: false });
      this.beaconMeshes.push(bulb);
      const sprite = this._glowSprite(g, 0xff5d3d, 1.4, [x, y + 0.23, z], 0.9);
      this.beaconSprites.push(sprite);
    }
    this._fanify(g, [], 0, 0, 0);
  }

  _buildDecals() {
    // reserved for additional markings; decals are created inline with parts
  }

  _createAnchors() {
    for (const def of PARTS) {
      if (def.label) this._registerLabelAnchor(def.id, def.label.pos);
    }
    this.finalizeAnchors?.();
  }

  /* ------------------------------------------------------------------ */
  /*  Runtime                                                            */
  /* ------------------------------------------------------------------ */

  setTheme(theme) {
    this.theme = theme;
    document.body.classList.toggle('theme-light', theme === 'light');

    for (const mat of Object.values(this.materials)) {
      const t = mat.userData[theme === 'light' ? 'themeLight' : 'themeDark'];
      if (!t) continue;
      for (const key of ['color', 'metalness', 'roughness', 'emissive', 'emissiveIntensity', 'transparent', 'opacity', 'envMapIntensity', 'side']) {
        if (t[key] !== undefined) {
          if (key === 'color' || key === 'emissive') mat[key].set(t[key]);
          else mat[key] = t[key];
        }
      }
      if (theme === 'light' && mat.userData.role === 'terrain') mat.vertexColors = true;
      mat.needsUpdate = true;
    }

    if (theme === 'light') {
      this.skyMat.uniforms.topColor.value.set('#eff4f7');
      this.skyMat.uniforms.midColor.value.set('#dfe6eb');
      this.skyMat.uniforms.horizonColor.value.set('#b8c7d1');
      this.scene.fog = new THREE.FogExp2(0xdde4e9, 0.0036);
      this.stars.visible = false;
      this.groundLines.visible = true;
      this.mats.groundLine.color.set(0x486571);
      this.mats.groundLine.opacity = 0.26;
      this.mats.groundLineWarm.color.set(0x98601f);
      this.mats.groundLineWarm.opacity = 0.34;
      this.hemi.color.set(0xffffff);
      this.hemi.groundColor.set(0x7f8b94);
      this.hemi.intensity = 0.24;
      this.key.color.set(0xfff6e9);
      this.key.intensity = 2.35;
      this.fill.color.set(0xb5cce7);
      this.fill.intensity = 0.1;
      this.rim.color.set(0x9ad6e6);
      this.rim.intensity = 0.05;
      this.moonLight.intensity = 0.04;
      this.frontFill.intensity = 0.2;
      this.baseGlowLight.color.set(0xffc07d);
      this.baseGlowLight.intensity = 35;
      this.ventGlowMats.forEach(m => { m.emissiveIntensity = 0.1; });
      this.mats.beacon.emissive.set(0xd84b28);
      this.mats.beacon.emissiveIntensity = 0.8;
      document.body.classList.remove('theme-dark');
    } else {
      this.skyMat.uniforms.topColor.value.set('#02050a');
      this.skyMat.uniforms.midColor.value.set('#07121a');
      this.skyMat.uniforms.horizonColor.value.set('#183440');
      this.scene.fog = new THREE.FogExp2(0x071018, 0.0038);
      this.stars.visible = true;
      this.groundLines.visible = true;
      this.mats.groundLine.color.set(0x4b899a);
      this.mats.groundLine.opacity = 0.28;
      this.mats.groundLineWarm.color.set(0xd49742);
      this.mats.groundLineWarm.opacity = 0.42;
      this.hemi.color.set(0x99c4d8);
      this.hemi.groundColor.set(0x070b0f);
      this.hemi.intensity = 0.58;
      this.key.color.set(0xffe4c7);
      this.key.intensity = 2.95;
      this.fill.color.set(0x4e8dff);
      this.fill.intensity = 0.95;
      this.rim.color.set(0x6be3ff);
      this.rim.intensity = 0.85;
      this.moonLight.intensity = 0.4;
      this.frontFill.intensity = 0.7;
      this.baseGlowLight.color.set(0xff8d3c);
      this.baseGlowLight.intensity = 70;
      this.mats.beacon.emissive.set(0xff4c2a);
      this.mats.beacon.emissiveIntensity = 1.1;
      document.body.classList.add('theme-dark');
    }

    for (const mat of Object.values(this.mats.decal)) {
      mat.color.set(theme === 'light' ? 0x4b5963 : 0xffffff);
    }

    this.setPower(this.power);
  }

  setPower(level, launch = false) {
    this.power = level;
    this.launchMode = launch;
    const p = clamp(level, 0, 1);
    const plasma = p * p;

    this.mats.coreGlow.emissiveIntensity = 1.0 + plasma * 3.6;
    this.mats.coreGlow.opacity = 0.82;
    this.mats.coreShell.emissiveIntensity = 0.55 + p * 1.1;
    this.mats.heatGlow.emissiveIntensity = (this.theme === 'light' ? 0.1 : 0.18) + p * 2.7;
    this.mats.nozzleInner.emissiveIntensity = (this.theme === 'light' ? 0.7 : 0.5) + plasma * 2.6;
    this.mats.nozzleInner.color.set(this.theme === 'light' ? 0x9fb4bb : 0x102027);
    this.mats.beacon.emissiveIntensity = (this.theme === 'light' ? 0.8 : 1.1) + p * 2.6;

    this.reactorLight.intensity = (this.theme === 'light' ? 50 : 65) * (0.45 + p * 1.8);
    this.topLight.intensity = plasma * 48;
    this.baseGlowLight.intensity = (this.theme === 'light' ? 35 : 70) * (0.7 + p * 0.6);
    if (this.nozzleGlowSprites) this.nozzleGlowSprites.forEach(s => { s.material.opacity = 0.16 + plasma * 0.65; });
    this.beaconSprites.forEach(s => { s.material.opacity = 0.55 + p * 0.4; });
  }

  update(dt, elapsed) {
    this.time = elapsed;
    const p = this.power;
    const pulse = 0.5 + 0.5 * Math.sin(elapsed * (2.3 + p * 6.0));

    // pump rotors
    const pumpSpeed = 0.3 + p * 15;
    for (const rotor of this.pumpRotors) rotor.rotation.z += dt * pumpSpeed;

    // slow magnetic ring rotation and core shimmer
    if (this.magneticRings) {
      this.magneticRings.forEach((ring, i) => {
        ring.rotation.y += dt * (0.04 + i * 0.006 + p * 0.22) * (i % 2 ? -1 : 1);
      });
    }
    if (this.coreMesh) {
      this.coreMesh.rotation.y += dt * (0.25 + p * 1.2);
      const s = 1 + Math.sin(elapsed * 3.7) * 0.015 + p * Math.sin(elapsed * 12) * 0.025;
      this.coreMesh.scale.set(s, 1, s);
      this.mats.coreGlow.emissiveIntensity = 0.8 + p * p * 4.2 + pulse * p * 1.2;
    }
    if (this.ignitionRings.length) {
      this.ignitionRings.forEach((ring, i) => {
        if (ring === this.ignitionRings[0]) {
          ring.rotation.z += dt * (0.2 + p * 2.2);
        } else {
          ring.rotation.y += dt * (0.15 + p * 0.8) * (i % 2 ? 1 : -1);
        }
      });
    }
    // warning beacon flash
    const blink = (Math.sin(elapsed * (p > 0.12 ? 14 : 3.2)) > -0.1) ? 1 : 0.18;
    this.mats.beacon.emissiveIntensity = (this.theme === 'light' ? 0.8 : 1.1) + p * 2.6;
    const beaconOpacity = (0.25 + p * 0.65) * blink;
    this.beaconSprites.forEach((s, i) => {
      s.material.opacity = beaconOpacity;
      const base = 1.2 + p * 0.5;
      s.scale.setScalar(base * (0.9 + i % 3 * 0.1));
    });

    // vents breathe while hot
    this.ventGlowMats.forEach((m, i) => {
      m.emissiveIntensity = (this.theme === 'light' ? 0.1 : 0.18) + p * (2.1 + Math.sin(elapsed * 2 + i) * 0.4);
    });

    // nozzle glow sprites track power
    this.nozzleGlowSprites?.forEach((s, i) => {
      s.material.opacity = 0.16 + p * 0.5 + Math.sin(elapsed * 4 + i) * 0.03 * p;
      s.scale.setScalar(1.8 + p * 2.6);
    });

    // keep the environment subtle in white-model mode
    if (this.theme === 'light' && this.reactorLight) {
      this.reactorLight.intensity *= 0.98;
    }
  }

  /** Progress for a part, driven by the UI. */
  setPartProgress(id, progress) {
    const part = this.parts.get(id);
    if (!part) return;
    const eased = easeInOutCubic(clamp(progress, 0, 1));
    part.group.position.copy(part.base).addScaledVector(part.explode, eased);
    for (const fan of part.group.userData.fan) {
      fan.obj.position.copy(fan.basePos).addScaledVector(fan.vec, eased);
      if (fan.baseRot) {
        fan.obj.rotation.set(
          fan.baseRot.x,
          fan.baseRot.y + fan.spin * eased,
          fan.baseRot.z
        );
      }
    }
    part.progress = progress;
  }

  getPartBox(id) {
    const part = this.parts.get(id);
    if (!part) return null;
    const box = new THREE.Box3().setFromObject(part.group);
    return box.isEmpty() ? null : box;
  }

  getMouthWorldPositions(target = []) {
    target.length = 0;
    for (const mouth of this.nozzleMouths) {
      const v = new THREE.Vector3();
      mouth.getWorldPosition(v);
      target.push(v);
    }
    return target;
  }

  /** Called once after construction; anchors get hidden when their part is far away. */
  updateAnchors(camera) {
    // Label positions are projected by the app; nothing needed here.
  }
}
