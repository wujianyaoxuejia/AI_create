import { useEffect, useMemo } from 'react'
import * as THREE from 'three'
import { useStationStore } from '../store/stationStore'

export interface MaterialSet {
  white: THREE.MeshStandardMaterial
  whiteSoft: THREE.MeshStandardMaterial
  whiteDark: THREE.MeshStandardMaterial
  dark: THREE.MeshStandardMaterial
  darkPanel: THREE.MeshStandardMaterial
  gunmetal: THREE.MeshStandardMaterial
  steel: THREE.MeshStandardMaterial
  gold: THREE.MeshStandardMaterial
  black: THREE.MeshStandardMaterial
  glowCyan: THREE.MeshStandardMaterial
  glowBlue: THREE.MeshStandardMaterial
  glowRed: THREE.MeshStandardMaterial
  glowAmber: THREE.MeshStandardMaterial
  glass: THREE.MeshStandardMaterial
}

function make(
  color: string,
  metalness: number,
  roughness: number,
  options: THREE.MeshStandardMaterialParameters = {},
) {
  return new THREE.MeshStandardMaterial({
    color,
    metalness,
    roughness,
    envMapIntensity: 1.05,
    ...options,
  })
}

function createMaterialSet(): MaterialSet {
  return {
    white: make('#dcd9d3', 0.5, 0.4),
    whiteSoft: make('#eeeae2', 0.35, 0.5),
    whiteDark: make('#9d9a94', 0.65, 0.4),
    dark: make('#18222d', 0.68, 0.42),
    darkPanel: make('#24313d', 0.6, 0.48),
    gunmetal: make('#4b5660', 0.78, 0.36),
    steel: make('#97a1a7', 0.88, 0.3),
    gold: make('#a88651', 0.9, 0.34),
    black: make('#05080c', 0.55, 0.5),
    glowCyan: make('#071c24', 0.15, 0.35, {
      emissive: '#56d8ff',
      emissiveIntensity: 2.5,
    }),
    glowBlue: make('#04121d', 0.15, 0.3, {
      emissive: '#2d8dff',
      emissiveIntensity: 2.8,
    }),
    glowRed: make('#200706', 0.25, 0.4, {
      emissive: '#ff3f2b',
      emissiveIntensity: 3.6,
    }),
    glowAmber: make('#241305', 0.25, 0.4, {
      emissive: '#ff9b4f',
      emissiveIntensity: 2.2,
    }),
    glass: make('#0b2631', 0.2, 0.08, {
      transparent: true,
      opacity: 0.52,
      emissive: '#0e5d78',
      emissiveIntensity: 0.4,
    }),
  }
}

const BASE_PBR: Record<keyof MaterialSet, [number, number]> = {
  white: [0.5, 0.4],
  whiteSoft: [0.35, 0.5],
  whiteDark: [0.65, 0.4],
  dark: [0.68, 0.42],
  darkPanel: [0.6, 0.48],
  gunmetal: [0.78, 0.36],
  steel: [0.88, 0.3],
  gold: [0.9, 0.34],
  black: [0.55, 0.5],
  glowCyan: [0.15, 0.35],
  glowBlue: [0.15, 0.3],
  glowRed: [0.25, 0.4],
  glowAmber: [0.25, 0.4],
  glass: [0.2, 0.08],
}

