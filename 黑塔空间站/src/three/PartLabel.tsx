import { useMemo, type RefObject } from 'react'
import { Html } from '@react-three/drei'
import { PART_MAP, type PartId } from '../data/parts'
import { useStationStore } from '../store/stationStore'

interface PartLabelProps {
  id: PartId
  position: [number, number, number]
  side?: 'left' | 'right' | 'top' | 'bottom'
}

export function PartLabel({ id, position, side = 'right' }: PartLabelProps) {
  const part = PART_MAP[id]
  const annotations = useStationStore((state) => state.annotations)
  const selected = useStationStore((state) => state.selected === id)
  const anySelected = useStationStore((state) => state.selected !== null)
  const hovered = useStationStore((state) => state.hovered === id)
  const portal = useMemo(
    () =>
      ({
        current: document.getElementById('label-layer'),
      }) as RefObject<HTMLElement>,
    [],
  )

  if (!annotations) return null
  if (anySelected) return null

  return (
    <Html
      portal={portal}
      position={position}
      zIndexRange={[24, 0]}
      className="annotation-html"
      style={{ pointerEvents: 'none' }}
    >
      <button
        type="button"
        className={`part-annotation ${side}${selected ? ' is-selected' : ''}${hovered ? ' is-hovered' : ''}`}
        onMouseEnter={() => useStationStore.getState().hoverPart(id)}
        onMouseLeave={() => {
          if (useStationStore.getState().hovered === id) {
            useStationStore.getState().hoverPart(null)
          }
        }}
        onClick={(event) => {
          event.stopPropagation()
          useStationStore.getState().selectPart(id)
        }}
      >
        <span className="annotation-dot" />
        <span className="annotation-line" />
        <span className="annotation-copy">
          <span className="annotation-index">{part.index} / {part.code}</span>
          <span className="annotation-name">{part.name}</span>
          <span className="annotation-en">{part.en}</span>
        </span>
      </button>
    </Html>
  )
}
