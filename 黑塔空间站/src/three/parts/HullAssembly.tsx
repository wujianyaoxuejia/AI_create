import { useEffect, useMemo, useRef } from 'react'
import * as THREE from 'three'
import { useFrame } from '@react-three/fiber'
import gsap from 'gsap'
import type { MaterialSet } from '../materials'
import { useStationStore } from '../../store/stationStore'
import { usePartInteraction } from '../usePartInteraction'
import { Antenna, ChamferBox, createHalfHullGeometry } from '../geometry'
import { Halo } from '../Halo'
import { PartLabel } from '../PartLabel'

interface Props {
  materials: MaterialSet
}

function useDecalTexture() {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 1024
    canvas.height = 256
    const context = canvas.getContext('2d')!
    context.clearRect(0, 0, canvas.width, canvas.height)

    context.fillStyle = 'rgba(200, 233, 245, 0.92)'
    context.font = '600 74px "Bahnschrift", "Microsoft YaHei", sans-serif'
    context.fillText('黑塔空间站', 54, 104)

    context.fillStyle = 'rgba(142, 198, 219, 0.78)'
    context.font = '500 31px "Bahnschrift", monospace'
    context.fillText('H E R T A   S P A C E   S T A T I O N   //   H S S - 0 1', 58, 157)

    context.strokeStyle = 'rgba(151, 221, 244, 0.5)'
    context.lineWidth = 2
    context.beginPath()
    context.moveTo(58, 187)
    context.lineTo(640, 187)
    context.stroke()

    for (let i = 0; i < 8; i++) {
      context.fillStyle = i % 2 ? 'rgba(225, 179, 91, .9)' : 'rgba(24, 34, 45, .9)'
      context.beginPath()
      context.moveTo(70 + i * 42, 208)
      context.lineTo(94 + i * 42, 208)
      context.lineTo(82 + i * 42, 230)
      context.lineTo(58 + i * 42, 230)
      context.closePath()
      context.fill()
    }

    context.fillStyle = 'rgba(152, 218, 238, .55)'
    context.font = '500 19px monospace'
    context.fillText('CAUTION // PRESSURIZED FRAME // SECTION 05', 58, 247)

    const map = new THREE.CanvasTexture(canvas)
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 8
    return map
  }, [])

  useEffect(() => () => texture.dispose(), [texture])

  return texture
}