function configFor(mode: 'space' | 'model' | 'wire'): Record<keyof MaterialSet, {
  color?: string
  emissive?: string
  emissiveIntensity?: number
}> {
  if (mode === 'model') {
    return {
      white: { color: '#fbfcfd' },
      whiteSoft: { color: '#eef2f4' },
      whiteDark: { color: '#c7d0d5' },
      dark: { color: '#59656e' },
      darkPanel: { color: '#75808a' },
      gunmetal: { color: '#616d76' },
      steel: { color: '#cbd3d8' },
      gold: { color: '#c9b385' },
      black: { color: '#424c54' },
      glowCyan: { color: '#b8e0e7', emissive: '#298aa1', emissiveIntensity: 0.75 },
      glowBlue: { color: '#b9d3e6', emissive: '#226a99', emissiveIntensity: 0.6 },
      glowRed: { color: '#b9b4b4', emissive: '#8d3c35', emissiveIntensity: 0.7 },
      glowAmber: { color: '#c9c1b6', emissive: '#8d6a3f', emissiveIntensity: 0.55 },
      glass: { color: '#d7e2e7', emissive: '#2e7890', emissiveIntensity: 0.1 },
    }
  }

  if (mode === 'wire') {
    return {
      white: { color: '#67cbe6' },
      whiteSoft: { color: '#a2edff' },
      whiteDark: { color: '#4d9bb2' },
      dark: { color: '#35758c' },
      darkPanel: { color: '#4b9bb4' },
      gunmetal: { color: '#5bb2c9' },
      steel: { color: '#99eaff' },
      gold: { color: '#c3dcea' },
      black: { color: '#2b6479' },
      glowCyan: { color: '#0c3341', emissive: '#5fe5ff', emissiveIntensity: 1.2 },
      glowBlue: { color: '#0a2438', emissive: '#53a8ff', emissiveIntensity: 1.0 },
      glowRed: { color: '#27100e', emissive: '#ff5140', emissiveIntensity: 1.8 },
      glowAmber: { color: '#26190e', emissive: '#ffb36c', emissiveIntensity: 1.1 },
      glass: { color: '#3b8a9e', emissive: '#2a8baa', emissiveIntensity: 0.3 },
    }
  }

  return {
    white: { color: '#dcd9d3' },
    whiteSoft: { color: '#eeeae2' },
    whiteDark: { color: '#9d9a94' },
    dark: { color: '#18222d' },
    darkPanel: { color: '#24313d' },
    gunmetal: { color: '#4b5660' },
    steel: { color: '#97a1a7' },
    gold: { color: '#a88651' },
    black: { color: '#05080c' },
    glowCyan: { color: '#071c24', emissive: '#56d8ff', emissiveIntensity: 2.5 },
    glowBlue: { color: '#04121d', emissive: '#2d8dff', emissiveIntensity: 2.8 },
    glowRed: { color: '#200706', emissive: '#ff3f2b', emissiveIntensity: 3.6 },
    glowAmber: { color: '#241305', emissive: '#ff9b4f', emissiveIntensity: 2.2 },
    glass: { color: '#0b2631', emissive: '#0e5d78', emissiveIntensity: 0.4 },
  }
}

export function useStationMaterials(): MaterialSet {
  const viewMode = useStationStore((state) => state.viewMode)
  const materials = useMemo(createMaterialSet, [])

  useEffect(() => {
    const config = configFor(viewMode)
    const entries = Object.entries(materials) as Array<
      [keyof MaterialSet, THREE.MeshStandardMaterial]
    >

    for (const [key, material] of entries) {
      const next = config[key]
      if (next.color) material.color.set(next.color)
      if (next.emissive) material.emissive.set(next.emissive)
      if (typeof next.emissiveIntensity === 'number') {
        material.emissiveIntensity = next.emissiveIntensity
      }

      const [metalness, roughness] = BASE_PBR[key]
      material.wireframe = viewMode === 'wire'
      material.metalness = viewMode === 'wire' ? 0.08 : metalness
      material.roughness = viewMode === 'wire' ? 0.7 : roughness
      material.transparent = key === 'glass' || viewMode === 'wire'
      material.opacity = key === 'glass' ? 0.52 : 1
      material.depthWrite = key === 'glass' ? false : true
      material.needsUpdate = true
    }
  }, [materials, viewMode])

  useEffect(() => {
    return () => {
      Object.values(materials).forEach((material) => material.dispose())
    }
  }, [materials])

  return materials
}
