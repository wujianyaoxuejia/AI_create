import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import gsap from 'gsap'
import type { MaterialSet } from '../materials'
import { useStationStore } from '../../store/stationStore'
import { usePartInteraction } from '../usePartInteraction'
import { Antenna, ChamferBox } from '../geometry'
import { Halo } from '../Halo'
import { PartLabel } from '../PartLabel'

interface Props {
  materials: MaterialSet
}

export function SensorBastion({ materials: m }: Props) {
  const group = useRef<THREE.Group>(null)
  const exploded = useStationStore((state) => state.exploded)
  const events = usePartInteraction('sensor')

  useEffect(() => {
    if (!group.current) return
    const tween = gsap.to(group.current.position, {
      x: exploded ? 3.65 : 0,
      duration: 1.65,
      ease: 'power3.inOut',
    })
    return () => {
      tween.kill()
    }
  }, [exploded])

  const platformBolts = useMemo(
    () =>
      Array.from({ length: 8 }, (_, index) => ({
        z: -0.85 + index * 0.24,
        side: index % 2 === 0 ? -1 : 1,
      })),
    [],
  )

  return (
    <group ref={group} name="sensor-bastion" {...events}>
      {/* Support pylon and truss */}
      <ChamferBox
        position={[2.17, -0.05, -0.8]}
        size={[2.2, 0.34, 0.62]}
        chamfer={0.05}
        material={m.darkPanel}
      />
      <mesh position={[2.1, 0.18, -0.8]} material={m.whiteDark}>
        <boxGeometry args={[1.9, 0.09, 0.42]} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh
          key={`truss-${side}`}
          position={[2.1, -0.55, -0.8 + side * 0.4]}
          rotation={[side * 0.2, 0, 0.48]}
          material={m.gunmetal}
        >
          <boxGeometry args={[2.0, 0.07, 0.07]} />
        </mesh>
      ))}
      <mesh position={[3.35, 0.1, -0.8]} rotation={[Math.PI / 2, 0, 0]} material={m.steel}>
        <cylinderGeometry args={[0.16, 0.2, 1.35, 8, 1]} />
      </mesh>

      {/* Three stacked platforms */}
      <group position={[4.18, -0.84, -0.8]}>
        <ChamferBox size={[3.5, 0.2, 2.55]} chamfer={0.09} material={m.darkPanel} />
        <mesh position={[0, 0.13, 0]} material={m.white}>
          <boxGeometry args={[2.82, 0.08, 1.9]} />
        </mesh>
        <mesh position={[1.33, 0.11, 0]} material={m.whiteDark}>
          <boxGeometry args={[0.55, 0.12, 1.36]} />
        </mesh>
        <mesh position={[-0.65, 0.09, 0.96]} material={m.glowAmber}>
          <boxGeometry args={[0.85, 0.025, 0.03]} />
        </mesh>
        {[-1, 1].map((side) => (
          <mesh
            key={`platform-fin-${side}`}
            position={[0.5, 0.2, side * 1.26]}
            rotation={[side * 0.12, 0, 0]}
            material={m.gunmetal}
          >
            <boxGeometry args={[1.8, 0.35, 0.08]} />
          </mesh>
        ))}
      </group>

      <group position={[4.37, 0.02, -0.8]}>
        <ChamferBox size={[2.65, 0.19, 2.0]} chamfer={0.08} material={m.gunmetal} />
        <mesh position={[0, 0.12, 0.1]} material={m.whiteSoft}>
          <boxGeometry args={[2.15, 0.08, 1.55]} />
        </mesh>
        <mesh position={[0.86, 0.19, -0.52]} material={m.dark}>
          <boxGeometry args={[0.86, 0.18, 0.42]} />
        </mesh>
        <mesh position={[0.86, 0.3, -0.52]} material={m.glowCyan}>
          <boxGeometry args={[0.62, 0.025, 0.03]} />
        </mesh>
        {platformBolts.map((bolt, index) => (
          <mesh
            key={`bolt-${index}`}
            position={[bolt.side * 1.17, 0.11, bolt.z]}
            material={m.steel}
          >
            <cylinderGeometry args={[0.035, 0.035, 0.035, 6]} />
          </mesh>
        ))}
      </group>

      <group position={[4.58, 0.82, -0.8]}>
        <ChamferBox size={[1.95, 0.18, 1.55]} chamfer={0.07} material={m.darkPanel} />
        <mesh position={[0, 0.12, 0.05]} material={m.white}>
          <boxGeometry args={[1.48, 0.08, 1.18]} />
        </mesh>
        <mesh position={[-0.53, 0.18, 0.43]} material={m.glowRed}>
          <sphereGeometry args={[0.045, 8, 8]} />
        </mesh>
        <mesh position={[0.53, 0.18, 0.43]} material={m.glowCyan}>
          <sphereGeometry args={[0.045, 8, 8]} />
        </mesh>
      </group>

      {/* Elevated command sensor deck */}
      <group position={[4.32, 1.58, -0.62]}>
        <ChamferBox size={[1.46, 0.16, 1.28]} chamfer={0.06} material={m.whiteSoft} />
        <mesh position={[-0.18, 0.16, 0.03]} material={m.darkPanel}>
          <boxGeometry args={[0.76, 0.2, 0.82]} />
        </mesh>
        <mesh position={[-0.18, 0.28, 0.44]} material={m.glowCyan}>
          <boxGeometry args={[0.56, 0.025, 0.025]} />
        </mesh>
        <mesh position={[0.51, 0.14, -0.35]} material={m.whiteDark}>
          <boxGeometry args={[0.28, 0.22, 0.46]} />
        </mesh>
        <Antenna
          from={[0.45, 0.15, -0.2]}
          to={[0.9, 2.0, -0.8]}
          radius={0.012}
          material={m.steel}
          tipMaterial={m.glowRed}
        />
      </group>

      {/* Vertical sensor mast and radar dish */}
      <mesh position={[4.6, 1.68, -0.8]} material={m.steel}>
        <cylinderGeometry args={[0.11, 0.16, 1.55, 8, 1]} />
      </mesh>
      <mesh position={[4.6, 2.42, -0.8]} material={m.whiteDark}>
        <boxGeometry args={[0.38, 0.28, 0.38]} />
      </mesh>

      <group position={[4.58, 2.4, -0.48]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={m.whiteSoft}>
          <cylinderGeometry args={[0.62, 0.72, 0.11, 24, 1]} />
        </mesh>
        <mesh position={[0, 0, 0.09]} rotation={[Math.PI / 2, 0, 0]} material={m.dark}>
          <cylinderGeometry args={[0.48, 0.56, 0.08, 24, 1]} />
        </mesh>
        <mesh position={[0, 0, 0.14]} material={m.glowCyan}>
          <torusGeometry args={[0.48, 0.025, 5, 40]} />
        </mesh>
        <mesh position={[0, 0, 0.38]} rotation={[Math.PI / 2, 0, 0]} material={m.darkPanel}>
          <cylinderGeometry args={[0.055, 0.08, 0.6, 8, 1]} />
        </mesh>
        <mesh position={[0, 0, 0.71]} material={m.glowRed}>
          <sphereGeometry args={[0.055, 8, 8]} />
        </mesh>
      </group>

      {/* Tall scanning blades and secondary receiver */}
      <group position={[4.62, 2.95, -0.78]}>
        <mesh rotation={[0, 0.16, -0.08]} material={m.whiteSoft}>
          <boxGeometry args={[0.11, 1.22, 1.58]} />
        </mesh>
        <mesh position={[0.07, 0.02, 0.12]} rotation={[0, 0.16, -0.08]} material={m.darkPanel}>
          <boxGeometry args={[0.035, 0.52, 1.1]} />
        </mesh>
        <mesh position={[0.095, 0.05, 0.42]} rotation={[0, 0.16, -0.08]} material={m.glowCyan}>
          <boxGeometry args={[0.018, 0.03, 0.5]} />
        </mesh>
        <mesh position={[0, 0.64, 0.4]} material={m.glowRed}>
          <sphereGeometry args={[0.035, 8, 8]} />
        </mesh>
      </group>
      <group position={[5.15, 1.28, 0.35]} rotation={[0, Math.PI * 0.5, 0]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={m.whiteDark}>
          <cylinderGeometry args={[0.29, 0.34, 0.09, 16, 1]} />
        </mesh>
        <mesh position={[0, 0, 0.06]} rotation={[Math.PI / 2, 0, 0]} material={m.dark}>
          <cylinderGeometry args={[0.21, 0.25, 0.06, 16, 1]} />
        </mesh>
        <mesh position={[0, 0, 0.1]} material={m.glowBlue}>
          <torusGeometry args={[0.22, 0.02, 4, 32]} />
        </mesh>
      </group>

      {/* Forward sensor vanes */}
      {[-1, 1].map((side) => (
        <group key={`sensor-vane-${side}`} position={[4.1, 0.45 + side * 0.15, 0.32]}>
          <mesh
            rotation={[side * 0.16, 0.24 * side, 0]}
            material={m.whiteSoft}
          >
            <boxGeometry args={[0.08, 0.82, 2.3]} />
          </mesh>
          <mesh position={[0.055, 0, 0.48]} material={m.darkPanel}>
            <boxGeometry args={[0.04, 0.15, 0.85]} />
          </mesh>
          <mesh position={[0.08, 0, 1.2]} material={m.glowCyan}>
            <boxGeometry args={[0.02, 0.035, 0.3]} />
          </mesh>
        </group>
      ))}

      {/* Point defence turrets */}
      {[-0.7, 0.7].map((xOffset, index) => (
        <group key={`turret-${xOffset}`} position={[4.18 + xOffset, -0.47, 0.92]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={m.steel}>
            <cylinderGeometry args={[0.17, 0.22, 0.28, 10, 1]} />
          </mesh>
          <mesh position={[0, 0, 0.34]} rotation={[Math.PI / 2, 0, 0]} material={m.gunmetal}>
            <cylinderGeometry args={[0.055, 0.07, 0.72, 8, 1]} />
          </mesh>
          <mesh position={[0, 0, 0.71]} material={index === 0 ? m.glowRed : m.glowAmber}>
            <sphereGeometry args={[0.035, 8, 8]} />
          </mesh>
        </group>
      ))}

      <Antenna
        from={[4.72, 0.15, 0.18]}
        to={[6.8, 3.7, 1.4]}
        radius={0.016}
        material={m.steel}
        tipMaterial={m.glowRed}
      />
      <Antenna
        from={[4.2, 0.0, 0.0]}
        to={[6.1, 1.6, 2.2]}
        radius={0.012}
        material={m.gunmetal}
      />
      <Antenna
        from={[4.4, -0.6, -0.2]}
        to={[5.6, -1.65, 0.6]}
        radius={0.011}
        material={m.gunmetal}
        tipMaterial={m.glowRed}
      />

      <pointLight
        position={[4.5, 0.5, 0]}
        color="#7fa4ff"
        intensity={1.8}
        distance={5}
        decay={2}
      />

      <Halo
        part="sensor"
        position={[4.25, 0.45, -0.8]}
        color="#aabaff"
        power={2.6}
      >
        <boxGeometry args={[4.4, 3.05, 3.1]} />
      </Halo>

      <PartLabel id="sensor" position={[5.1, 2.05, 0.65]} side="right" />
    </group>
  )
}
