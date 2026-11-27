import { Suspense, useEffect, useState } from 'react'
import * as THREE from 'three'
import { Canvas } from '@react-three/fiber'
import { AdaptiveDpr } from '@react-three/drei'
import { useStationStore } from './store/stationStore'
import { SceneLights } from './three/SceneLights'
import { Backdrop } from './three/SpaceBackdrop'
import { Station } from './three/Station'
import { CameraRig } from './three/CameraRig'
import { Effects } from './three/Effects'
import { TopBar } from './ui/TopBar'
import { Sidebar } from './ui/Sidebar'
import { DetailPanel } from './ui/DetailPanel'
import { BottomBar } from './ui/BottomBar'
import { LoadingScreen } from './ui/LoadingScreen'

function SceneContent() {
  return (
    <>
      <Backdrop />
      <SceneLights />
      <Suspense fallback={null}>
        <Station />
      </Suspense>
      <CameraRig />
      <Effects />
    </>
  )
}

export default function App() {
  const viewMode = useStationStore((state) => state.viewMode)
  const ignition = useStationStore((state) => state.ignition)
  const stopIgnition = useStationStore((state) => state.stopIgnition)
  const [progress, setProgress] = useState(0)
  const [booted, setBooted] = useState(false)

  useEffect(() => {
    let frame = 0
    let finishTimer = 0
    const start = performance.now()
    const duration = 2000

    const tick = (now: number) => {
      const t = Math.min((now - start) / duration, 1)
      const eased = 1 - Math.pow(1 - t, 3)
      setProgress(Math.min(99, Math.round(eased * 100)))
      if (t < 1) {
        frame = requestAnimationFrame(tick)
      } else {
        setProgress(100)
        finishTimer = window.setTimeout(() => setBooted(true), 420)
      }
    }

    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(finishTimer)
    }
  }, [])

  useEffect(() => {
    if (!ignition) return
    const timer = window.setTimeout(() => stopIgnition(), 8200)
    return () => window.clearTimeout(timer)
  }, [ignition, stopIgnition])

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.isContentEditable ||
        event.repeat
      ) {
        return
      }
      const state = useStationStore.getState()
      if (event.code === 'KeyE') {
        state.toggleExploded()
      } else if (event.code === 'KeyF') {
        state.toggleIgnition()
      } else if (event.code === 'KeyR') {
        state.resetView()
      } else if (event.code === 'KeyA') {
        state.toggleAutoRotate()
      } else if (event.code === 'Escape') {
        state.dismissPart()
      }
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  return (
    <main
      className={`station-app${ignition ? ' is-igniting' : ''}`}
      data-mode={viewMode}
      data-ignition={ignition ? 'true' : 'false'}
    >
      <div className="stage">
        <Canvas
          className="station-canvas"
          dpr={[1, 2]}
          camera={{ position: [-35, 11, 8], fov: 36, near: 0.1, far: 600 }}
          gl={{
            antialias: true,
            powerPreference: 'high-performance',
            alpha: false,
          }}
          onCreated={({ gl }) => {
            gl.toneMapping = THREE.ACESFilmicToneMapping
            gl.toneMappingExposure = 0.98
            gl.outputColorSpace = THREE.SRGBColorSpace
          }}
          onPointerMissed={() => {
            if (useStationStore.getState().selected) {
              useStationStore.getState().dismissPart()
            }
          }}
        >
          <SceneContent />
          <AdaptiveDpr pixelated />
        </Canvas>
      </div>

      <div id="label-layer" className="label-layer" />

      <div className="screen-fx" aria-hidden="true">
        <span className="screen-vignette" />
        <span className="screen-scanlines" />
        <span className="screen-noise" />
        <span className="screen-flash" />
        <span className="hud-corner hud-corner-tl" />
        <span className="hud-corner hud-corner-tr" />
        <span className="hud-corner hud-corner-bl" />
        <span className="hud-corner hud-corner-br" />
        <span className="hud-side-mark hud-side-mark-left">HSS—01 / STRUCTURAL ECHO</span>
        <span className="hud-side-mark hud-side-mark-right">R–ARCHIVE / VISUAL FIELD</span>
      </div>

      <div className="hud">
        <TopBar />
        <Sidebar />
        <DetailPanel />
        <BottomBar />

        {ignition && (
          <div className="ignition-banner" role="status" aria-live="polite">
            <span className="ignition-banner-line" />
            <span className="ignition-banner-copy">
              <strong>IGNITION SEQUENCE ACTIVE</strong>
              <em>点火序列运行中 · 离子束输出 7.8 EW</em>
            </span>
            <span className="ignition-bars" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
              <i />
            </span>
            <button
              type="button"
              onClick={stopIgnition}
              aria-label="终止点火序列"
            >
              ABORT
            </button>
          </div>
        )}
      </div>

      <LoadingScreen progress={progress} done={booted} />
    </main>
  )
}
