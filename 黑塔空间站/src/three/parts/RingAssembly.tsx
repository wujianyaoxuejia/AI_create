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

interface Props {
  materials: MaterialSet
}

const RING_Z = -9.65
const RING_RADIUS = 6.22
const RING_INNER = 5.14

export function RingAssembly({ materials: m }: Props) {
  const group = useRef<THREE.Group>(null)
  const glowWheel = useRef<THREE.Group>(null)
  const exploded = useStationStore((state) => state.exploded)
  const events = usePartInteraction('ring')

  useEffect(() => {
    if (!group.current) return
    const tween = gsap.to(group.current.position, {
      z: exploded ? -4.5 : 0,
      duration: 1.85,
      ease: 'power3.inOut',
    })
    return () => {
      tween.kill()
    }
  }, [exploded])

  useFrame((state) => {
    if (glowWheel.current) {
      glowWheel.current.rotation.z = state.clock.elapsedTime * 0.035
    }
  })

  const ringGeometry = useMemo(() => {
    const shape = new THREE.Shape()
    shape.absarc(0, 0, RING_RADIUS, 0, Math.PI * 2, false)
    const hole = new THREE.Path()
    hole.absarc(0, 0, RING_INNER, 0, Math.PI * 2, true)
    shape.holes.push(hole)
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: 0.62,
      curveSegments: 96,
      steps: 1,
      bevelEnabled: true,
      bevelThickness: 0.09,
      bevelSize: 0.08,
      bevelSegments: 2,
    })
    geometry.translate(0, 0, -0.31)
    geometry.computeVertexNormals()
    return geometry
  }, [])

  useEffect(() => () => ringGeometry.dispose(), [ringGeometry])

  const seams = useMemo(
    () =>
      Array.from({ length: 28 }, (_, i) => {
        const angle = (i / 28) * Math.PI * 2
        return {
          angle,
          x: Math.cos(angle) * 5.69,
          y: Math.sin(angle) * 5.69,
        }
      }),
    [],
  )

  const bolts = useMemo(
    () =>
      Array.from({ length: 56 }, (_, i) => {
        const angle = (i / 56) * Math.PI * 2
        const radius = i % 2 === 0 ? 5.28 : 6.08
        return {
          x: Math.cos(angle) * radius,
          y: Math.sin(angle) * radius,
        }
      }),
    [],
  )

  return (
    <group ref={group} name="tail-habitation-ring" {...events}>
      <group position={[0, 0, RING_Z]}>
        {/* Broad habitat band */}
        <mesh geometry={ringGeometry} material={m.white} castShadow={false} />
        <mesh position={[0, 0, 0.34]} material={m.whiteSoft}>
          <torusGeometry args={[RING_RADIUS - 0.02, 0.085, 6, 128]} />
        </mesh>
        <mesh position={[0, 0, -0.34]} material={m.gunmetal}>
          <torusGeometry args={[RING_RADIUS - 0.05, 0.11, 6, 128]} />
        </mesh>
        <mesh position={[0, 0, 0.34]} material={m.steel}>
          <torusGeometry args={[RING_INNER + 0.08, 0.12, 8, 128]} />
        </mesh>
        <mesh position={[0, 0, 0.32]} material={m.black}>
          <torusGeometry args={[RING_INNER + 0.24, 0.048, 6, 128]} />
        </mesh>

        {/* Armour panel split lines and fasteners */}
        {seams.map((seam, index) => (
          <group key={`seam-${index}`}>
            {[0.32, -0.32].map((z) => (
              <mesh
                key={z}
                position={[seam.x, seam.y, z]}
                rotation={[0, 0, seam.angle]}
                material={m.black}
              >
                <boxGeometry args={[1.03, 0.024, 0.018]} />
              </mesh>
            ))}
            <mesh
              position={[seam.x * 1.004, seam.y * 1.004, 0.353]}
              rotation={[0, 0, seam.angle]}
              material={m.whiteDark}
            >
              <boxGeometry args={[0.7, 0.055, 0.024]} />
            </mesh>
          </group>
        ))}
        {bolts.map((bolt, index) => (
          <mesh
            key={`bolt-${index}`}
            position={[bolt.x, bolt.y, 0.355]}
            rotation={[Math.PI / 2, 0, 0]}
            material={index % 5 === 0 ? m.glowAmber : m.steel}
          >
            <cylinderGeometry args={[0.035, 0.035, 0.02, 6]} />
          </mesh>
        ))}

        {/* Raised armour cassettes, vents and service pods on both faces */}
        {[1, -1].map((zSide) => (
          <group key={`ring-face-${zSide}`}>
            {Array.from({ length: 18 }, (_, index) => {
              const angle = (index / 18) * Math.PI * 2 + 0.03
              return (
                <group key={`ring-cassette-${zSide}-${index}`} rotation={[0, 0, angle]}>
                  <ChamferBox
                    position={[5.67, 0, zSide * 0.37]}
                    size={[0.76, 0.46, 0.075]}
                    chamfer={0.025}
                    material={index % 4 === 0 ? m.whiteDark : m.whiteSoft}
                  />
                  <mesh position={[5.67, 0.245, zSide * 0.41]} material={m.black}>
                    <boxGeometry args={[0.55, 0.028, 0.018]} />
                  </mesh>
                  {index % 3 === 0 && (
                    <mesh position={[5.67, -0.13, zSide * 0.415]} material={m.glowCyan}>
                      <boxGeometry args={[0.4, 0.018, 0.014]} />
                    </mesh>
                  )}
                  {index % 6 === 0 && (
                    <mesh position={[5.67, 0, zSide * 0.425]} material={m.glowAmber}>
                      <boxGeometry args={[0.06, 0.16, 0.02]} />
                    </mesh>
                  )}
                </group>
              )
            })}
            {Array.from({ length: 14 }, (_, index) => {
              const angle = (index / 14) * Math.PI * 2 + 0.16
              return (
                <group key={`ring-out-vent-${zSide}-${index}`} rotation={[0, 0, angle]}>
                  <mesh position={[6.17, 0, zSide * 0.37]} material={m.black}>
                    <boxGeometry args={[0.24, 0.16, 0.06]} />
                  </mesh>
                  <mesh position={[6.17, 0, zSide * 0.407]} material={m.steel}>
                    <boxGeometry args={[0.15, 0.02, 0.012]} />
                  </mesh>
                </group>
              )
            })}
            {[0, 1, 2, 3].map((index) => {
              const angle = index * (Math.PI / 2) + Math.PI / 4
              return (
                <group key={`ring-maintenance-${zSide}-${index}`} rotation={[0, 0, angle]}>
                  <ChamferBox
                    position={[5.71, 0, zSide * 0.47]}
                    size={[0.55, 0.76, 0.16]}
                    chamfer={0.03}
                    material={m.white}
                  />
                  <mesh position={[5.71, 0, zSide * 0.565]} material={m.darkPanel}>
                    <boxGeometry args={[0.3, 0.46, 0.04]} />
                  </mesh>
                  <mesh position={[5.71, 0.27, zSide * 0.585]} material={m.gold}>
                    <boxGeometry args={[0.4, 0.045, 0.018]} />
                  </mesh>
                  <mesh position={[5.71, -0.27, zSide * 0.585]} material={m.glowRed}>
                    <sphereGeometry args={[0.03, 8, 8]} />
                  </mesh>
                </group>
              )
            })}
            <mesh position={[0, 0, zSide * 0.39]} material={m.glowCyan}>
              <torusGeometry args={[5.03, 0.017, 4, 128, Math.PI * 1.44]} />
            </mesh>
            <mesh position={[0, 0, zSide * 0.39]} rotation={[0, 0, Math.PI * 1.1]} material={m.glowAmber}>
              <torusGeometry args={[5.06, 0.014, 4, 64, Math.PI * 0.28]} />
            </mesh>
            {Array.from({ length: 12 }, (_, index) => {
              const angle = (index / 12) * Math.PI * 2
              return (
                <mesh
                  key={`ring-face-light-${zSide}-${index}`}
                  position={[Math.cos(angle) * 5.42, Math.sin(angle) * 5.42, zSide * 0.41]}
                  rotation={[0, 0, angle]}
                  material={index % 4 === 0 ? m.glowAmber : m.glowCyan}
                >
                  <boxGeometry args={[0.17, 0.025, 0.012]} />
                </mesh>
              )
            })}
          </group>
        ))}

        {/* Inner rotating luminous wheel */}
        <group ref={glowWheel}>
          <mesh position={[0, 0, 0.39]} material={m.glowCyan}>
            <torusGeometry args={[5.01, 0.027, 5, 180, Math.PI * 0.7]} />
          </mesh>
          <mesh
            position={[0, 0, 0.39]}
            rotation={[0, 0, Math.PI * 0.88]}
            material={m.glowCyan}
          >
            <torusGeometry args={[4.94, 0.018, 5, 100, Math.PI * 0.22]} />
          </mesh>
          {[0, 1, 2, 3].map((index) => {
            const angle = index * (Math.PI / 2)
            return (
              <mesh
                key={`arc-marker-${index}`}
                position={[Math.cos(angle) * 4.98, Math.sin(angle) * 4.98, 0.4]}
                rotation={[0, 0, angle]}
                material={m.glowCyan}
              >
                <boxGeometry args={[0.09, 0.22, 0.02]} />
              </mesh>
            )
          })}
        </group>

        {/* Spokes and hub */}
        {Array.from({ length: 6 }, (_, index) => {
          const angle = index * (Math.PI / 3) + Math.PI / 6
          return (
            <group key={`spoke-${index}`} rotation={[0, 0, angle]}>
              <ChamferBox
                position={[3.46, 0, 0]}
                size={[3.55, 0.27, 0.59]}
                chamfer={0.04}
                material={m.white}
              />
              <mesh position={[3.46, 0.125, 0.14]} material={m.darkPanel}>
                <boxGeometry args={[2.75, 0.1, 0.38]} />
              </mesh>
              <mesh position={[4.8, 0, 0.31]} material={m.glowCyan}>
                <boxGeometry args={[0.5, 0.035, 0.025]} />
              </mesh>
              <mesh position={[1.9, 0, 0.32]} material={m.steel}>
                <boxGeometry args={[0.38, 0.17, 0.06]} />
              </mesh>
              <Antenna
                from={[2.14, 0, 0.32]}
                to={[2.64, 0, 0.32]}
                radius={0.013}
                material={m.gunmetal}
              />
            </group>
          )
        })}

        <group position={[0, 0, 0.12]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={m.dark}>
            <cylinderGeometry args={[1.17, 1.17, 1.82, 8, 1]} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={m.white}>
            <cylinderGeometry args={[1.43, 1.55, 1.24, 8, 1]} />
          </mesh>
          <mesh position={[0, 0, 0.73]} rotation={[Math.PI / 2, 0, 0]} material={m.gunmetal}>
            <cylinderGeometry args={[1.05, 1.2, 0.34, 16, 1]} />
          </mesh>
          <mesh position={[0, 0, 0.94]} rotation={[Math.PI / 2, 0, 0]} material={m.whiteSoft}>
            <cylinderGeometry args={[0.72, 0.93, 0.24, 8, 1]} />
          </mesh>
          <mesh position={[0, 0, 1.08]} material={m.glowCyan}>
            <torusGeometry args={[0.9, 0.035, 6, 48]} />
          </mesh>
          <mesh position={[0, 0, -0.78]} rotation={[Math.PI / 2, 0, 0]} material={m.whiteSoft}>
            <cylinderGeometry args={[0.92, 1.24, 0.28, 8, 1]} />
          </mesh>
          {Array.from({ length: 4 }, (_, index) => {
            const angle = index * Math.PI * 0.5 + Math.PI / 4
            return (
              <mesh
                key={`hub-window-${index}`}
                position={[Math.cos(angle) * 1.45, Math.sin(angle) * 1.45, 0.36]}
                rotation={[0, 0, angle]}
                material={m.glowCyan}
              >
                <boxGeometry args={[0.25, 0.055, 0.035]} />
              </mesh>
            )
          })}
        </group>

        {/* Magnetic coupling shaft toward the command section */}
        <group position={[0, 0, 1.55]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={m.steel}>
            <cylinderGeometry args={[0.36, 0.46, 2.4, 12, 1]} />
          </mesh>
          <mesh position={[0, 0, 0.25]} material={m.whiteDark}>
            <torusGeometry args={[0.54, 0.13, 8, 24]} />
          </mesh>
          <mesh position={[0, 0, -0.74]} material={m.black}>
            <torusGeometry args={[0.48, 0.08, 6, 24]} />
          </mesh>
          <mesh position={[0, 0, 0.95]} material={m.glowBlue}>
            <sphereGeometry args={[0.13, 12, 12]} />
          </mesh>
        </group>

        {/* Long sensor masts mounted on the ring */}
        <Antenna
          from={[0, 0.6, 0.4]}
          to={[-10.4, 9.25, -2.3]}
          radius={0.024}
          material={m.steel}
          tipMaterial={m.glowRed}
        />
        <Antenna
          from={[0.4, 0.2, 0.5]}
          to={[10.2, 5.1, -2.8]}
          radius={0.019}
          material={m.steel}
          tipMaterial={m.glowRed}
        />
        <Antenna
          from={[0, -0.3, 0.9]}
          to={[4.7, -8.5, -1.8]}
          radius={0.016}
          material={m.gunmetal}
          tipMaterial={m.glowRed}
        />
        <Antenna
          from={[-0.7, 0.1, 0.5]}
          to={[-6.3, -5.8, -1.4]}
          radius={0.012}
          material={m.gunmetal}
        />

        {Array.from({ length: 10 }, (_, index) => {
          const angle = (index / 10) * Math.PI * 2 + 0.22
          return (
            <mesh
              key={`ring-warning-${index}`}
              position={[
                Math.cos(angle) * (RING_RADIUS + 0.06),
                Math.sin(angle) * (RING_RADIUS + 0.06),
                0.34,
              ]}
              material={index % 3 === 0 ? m.glowRed : m.steel}
            >
              <sphereGeometry args={[0.035, 7, 7]} />
            </mesh>
          )
        })}

        <pointLight
          position={[0, 0, 1.2]}
          color="#7adfff"
          intensity={2.4}
          distance={10}
          decay={2}
        />
      </group>

      <Halo
        part="ring"
        position={[0, 0, RING_Z]}
        color="#9eeeff"
        power={2.2}
      >
        <torusGeometry args={[5.7, 0.78, 10, 128]} />
      </Halo>

      <PartLabel id="ring" position={[4.9, 7.15, RING_Z]} side="right" />
    </group>
  )
}
