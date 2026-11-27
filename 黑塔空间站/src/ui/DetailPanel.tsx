import type { CSSProperties } from 'react'
import { PART_MAP } from '../data/parts'
import { useStationStore } from '../store/stationStore'
import { CloseIcon, ExplodeIcon, FocusIcon } from './Icons'

export function DetailPanel() {
  const selected = useStationStore((state) => state.selected)
  const dismissPart = useStationStore((state) => state.dismissPart)
  const focusSelected = useStationStore((state) => state.focusSelected)
  const toggleExploded = useStationStore((state) => state.toggleExploded)
  const exploded = useStationStore((state) => state.exploded)

  if (!selected) return null
  const part = PART_MAP[selected]

  return (
    <aside
      className="detail-panel"
      key={part.id}
      style={{ '--part-accent': part.accent } as CSSProperties}
      aria-label={`${part.name}结构详情`}
    >
      <div className="detail-topline" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>

      <header className="detail-header">
        <div>
          <span className="panel-kicker">STRUCTURE FILE / {part.index}</span>
          <span className="detail-code">{part.code}</span>
        </div>
        <button
          type="button"
          className="icon-button detail-close"
          onClick={dismissPart}
          aria-label="关闭详情"
        >
          <CloseIcon />
        </button>
      </header>

      <div className="detail-scroll">
        <div className="detail-title-row">
          <span className="detail-number">{part.index}</span>
          <div className="detail-title">
            <h2>{part.name}</h2>
            <span>{part.en}</span>
          </div>
        </div>

        <div className="detail-status">
          <span className="status-dot" />
          {part.status}
          <span className="status-code">NOMINAL</span>
        </div>

        <p className="detail-description">{part.description}</p>

        <section className="detail-section">
          <div className="section-heading">
            <span>01</span>
            <h3>功能职责</h3>
            <em>FUNCTIONS</em>
          </div>
          <ul className="function-list">
            {part.functions.map((item, index) => (
              <li key={item}>
                <span>{String(index + 1).padStart(2, '0')}</span>
                {item}
              </li>
            ))}
          </ul>
        </section>

        <section className="detail-section">
          <div className="section-heading">
            <span>02</span>
            <h3>结构参数</h3>
            <em>SPECIFICATIONS</em>
          </div>
          <div className="spec-grid">
            {part.specs.map((spec) => (
              <div className="spec-cell" key={spec.label}>
                <span className="spec-label">{spec.label}</span>
                <span className="spec-value">
                  {spec.value}
                  {spec.unit && <small>{spec.unit}</small>}
                </span>
              </div>
            ))}
          </div>
        </section>

        <div className="detail-diagram" aria-hidden="true">
          <span className="diagram-line" />
          <span className="diagram-node" />
          <span className="diagram-caption">SECTION / {part.index} — ISOLATED FRAME</span>
          <svg viewBox="0 0 280 72" preserveAspectRatio="none">
            <path d="M4 45 L52 38 L83 18 L112 29 L132 31 L154 25 L194 34 L218 30 L246 38 L276 35" />
            <path d="M4 51 L52 44 L83 24 L112 35 L132 37 L154 31 L194 40 L218 36 L246 44 L276 41" opacity="0.3" />
            <circle cx="112" cy="30" r="3" />
            <circle cx="194" cy="34" r="3" />
          </svg>
        </div>
      </div>

      <footer className="detail-actions">
        <button type="button" className="detail-action" onClick={focusSelected}>
          <FocusIcon />
          <span>定位视角</span>
          <small>FOCUS</small>
        </button>
        <button
          type="button"
          className={`detail-action ${exploded ? 'is-active' : ''}`}
          onClick={toggleExploded}
        >
          <ExplodeIcon />
          <span>{exploded ? '重组结构' : '展开分解'}</span>
          <small>{exploded ? 'ASSEMBLE' : 'DECOMPOSE'}</small>
        </button>
      </footer>

      <div className="detail-footer-note">
        <span>CLICK EMPTY SPACE TO DISMISS</span>
        <span>{part.index} / 06</span>
      </div>
    </aside>
  )
}