function HullHalf({
  side,
  materials: m,
  decal,
}: {
  side: 1 | -1
  materials: MaterialSet
  decal: THREE.Texture
}) {
  const midGeometry = useMemo(
    () => createHalfHullGeometry(2.76, 2.3, 6.75, 0.18, side),
    [side],
  )
  const frontGeometry = useMemo(
    () => createHalfHullGeometry(2.34, 1.98, 3.2, 0.14, side),
    [side],
  )

  const sideGreebles = useMemo(() => {
    let seed = side === 1 ? 71 : 39
    const random = () => {
      seed = (seed * 16807) % 2147483647
      return (seed - 1) / 2147483646
    }
    return Array.from({ length: side === 1 ? 18 : 14 }, () => ({
      z: -0.9 + random() * 8.8,
      x: -1.41,
      y: side * (0.17 + random() * 0.7),
      width: 0.14 + random() * 0.46,
      height: 0.08 + random() * 0.24,
      depth: 0.12 + random() * 0.35,
      tone: random(),
    }))
  }, [side])

  const decalMaterial = useMemo(
    () =>
      new THREE.MeshBasicMaterial({
        map: decal,
        transparent: true,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    [decal],
  )

  useEffect(() => () => decalMaterial.dispose(), [decalMaterial])

  return (
    <group>
      <mesh position={[0, 0, 1.79]} geometry={midGeometry} material={m.dark} />
      <mesh position={[0, 0, 6.74]} geometry={frontGeometry} material={m.darkPanel} />

      {/* top structural armour rails and dorsal fairing */}
      {side === 1 && (
        <>
          <mesh position={[0, 1.16, 1.7]} material={m.whiteDark}>
            <boxGeometry args={[2.15, 0.13, 5.15]} />
          </mesh>
          <ChamferBox
            position={[0, 1.37, 1.34]}
            size={[1.54, 0.34, 4.54]}
            chamfer={0.075}
            material={m.whiteSoft}
          />
          <ChamferBox
            position={[0, 1.62, 1.62]}
            size={[0.78, 0.24, 3.52]}
            chamfer={0.06}
            material={m.white}
          />
          <mesh position={[0, 1.76, 1.15]} material={m.darkPanel}>
            <boxGeometry args={[0.48, 0.065, 2.7]} />
          </mesh>
          <mesh position={[0, 1.8, 1.18]} material={m.glowCyan}>
            <boxGeometry args={[0.12, 0.014, 2.1]} />
          </mesh>
          {[-1, 1].map((finSide) => (
            <group key={`dorsal-fin-${finSide}`}>
              <ChamferBox
                position={[finSide * 0.89, 1.42, 1.3]}
                rotation={[0, finSide * 0.08, finSide * 0.2]}
                size={[0.16, 0.2, 3.1]}
                chamfer={0.025}
                material={m.whiteDark}
              />
              <mesh
                position={[finSide * 0.96, 1.34, 2.15]}
                material={m.glowBlue}
              >
                <boxGeometry args={[0.014, 0.02, 1.25]} />
              </mesh>
            </group>
          ))}
          <mesh position={[0, 1.31, 4.0]} material={m.whiteSoft}>
            <boxGeometry args={[0.84, 0.16, 1.1]} />
          </mesh>
          <mesh position={[0, 1.28, 4.65]} rotation={[0.12, 0, 0]} material={m.white}>
            <boxGeometry args={[0.46, 0.12, 1.2]} />
          </mesh>
          <mesh position={[0, 1.28, 0.1]} material={m.whiteSoft}>
            <boxGeometry args={[1.54, 0.16, 1.35]} />
          </mesh>
          <mesh position={[0, 1.39, 0.1]} material={m.darkPanel}>
            <boxGeometry args={[0.96, 0.11, 0.92]} />
          </mesh>
          <mesh position={[0, 1.27, 3.1]} material={m.darkPanel}>
            <boxGeometry args={[1.15, 0.17, 1.1]} />
          </mesh>
          <mesh position={[0, 1.235, 1.2]} material={m.glowCyan}>
            <boxGeometry args={[0.035, 0.018, 3.0]} />
          </mesh>
          <mesh position={[-0.8, 1.22, 4.9]} material={m.whiteSoft}>
            <boxGeometry args={[0.36, 0.16, 1.8]} />
          </mesh>
          <mesh position={[0.82, 1.18, 5.7]} material={m.gunmetal}>
            <boxGeometry args={[0.62, 0.22, 1.3]} />
          </mesh>
          <mesh position={[0.55, 1.3, 5.45]} rotation={[0, 0.1, 0]} material={m.white}>
            <boxGeometry args={[0.55, 0.08, 0.64]} />
          </mesh>
        </>
      )}

      {/* underside keel */}
      {side === -1 && (
        <>
          <mesh position={[0, -1.16, 1.9]} material={m.gunmetal}>
            <boxGeometry args={[1.82, 0.14, 5.7]} />
          </mesh>
          <mesh position={[0, -1.26, 3.4]} material={m.whiteDark}>
            <boxGeometry args={[1.12, 0.16, 2.8]} />
          </mesh>
          <mesh position={[0, -1.29, 5.45]} material={m.dark}>
            <boxGeometry args={[1.55, 0.18, 1.9]} />
          </mesh>
          <mesh position={[0, -1.24, 2.2]} material={m.glowCyan}>
            <boxGeometry args={[0.025, 0.018, 2.5]} />
          </mesh>
        </>
      )}

      {/* continuous white side rails and layered side armour */}
      {[-1, 1].map((xSide) => (
        <group key={`rail-${xSide}`}>
          <mesh
            position={[xSide * 1.385, side * 0.43, 2.15]}
            material={m.white}
          >
            <boxGeometry args={[0.055, 0.14, 6.15]} />
          </mesh>
          <mesh
            position={[xSide * 1.38, side * 0.77, 5.82]}
            material={m.whiteDark}
          >
            <boxGeometry args={[0.05, 0.25, 2.0]} />
          </mesh>
          <mesh
            position={[xSide * 1.387, side * 0.2, 2.8]}
            material={m.glowCyan}
          >
            <boxGeometry args={[0.012, 0.018, 3.8]} />
          </mesh>
          <ChamferBox
            position={[xSide * 1.39, side * 0.18, 5.45]}
            size={[0.13, 0.52, 1.82]}
            chamfer={0.03}
            material={m.whiteSoft}
          />
          <mesh position={[xSide * 1.462, side * 0.2, 5.38]} material={m.darkPanel}>
            <boxGeometry args={[0.025, 0.24, 1.12]} />
          </mesh>
          <mesh position={[xSide * 1.478, side * 0.3, 5.4]} material={m.glowCyan}>
            <boxGeometry args={[0.01, 0.022, 0.82]} />
          </mesh>
          <ChamferBox
            position={[xSide * 1.39, side * 0.38, 3.2]}
            size={[0.11, 0.28, 1.22]}
            chamfer={0.025}
            material={m.gunmetal}
          />
          <mesh position={[xSide * 1.45, side * 0.38, 3.18]} material={m.gold}>
            <boxGeometry args={[0.018, 0.035, 0.94]} />
          </mesh>
          <mesh
            position={[xSide * 1.395, side * 0.6, 0.72]}
            material={m.darkPanel}
          >
            <boxGeometry args={[0.08, 0.2, 1.1]} />
          </mesh>
          {Array.from({ length: 3 }, (_, ventIndex) => (
            <mesh
              key={`side-vent-${ventIndex}`}
              position={[xSide * 1.43, side * 0.57, 0.4 + ventIndex * 0.24]}
              material={m.steel}
            >
              <boxGeometry args={[0.015, 0.085, 0.1]} />
            </mesh>
          ))}
        </group>
      ))}

      {/* armour segmentation and vents */}
      {[0.2, 2.45, 4.55, 6.25, 7.55].map((z, index) => (
        <mesh
          key={`seam-${z}`}
          position={[0, side * 0.018, z]}
          material={index % 2 === 0 ? m.black : m.darkPanel}
        >
          <boxGeometry args={[2.79, 0.025, 0.055]} />
        </mesh>
      ))}
      <mesh position={[-0.27, side * 0.48, 5.08]} material={m.black}>
        <boxGeometry args={[1.62, 0.06, 0.46]} />
      </mesh>
      <mesh position={[-0.27, side * 0.51, 5.08]} material={m.glowCyan}>
        <boxGeometry args={[1.2, 0.018, 0.035]} />
      </mesh>
      <mesh position={[0.72, side * 0.52, 3.5]} material={m.black}>
        <boxGeometry args={[0.65, 0.07, 1.75]} />
      </mesh>
      {Array.from({ length: 6 }, (_, index) => (
        <mesh
          key={`vent-${index}`}
          position={[0.53 + index * 0.075, side * 0.57, 3.5]}
          material={m.steel}
        >
          <boxGeometry args={[0.024, 0.025, 1.35]} />
        </mesh>
      ))}

      {/* side greebles and small lights */}
      {sideGreebles.map((greeble, index) => (
        <group
          key={`greeble-${index}`}
          position={[greeble.x, greeble.y, greeble.z]}
        >
          <mesh
            material={
              greeble.tone > 0.7
                ? m.white
                : greeble.tone > 0.35
                  ? m.gunmetal
                  : m.darkPanel
            }
          >
            <boxGeometry
              args={[
                0.06 + greeble.width * 0.2,
                greeble.height,
                greeble.depth,
              ]}
            />
          </mesh>
          {index % 5 === 0 && (
            <mesh
              position={[-0.045, 0.025, 0.08]}
              material={index % 10 === 0 ? m.glowAmber : m.glowCyan}
            >
              <boxGeometry args={[0.012, 0.025, 0.055]} />
            </mesh>
          )}
        </group>
      ))}

      {/* window strip */}
      {side === 1 && (
        <group position={[-1.41, 0.74, 4.3]}>
          {Array.from({ length: 7 }, (_, index) => (
            <mesh
              key={`window-${index}`}
              position={[0, 0, index * 0.24]}
              material={index === 4 ? m.glowAmber : m.glowCyan}
            >
              <boxGeometry args={[0.018, 0.036, 0.13]} />
            </mesh>
          ))}
        </group>
      )}

      {side === 1 && (
        <mesh
          position={[-1.45, 0.18, 4.95]}
          rotation={[0, -Math.PI / 2, 0]}
          material={decalMaterial}
        >
          <planeGeometry args={[3.4, 0.85]} />
        </mesh>
      )}

      {/* repeating lateral ribs */}
      {Array.from({ length: 5 }, (_, index) => (
        <mesh
          key={`rib-${index}`}
          position={[0, side * 0.05, 0.6 + index * 1.36]}
          material={index % 2 === 0 ? m.gunmetal : m.darkPanel}
        >
          <boxGeometry args={[2.79, 0.035, 0.06]} />
        </mesh>
      ))}

      {/* Exterior service conduits and whip antennas */}
      {[-1, 1].map((xSide) => (
        <group key={`conduit-${xSide}`}>
          <mesh
            position={[xSide * 1.42, -0.46, 4.4]}
            rotation={[Math.PI / 2, 0, 0]}
            material={m.steel}
          >
            <cylinderGeometry args={[0.026, 0.033, 5.7, 6, 1]} />
          </mesh>
          <mesh
            position={[xSide * 1.45, -0.32, 4.4]}
            rotation={[Math.PI / 2, 0, 0]}
            material={m.gold}
          >
            <cylinderGeometry args={[0.014, 0.02, 5.5, 6, 1]} />
          </mesh>
          {Array.from({ length: 5 }, (_, index) => (
            <mesh
              key={`conduit-clamp-${xSide}-${index}`}
              position={[xSide * 1.41, -0.46, 2.25 + index * 1.1]}
              rotation={[0, 0, Math.PI / 2]}
              material={m.gunmetal}
            >
              <boxGeometry args={[0.16, 0.06, 0.1]} />
            </mesh>
          ))}
        </group>
      ))}
      {side === 1 && (
        <group>
          <Antenna
            from={[-1.35, 0.92, 0.9]}
            to={[-5.7, 2.55, 2.35]}
            radius={0.016}
            material={m.steel}
            tipMaterial={m.glowRed}
          />
          <Antenna
            from={[1.1, 0.85, 3.75]}
            to={[4.45, 2.35, 5.5]}
            radius={0.014}
            material={m.gunmetal}
            tipMaterial={m.glowRed}
          />
          <Antenna
            from={[-1.1, 0.55, 6.7]}
            to={[-3.0, 1.9, 8.25]}
            radius={0.012}
            material={m.steel}
            tipMaterial={m.glowRed}
          />
          <Antenna
            from={[1.15, 0.6, 6.9]}
            to={[2.6, 1.5, 7.8]}
            radius={0.01}
            material={m.gunmetal}
          />
          <group position={[0.66, 1.23, 6.8]}>
            <mesh rotation={[Math.PI / 2, 0, 0]} material={m.whiteDark}>
              <cylinderGeometry args={[0.12, 0.17, 0.42, 8, 1]} />
            </mesh>
            <mesh position={[0, 0, 0.22]} material={m.glowAmber}>
              <sphereGeometry args={[0.04, 8, 8]} />
            </mesh>
          </group>
          <mesh position={[-0.72, 1.2, 6.55]} material={m.glowCyan}>
            <boxGeometry args={[0.33, 0.02, 0.035]} />
          </mesh>
        </group>
      )}

      <Halo
        part="spine"
        position={[0, side * 0.56, 2.5]}
        color="#78e7ff"
        power={2.9}
      >
        <boxGeometry args={[3.02, 1.22, 8.6]} />
      </Halo>
    </group>
  )
}

function InnerCore({ materials: m }: { materials: MaterialSet }) {
  const exploded = useStationStore((state) => state.exploded)
  const coreLight = useRef<THREE.PointLight>(null)
  const flowRings = useRef<THREE.Group>(null)

  const ribs = useMemo(
    () => Array.from({ length: 8 }, (_, index) => -0.55 + index * 1.18),
    [],
  )

  useFrame((state, delta) => {
    if (coreLight.current) {
      const target = exploded ? 20 : 3
      coreLight.current.intensity = THREE.MathUtils.damp(
        coreLight.current.intensity,
        target,
        3,
        Math.min(delta, 0.1),
      )
    }
    if (flowRings.current) {
      const time = state.clock.elapsedTime
      flowRings.current.children.forEach((child, index) => {
        child.position.z = -0.7 + ((time * 0.75 + index * 2.65) % 8.55)
      })
    }
  })

  return (
    <group>
      <mesh position={[0, 0, 3.4]} rotation={[Math.PI / 2, 0, 0]} material={m.steel}>
        <cylinderGeometry args={[0.31, 0.39, 9.4, 12, 1]} />
      </mesh>
      <mesh position={[0, 0, 3.4]} rotation={[Math.PI / 2, 0, 0]} material={m.glass}>
        <cylinderGeometry args={[0.53, 0.58, 5.9, 12, 1]} />
      </mesh>
      <mesh position={[0, 0, 3.4]} rotation={[Math.PI / 2, 0, 0]} material={m.glowCyan}>
        <cylinderGeometry args={[0.09, 0.12, 8.7, 8, 1]} />
      </mesh>

      {[
        [-0.7, 0.43],
        [0.7, 0.43],
        [-0.68, -0.45],
        [0.68, -0.45],
      ].map(([x, y], index) => (
        <group key={`pipe-${index}`}>
          <mesh
            position={[x, y, 3.3]}
            rotation={[Math.PI / 2, 0, 0]}
            material={index % 2 === 0 ? m.gunmetal : m.gold}
          >
            <cylinderGeometry args={[0.075, 0.09, 8.9, 8, 1]} />
          </mesh>
          {Array.from({ length: 4 }, (_, collar) => (
            <mesh
              key={`pipe-collar-${collar}`}
              position={[x, y, 0.1 + collar * 2.15]}
              material={m.whiteDark}
            >
              <torusGeometry args={[0.12, 0.028, 5, 12]} />
            </mesh>
          ))}
        </group>
      ))}

      {ribs.map((z, index) => (
        <group key={`rib-${z}`} position={[0, 0, z]}>
          <mesh material={index % 2 === 0 ? m.gunmetal : m.steel}>
            <torusGeometry args={[0.99, 0.045, 6, 32]} />
          </mesh>
          {[0, 1, 2, 3].map((spoke) => {
            const angle = spoke * (Math.PI / 2) + Math.PI / 4
            return (
              <mesh
                key={`core-spoke-${spoke}`}
                position={[Math.cos(angle) * 0.53, Math.sin(angle) * 0.53, 0]}
                rotation={[0, 0, angle]}
                material={index % 2 === 0 ? m.darkPanel : m.whiteDark}
              >
                <boxGeometry args={[0.54, 0.055, 0.08]} />
              </mesh>
            )
          })}
          <mesh position={[0, 0, 0.055]} material={m.glowCyan}>
            <torusGeometry args={[0.67, 0.016, 4, 32]} />
          </mesh>
        </group>
      ))}

      {/* containment pods */}
      {[
        { z: 1.25, y: 0.64, color: m.glowCyan },
        { z: 4.65, y: -0.64, color: m.glowBlue },
        { z: 6.45, y: 0.56, color: m.glowAmber },
      ].map((pod, index) => (
        <group key={`pod-${index}`} position={[index === 1 ? -0.7 : 0.72, pod.y, pod.z]}>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={m.dark}>
            <cylinderGeometry args={[0.23, 0.23, 0.95, 8, 1]} />
          </mesh>
          <mesh rotation={[Math.PI / 2, 0, 0]} material={pod.color}>
            <cylinderGeometry args={[0.18, 0.18, 0.66, 12, 1]} />
          </mesh>
          <mesh material={m.steel}>
            <torusGeometry args={[0.25, 0.035, 5, 18]} />
          </mesh>
        </group>
      ))}

      <group ref={flowRings}>
        {[0, 1, 2].map((index) => (
          <mesh key={`flow-${index}`} material={m.glowCyan}>
            <torusGeometry args={[0.62 + index * 0.08, 0.018, 4, 32]} />
          </mesh>
        ))}
      </group>

      <pointLight
        ref={coreLight}
        position={[0, 0, 3.1]}
        color="#5de6ff"
        intensity={3}
        distance={9}
        decay={2}
      />
    </group>
  )
}

export function HullAssembly({ materials: m }: Props) {
  const topHalf = useRef<THREE.Group>(null)
  const bottomHalf = useRef<THREE.Group>(null)
  const exploded = useStationStore((state) => state.exploded)
  const events = usePartInteraction('spine')
  const decal = useDecalTexture()

  useEffect(() => {
    if (!topHalf.current || !bottomHalf.current) return
    const top = gsap.to(topHalf.current.position, {
      y: exploded ? 2.28 : 0,
      duration: 1.55,
      ease: 'power3.inOut',
    })
    const bottom = gsap.to(bottomHalf.current.position, {
      y: exploded ? -2.28 : 0,
      duration: 1.55,
      ease: 'power3.inOut',
    })
    return () => {
      top.kill()
      bottom.kill()
    }
  }, [exploded])

  return (
    <group name="containment-spine" {...events}>
      <group ref={topHalf}>
        <HullHalf side={1} materials={m} decal={decal} />
      </group>
      <group ref={bottomHalf}>
        <HullHalf side={-1} materials={m} decal={decal} />
      </group>

      <InnerCore materials={m} />

      <PartLabel id="spine" position={[1.55, -0.7, 5.6]} side="right" />
    </group>
  )
}
