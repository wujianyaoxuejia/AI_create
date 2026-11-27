import { useState, type CSSProperties } from 'react'
import { PART_LIST } from '../data/parts'
import { useStationStore } from '../store/stationStore'
import { ArrowIcon, ChevronIcon, LayersIcon } from './Icons'

export function Sidebar() {
  const selected = useStationStore((state) => state.selected)
  const hovered = useStationStore((state) => state.hovered)
  const selectPart = useStationStore((state) => state.selectPart)
  const hoverPart = useStationStore((state) => state.hoverPart)
  const [open, setOpen] = useState(false)

  return (
    <>
      <aside className={`manifest${open ? ' is-open' : ''}`}>
        <div className="manifest-header">
          <div>
            <span className="panel-kicker">STRUCTURAL MANIFEST</span>
            <h2>舱段索引</h2>
          </div>
          <span className="manifest-count">
            <strong>{String(PART_LIST.length).padStart(2, '0')}</strong>
            <span>UNITS</span>
          </span>
        </div>

        <div className="manifest-rule">
          <span />
          <small>SELECT MODULE / 选择舱段</small>
        </div>

        <div className="manifest-list" role="list">
          {PART_LIST.map((part) => {
            const isActive = selected === part.id
            const isHovered = hovered === part.id
            return (
              <button
                type="button"
                key={part.id}
                className={`manifest-item${isActive ? ' is-active' : ''}${isHovered ? ' is-hovered' : ''}`}
                style={{ '--part-accent': part.accent } as CSSProperties}
                onClick={() => {
                  selectPart(part.id)
                  if (window.innerWidth < 980) setOpen(false)
                }}
                onMouseEnter={() => hoverPart(part.id)}
                onMouseLeave={() => {
                  if (useStationStore.getState().hovered === part.id) {
                    hoverPart(null)
                  }
                }}
                role="listitem"
              >
                <span className="manifest-index">{part.index}</span>
                <span className="manifest-copy">
                  <span className="manifest-name">
                    {part.name}
                    <em>{part.en}</em>
                  </span>
                  <span className="manifest-role">
                    <i />
                    {part.role}
                  </span>
                </span>
                <span className="manifest-arrow">
                  {isActive ? <ArrowIcon /> : <ChevronIcon />}
                </span>
                <span className="manifest-scan" aria-hidden="true" />
              </button>
            )
          })}
        </div>

        <div className="manifest-footer">
          <span className="manifest-footer-icon">
            <LayersIcon />
          </span>
          <p>
            点击舱段启动结构分解
            <span>SELECT TO DECOMPOSE</span>
          </p>
          <div className="manifest-signal" aria-hidden="true">
            {[12, 20, 9, 15, 6, 18, 10, 23, 14, 8].map((height, index) => (
              <span key={index} style={{ height }} />
            ))}
          </div>
        </div>
      </aside>

      <button
        type="button"
        className="manifest-toggle"
        aria-label="打开舱段索引"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <LayersIcon />
        <span>舱段索引</span>
      </button>
      {open && (
        <button
          type="button"
          className="manifest-scrim"
          aria-label="关闭舱段索引"
          onClick={() => setOpen(false)}
        />
      )}
    </>
  )
}
