import { useEffect, useState } from 'react'
import { TELEMETRY } from '../data/parts'
import { useStationStore, type ViewMode } from '../store/stationStore'
import { MusicControl } from './MusicControl'
import {
  FullscreenIcon,
  GridIcon,
  SignalIcon,
  StarIcon,
  SunIcon,
  TagIcon,
} from './Icons'

const VIEW_MODES: Array<{
  id: ViewMode
  label: string
  short: string
  icon: typeof StarIcon
}> = [
  { id: 'space', label: '深空视界', short: 'DEEP SPACE', icon: StarIcon },
  { id: 'model', label: '白模视图', short: 'WHITE MODEL', icon: SunIcon },
  { id: 'wire', label: '线框分析', short: 'WIREFRAME', icon: GridIcon },
]

export function TopBar() {
  const viewMode = useStationStore((state) => state.viewMode)
  const setViewMode = useStationStore((state) => state.setViewMode)
  const annotations = useStationStore((state) => state.annotations)
  const toggleAnnotations = useStationStore((state) => state.toggleAnnotations)
  const resetView = useStationStore((state) => state.resetView)
  const [isFullscreen, setIsFullscreen] = useState(false)

  useEffect(() => {
    const onChange = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', onChange)
    return () => document.removeEventListener('fullscreenchange', onChange)
  }, [])

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen()
      } else {
        await document.documentElement.requestFullscreen()
      }
    } catch {
      // Fullscreen can be blocked by the browser; the HUD remains usable.
    }
  }

  return (
    <>
      <header className="top-bar">
        <button className="brand" type="button" onClick={resetView} aria-label="返回空间站总览">
          <span className="brand-sigil" aria-hidden="true">
            <span className="brand-sigil-ring" />
            <span className="brand-sigil-core" />
            <span className="brand-sigil-cross" />
          </span>
          <span className="brand-copy">
            <span className="brand-eyebrow">
              <span className="live-dot" />
              HERTA SPACE STATION <em>// HSS–01</em>
            </span>
            <span className="brand-name">黑塔空间站</span>
            <span className="brand-sub">交互式结构档案 · STRUCTURAL ARCHIVE</span>
          </span>
        </button>

        <div className="top-telemetry" aria-label="空间站遥测数据">
          <span className="telemetry-label">STATION TELEMETRY</span>
          {TELEMETRY.map((item) => (
            <span className="telemetry-item" key={item.label}>
              <span className="telemetry-value">{item.value}</span>
              <span className="telemetry-unit">{item.unit}</span>
              <span className="telemetry-caption">{item.label}</span>
            </span>
          ))}
          <span className="telemetry-status">
            <SignalIcon />
            STABLE
          </span>
        </div>

        <div className="top-actions">
          <div className="view-switch" role="group" aria-label="视图模式">
            {VIEW_MODES.map((mode) => {
              const Icon = mode.icon
              return (
                <button
                  key={mode.id}
                  type="button"
                  className={`view-switch-button${viewMode === mode.id ? ' is-active' : ''}`}
                  onClick={() => setViewMode(mode.id)}
                  aria-pressed={viewMode === mode.id}
                  aria-label={mode.label}
                  title={`${mode.label} · ${mode.short}`}
                >
                  <Icon />
                  <span>{mode.label}</span>
                </button>
              )
            })}
          </div>
          <button
            type="button"
            className={`icon-button${annotations ? ' is-active' : ''}`}
            onClick={toggleAnnotations}
            aria-pressed={annotations}
            aria-label={annotations ? '隐藏舱段标注' : '显示舱段标注'}
            title={annotations ? '隐藏舱段标注' : '显示舱段标注'}
          >
            <TagIcon />
          </button>
          <MusicControl />
          <button
            type="button"
            className="icon-button"
            onClick={toggleFullscreen}
            aria-label={isFullscreen ? '退出全屏' : '进入全屏'}
            title={isFullscreen ? '退出全屏' : '进入全屏'}
          >
            <FullscreenIcon />
          </button>
        </div>
      </header>

      <div className="top-rule" aria-hidden="true">
        <span className="top-rule-index">ARCHIVE / 01</span>
        <span className="top-rule-line" />
        <span className="top-rule-coord">X 02.410 · Y 08.336 · Z −11.209</span>
      </div>
    </>
  )
}
