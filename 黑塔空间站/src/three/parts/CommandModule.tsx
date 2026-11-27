import { useMemo } from 'react'
import * as THREE from 'three'
import type { MaterialSet } from '../materials'
import { Antenna, ChamferBox } from '../geometry'
import { Halo } from '../Halo'
import { PartLabel } from '../PartLabel'
import { usePartInteraction } from '../usePartInteraction'

interface Props {
  materials: MaterialSet
}

export function CommandModule({ materials: m }: Props) {
  const events = usePartInteraction('command')

  const windows = useMemo(
    () =>
      Array.from({ length: 14 }, (_, index) => {
        const angle = (index / 14) * Math.PI * 2
        return {
          angle,
          x: Math.cos(angle) * 1.69,
          y: Math.sin(angle) * 1.69,
        }
      }),
    [],
  )

  return (
    <group name="command-nexus" {...events}>
      {/* Magnetic neck behind the command module */}
      <group position={[0, 0, -7.2]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={m.steel}>
          <cylinderGeometry args={[0.53, 0.76, 2.3, 12, 1]} />
        </mesh>
        <mesh position={[0, 0, 0.76]} rotation={[Math.PI / 2, 0, 0]} material={m.gunmetal}>
          <cylinderGeometry args={[0.83, 0.9, 0.28, 12, 1]} />
        </mesh>
        <mesh position={[0, 0, 0.9]} material={m.gold}>
          <torusGeometry args={[0.85, 0.055, 6, 32]} />
        </mesh>
        <mesh position={[0, 0, -0.72]} material={m.glowAmber}>
          <torusGeometry args={[0.67, 0.025, 5, 32]} />
        </mesh>
      </group>

      {/* Primary command carapace */}
      <group position={[0, 0, -4.12]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={m.white}>
          <cylinderGeometry args={[1.16, 2.02, 4.95, 8, 1]} />
        </mesh>
        <mesh position={[0, 0, 1.21]} rotation={[Math.PI / 2, 0, 0]} material={m.whiteSoft}>
          <cylinderGeometry args={[0.92, 1.2, 0.55, 8, 1]} />
        </mesh>
        <mesh position={[0, 0, -1.55]} rotation={[Math.PI / 2, 0, 0]} material={m.whiteDark}>
          <cylinderGeometry args={[1.92, 2.13, 0.92, 8, 1]} />
        </mesh>
        <mesh position={[0, 0, -2.26]} material={m.black}>
          <torusGeometry args={[1.47, 0.08, 6, 8]} />
        </mesh>
        <mesh position={[0, 0, -2.02]} material={m.glowCyan}>
          <torusGeometry args={[1.56, 0.03, 5, 48]} />
        </mesh>
        <mesh position={[0, 0, -1.15]} material={m.gunmetal}>
          <torusGeometry args={[1.81, 0.045, 6, 8]} />
        </mesh>
        <mesh position={[0, 0, 0.26]} material={m.darkPanel}>
          <torusGeometry args={[1.42, 0.05, 6, 8]} />
        </mesh>
        <mesh position={[0, 0, 0.31]} material={m.glowCyan}>
          <torusGeometry args={[1.39, 0.016, 4, 48]} />
        </mesh>
        {Array.from({ length: 8 }, (_, index) => {
          const angle = (index / 8) * Math.PI * 2 + Math.PI / 8
          return (
            <group key={`carapace-rib-${index}`} rotation={[0, 0, angle]}>
              <ChamferBox
                position={[1.63, 0, -1.15]}
                size={[0.18, 0.34, 0.74]}
                chamfer={0.025}
                material={index % 2 === 0 ? m.white : m.gunmetal}
              />
              <mesh position={[1.74, 0, -1.15]} material={m.darkPanel}>
                <boxGeometry args={[0.025, 0.16, 0.52]} />
              </mesh>
            </group>
          )
        })}
        {Array.from({ length: 6 }, (_, index) => {
          const angle = (index / 6) * Math.PI * 2 + Math.PI / 6
          return (
            <mesh
              key={`carapace-gold-notch-${index}`}
              position={[Math.cos(angle) * 1.74, Math.sin(angle) * 1.74, -2.06]}
              rotation={[0, 0, angle]}
              material={m.gold}
            >
              <boxGeometry args={[0.08, 0.06, 0.3]} />
            </mesh>
          )
        })}

        {/* Portside recessed service bay */}
        <group position={[-1.32, 0.05, -0.46]}>
          <mesh material={m.dark}>
            <boxGeometry args={[0.18, 0.74, 1.7]} />
          </mesh>
          <mesh position={[-0.1, 0.24, 0.06]} material={m.whiteDark}>
            <boxGeometry args={[0.08, 0.18, 1.36]} />
          </mesh>
          <mesh position={[-0.105, 0.25, 0.06]} material={m.glowCyan}>
            <boxGeometry args={[0.014, 0.026, 0.88]} />
          </mesh>
          <mesh position={[-0.105, -0.17, 0.16]} material={m.glowAmber}>
            <boxGeometry args={[0.014, 0.03, 0.5]} />
          </mesh>
          {Array.from({ length: 4 }, (_, index) => (
            <mesh
              key={`bay-vent-${index}`}
              position={[-0.115, -0.18, -0.42 + index * 0.15]}
              material={m.steel}
            >
              <boxGeometry args={[0.02, 0.07, 0.06]} />
            </mesh>
          ))}
        </group>

        {/* Side bridge modules */}
        {[-1, 1].map((side) => (
          <group key={side} position={[side * 1.53, 0.05, -0.25]}>
            <ChamferBox
              size={[0.68, 0.62, 1.62]}
              chamfer={0.1}
              material={m.whiteSoft}
            />
            <mesh position={[side * 0.35, 0.03, 0.05]} material={m.glass}>
              <boxGeometry args={[0.025, 0.26, 0.88]} />
            </mesh>
            <mesh position={[side * 0.37, -0.35, 0.25]} rotation={[0, 0, side * 0.28]} material={m.darkPanel}>
              <boxGeometry args={[0.08, 0.3, 0.72]} />
            </mesh>
            <mesh position={[side * 0.36, 0.33, -0.45]} material={m.glowAmber}>
              <boxGeometry args={[0.025, 0.035, 0.32]} />
            </mesh>
          </group>
        ))}

        {/* Armour ridges and ventral darker spine */}
        <mesh position={[0, -1.65, 0.35]} material={m.darkPanel}>
          <boxGeometry args={[1.8, 0.55, 2.8]} />
        </mesh>
        <mesh position={[0, -2.02, 0.2]} material={m.gunmetal}>
          <boxGeometry args={[1.24, 0.18, 2.2]} />
        </mesh>
        {[-1, 1].map((side) => (
          <group key={`fin-${side}`}>
            <ChamferBox
              position={[side * 1.42, 1.08, 0.18]}
              rotation={[0.1, side * -0.24, side * 0.48]}
              size={[0.16, 1.26, 2.72]}
              chamfer={0.03}
              material={m.whiteSoft}
            />
            <ChamferBox
              position={[side * 1.06, 1.72, -0.28]}
              rotation={[0.08, side * -0.16, side * 0.58]}
              size={[0.1, 0.62, 1.8]}
              chamfer={0.025}
              material={m.white}
            />
            <mesh
              position={[side * 1.55, 0.62, 0.95]}
              rotation={[0, 0, side * 0.46]}
              material={m.darkPanel}
            >
              <boxGeometry args={[0.15, 0.11, 1.2]} />
            </mesh>
          </group>
        ))}

        {/* Horizontal command ribbons and lit windows */}
        <mesh position={[0, 0.81, 1.1]} material={m.darkPanel}>
          <boxGeometry args={[1.35, 0.2, 0.76]} />
        </mesh>
        {windows.map((window, index) => (
          <mesh
            key={`window-${index}`}
            position={[window.x, window.y, 1.43]}
            rotation={[0, 0, window.angle]}
            material={index % 4 === 0 ? m.glowAmber : m.glowCyan}
          >
            <boxGeometry args={[0.12, 0.025, 0.018]} />
          </mesh>
        ))}

        <mesh position={[0, 0, 2.58]} rotation={[Math.PI / 2, 0, 0]} material={m.darkPanel}>
          <cylinderGeometry args={[0.78, 0.9, 0.42, 8, 1]} />
        </mesh>
        <mesh position={[0, 0, 2.82]} rotation={[Math.PI / 2, 0, 0]} material={m.whiteSoft}>
          <cylinderGeometry args={[0.61, 0.77, 0.25, 8, 1]} />
        </mesh>
        <mesh position={[0, 0, 2.96]} rotation={[Math.PI / 2, 0, 0]} material={m.dark}>
          <cylinderGeometry args={[0.49, 0.57, 0.24, 12, 1]} />
        </mesh>
        <mesh position={[0, 0, 3.09]} material={m.glowBlue}>
          <torusGeometry args={[0.48, 0.022, 5, 32]} />
        </mesh>

        {/* Docking collar at the hull junction */}
        <group position={[0, 0, 2.15]}>
          <mesh material={m.gunmetal}>
            <torusGeometry args={[1.65, 0.14, 8, 48]} />
          </mesh>
          {Array.from({ length: 4 }, (_, index) => {
            const angle = index * (Math.PI / 2) + Math.PI / 4
            return (
              <group
                key={`dock-clamp-${index}`}
                position={[Math.cos(angle) * 1.63, Math.sin(angle) * 1.63, 0]}
                rotation={[0, 0, angle]}
              >
                <ChamferBox size={[0.48, 0.28, 0.54]} chamfer={0.03} material={m.white} />
                <mesh position={[0.23, 0, 0.28]} material={m.glowAmber}>
                  <boxGeometry args={[0.08, 0.06, 0.02]} />
                </mesh>
              </group>
            )
          })}
        </group>
      </group>

      {/* Dorsal bridge and observatory */}
      <group position={[0, 1.68, -3.52]}>
        <ChamferBox size={[2.15, 0.58, 2.8]} chamfer={0.09} material={m.whiteSoft} />
        <ChamferBox position={[0, 0.35, -0.1]} size={[1.45, 0.45, 1.9]} chamfer={0.08} material={m.white} />
        <mesh position={[0, 0.64, 0.18]} material={m.dark}>
          <boxGeometry args={[1.1, 0.2, 1.22]} />
        </mesh>
        <mesh position={[0, 0.68, 0.81]} material={m.glowCyan}>
          <boxGeometry args={[0.95, 0.035, 0.025]} />
        </mesh>
        <mesh position={[-0.65, 0.15, 1.43]} material={m.glowAmber}>
          <sphereGeometry args={[0.035, 8, 8]} />
        </mesh>
        <mesh position={[0.65, 0.15, 1.43]} material={m.glowAmber}>
          <sphereGeometry args={[0.035, 8, 8]} />
        </mesh>
      </group>

      {/* Bridge tower mast and sensor wings */}
      <group position={[0.1, 2.6, -3.9]}>
        <mesh rotation={[Math.PI / 2, 0, 0]} material={m.whiteDark}>
          <cylinderGeometry args={[0.17, 0.25, 1.8, 8, 1]} />
        </mesh>
        <mesh position={[0, 0, 0.82]} material={m.steel}>
          <torusGeometry args={[0.28, 0.035, 5, 20]} />
        </mesh>
        <mesh position={[0, 0.45, 0.2]} material={m.glowRed}>
          <sphereGeometry args={[0.04, 8, 8]} />
        </mesh>
      </group>

      <Antenna
        from={[0.25, 3.1, -3.9]}
        to={[1.15, 8.2, -2.6]}
        radius={0.024}
        material={m.steel}
        tipMaterial={m.glowRed}
      />
      <Antenna
        from={[-0.6, 2.3, -4.3]}
        to={[-7.2, 6.6, -3.4]}
        radius={0.017}
        material={m.gunmetal}
        tipMaterial={m.glowRed}
      />
      <Antenna
        from={[0.4, 2.1, -4.2]}
        to={[5.8, 5.1, -2.4]}
        radius={0.014}
        material={m.steel}
      />
      <Antenna
        from={[-1.1, 1.4, -4.4]}
        to={[-4.7, -0.2, -1.2]}
        radius={0.012}
        material={m.gunmetal}
      />

      {/* RCS nozzle pairs */}
      {[-1, 1].map((side) =>
        [0.8, -0.7].map((y) => (
          <group
            key={`rcs-${side}-${y}`}
            position={[side * 1.78, y, -1.15]}
            rotation={[0, 0, side * Math.PI * 0.5]}
          >
            <mesh rotation={[0, 0, Math.PI / 2]} material={m.gunmetal}>
              <cylinderGeometry args={[0.11, 0.17, 0.28, 8, 1]} />
            </mesh>
            <mesh position={[0.15, 0, 0]} material={m.glowAmber}>
              <cylinderGeometry args={[0.065, 0.1, 0.08, 8, 1]} />
            </mesh>
          </group>
        )),
      )}

      <Halo
        part="command"
        position={[0, 0, -4.2]}
        rotation={[Math.PI / 2, 0, 0]}
        color="#91e9ff"
        power={2.5}
      >
        <cylinderGeometry args={[2.25, 2.85, 7.3, 8, 1, true]} />
      </Halo>

      <PartLabel id="command" position={[1.1, 4.85, -2.6]} side="right" />
    </group>
  )
}
