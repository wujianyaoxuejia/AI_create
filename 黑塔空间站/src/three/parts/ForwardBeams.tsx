import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import { useStationStore } from '../../store/stationStore'

const beamVertex = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

const beamFragment = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  uniform float uTime;
  varying vec2 vUv;

  void main() {
    float startFade = smoothstep(0.0, 0.035, vUv.y);
    float endFade = 1.0 - smoothstep(0.66, 1.0, vUv.y);
    float speedLines = 0.77 + 0.23 * sin(vUv.y * 120.0 - uTime * 18.0);
    float edgeBase = clamp(1.0 - abs(vUv.x - 0.5) * 2.0, 0.0, 1.0);
    float edge = pow(edgeBase, 0.4);
    float alpha = startFade * endFade * speedLines * (0.64 + 0.36 * edge) * uOpacity;
    gl_FragColor = vec4(uColor, alpha);
  }
`

function makeCircleTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 128
  canvas.height = 128
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64)
  gradient.addColorStop(0, 'rgba(255,255,255,1)')
  gradient.addColorStop(0.22, 'rgba(174,239,255,1)')
  gradient.addColorStop(0.55, 'rgba(71,186,255,0.42)')
  gradient.addColorStop(1, 'rgba(19,77,153,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 128, 128)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

function makeGlowTexture() {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256
  const context = canvas.getContext('2d')!
  const gradient = context.createRadialGradient(128, 128, 0, 128, 128, 128)
  gradient.addColorStop(0, 'rgba(235,253,255,1)')
  gradient.addColorStop(0.08, 'rgba(153,240,255,0.95)')
  gradient.addColorStop(0.28, 'rgba(64,191,255,0.34)')
  gradient.addColorStop(0.62, 'rgba(21,105,224,0.08)')
  gradient.addColorStop(1, 'rgba(0,0,0,0)')
  context.fillStyle = gradient
  context.fillRect(0, 0, 256, 256)
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  return texture
}

const LANES = [
  { x: -0.58, y: 0.3, factor: 0.91 },
  { x: -0.28, y: -0.21, factor: 1.0 },
  { x: 0.08, y: 0.32, factor: 0.96 },
  { x: 0.37, y: -0.17, factor: 0.86 },
  { x: 0.7, y: 0.08, factor: 0.78 },
]

export function ForwardBeams() {
  const exploded = useStationStore((state) => state.exploded)
  const ignition = useStationStore((state) => state.ignition)
  const outerRefs = useRef<Array<THREE.Mesh | null>>([])
  const coreRefs = useRef<Array<THREE.Mesh | null>>([])
  const particleRef = useRef<THREE.Points>(null)
  const flashRef = useRef<THREE.Sprite>(null)
  const lightRef = useRef<THREE.PointLight>(null)
  const ringRefs = useRef<Array<THREE.Mesh | null>>([])
  const currentLength = useRef(16)

  const circleTexture = useMemo(makeCircleTexture, [])
  const glowTexture = useMemo(makeGlowTexture, [])

  useEffect(
    () => () => {
      circleTexture.dispose()
      glowTexture.dispose()
    },
    [circleTexture, glowTexture],
  )

  const coreGeometry = useMemo(() => {
    const geometry = new THREE.CylinderGeometry(0.012, 0.05, 1, 6, 1, true)
    geometry.rotateX(Math.PI / 2)
    geometry.translate(0, 0, 0.5)
    return geometry
  }, [])

  const glowGeometry = useMemo(() => {
    const geometry = new THREE.CylinderGeometry(0.025, 0.18, 1, 8, 1, true)
    geometry.rotateX(Math.PI / 2)
    geometry.translate(0, 0, 0.5)
    return geometry
  }, [])

  useEffect(
    () => () => {
      coreGeometry.dispose()
      glowGeometry.dispose()
    },
    [coreGeometry, glowGeometry],
  )

  const coreMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: beamVertex,
        fragmentShader: beamFragment,
        uniforms: {
          uColor: { value: new THREE.Color('#d5f8ff') },
          uOpacity: { value: 0.45 },
          uTime: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [],
  )

  const glowMaterial = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: beamVertex,
        fragmentShader: beamFragment,
        uniforms: {
          uColor: { value: new THREE.Color('#4cb7ff') },
          uOpacity: { value: 0.26 },
          uTime: { value: 0 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [],
  )

  useEffect(
    () => () => {
      coreMaterial.dispose()
      glowMaterial.dispose()
    },
    [coreMaterial, glowMaterial],
  )

  const particles = useMemo(() => {
    const count = 700
    const positions = new Float32Array(count * 3)
    const data = Array.from({ length: count }, () => ({
      angle: Math.random() * Math.PI * 2,
      radius: 0.1 + Math.random() * 0.82,
      speed: 5 + Math.random() * 15,
      offset: Math.random() * 70,
      size: 0.3 + Math.random(),
      drift: Math.random() * 2 - 1,
    }))
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    return { geometry, data, count }
  }, [])

  useEffect(() => () => particles.geometry.dispose(), [particles])

  const particleMaterial = useMemo(
    () =>
      new THREE.PointsMaterial({
        size: 0.18,
        map: circleTexture,
        color: '#89e7ff',
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        sizeAttenuation: true,
        toneMapped: false,
      }),
    [circleTexture],
  )

  useEffect(() => () => particleMaterial.dispose(), [particleMaterial])

  const flashMaterial = useMemo(
    () =>
      new THREE.SpriteMaterial({
        map: glowTexture,
        color: '#8ae9ff',
        transparent: true,
        opacity: 0.8,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    [glowTexture],
  )

  useEffect(() => () => flashMaterial.dispose(), [flashMaterial])

  const ringMaterials = useMemo(
    () =>
      [0, 1, 2].map(
        () =>
          new THREE.MeshBasicMaterial({
            color: '#63d8ff',
            transparent: true,
            opacity: 0,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            side: THREE.DoubleSide,
            toneMapped: false,
          }),
      ),
    [],
  )

  useEffect(
    () => () => {
      ringMaterials.forEach((material) => material.dispose())
    },
    [ringMaterials],
  )

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const time = state.clock.elapsedTime
    const targetLength = ignition ? 70 : exploded ? 31 : 17
    currentLength.current = THREE.MathUtils.damp(
      currentLength.current,
      targetLength,
      ignition ? 2.3 : 3.6,
      dt,
    )

    const targetOpacity = ignition ? 1 : exploded ? 0.55 : 0.34
    coreMaterial.uniforms.uTime.value = time
    glowMaterial.uniforms.uTime.value = time
    coreMaterial.uniforms.uOpacity.value = THREE.MathUtils.damp(
      coreMaterial.uniforms.uOpacity.value,
      targetOpacity,
      4,
      dt,
    )
    glowMaterial.uniforms.uOpacity.value = THREE.MathUtils.damp(
      glowMaterial.uniforms.uOpacity.value,
      targetOpacity * 0.58,
      4,
      dt,
    )

    outerRefs.current.forEach((mesh, index) => {
      if (!mesh) return
      const factor = LANES[index]?.factor ?? 1
      mesh.scale.z = currentLength.current * factor * (1 + Math.sin(time * 3.1 + index) * 0.008)
    })
    coreRefs.current.forEach((mesh, index) => {
      if (!mesh) return
      const factor = LANES[index]?.factor ?? 1
      mesh.scale.z = currentLength.current * factor
    })

    if (lightRef.current) {
      lightRef.current.intensity = THREE.MathUtils.damp(
        lightRef.current.intensity,
        ignition ? 90 : exploded ? 18 : 8,
        4,
        dt,
      )
    }

    if (flashRef.current) {
      const scale = ignition ? 4.6 + Math.sin(time * 10) * 0.35 : exploded ? 2.7 : 1.8
      flashRef.current.scale.setScalar(scale)
      const material = flashRef.current.material as THREE.SpriteMaterial
      material.opacity = ignition ? 1 : 0.62
    }

    const showParticles = ignition || exploded
    particleMaterial.size = THREE.MathUtils.damp(
      particleMaterial.size,
      ignition ? 0.34 : exploded ? 0.18 : 0.14,
      3.5,
      dt,
    )
    particleMaterial.opacity = THREE.MathUtils.damp(
      particleMaterial.opacity,
      ignition ? 0.88 : exploded ? 0.2 : 0,
      4,
      dt,
    )

    if (showParticles && particleRef.current) {
      const attribute = particleRef.current.geometry.getAttribute('position') as THREE.BufferAttribute
      const maxZ = ignition ? 62 : 28
      const speedScale = ignition ? 2.2 : 0.75
      particles.data.forEach((particle, index) => {
        const z = (particle.offset + time * particle.speed * speedScale) % maxZ
        const spread = particle.radius * (1 + z * 0.012)
        const angle = particle.angle + z * 0.018 * particle.drift
        attribute.setXYZ(
          index,
          Math.cos(angle) * spread,
          Math.sin(angle) * spread,
          z,
        )
      })
      attribute.needsUpdate = true
    }

    ringRefs.current.forEach((mesh, index) => {
      if (!mesh) return
      const material = mesh.material as THREE.MeshBasicMaterial
      if (!ignition) {
        material.opacity = THREE.MathUtils.damp(material.opacity, 0, 5, dt)
        mesh.visible = material.opacity > 0.01
        return
      }
      mesh.visible = true
      const progress = (time * 0.52 + index * 0.34) % 1
      mesh.position.z = 0.2 + progress * currentLength.current * 0.85
      const scale = 0.45 + progress * 3.2
      mesh.scale.set(scale, scale, 1)
      material.opacity = Math.sin(progress * Math.PI) * 0.55
    })
  })

  return (
    <group position={[0, 0, 10.3]}>
      {LANES.map((lane, index) => (
        <group key={`beam-${index}`} position={[lane.x, lane.y, 0]}>
          <mesh
            ref={(mesh) => {
              outerRefs.current[index] = mesh
            }}
            geometry={glowGeometry}
            material={glowMaterial}
            renderOrder={6}
          />
          <mesh
            ref={(mesh) => {
              coreRefs.current[index] = mesh
            }}
            geometry={coreGeometry}
            material={coreMaterial}
            renderOrder={7}
          />
        </group>
      ))}

      <sprite ref={flashRef} position={[0, 0, 0.25]} material={flashMaterial} renderOrder={8} />
      <pointLight ref={lightRef} color="#6adfff" intensity={8} distance={38} decay={2} />

      <points
        ref={particleRef}
        geometry={particles.geometry}
        material={particleMaterial}
        renderOrder={6}
        frustumCulled={false}
      />

      {[0, 1, 2].map((index) => (
        <mesh
          key={`ignition-ring-${index}`}
          ref={(mesh) => {
            ringRefs.current[index] = mesh
          }}
          material={ringMaterials[index]}
          visible={false}
          renderOrder={6}
        >
          <torusGeometry args={[0.7, 0.026, 5, 48]} />
        </mesh>
      ))}
    </group>
  )
}
