import { create } from 'zustand'
import type { PartId } from '../data/parts'

export type ViewMode = 'space' | 'model' | 'wire'
export type CameraMode = 'orbit' | 'focus'

interface StationState {
  exploded: boolean
  selected: PartId | null
  hovered: PartId | null
  ignition: boolean
  autoRotate: boolean
  viewMode: ViewMode
  annotations: boolean
  resetNonce: number
  cameraMode: CameraMode
  selectPart: (id: PartId) => void
  dismissPart: () => void
  hoverPart: (id: PartId | null) => void
  toggleExploded: () => void
  setExploded: (value: boolean) => void
  toggleIgnition: () => void
  stopIgnition: () => void
  toggleAutoRotate: () => void
  setViewMode: (mode: ViewMode) => void
  toggleAnnotations: () => void
  resetView: () => void
  focusSelected: () => void
}

export const useStationStore = create<StationState>((set, get) => ({
  exploded: false,
  selected: null,
  hovered: null,
  ignition: false,
  autoRotate: false,
  viewMode: 'space',
  annotations: true,
  resetNonce: 0,
  cameraMode: 'orbit',

  selectPart: (id) => {
    set({
      selected: id,
      hovered: id,
      exploded: true,
      cameraMode: 'focus',
      autoRotate: false,
    })
  },

  dismissPart: () => set({ selected: null, cameraMode: 'orbit' }),

  hoverPart: (id) => set({ hovered: id }),

  toggleExploded: () =>
    set((state) => ({
      exploded: !state.exploded,
      ignition: state.exploded ? false : state.ignition,
    })),

  setExploded: (value) => set({ exploded: value }),

  toggleIgnition: () =>
    set((state) => ({
      ignition: !state.ignition,
      exploded: state.ignition ? state.exploded : true,
      autoRotate: false,
    })),

  stopIgnition: () => set({ ignition: false }),

  toggleAutoRotate: () =>
    set((state) => ({ autoRotate: !state.autoRotate })),

  setViewMode: (viewMode) => set({ viewMode }),

  toggleAnnotations: () =>
    set((state) => ({ annotations: !state.annotations })),

  resetView: () =>
    set((state) => ({
      selected: null,
      hovered: null,
      autoRotate: false,
      ignition: false,
      exploded: false,
      cameraMode: 'orbit',
      resetNonce: state.resetNonce + 1,
    })),

  focusSelected: () =>
    set((state) => ({
      cameraMode: 'focus',
      resetNonce: state.resetNonce + 1,
    })),
}))
