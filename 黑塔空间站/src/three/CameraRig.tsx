import { useCallback, useEffect, useRef } from 'react'
import * as THREE from 'three'
import { useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib'
import gsap from 'gsap'
import { PART_MAP } from '../data/parts'
import { useStationStore } from '../store/stationStore'

const HOME_TARGET = new THREE.Vector3(0, 0, 0.4)
const HOME_POSITION = new THREE.Vector3(-35, 11, 8)

export function CameraRig() {
  const controls = useRef<OrbitControlsImpl>(null)
  const { camera } = useThree()
  const selected = useStationStore((state) => state.selected)
  const exploded = useStationStore((state) => state.exploded)
  const autoRotate = useStationStore((state) => state.autoRotate)
  const ignition = useStationStore((state) => state.ignition)
  const resetNonce = useStationStore((state) => state.resetNonce)
  const tweens = useRef<gsap.core.Tween[]>([])

  const killTweens = useCallback(() => {
    tweens.current.forEach((tween) => tween.kill())
    tweens.current = []
  }, [])

  useEffect(() => {
    if (controls.current) {
      controls.current.autoRotate = autoRotate
    }
  }, [autoRotate])

  useEffect(() => {
    const orbit = controls.current
    if (!orbit) return

    killTweens()

    const aspect = camera instanceof THREE.PerspectiveCamera ? camera.aspect : 1.6
    const scale = aspect < 0.7 ? 2.35 : aspect < 0.95 ? 1.65 : aspect < 1.35 ? 1.3 : 1
    const part = selected ? PART_MAP[selected] : null
    const target = new THREE.Vector3()

    if (part) {
      target.set(...part.focus)
      if (exploded) {
        if (part.id === 'ring') target.z -= 4.5
        if (part.id === 'solar') target.x -= 3.55
        if (part.id === 'sensor') target.x += 3.65
      }
    } else if (ignition) {
      target.set(0, 0.2, 11.2)
    } else {
      target.copy(HOME_TARGET)
    }

    let cameraGoal: THREE.Vector3
    const direction = camera.position.clone().sub(orbit.target)
    if (direction.lengthSq() < 0.5) direction.copy(HOME_POSITION).sub(HOME_TARGET)
    direction.normalize()

    if (part) {
      cameraGoal = target.clone().add(direction.multiplyScalar(part.focusDistance * scale))
    } else if (ignition) {
      cameraGoal = target.clone().add(direction.multiplyScalar(25 * scale))
    } else {
      const overviewScale = exploded ? 1.2 : 1
      const overviewTarget = target.clone()
      if (exploded) overviewTarget.z -= 1.4
      cameraGoal = HOME_POSITION.clone()
        .sub(HOME_TARGET)
        .multiplyScalar(scale * overviewScale)
        .add(HOME_TARGET)
      target.copy(overviewTarget)
    }

    const targetProxy = {
      x: orbit.target.x,
      y: orbit.target.y,
      z: orbit.target.z,
    }

    const duration = part ? 1.55 : 1.8

    const targetTween = gsap.to(targetProxy, {
      x: target.x,
      y: target.y,
      z: target.z,
      duration,
      ease: 'power3.inOut',
      onUpdate: () => {
        orbit.target.set(targetProxy.x, targetProxy.y, targetProxy.z)
      },
    })

    const cameraTween = gsap.to(camera.position, {
      x: cameraGoal.x,
      y: cameraGoal.y,
      z: cameraGoal.z,
      duration,
      ease: 'power3.inOut',
      onUpdate: () => {
        orbit.update()
      },
    })

    tweens.current = [targetTween, cameraTween]

    return () => {
      targetTween.kill()
      cameraTween.kill()
    }
  }, [selected, exploded, ignition, resetNonce, camera, killTweens])

  return (
    <OrbitControls
      ref={controls}
      makeDefault
      target={[0, 0, 0.4]}
      enableDamping
      dampingFactor={0.06}
      rotateSpeed={0.55}
      zoomSpeed={0.75}
      panSpeed={0.55}
      minDistance={8}
      maxDistance={110}
      maxPolarAngle={Math.PI * 0.92}
      minPolarAngle={Math.PI * 0.08}
      autoRotateSpeed={0.45}
      onStart={killTweens}
    />
  )
}
