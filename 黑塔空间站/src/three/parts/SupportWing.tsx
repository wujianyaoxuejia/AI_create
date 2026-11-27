import { useEffect, useRef } from 'react'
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

function SolarBlanket({
  position,
  materials: m,
}: {
  position: [number, number, number]
  materials: MaterialSet
}) {
  return (
    <group position={position}>
      <mesh position={[0, 0.03, 0]} material={m.black}>
        <boxGeometry args={[2.88, 0.03, 1.55]} />
      </mesh>
      <mesh position={[0, 0.065, 0]} material={m.gold}>
        <boxGeometry args={[2.72, 0.045, 1.41]} />
      </mesh>
      {Array.from({ length: 11 }, (_, index) => (
        <mesh
          key={`cell-v-${index}`}
          position={[-1.22 + index * 0.244, 0.092, 0]}
          material={m.black}
        >
          <boxGeometry args={[0.011, 0.005, 1.34]} />
        </mesh>
      ))}
      {Array.from({ length: 5 }, (_, index) => (
        <mesh
          key={`cell-h-${index}`}
          position={[0, 0.093, -0.56 + index * 0.28]}
          material={m.black}
        >
          <boxGeometry args={[2.66, 0.005, 0.01]} />
        </mesh>
      ))}
      {[-1.45, 1.45].map((x) =>
        [-0.79, 0.79].map((z) => (
          <mesh key={`frame-corner-${x}-${z}`} position={[x, 0.045, z]} material={m.whiteDark}>
            <boxGeometry args={[0.14, 0.09, 0.14]} />
          </mesh>
        )),
      )}
      <mesh position={[0, 0.055, -0.785]} material={m.whiteSoft}>
        <boxGeometry args={[2.98, 0.06, 0.07]} />
      </mesh>
      <mesh position={[0, 0.055, 0.785]} material={m.whiteSoft}>
        <boxGeometry args={[2.98, 0.06, 0.07]} />
      </mesh>
      <mesh position={[-1.455, 0.055, 0]} material={m.whiteSoft}>
        <boxGeometry args={[0.07, 0.06, 1.57]} />
      </mesh>
      <mesh position={[1.455, 0.055, 0]} material={m.whiteSoft}>
        <boxGeometry args={[0.07, 0.06, 1.57]} />
      </mesh>
    </group>
  )
}

