import { EffectComposer, Bloom, Vignette, Noise } from '@react-three/postprocessing'
import { BlendFunction } from 'postprocessing'
import { useStationStore } from '../store/stationStore'

export function Effects() {
  const viewMode = useStationStore((state) => state.viewMode)
  const ignition = useStationStore((state) => state.ignition)

  const isSpace = viewMode === 'space'
  const isModel = viewMode === 'model'

  return (
    <EffectComposer multisampling={4}>
      <Bloom
        intensity={isModel ? 0.06 : isSpace ? 0.9 + (ignition ? 0.45 : 0) : 0.8}
        luminanceThreshold={isModel ? 0.97 : 0.7}
        luminanceSmoothing={0.28}
        mipmapBlur
        radius={0.82}
      />
      <Vignette
        offset={isModel ? 0.2 : 0.22}
        darkness={isModel ? 0.24 : 0.64}
        eskil={false}
      />
      <Noise
        premultiply
        blendFunction={BlendFunction.SCREEN}
        opacity={isModel ? 0.008 : 0.022}
      />
    </EffectComposer>
  )
}
