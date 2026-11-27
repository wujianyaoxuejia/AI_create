import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import type { ThreeElements } from '@react-three/fiber'
import { useStationStore } from '../store/stationStore'
import type { PartId } from '../data/parts'

type MeshProps = Omit<ThreeElements['mesh'], 'children'>

interface HaloProps extends MeshProps {
  part: PartId
  color?: string
  children: ReactNode
  power?: number
}

const vertexShader = /* glsl */ `
  varying vec3 vNormal;
  varying vec3 vViewPosition;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vViewPosition = -mvPosition.xyz;
    gl_Position = projectionMatrix * mvPosition;
  }
`

const fragmentShader = /* glsl */ `
  uniform vec3 uColor;
  uniform float uStrength;
  uniform float uPower;
  varying vec3 vNormal;
  varying vec3 vViewPosition;

  void main() {
    vec3 normal = normalize(vNormal);
    vec3 viewDir = normalize(vViewPosition);
    float fresnel = pow(1.0 - abs(dot(normal, viewDir)), uPower);
    float edge = smoothstep(0.02, 0.95, fresnel);
    gl_FragColor = vec4(uColor, edge * uStrength);
  }
`

export function Halo({
  part,
  color = '#70e4ff',
  children,
  power = 2.0,
  ...props
}: HaloProps) {
  const selected = useStationStore((state) => state.selected === part)
  const hovered = useStationStore((state) => state.hovered === part)
  const target = selected ? 1.4 : hovered ? 1.05 : 0
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: {
          uColor: { value: new THREE.Color(color) },
          uStrength: { value: 0 },
          uPower: { value: power },
        },
        vertexShader,
        fragmentShader,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        toneMapped: false,
      }),
    [color, power],
  )

  useEffect(() => () => material.dispose(), [material])

  useFrame((state, delta) => {
    const pulse = 0.93 + Math.sin(state.clock.elapsedTime * 2.6) * 0.07
    material.uniforms.uStrength.value = THREE.MathUtils.damp(
      material.uniforms.uStrength.value,
      target * pulse,
      8,
      Math.min(delta, 0.1),
    )
  })

  return (
    <mesh {...props} renderOrder={4} raycast={() => null}>
      {children}
      <primitive object={material} attach="material" />
    </mesh>
  )
}
