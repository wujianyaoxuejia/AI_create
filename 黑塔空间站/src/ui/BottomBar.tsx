import { useStationStore } from '../store/stationStore'
import {
  ExplodeIcon,
  IgniteIcon,
  MouseIcon,
  OrbitIcon,
  ResetIcon,
} from './Icons'

export function BottomBar() {
  const autoRotate = useStationStore((state) => state.autoRotate)
  const exploded = useStationStore((state) => state.exploded)
  const ignition = useStationStore((state) => state.ignition)
  const cameraMode = useStationStore((state) => state.cameraMode)
  const toggleAutoRotate = useStationStore((state) => state.toggleAutoRotate)
  const toggleExploded = useStationStore((state) => state.toggleExploded)
  const toggleIgnition = useStationStore((state) => state.toggleIgnition)
  const resetView = useStationStore((state) => state.resetView)

  return (
    <div className="bottom-dock">
      <div className="control-guide">
        <span className="guide-item">
          <MouseIcon />
          拖动旋转
        </span>
        <span className="guide-sep" />
        <span className="guide-item">滚轮缩放</span>
        <span className="guide-sep" />
        <span className="guide-item">右键平移</span>
        <span className="guide-sep" />
        <span className="guide-key">E</span>
        拆解
        <span className="guide-key">F</span>
        点火
        <span className="guide-key">R</span>
        复位
      </div>

      <div className="control-deck">
        <div className="deck-meta">
          <span className="deck-eyebrow">CAMERA / {cameraMode === 'focus' ? 'FOCUS LOCK' : 'FREE ORBIT'}</span>
          <span className="deck-coords">
            <i className={autoRotate ? 'is-live' : ''} />
            {autoRotate ? 'AUTO ORBIT ACTIVE' : 'MANUAL CONTROL'}
          </span>
        </div>

        <div className="deck-actions">
          <button
            type="button"
            className={`deck-button${autoRotate ? ' is-active' : ''}`}
            onClick={toggleAutoRotate}
            title="自动环绕空间站 (自动巡航)"
          >
            <OrbitIcon />
            <span>自动巡航</span>
            <small>AUTO ORBIT</small>
          </button>

          <button
            type="button"
            className={`deck-button${exploded ? ' is-active' : ''}`}
            onClick={toggleExploded}
            title="展开或重组空间站结构"
          >
            <ExplodeIcon />
            <span>{exploded ? '重组结构' : '拆解结构'}</span>
            <small>{exploded ? 'REASSEMBLE' : 'DECOMPOSE'}</small>
          </button>

          <button
            type="button"
            className={`deck-button ignition-button${ignition ? ' is-igniting' : ''}`}
            onClick={toggleIgnition}
            title="启动前端离子束模拟"
          >
            <IgniteIcon />
            <span>{ignition ? '终止点火' : '点火模拟'}</span>
            <small>{ignition ? 'CUT IGNITION' : 'IGNITION TEST'}</small>
            <span className="ignition-spark" />
          </button>

          <button
            type="button"
            className="deck-button deck-reset"
            onClick={resetView}
            title="复位相机与结构状态"
          >
            <ResetIcon />
            <span>重置视界</span>
            <small>RESET VIEW</small>
          </button>
        </div>

        <div className="deck-index" aria-hidden="true">
          <span>{exploded ? 'DECOMPOSED' : 'ASSEMBLED'}</span>
          <strong>{exploded ? 'D—02' : 'A—01'}</strong>
        </div>
      </div>
    </div>
  )
}
