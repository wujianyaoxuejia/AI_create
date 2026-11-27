import * as THREE from 'three';

const TAU = Math.PI * 2;
const rand = (() => {
  let seed = 9821;
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
})();

function plumeMaterial(colorA, colorB, opacity) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    depthTest: true,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uIntensity: { value: 0 },
      uColorA: { value: new THREE.Color(colorA) },
      uColorB: { value: new THREE.Color(colorB) },
      uSeed: { value: Math.random() * 10 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uSeed;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;
      void main() {
        vUv = uv;
        vec3 p = position;
        float sway = sin(uv.y * 19.0 - uTime * 3.4 + uSeed) * 0.055 + sin(uv.y * 37.0 + uTime * 1.7) * 0.02;
        p.x += sway * clamp(uv.y, 0.0, 1.0);
        p.z += cos(uv.y * 15.0 + uTime * 2.8 + uSeed) * 0.04 * clamp(uv.y, 0.0, 1.0);
        vec4 worldPosition = modelMatrix * vec4(p, 1.0);
        vNormalW = normalize(mat3(modelMatrix) * normal);
        vViewDir = normalize(cameraPosition - worldPosition.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPosition;
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uOpacity;
      uniform float uIntensity;
      uniform float uSeed;
      uniform vec3 uColorA;
      uniform vec3 uColorB;
      varying vec2 vUv;
      varying vec3 vNormalW;
      varying vec3 vViewDir;

      float hash(vec2 p){
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }
      float noise(vec2 p){
        vec2 i = floor(p);
        vec2 f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
                   mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
      }

      void main() {
        float along = vUv.y;
        float facing = abs(dot(normalize(vNormalW), normalize(vViewDir)));
        float centerMass = pow(facing, 0.65);
        float n = noise(vec2(vUv.x * 17.0 + uSeed, along * 10.0 - uTime * 4.4));
        float n2 = noise(vec2(vUv.x * 43.0 - uSeed * 2.0, along * 23.0 - uTime * 12.0));
        float bands = smoothstep(0.2, 1.0, 0.5 + 0.5 * sin(along * 19.0 - uTime * 7.0 + n2 * 2.4));
        float head = smoothstep(0.0, 0.04, along);
        float tail = 1.0 - smoothstep(0.32, 1.0, along);
        float body = head * tail;
        float density = body * (0.28 + centerMass * 0.72) * (0.62 + n * 0.58);
        density *= (0.82 + bands * 0.34 + n2 * 0.08);
        vec3 core = mix(uColorA, vec3(1.0), smoothstep(0.0, 0.18, 1.0 - along) * 0.65);
        vec3 col = mix(uColorB, core, smoothstep(0.44, 0.05, along));
        col += uColorA * (bands * 0.16 + centerMass * 0.24);
        float alpha = density * uOpacity * (0.5 + uIntensity * 0.45);
        gl_FragColor = vec4(col * (0.3 + uIntensity * 0.4), alpha);
      }
    `,
  });
}

export class EngineEffects {
  constructor(scene, engine) {
    this.scene = scene;
    this.engine = engine;
    this.group = new THREE.Group();
    this.group.name = 'engine_effects';
    scene.add(this.group);
    this.time = 0;
    this.power = 0;
    this.targetPower = 0;
    this.launch = false;
    this.plumes = [];
    this.shockwaves = [];
    this.activeDust = false;
    this.dustLife = 0;

    this._buildPlumes();
    this._buildShockwavePool();
    this._buildDust();
    this._buildLaunchColumn();
    this._buildAmbientSparks();
  }

  _buildPlumes() {
    const mouths = this.engine.nozzleMouths;
    const glowTex = this.engine.textures.glow;
    mouths.forEach((mouth, index) => {
      const holder = new THREE.Group();
      holder.visible = false;
      holder.renderOrder = 8;
      mouth.add(holder);

      const makeCone = (radiusTop, radiusBottom, height, colorA, colorB, opacity, seedOffset) => {
        const geo = new THREE.CylinderGeometry(radiusTop, radiusBottom, height, 22, 20, true);
        geo.translate(0, height / 2, 0);
        const mat = plumeMaterial(colorA, colorB, opacity);
        mat.uniforms.uSeed.value = index * 2.13 + seedOffset;
        const mesh = new THREE.Mesh(geo, mat);
        mesh.frustumCulled = false;
        mesh.renderOrder = 9;
        holder.add(mesh);
        return mat;
      };

      const outerMat = makeCone(0.72, 2.25, 28, '#3e9bff', '#0b28d8', 0.14, 0.4);
      const mainMat = makeCone(0.28, 1.05, 24, '#b5f4ff', '#2f8cff', 0.28, 1.1);
      const coreMat = makeCone(0.07, 0.38, 16, '#ffffff', '#a9f2ff', 0.42, 2.4);

      // shock diamonds
      const diamonds = new THREE.Group();
      for (let i = 0; i < 5; i++) {
        const y = 1.2 + i * 2.0 + i * i * 0.14;
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(0.55 + i * 0.11, 0.035, 5, 28),
          new THREE.MeshBasicMaterial({
            color: 0xc9f8ff,
            transparent: true,
            opacity: 0.44,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
          })
        );
        ring.rotation.x = Math.PI / 2;
        ring.position.y = y;
        diamonds.add(ring);
      }
      holder.add(diamonds);

      const baseGlow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex,
        color: 0x63e4ff,
        transparent: true,
        opacity: 0.9,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }));
      baseGlow.scale.set(4.4, 4.4, 4.4);
      baseGlow.position.y = 0.4;
      holder.add(baseGlow);

      const light = new THREE.PointLight(0x64dfff, 0, 18, 2);
      light.position.y = 4;
      holder.add(light);

      // sparks
      const count = 48;
      const positions = new Float32Array(count * 3);
      const velocity = new Float32Array(count * 3);
      const seed = [];
      for (let i = 0; i < count; i++) {
        positions[i * 3] = (rand() - 0.5) * 2.4;
        positions[i * 3 + 1] = rand() * 22;
        positions[i * 3 + 2] = (rand() - 0.5) * 2.4;
        velocity[i * 3] = (rand() - 0.5) * 2.2;
        velocity[i * 3 + 1] = 5 + rand() * 11;
        velocity[i * 3 + 2] = (rand() - 0.5) * 2.2;
        seed.push({ phase: rand() * TAU, speed: 0.5 + rand() * 1.5 });
      }
      const pGeo = new THREE.BufferGeometry();
      pGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
      const pMat = new THREE.PointsMaterial({
        map: glowTex,
        color: 0x8aeaff,
        size: 0.55,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
        toneMapped: false,
      });
      const points = new THREE.Points(pGeo, pMat);
      points.frustumCulled = false;
      holder.add(points);

      this.plumes.push({
        holder,
        mats: [outerMat, mainMat, coreMat],
        diamonds,
        baseGlow,
        light,
        points,
        velocity,
        seed,
        index,
      });
    });
  }

  _buildShockwavePool() {
    for (let i = 0; i < 6; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: 0x8cecff,
        transparent: true,
        opacity: 0,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const mesh = new THREE.Mesh(new THREE.RingGeometry(0.955, 1.0, 128), mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.visible = false;
      mesh.renderOrder = 6;
      this.group.add(mesh);
      this.shockwaves.push({
        mesh,
        material: mat,
        life: 0,
        duration: 1,
        startScale: 1,
        endScale: 20,
        position: new THREE.Vector3(),
        warm: false,
      });
    }
  }

  _buildDust() {
    const count = 420;
    const positions = new Float32Array(count * 3);
    this.dustVelocity = new Float32Array(count * 3);
    this.dustSeeds = [];
    for (let i = 0; i < count; i++) {
      const a = rand() * TAU;
      const r = 18 + rand() * 10;
      positions[i * 3] = Math.cos(a) * r;
      positions[i * 3 + 1] = 0.2 + rand() * 1.5;
      positions[i * 3 + 2] = Math.sin(a) * r;
      const speed = 3 + rand() * 13;
      this.dustVelocity[i * 3] = Math.cos(a) * speed;
      this.dustVelocity[i * 3 + 1] = 1.5 + rand() * 7;
      this.dustVelocity[i * 3 + 2] = Math.sin(a) * speed;
      this.dustSeeds.push(rand());
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.dustBase = positions.slice();
    this.dustMat = new THREE.PointsMaterial({
      map: this.engine.textures.glow,
      color: 0xc8d5dc,
      size: 2.4,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      sizeAttenuation: true,
      blending: THREE.NormalBlending,
    });
    this.dust = new THREE.Points(geo, this.dustMat);
    this.dust.frustumCulled = false;
    this.group.add(this.dust);
  }

  _buildLaunchColumn() {
    const height = 108;
    const geo = new THREE.CylinderGeometry(5.4, 2.0, height, 32, 24, true);
    geo.translate(0, height / 2, 0);
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: 0 },
        uOpacity: { value: 0 },
        uColorA: { value: new THREE.Color('#c7f8ff') },
        uColorB: { value: new THREE.Color('#145cff') },
      },
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          vUv = uv;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vN = normalize(mat3(modelMatrix) * normal);
          vV = normalize(cameraPosition - wp.xyz);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform float uOpacity;
        uniform vec3 uColorA;
        uniform vec3 uColorB;
        varying vec2 vUv;
        varying vec3 vN;
        varying vec3 vV;
        void main() {
          float facing = abs(dot(normalize(vN), normalize(vV)));
          float core = pow(facing, 1.2);
          float fade = smoothstep(0.0, 0.08, vUv.y) * (1.0 - smoothstep(0.28, 1.0, vUv.y));
          float pulse = 0.78 + 0.22 * sin(vUv.y * 55.0 - uTime * 6.0 + vUv.x * 17.0);
          vec3 col = mix(uColorB, uColorA, core * 0.55 + 0.15);
          float a = (0.004 + core * 0.055) * fade * pulse * uOpacity;
          gl_FragColor = vec4(col * 0.9, a);
        }
      `,
    });
    this.launchColumnMat = mat;
    this.launchColumn = new THREE.Mesh(geo, mat);
    this.launchColumn.position.set(0, 34, 0);
    this.launchColumn.visible = false;
    this.launchColumn.frustumCulled = false;
    this.launchColumn.renderOrder = 7;
    this.group.add(this.launchColumn);
  }

  _buildAmbientSparks() {
    const count = 120;
    const pos = new Float32Array(count * 3);
    this.ambientSeed = [];
    for (let i = 0; i < count; i++) {
      const a = rand() * TAU;
      const r = 5 + rand() * 16;
      pos[i * 3] = Math.cos(a) * r;
      pos[i * 3 + 1] = 1 + rand() * 24;
      pos[i * 3 + 2] = Math.sin(a) * r;
      this.ambientSeed.push({ a, r, y: pos[i * 3 + 1], speed: 0.2 + rand() * 0.8 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    this.ambientMat = new THREE.PointsMaterial({
      map: this.engine.textures.glow,
      color: 0xffb066,
      size: 0.32,
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.ambientSparks = new THREE.Points(geo, this.ambientMat);
    this.ambientSparks.frustumCulled = false;
    this.group.add(this.ambientSparks);
  }

  setPower(power, launch = false) {
    this.targetPower = Math.max(0, Math.min(1.4, power));
    this.launch = launch;
  }

  triggerIgnition() {
    this.triggerShockwave(new THREE.Vector3(0, 2.35, 0), 1.0, 17, 1.8, true);
    setTimeout(() => this.triggerShockwave(new THREE.Vector3(0, 18, 0), 0.45, 10, 2.0, false), 120);
    setTimeout(() => this.triggerShockwave(new THREE.Vector3(0, 34, 0), 0.4, 13, 2.2, false), 240);
    this._startDust(0.7);
  }

  triggerLaunch() {
    this.triggerShockwave(new THREE.Vector3(0, 2.35, 0), 1.2, 26, 2.8, true);
    for (let i = 0; i < 2; i++) {
      setTimeout(() => this.triggerShockwave(
        new THREE.Vector3(0, 3 + i * 12, 0), 0.7, 19 + i * 8, 3.0 + i * 0.4, i === 0
      ), 280 + i * 380);
    }
    this._startDust(1);
  }

  _startDust(strength = 1) {
    this.activeDust = true;
    this.dustLife = 0;
    this.dustStrength = strength;
    const geo = this.dust.geometry;
    const pos = geo.attributes.position.array;
    for (let i = 0; i < pos.length; i++) pos[i] = this.dustBase[i];
    geo.attributes.position.needsUpdate = true;
    this.dustMat.opacity = 0.5 * strength;
  }

  triggerShockwave(position, startScale, endScale, duration, warm = false) {
    const wave = this.shockwaves.find(w => w.life <= 0) || this.shockwaves[0];
    wave.position.copy(position);
    wave.mesh.position.copy(position);
    wave.mesh.visible = true;
    wave.material.opacity = 0.3;
    wave.material.color.set(warm ? 0xffa85a : 0x4bdcff);
    wave.life = duration;
    wave.duration = duration;
    wave.startScale = startScale;
    wave.endScale = endScale;
    wave.mesh.scale.setScalar(startScale);
    wave.warm = warm;
  }

  update(dt, elapsed) {
    this.time = elapsed;
    this.power += (this.targetPower - this.power) * Math.min(1, dt * (this.launch ? 5 : 4.2));
    const p = this.power;
    const active = p > 0.015;
    const launchBoost = this.launch ? 1.35 : 1;

    for (const plume of this.plumes) {
      plume.holder.visible = active;
      if (!active) {
        plume.light.intensity = 0;
        plume.points.material.opacity = 0;
        continue;
      }
      const flicker = 0.94 + Math.sin(elapsed * 37 + plume.index * 1.7) * 0.03 + Math.sin(elapsed * 13.1 + plume.index) * 0.02;
      const localPower = p * flicker;
      for (const mat of plume.mats) {
        mat.uniforms.uTime.value = elapsed;
        mat.uniforms.uIntensity.value = localPower;
      }
      plume.mats[0].uniforms.uOpacity.value = Math.min(0.16, 0.025 + p * 0.1) * (this.launch ? 1.15 : 1);
      plume.mats[1].uniforms.uOpacity.value = Math.min(0.34, 0.05 + p * 0.2);
      plume.mats[2].uniforms.uOpacity.value = Math.min(0.5, 0.08 + p * 0.28);

      const heightScale = (1.0 + p * 0.12) * (this.launch ? 1.2 : 1);
      const widthScale = 0.68 + p * 0.17;
      plume.holder.scale.set(widthScale, heightScale, widthScale);
      plume.holder.rotation.y = elapsed * 0.14 + plume.index;
      plume.holder.rotation.z = Math.sin(elapsed * 2.3 + plume.index) * 0.006 * p;
      plume.baseGlow.material.opacity = 0.1 + p * 0.26;
      plume.baseGlow.scale.setScalar(2.4 + p * 2.2);
      plume.diamonds.children.forEach((ring, i) => {
        ring.material.opacity = p * (0.1 + Math.sin(elapsed * 12 - i * 1.4) * 0.06);
        ring.scale.setScalar(0.85 + p * 0.45 + Math.sin(elapsed * 7 + i) * 0.06);
      });
      plume.light.intensity = p * p * 18 * (this.launch ? 1.3 : 1);
      plume.points.material.opacity = p * 0.5;
      const attr = plume.points.geometry.attributes.position;
      const arr = attr.array;
      for (let i = 0; i < arr.length / 3; i++) {
        arr[i * 3] += plume.velocity[i * 3] * dt * (0.7 + p);
        arr[i * 3 + 1] += plume.velocity[i * 3 + 1] * dt * (0.7 + p * 0.7);
        arr[i * 3 + 2] += plume.velocity[i * 3 + 2] * dt * (0.7 + p);
        arr[i * 3] += Math.sin(elapsed * 3 + plume.seed[i].phase) * dt * 0.5;
        if (arr[i * 3 + 1] > 27) {
          arr[i * 3] = (rand() - 0.5) * 2.2;
          arr[i * 3 + 1] = 0.4 + rand() * 2;
          arr[i * 3 + 2] = (rand() - 0.5) * 2.2;
        }
      }
      attr.needsUpdate = true;
    }

    // merged high-altitude halo
    this.launchColumn.visible = this.launch && p > 0.04;
    if (this.launchColumn.visible) {
      this.launchColumnMat.uniforms.uTime.value = elapsed;
      this.launchColumnMat.uniforms.uOpacity.value = Math.min(0.34, p * 0.26);
    }

    // shock rings
    for (const wave of this.shockwaves) {
      if (wave.life <= 0) continue;
      wave.life -= dt;
      if (wave.life <= 0) {
        wave.mesh.visible = false;
        continue;
      }
      const t = 1 - wave.life / wave.duration;
      const eased = 1 - Math.pow(1 - t, 3);
      const s = wave.startScale + (wave.endScale - wave.startScale) * eased;
      wave.mesh.scale.set(s, s, s);
      wave.material.opacity = (1 - t) * (wave.warm ? 0.46 : 0.34);
      if (wave.warm) {
        wave.material.color.lerp(new THREE.Color(0x63dfff), dt * 0.6);
      }
    }

    // dust
    if (this.activeDust) {
      this.dustLife += dt;
      const posAttr = this.dust.geometry.attributes.position;
      const arr = posAttr.array;
      for (let i = 0; i < arr.length / 3; i++) {
        arr[i * 3] += this.dustVelocity[i * 3] * dt;
        arr[i * 3 + 1] += this.dustVelocity[i * 3 + 1] * dt;
        arr[i * 3 + 2] += this.dustVelocity[i * 3 + 2] * dt;
        this.dustVelocity[i * 3] *= 0.993;
        this.dustVelocity[i * 3 + 2] *= 0.993;
        this.dustVelocity[i * 3 + 1] -= 1.35 * dt;
      }
      posAttr.needsUpdate = true;
      const fade = Math.max(0, 1 - this.dustLife / 6.5);
      this.dustMat.opacity = fade * 0.42 * this.dustStrength;
      if (this.dustLife > 6.5) {
        this.activeDust = false;
        this.dustMat.opacity = 0;
      }
    }

    // ambient warm motes drift upward, more energetic as the reactor wakes
    const aAttr = this.ambientSparks.geometry.attributes.position;
    const aArr = aAttr.array;
    for (let i = 0; i < aArr.length / 3; i++) {
      const s = this.ambientSeed[i];
      aArr[i * 3 + 1] += dt * s.speed * (0.4 + p * 4);
      aArr[i * 3] += Math.sin(elapsed * 0.5 + i) * dt * 0.06;
      if (aArr[i * 3 + 1] > 28) {
        aArr[i * 3 + 1] = 1 + rand() * 4;
      }
    }
    aAttr.needsUpdate = true;
    this.ambientMat.opacity = 0.08 + p * 0.32;
    this.ambientMat.size = 0.24 + p * 0.2;

    this.engine.update(dt, elapsed);
  }

  /** Clear all active simulation FX immediately. */
  cut() {
    this.targetPower = 0;
    this.power = 0;
    this.launch = false;
    for (const plume of this.plumes) {
      plume.holder.visible = false;
      plume.light.intensity = 0;
    }
    for (const wave of this.shockwaves) {
      wave.life = 0;
      wave.mesh.visible = false;
    }
    this.activeDust = false;
    this.dustMat.opacity = 0;
    this.launchColumn.visible = false;
    this.ambientMat.opacity = 0;
  }
}
