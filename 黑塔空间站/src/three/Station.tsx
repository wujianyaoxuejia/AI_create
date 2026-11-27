import { useFrame } from '@react-three/fiber'
import { Sparkles } from '@react-three/drei'
import { useStationMaterials, type MaterialSet } from './materials'
import { useStationStore } from '../store/stationStore'
import { RingAssembly } from './parts/RingAssembly'
import { CommandModule } from './parts/CommandModule'
import { HullAssembly } from './parts/HullAssembly'
import { SupportWing } from './parts/SupportWing'
import { SensorBastion } from './parts/SensorBastion'
import { ThrusterBase } from './parts/ThrusterBase'

function MaterialPulse({ materials }: { materials: MaterialSet }) {
  const viewMode = useStationStore((state) => state.viewMode)

  useFrame((state) => {
    const time = state.clock.elapsedTime
    const redBase = viewMode === 'model' ? 0.8 : viewMode === 'wire' ? 1.8 : 3.6
    const amberBase = viewMode === 'model' ? 0.55 : viewMode === 'wire' ? 1.1 : 2.2
    const redPulse = 0.55 + 0.45 * Math.pow(0.5 + 0.5 * Math.sin(time * 2.4), 12)
    const amberPulse = 0.82 + 0.18 * Math.sin(time * 1.1 + 2.2)

    materials.glowRed.emissiveIntensity = redBase * redPulse
    materials.glowAmber.emissiveIntensity = amberBase * amberPulse
    materials.glowCyan.emissiveIntensity =
      (viewMode === 'model' ? 0.72 : viewMode === 'wire' ? 1.15 : 2.5) +
      Math.sin(time * 1.6) * 0.08
  })

  return null
}

export function Station() {
  const materials = useStationMaterials()
  const viewMode = useStationStore((state) => state.viewMode)

  return (
    <group name="herta-space-station" position={[0, 0, 0]}>
      <MaterialPulse materials={materials} />

      <RingAssembly materials={materials} />
      <CommandModule materials={materials} />
      <HullAssembly materials={materials} />
      <SupportWing materials={materials} />
      <SensorBastion materials={materials} />
      <ThrusterBase materials={materials} />

      {viewMode === 'space' && (
        <Sparkles
          count={44}
          scale={[28, 11, 28]}
          position={[0, 1, 0]}
          size={1.25}
          speed={0.14}
          opacity={0.25}
          color="#b6e8ff"
          noise={0.6}
        />
      )}
    </group>
  )
}
