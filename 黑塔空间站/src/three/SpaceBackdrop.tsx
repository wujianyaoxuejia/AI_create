import { useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { Grid } from '@react-three/drei'
import { useStationStore } from '../store/stationStore'

const nebulaVertex = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const nebulaFragment = /* glsl */ `
  uniform float uTime;
  varying vec3 vDirection;

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 345.45));
    p += dot(p, p + 34.345);
    return fract(p.x * p.y);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = hash(i);
    float b = hash(i + vec2(1.0, 0.0));
    float c = hash(i + vec2(0.0, 1.0));
    float d = hash(i + vec2(1.0, 1.0));
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 5; i++) {
      value += amplitude * noise(p);
      p = p * 2.03 + vec2(11.3, 7.1);
      amplitude *= 0.5;
    }
    return value;
  }

  void main() {
    vec3 dir = normalize(vDirection);
    float longitude = atan(dir.z, dir.x) / 6.2831853 + 0.5;
    float latitude = asin(clamp(dir.y, -1.0, 1.0)) / 3.1415926 + 0.5;
    vec2 uv = vec2(longitude, latitude);

    vec2 p = uv * vec2(7.2, 4.9);
    float slow = uTime * 0.004;
    float clouds = fbm(p + vec2(slow, -slow * 0.4) + fbm(p * 1.7 - slow));
    float filaments = fbm(p * 3.1 + vec2(-slow * 1.3, slow * 0.7));
    float dust = fbm(p * 1.35 + vec2(4.1, -2.3) + fbm(p * 0.7));
    float band = smoothstep(0.12, 0.44, uv.y) * smoothstep(0.86, 0.5, uv.y);
    float nebula = smoothstep(0.5, 0.75, clouds) * band;
    float nebulaFine = smoothstep(0.56, 0.76, filaments) * band;
    float dustLane = smoothstep(0.46, 0.68, dust) * band;

    vec3 base = vec3(0.0014, 0.0035, 0.009);
    vec3 deepBlue = vec3(0.005, 0.018, 0.04);
    vec3 glacial = vec3(0.038, 0.135, 0.195);
    vec3 violet = vec3(0.09, 0.035, 0.11);

    vec3 color = base;
    color += deepBlue * (0.62 + 0.44 * nebula);
    color += glacial * nebula * 0.62;
    color += violet * nebulaFine * 0.3;
    color += vec3(0.035, 0.085, 0.13) * pow(max(nebula, 0.0), 3.0) * 0.32;
    color *= 1.0 - dustLane * 0.3;

    float horizon = smoothstep(-0.15, 0.9, dir.y);
    color += vec3(0.002, 0.008, 0.019) * (1.0 - horizon);
    gl_FragColor = vec4(color, 1.0);
  }
`

const starVertex = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute vec3 aColor;
  uniform float uTime;
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vTwinkle;

  void main() {
    vColor = aColor;
    vTwinkle = 0.62 + 0.38 * sin(uTime * 0.9 + aPhase * 6.2831853);
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * (470.0 / max(-mvPosition.z, 1.0));
    gl_Position = projectionMatrix * mvPosition;
    gl_PointSize *= uOpacity;
  }
`

const starFragment = /* glsl */ `
  varying vec3 vColor;
  varying float vTwinkle;

  void main() {
    vec2 centered = gl_PointCoord - 0.5;
    float distanceToCenter = length(centered);
    float core = smoothstep(0.2, 0.0, distanceToCenter);
    float halo = smoothstep(0.5, 0.04, distanceToCenter) * 0.34;
    float alpha = (core + halo) * vTwinkle;
    if (alpha < 0.015) discard;
    gl_FragColor = vec4(vColor, alpha);
  }
`

const gridVertex = /* glsl */ `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const gridFragment = /* glsl */ `
  uniform float uTime;
  varying vec3 vDirection;

  float line(float value, float width) {
    float d = abs(fract(value - 0.5) - 0.5);
    return 1.0 - smoothstep(0.0, width, d);
  }

  void main() {
    vec3 dir = normalize(vDirection);
    float longitude = atan(dir.z, dir.x) / 6.2831853 + 0.5;
    float latitude = asin(clamp(dir.y, -1.0, 1.0)) / 3.1415926 + 0.5;

    float vertical = line(longitude * 48.0, 0.018);
    float horizontal = line(latitude * 24.0, 0.018);
    float emphasisV = line(longitude * 8.0, 0.006);
    float emphasisH = line(latitude * 4.0, 0.006);
    float grid = max(vertical, horizontal) * 0.16 + max(emphasisV, emphasisH) * 0.16;
    float pulse = smoothstep(0.0, 0.3, abs(dir.z)) * 0.35 + 0.65;

    vec3 color = vec3(0.06, 0.25, 0.34) * grid * pulse;
    color += vec3(0.004, 0.014, 0.026);
    gl_FragColor = vec4(color, 1.0);
  }
`

function mulberry32(seed: number) {
  return function random() {
    let t = (seed += 0x6d2b79f5)
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export function NebulaBackdrop() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: nebulaVertex,
        fragmentShader: nebulaFragment,
        uniforms: { uTime: { value: 0 } },
        side: THREE.BackSide,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  )

  useFrame((state) => {
    material.uniforms.uTime.value = state.clock.elapsedTime
  })

  return (
    <mesh material={material} frustumCulled={false} renderOrder={-100}>
      <sphereGeometry args={[280, 48, 32]} />
    </mesh>
  )
}

export function Starfield() {
  const points = useRef<THREE.Points>(null)
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: starVertex,
        fragmentShader: starFragment,
        uniforms: {
          uTime: { value: 0 },
          uOpacity: { value: 1 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,
      }),
    [],
  )

  const geometry = useMemo(() => {
    const random = mulberry32(93271)
    const count = 6400
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    const phases = new Float32Array(count)
    const palette = [
      new THREE.Color('#d9edff'),
      new THREE.Color('#ffffff'),
      new THREE.Color('#9fc7ff'),
      new THREE.Color('#ffe6c4'),
      new THREE.Color('#87b6d6'),
    ]

    for (let i = 0; i < count; i++) {
      const radius = 120 + random() * 150
      const theta = random() * Math.PI * 2
      const phi = Math.acos(2 * random() - 1)
      const sinPhi = Math.sin(phi)

      positions[i * 3] = radius * sinPhi * Math.cos(theta)
      positions[i * 3 + 1] = radius * Math.cos(phi)
      positions[i * 3 + 2] = radius * sinPhi * Math.sin(theta)

      const color = palette[Math.floor(random() * palette.length)]
      colors[i * 3] = color.r
      colors[i * 3 + 1] = color.g
      colors[i * 3 + 2] = color.b

      sizes[i] = random() < 0.022 ? 3.0 + random() * 2.6 : 0.6 + random() * 1.4
      phases[i] = random()
    }

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    return geo
  }, [])

  useFrame((state) => {
    material.uniforms.uTime.value = state.clock.elapsedTime
    if (points.current) {
      points.current.rotation.y = state.clock.elapsedTime * 0.0015
    }
  })

  return (
    <points
      ref={points}
      geometry={geometry}
      material={material}
      frustumCulled={false}
      renderOrder={-90}
    />
  )
}

