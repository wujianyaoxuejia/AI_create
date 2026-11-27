import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import gsap from 'gsap'
import type { MaterialSet } from '../materials'
import { useStationStore } from '../../store/stationStore'
import { usePartInteraction } from '../usePartInteraction'
import { Antenna, ChamferBox } from '../geometry'
import { Halo } from '../Halo'
import { PartLabel } from '../PartLabel'
import { ForwardBeams } from './ForwardBeams'

interface Props {
  materials: MaterialSet
}

const CLAW_ANGLES = [
  Math.PI * 0.25,
  Math.PI * 0.75,
  Math.PI * 1.25,
  Math.PI * 1.75,
]

function ClawJaw({
  index,
  materials: m,
}: {
  index: number
  materials: MaterialSet
}) {
  return (
    <group>
      <ChamferBox
        position={[0.32, 0, 0.45]}
        size={[0.66, 0.62, 1.05]}
        chamfer={0.06}
        material={index % 2 === 0 ? m.darkPanel : m.dark}
      />
      <ChamferBox
        position={[0.7, 0.18, 0.36]}
        size={[0.17, 0.86, 1.78]}
        chamfer={0.04}
        material={m.whiteSoft}
      />
      <ChamferBox
        position={[0.79, 0.28, 0.7]}
        size={[0.08, 0.48, 1.34]}
        chamfer={0.025}
        material={m.white}
      />
      <mesh position={[0.38, 0.4, 0.62]} material={m.white}>
        <boxGeometry args={[0.48, 0.1, 1.02]} />
      </mesh>
      <mesh position={[0.4, -0.37, 0.6]} material={m.gunmetal}>
        <boxGeometry args={[0.54, 0.09, 0.98]} />
      </mesh>
      <mesh position={[0.85, 0.18, 0.55]} rotation={[0, 0, 0]} material={m.gold}>
        <boxGeometry args={[0.03, 0.055, 0.95]} />
      </mesh>
      <mesh position={[0.84, -0.29, 0.5]} material={m.glowCyan}>
        <boxGeometry args={[0.02, 0.025, 1.1]} />
      </mesh>
      <mesh position={[0.56, 0.12, 1.15]} material={m.darkPanel}>
        <boxGeometry args={[0.32, 0.22, 0.42]} />
      </mesh>
      <mesh position={[0.56, 0.25, 1.15]} material={m.glowAmber}>
        <boxGeometry args={[0.23, 0.018, 0.028]} />
      </mesh>

      {/* forward chisel blade */}
      <mesh
        position={[0.47, 0, 1.72]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={[1.08, 1.18, 0.9]}
        material={m.white}
      >
        <coneGeometry args={[0.31, 1.4, 4]} />
      </mesh>
      <mesh
        position={[0.42, 0, 1.5]}
        rotation={[Math.PI / 2, 0, 0]}
        material={m.darkPanel}
      >
        <cylinderGeometry args={[0.2, 0.28, 1.05, 4, 1]} />
      </mesh>
      <mesh position={[0.42, 0.2, 1.26]} material={m.glowCyan}>
        <boxGeometry args={[0.025, 0.03, 0.7]} />
      </mesh>
      <mesh position={[0.53, 0.06, 2.08]} material={m.glowRed}>
        <sphereGeometry args={[0.035, 8, 8]} />
      </mesh>

      {/* hydraulic details */}
      <mesh position={[0.2, 0.35, 0.05]} material={m.steel}>
        <cylinderGeometry args={[0.035, 0.035, 0.75, 6, 1]} />
      </mesh>
      <mesh position={[0.59, 0.32, 0.13]} rotation={[0, 0, Math.PI / 2]} material={m.gunmetal}>
        <cylinderGeometry args={[0.05, 0.05, 0.32, 6, 1]} />
      </mesh>
      <mesh position={[0.38, -0.3, 1.1]} material={m.glowCyan}>
        <boxGeometry args={[0.025, 0.025, 0.38]} />
      </mesh>
    </group>
  )
}

export function ThrusterBase({ materials: m }: Props) {
  const events = usePartInteraction('claw')
  const exploded = useStationStore((state) => state.exploded)
  const ignition = useStationStore((state) => state.ignition)
  const base = useRef<THREE.Group>(null)
  const jawRoots = useRef<Array<THREE.Group | null>>([])
  const jawInner = useRef<Array<THREE.Group | null>>([])

  const opening = ignition ? 0.52 : exploded ? 0.36 : 0.1

  useEffect(() => {
    const tweens: gsap.core.Tween[] = []

    jawRoots.current.forEach((jaw, index) => {
      if (!jaw) return
      const angle = CLAW_ANGLES[index]
      const radius = ignition ? 1.58 : exploded ? 1.42 : 1.18
      tweens.push(
        gsap.to(jaw.position, {
          x: Math.cos(angle) * radius,
          y: Math.sin(angle) * radius,
          duration: ignition ? 1.05 : 1.5,
          ease: 'power3.inOut',
        }),
      )
    })

    jawInner.current.forEach((jaw) => {
      if (!jaw) return
      tweens.push(
        gsap.to(jaw.rotation, {
          y: opening,
          duration: ignition ? 1.0 : 1.45,
          ease: 'power3.inOut',
        }),
      )
    })

    return () => tweens.forEach((tween) => tween.kill())
  }, [exploded, ignition, opening])

  useFrame((state) => {
    if (!base.current) return
    const shake = ignition ? Math.sin(state.clock.elapsedTime * 44) * 0.007 : 0
    base.current.position.y = shake
  })

  const greebles = useMemo(
    () =>
      Array.from({ length: 16 }, (_, index) => {
        const side = index % 2 === 0 ? -1 : 1
        return {
          side,
          x: side * 1.57,
          y: -0.72 + (index % 5) * 0.25,
          z: 7.5 + Math.floor(index / 4) * 0.57,
        }
      }),
    [],
  )

  return (
    <>
      <group name="thruster-cradle" {...events}>
        <group ref={base}>
          {/* Main thruster block */}
          <ChamferBox
            position={[0, 0, 8.64]}
            size={[3.08, 2.16, 3.18]}
            chamfer={0.16}
            material={m.dark}
          />
          <ChamferBox
            position={[0, 1.12, 8.55]}
            size={[2.4, 0.2, 2.46]}
            chamfer={0.06}
            material={m.whiteDark}
          />
          <mesh position={[0, -1.13, 8.55]} material={m.gunmetal}>
            <boxGeometry args={[2.2, 0.14, 2.3]} />
          </mesh>
          <mesh position={[0, 0, 10.22]} rotation={[Math.PI / 2, 0, 0]} material={m.darkPanel}>
            <cylinderGeometry args={[1.12, 1.38, 0.3, 8, 1]} />
          </mesh>

          {/* White flank armour */}
          {[-1, 1].map((side) => (
            <group key={`thruster-flank-${side}`}>
              <ChamferBox
                position={[side * 1.55, 0.16, 8.55]}
                size={[0.22, 1.28, 2.78]}
                chamfer={0.05}
                material={m.whiteSoft}
              />
              <mesh position={[side * 1.68, 0.42, 8.55]} material={m.white}>
                <boxGeometry args={[0.06, 0.18, 2.4]} />
              </mesh>
              <mesh position={[side * 1.69, 0.26, 8.55]} material={m.darkPanel}>
                <boxGeometry args={[0.025, 0.24, 1.8]} />
              </mesh>
              <mesh position={[side * 1.705, 0.33, 8.55]} material={m.glowCyan}>
                <boxGeometry args={[0.012, 0.022, 1.5]} />
              </mesh>
              <mesh position={[side * 1.7, -0.25, 8.7]} material={m.gold}>
                <boxGeometry args={[0.025, 0.04, 1.1]} />
              </mesh>
              <mesh
                position={[side * 1.48, 0.75, 9.65]}
                rotation={[0.05, side * 0.28, side * 0.16]}
                material={m.whiteDark}
              >
                <boxGeometry args={[0.14, 0.7, 0.92]} />
              </mesh>
              <mesh
                position={[side * 1.53, 0.45, 9.82]}
                rotation={[0.05, side * -0.18, 0]}
                material={m.white}
              >
                <boxGeometry args={[0.2, 0.1, 0.62]} />
              </mesh>
            </group>
          ))}

          {/* Nozzle guard ring */}
          <mesh position={[0, 0, 9.88]} material={m.white}>
            <torusGeometry args={[1.49, 0.075, 6, 48]} />
          </mesh>
          <mesh position={[0, 0, 10.02]} material={m.gunmetal}>
            <torusGeometry args={[1.57, 0.05, 6, 48]} />
          </mesh>

          {/* Dorsal blade and vents */}
          <ChamferBox
            position={[0, 1.62, 8.05]}
            rotation={[0.1, 0, 0]}
            size={[0.14, 1.03, 2.02]}
            chamfer={0.03}
            material={m.whiteSoft}
          />
          <mesh position={[0, 1.35, 9.1]} material={m.darkPanel}>
            <boxGeometry args={[1.42, 0.18, 0.7]} />
          </mesh>
          {Array.from({ length: 5 }, (_, index) => (
            <mesh
              key={`thruster-vent-${index}`}
              position={[-0.53 + index * 0.265, 1.46, 9.1]}
              material={m.steel}
            >
              <boxGeometry args={[0.035, 0.04, 0.54]} />
            </mesh>
          ))}

          {/* Embedded power lines and warning lamps */}
          <mesh position={[0, 0.05, 10.39]} material={m.glowAmber}>
            <torusGeometry args={[0.92, 0.018, 5, 48, Math.PI * 1.2]} />
          </mesh>
          <mesh position={[0, 0.05, 10.39]} rotation={[0, 0, Math.PI * 1.1]} material={m.glowCyan}>
            <torusGeometry args={[0.92, 0.018, 5, 48, Math.PI * 0.7]} />
          </mesh>
          {greebles.map((greeble, index) => (
            <mesh
              key={`greeble-${index}`}
              position={[greeble.x, greeble.y, greeble.z]}
              material={index % 5 === 0 ? m.whiteDark : m.darkPanel}
            >
              <boxGeometry args={[0.055, 0.09, 0.27 + (index % 3) * 0.1]} />
            </mesh>
          ))}
          {[0, 1, 2].map((index) => {
            const angle = index * (Math.PI * 2 / 3) + 0.4
            return (
              <mesh
                key={`warning-${index}`}
                position={[Math.cos(angle) * 1.64, 0.26, 9.68]}
                material={index === 1 ? m.glowRed : m.glowAmber}
              >
                <sphereGeometry args={[0.032, 8, 8]} />
              </mesh>
            )
          })}

          {/* Rear docking collar */}
          <group position={[0, 0, 7.02]}>
            <mesh material={m.gunmetal}>
              <torusGeometry args={[1.72, 0.16, 8, 48]} />
            </mesh>
            {Array.from({ length: 4 }, (_, index) => {
              const angle = index * (Math.PI / 2) + Math.PI / 4
              return (
                <group
                  key={`rear-clamp-${index}`}
                  position={[Math.cos(angle) * 1.7, Math.sin(angle) * 1.7, 0]}
                  rotation={[0, 0, angle]}
                >
                  <ChamferBox size={[0.42, 0.25, 0.55]} chamfer={0.03} material={m.whiteDark} />
                  <mesh position={[0.2, 0, 0.3]} material={m.glowAmber}>
                    <boxGeometry args={[0.06, 0.05, 0.02]} />
                  </mesh>
                </group>
              )
            })}
          </group>

          {/* Nozzle assembly */}
          <mesh position={[0, 0, 10.41]} material={m.black}>
            <circleGeometry args={[0.88, 32]} />
          </mesh>
          <mesh position={[0, 0, 10.43]} material={m.glowBlue}>
            <circleGeometry args={[0.67, 32]} />
          </mesh>
          <mesh position={[0, 0, 10.45]} material={m.gunmetal}>
            <torusGeometry args={[0.91, 0.16, 8, 48]} />
          </mesh>
          <mesh position={[0, 0, 10.53]} material={m.whiteDark}>
            <torusGeometry args={[1.02, 0.1, 8, 48]} />
          </mesh>
          {Array.from({ length: 8 }, (_, index) => {
            const angle = (index / 8) * Math.PI * 2
            return (
              <mesh
                key={`nozzle-finger-${index}`}
                position={[Math.cos(angle) * 1.02, Math.sin(angle) * 1.02, 10.56]}
                rotation={[0, 0, angle]}
                material={m.steel}
              >
                <boxGeometry args={[0.3, 0.08, 0.25]} />
              </mesh>
            )
          })}

          {/* Four articulated claws */}
          {CLAW_ANGLES.map((angle, index) => {
            const radius = 1.18
            return (
              <group
                key={`claw-root-${index}`}
                ref={(node) => {
                  jawRoots.current[index] = node
                }}
                position={[
                  Math.cos(angle) * radius,
                  Math.sin(angle) * radius,
                  10.08,
                ]}
                rotation={[0, 0, angle]}
              >
                <group
                  ref={(node) => {
                    jawInner.current[index] = node
                  }}
                  rotation={[0, 0.1, 0]}
                  scale={1.28}
                >
                  <ClawJaw index={index} materials={m} />
                </group>
              </group>
            )
          })}

          {/* Small service masts */}
          <Antenna
            from={[1.05, 0.8, 7.45]}
            to={[2.35, 2.45, 6.65]}
            radius={0.014}
            material={m.steel}
            tipMaterial={m.glowRed}
          />
          <Antenna
            from={[-1.1, 0.5, 7.6]}
            to={[-2.15, 1.5, 7.15]}
            radius={0.012}
            material={m.gunmetal}
          />

          <pointLight
            position={[0, 0, 10.6]}
            color="#57ceff"
            intensity={10}
            distance={10}
            decay={2}
          />
        </group>

        <Halo
          part="claw"
          position={[0, 0, 9.45]}
          color="#83e3ff"
          power={2.45}
        >
          <boxGeometry args={[4.5, 3.75, 4.3]} />
        </Halo>

        <PartLabel id="claw" position={[1.3, 3.45, 10.1]} side="right" />
      </group>

      <ForwardBeams />
    </>
  )
}