export function SupportWing({ materials: m }: Props) {
  const group = useRef<THREE.Group>(null)
  const exploded = useStationStore((state) => state.exploded)
  const events = usePartInteraction('solar')

  useEffect(() => {
    if (!group.current) return
    const tween = gsap.to(group.current.position, {
      x: exploded ? -3.55 : 0,
      duration: 1.65,
      ease: 'power3.inOut',
    })
    return () => {
      tween.kill()
    }
  }, [exploded])

  return (
    <group ref={group} name="support-array" {...events}>
      {/* Primary support arm */}
      <ChamferBox
        position={[-2.04, -0.18, 1.42]}
        size={[1.92, 0.38, 0.62]}
        chamfer={0.05}
        material={m.darkPanel}
      />
      <mesh position={[-2.04, 0.045, 1.42]} material={m.whiteDark}>
        <boxGeometry args={[1.72, 0.1, 0.42]} />
      </mesh>
      <mesh position={[-1.5, -0.18, 1.42]} material={m.glowCyan}>
        <boxGeometry args={[0.025, 0.025, 0.44]} />
      </mesh>

      {[-1, 1].map((side) => (
        <mesh
          key={`support-strut-${side}`}
          position={[-2.2, -0.66, 1.42 + side * 0.52]}
          rotation={[side * 0.18, 0, -0.54]}
          material={m.gunmetal}
        >
          <boxGeometry args={[1.9, 0.08, 0.08]} />
        </mesh>
      ))}

      {/* White utility module */}
      <group position={[-4.12, -0.23, 1.42]}>
        <ChamferBox size={[1.55, 1.18, 2.95]} chamfer={0.13} material={m.white} />
        <mesh position={[-0.79, 0, 0]} material={m.whiteDark}>
          <boxGeometry args={[0.08, 0.92, 2.48]} />
        </mesh>
        <mesh position={[0, 0.63, 0.1]} material={m.whiteSoft}>
          <boxGeometry args={[1.2, 0.12, 2.15]} />
        </mesh>
        <mesh position={[0, 0.0, 1.49]} material={m.darkPanel}>
          <boxGeometry args={[1.15, 0.5, 0.07]} />
        </mesh>
        <mesh position={[0, 0.0, 1.535]} material={m.glowCyan}>
          <boxGeometry args={[0.93, 0.018, 0.018]} />
        </mesh>

        <mesh position={[0.22, 0.33, -0.5]} material={m.gold}>
          <boxGeometry args={[0.85, 0.06, 0.15]} />
        </mesh>
        <mesh position={[0.14, -0.32, 0.35]} material={m.dark}>
          <boxGeometry args={[0.62, 0.14, 1.2]} />
        </mesh>
        {Array.from({ length: 4 }, (_, index) => (
          <mesh
            key={`module-vent-${index}`}
            position={[0.15, -0.26, -0.04 + index * 0.16]}
            material={m.steel}
          >
            <boxGeometry args={[0.48, 0.025, 0.045]} />
          </mesh>
        ))}

        <mesh position={[-0.48, -0.62, -1.03]} material={m.darkPanel}>
          <boxGeometry args={[0.5, 0.22, 0.72]} />
        </mesh>
        {[-0.58, 0.58].map((z) => (
          <mesh key={`module-nozzle-${z}`} position={[-0.48, -0.78, z]} material={m.gunmetal}>
            <cylinderGeometry args={[0.09, 0.13, 0.22, 8, 1]} />
          </mesh>
        ))}

        <mesh position={[0.71, 0.25, 1.15]} material={m.glowAmber}>
          <sphereGeometry args={[0.04, 8, 8]} />
        </mesh>
        <mesh position={[0.71, 0.25, -1.15]} material={m.glowCyan}>
          <sphereGeometry args={[0.04, 8, 8]} />
        </mesh>

        <Antenna
          from={[0.25, 0.65, -0.5]}
          to={[0.7, 2.45, -1.35]}
          radius={0.016}
          material={m.steel}
          tipMaterial={m.glowRed}
        />
        <Antenna
          from={[0.5, 0.3, 0.65]}
          to={[1.7, 1.45, 1.2]}
          radius={0.012}
          material={m.gunmetal}
        />
      </group>

      {/* Solar cell blankets */}
      <group position={[-6.23, 0.18, 1.42]}>
        <SolarBlanket position={[0, 0, -1.02]} materials={m} />
        <SolarBlanket position={[0, 0, 1.02]} materials={m} />
        <mesh position={[1.8, -0.04, 0]} material={m.gunmetal}>
          <boxGeometry args={[0.52, 0.11, 2.45]} />
        </mesh>
        <mesh position={[2.04, 0, 0]} rotation={[0, 0, Math.PI / 2]} material={m.steel}>
          <cylinderGeometry args={[0.045, 0.045, 1.95, 8, 1]} />
        </mesh>
        {[-1.02, 1.02].map((z) => (
          <mesh key={`panel-boom-${z}`} position={[1.91, 0.05, z]} material={m.whiteDark}>
            <boxGeometry args={[0.52, 0.08, 0.1]} />
          </mesh>
        ))}
        <mesh position={[-1.7, 0, 0]} material={m.glowBlue}>
          <boxGeometry args={[0.02, 0.02, 3.2]} />
        </mesh>
      </group>

      {/* Radiator fins on the opposite spine */}
      <group position={[-4.15, 0.92, 1.42]} rotation={[0, 0, -0.12]}>
        {Array.from({ length: 4 }, (_, index) => (
          <mesh
            key={`radiator-${index}`}
            position={[0.1, index * 0.15, -0.8 + index * 0.53]}
            rotation={[0.1, 0, 0]}
            material={index % 2 === 0 ? m.whiteSoft : m.whiteDark}
          >
            <boxGeometry args={[1.25, 0.035, 0.83]} />
          </mesh>
        ))}
      </group>

      <pointLight
        position={[-5.2, 0.2, 1.4]}
        color="#ffbd7e"
        intensity={2.2}
        distance={5}
        decay={2}
      />

      <Halo
        part="solar"
        position={[-4.9, -0.1, 1.42]}
        color="#ffe0a8"
        power={2.8}
      >
        <boxGeometry args={[6.1, 1.6, 4.2]} />
      </Halo>

      <PartLabel id="solar" position={[-4.0, -1.25, 1.1]} side="left" />
    </group>
  )
}