export function WireBackdrop() {
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: gridVertex,
        fragmentShader: gridFragment,
        uniforms: { uTime: { value: 0 } },
        side: THREE.BackSide,
        depthWrite: false,
        toneMapped: false,
      }),
    [],
  )

  useFrame((state) => {
    material.uniforms.uTime.value = state.clock.elapsedTime
  })

  return (
    <mesh material={material} frustumCulled={false} renderOrder={-100}>
      <sphereGeometry args={[260, 48, 32]} />
    </mesh>
  )
}

export function LightShafts() {
  const group = useRef<THREE.Group>(null)
  const materials = useMemo(
    () =>
      [0.018, 0.011, 0.007].map(
        (opacity) =>
          new THREE.MeshBasicMaterial({
            color: '#3f91c8',
            transparent: true,
            opacity,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false,
          }),
      ),
    [],
  )

  useFrame((state) => {
    if (!group.current) return
    group.current.rotation.z = Math.sin(state.clock.elapsedTime * 0.025) * 0.02
  })

  return (
    <group ref={group} position={[-18, 12, -28]} rotation={[0.18, 0.3, -0.5]}>
      {materials.map((material, index) => (
        <mesh
          key={index}
          position={[index * 5 - 5, -index * 2 - 12, index * -6]}
          rotation={[0.12, 0, 0.18 + index * 0.04]}
          material={material}
        >
          <coneGeometry args={[10 + index * 5, 48 + index * 10, 32, 1, true]} />
        </mesh>
      ))}
    </group>
  )
}

export function Backdrop() {
  const viewMode = useStationStore((state) => state.viewMode)
  const isSpace = viewMode === 'space'
  const isWire = viewMode === 'wire'
  const isModel = viewMode === 'model'

  return (
    <>
      {isSpace && <NebulaBackdrop />}
      {isSpace && <Starfield />}
      {isWire && <WireBackdrop />}
      {isSpace && <LightShafts />}
      {!isSpace && (
        <color attach="background" args={[isWire ? '#02070c' : '#dbe3e8']} />
      )}
      {!isSpace && (
        <fog
          attach="fog"
          args={[isWire ? '#02070c' : '#dbe3e8', isWire ? 44 : 62, 138]}
        />
      )}
      {isModel && (
        <Grid
          position={[0, -7.2, 0]}
          args={[90, 90]}
          cellSize={2}
          cellThickness={0.45}
          cellColor="#aebdc5"
          sectionSize={10}
          sectionThickness={0.85}
          sectionColor="#82949e"
          fadeDistance={66}
          fadeStrength={1.35}
          infiniteGrid
        />
      )}
    </>
  )
}
