import { useEffect, useMemo, type ReactNode } from 'react'
import * as THREE from 'three'
import type { ThreeElements } from '@react-three/fiber'

type MeshProps = ThreeElements['mesh']

function roundedRectShape(width: number, height: number, chamfer: number) {
  const shape = new THREE.Shape()
  const x = width / 2
  const y = height / 2
  const c = Math.min(chamfer, x * 0.8, y * 0.8)

  shape.moveTo(-x + c, -y)
  shape.lineTo(x - c, -y)
  shape.lineTo(x, -y + c)
  shape.lineTo(x, y - c)
  shape.lineTo(x - c, y)
  shape.lineTo(-x + c, y)
  shape.lineTo(-x, y - c)
  shape.lineTo(-x, -y + c)
  shape.closePath()
  return shape
}

export function createChamferGeometry(
  width: number,
  height: number,
  depth: number,
  chamfer = 0.08,
) {
  const shape = roundedRectShape(width, height, chamfer)
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(depth - chamfer * 0.8, 0.01),
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: chamfer,
    bevelThickness: chamfer,
    curveSegments: 1,
    steps: 1,
  })
  geometry.translate(0, 0, -depth / 2 + chamfer / 2)
  geometry.computeVertexNormals()
  return geometry
}

export function createHalfHullGeometry(
  width: number,
  height: number,
  depth: number,
  chamfer: number,
  side: 1 | -1,
) {
  const shape = new THREE.Shape()
  const x = width / 2
  const y = height / 2
  const c = Math.min(chamfer, x * 0.7, y * 0.5)

  if (side === 1) {
    shape.moveTo(-x, 0)
    shape.lineTo(-x, y - c)
    shape.lineTo(-x + c, y)
    shape.lineTo(x - c, y)
    shape.lineTo(x, y - c)
    shape.lineTo(x, 0)
  } else {
    shape.moveTo(-x, 0)
    shape.lineTo(-x, -y + c)
    shape.lineTo(-x + c, -y)
    shape.lineTo(x - c, -y)
    shape.lineTo(x, -y + c)
    shape.lineTo(x, 0)
  }
  shape.closePath()

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(depth - chamfer * 0.5, 0.01),
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: chamfer * 0.5,
    bevelThickness: chamfer * 0.5,
    curveSegments: 1,
    steps: 1,
  })
  geometry.translate(0, 0, -depth / 2)
  geometry.computeVertexNormals()
  return geometry
}

interface ChamferBoxProps extends Omit<MeshProps, 'geometry'> {
  size: [number, number, number]
  chamfer?: number
  children?: ReactNode
}

export function ChamferBox({
  size,
  chamfer = 0.06,
  children,
  ...props
}: ChamferBoxProps) {
  const geometry = useMemo(
    () => createChamferGeometry(size[0], size[1], size[2], chamfer),
    [size[0], size[1], size[2], chamfer],
  )

  useEffect(() => () => geometry.dispose(), [geometry])

  return (
    <mesh {...props} geometry={geometry}>
      {children}
    </mesh>
  )
}

interface AntennaProps {
  from: [number, number, number]
  to: [number, number, number]
  radius?: number
  material: THREE.Material
  tipMaterial?: THREE.Material
  segments?: number
}

export function Antenna({
  from,
  to,
  radius = 0.018,
  material,
  tipMaterial,
  segments = 5,
}: AntennaProps) {
  const data = useMemo(() => {
    const start = new THREE.Vector3(...from)
    const end = new THREE.Vector3(...to)
    const direction = end.clone().sub(start)
    const length = direction.length()
    const midpoint = start.clone().add(end).multiplyScalar(0.5)
    const quaternion = new THREE.Quaternion().setFromUnitVectors(
      new THREE.Vector3(0, 1, 0),
      direction.clone().normalize(),
    )
    return { start, end, length, midpoint, quaternion }
  }, [from, to])

  return (
    <group>
      <mesh
        position={data.midpoint}
        quaternion={data.quaternion}
        material={material}
      >
        <cylinderGeometry args={[radius * 0.55, radius, data.length, segments, 1]} />
      </mesh>
      {tipMaterial && (
        <mesh position={data.end} material={tipMaterial}>
          <sphereGeometry args={[radius * 2.6, 8, 8]} />
        </mesh>
      )}
      <mesh position={from} material={material}>
        <sphereGeometry args={[radius * 2.2, 8, 8]} />
      </mesh>
    </group>
  )
}
