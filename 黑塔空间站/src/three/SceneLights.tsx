import { Environment, Lightformer } from '@react-three/drei'
import { useStationStore } from '../store/stationStore'

export function SceneLights() {
  const viewMode = useStationStore((state) => state.viewMode)
  const isSpace = viewMode === 'space'
  const isModel = viewMode === 'model'

  return (
    <>
      <ambientLight intensity={isModel ? 0.58 : isSpace ? 0.2 : 0.18} color={isModel ? '#ffffff' : '#7196b0'} />
      <hemisphereLight
        intensity={isModel ? 0.7 : 0.34}
        color={isModel ? '#ffffff' : '#9ec7e2'}
        groundColor={isModel ? '#b6bfc8' : '#030b13'}
      />
      <directionalLight
        position={[-16, 20, -8]}
        intensity={isModel ? 2.2 : 4.0}
        color={isModel ? '#ffffff' : '#fff1dd'}
      />
      <directionalLight
        position={[14, -6, 9]}
        intensity={isModel ? 0.58 : 0.9}
        color={isModel ? '#c8d2db' : '#446ca7'}
      />
      <directionalLight
        position={[12, 7, 20]}
        intensity={isModel ? 0.7 : 1.1}
        color={isModel ? '#ffffff' : '#6fbde8'}
      />
      <pointLight position={[-3, 3.5, -9]} intensity={isModel ? 3 : 9} color="#76d8ff" distance={18} decay={2} />
      <pointLight position={[2, 1, 10]} intensity={isModel ? 3 : 9} color="#3aa7ff" distance={22} decay={2} />
      <spotLight
        position={[-13, 22, 10]}
        target-position={[0, 0, 0]}
        intensity={isModel ? 18 : 55}
        angle={0.55}
        penumbra={0.8}
        color="#c9ecff"
        distance={70}
        decay={2}
      />

      <Environment key={viewMode} resolution={64} frames={1}>
        <Lightformer
          intensity={isModel ? 3.0 : 1.9}
          color={isModel ? '#ffffff' : '#eaf5ff'}
          position={[-8, 6, -6]}
          rotation={[0, 0.8, 0]}
          scale={[12, 12, 1]}
        />
        <Lightformer
          intensity={isModel ? 1.2 : 0.8}
          color={isModel ? '#eef4f8' : '#507cab'}
          position={[10, -3, 4]}
          rotation={[0, -1.1, 0]}
          scale={[8, 8, 1]}
        />
        <Lightformer
          intensity={isModel ? 1.3 : 0.65}
          color={isModel ? '#ffffff' : '#2a4d7a'}
          position={[0, 10, 8]}
          rotation={[1.2, 0, 0]}
          scale={[14, 6, 1]}
        />
        {isSpace && (
          <Lightformer
            intensity={0.9}
            color="#ffe4c2"
            position={[-14, -4, 7]}
            rotation={[0.2, 0.4, 0]}
            scale={[5, 3, 1]}
          />
        )}
      </Environment>
    </>
  )
}
