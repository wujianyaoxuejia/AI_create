import { useCallback, useEffect, useRef } from 'react'
import type { ThreeEvent } from '@react-three/fiber'
import type { PartId } from '../data/parts'
import { useStationStore } from '../store/stationStore'

export function usePartInteraction(id: PartId) {
  const selectPart = useStationStore((state) => state.selectPart)
  const hoverPart = useStationStore((state) => state.hoverPart)
  const leaveTimer = useRef<number | null>(null)

  const clearTimer = useCallback(() => {
    if (leaveTimer.current !== null) {
      window.clearTimeout(leaveTimer.current)
      leaveTimer.current = null
    }
  }, [])

  useEffect(() => {
    return () => {
      clearTimer()
      const canvas = document.querySelector('canvas')
      if (canvas) canvas.style.cursor = ''
    }
  }, [clearTimer])

  const onPointerOver = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation()
      clearTimer()
      hoverPart(id)
      const canvas = document.querySelector('canvas')
      if (canvas) canvas.style.cursor = 'pointer'
    },
    [clearTimer, hoverPart, id],
  )

  const onPointerOut = useCallback(
    (event: ThreeEvent<PointerEvent>) => {
      event.stopPropagation()
      clearTimer()
      leaveTimer.current = window.setTimeout(() => {
        if (useStationStore.getState().hovered === id) {
          hoverPart(null)
        }
        const canvas = document.querySelector('canvas')
        if (canvas) canvas.style.cursor = ''
      }, 32)
    },
    [clearTimer, hoverPart, id],
  )

  const onClick = useCallback(
    (event: ThreeEvent<MouseEvent>) => {
      event.stopPropagation()
      clearTimer()
      selectPart(id)
    },
    [clearTimer, selectPart, id],
  )

  return { onPointerOver, onPointerOut, onClick }
}
