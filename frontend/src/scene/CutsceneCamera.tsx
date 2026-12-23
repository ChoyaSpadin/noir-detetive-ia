import { useEffect, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import * as THREE from 'three'
import type { PublicSuspect } from '../api'
import { getSuspectX } from './Suspect'

export interface CutsceneCameraProps {
  suspectId: string | null
  suspects: PublicSuspect[]
}

// Vetores pré-alocados no escopo de módulo (zero alocações dentro do useFrame)
const desiredPos = new THREE.Vector3()
const desiredLookAt = new THREE.Vector3()

export function CutsceneCamera({
  suspectId,
  suspects,
}: CutsceneCameraProps) {
  const { camera } = useThree()
  const startedRef = useRef(false)
  const currentLookAt = useRef(new THREE.Vector3(0, 1.5, -40))
  const reducedMotionRef = useRef<boolean>(false)

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    reducedMotionRef.current = mq.matches
    const handleChange = (e: MediaQueryListEvent) => {
      reducedMotionRef.current = e.matches
    }
    mq.addEventListener?.('change', handleChange)
    return () => {
      mq.removeEventListener?.('change', handleChange)
    }
  }, [])

  // Restaura rotação z da câmera ao desmontar a câmera da cutscene
  useEffect(() => {
    return () => {
      camera.rotation.z = 0
    }
  }, [camera])

  useFrame((state, delta) => {
    const dt = Math.min(delta, 0.05)
    const t = state.clock.elapsedTime
    const reduced = reducedMotionRef.current
    const { width, height } = state.size
    const isPortrait = width / Math.max(height, 1) < 1

    const cam = state.camera as THREE.PerspectiveCamera
    const targetFov = isPortrait ? 54 : 44
    if (Math.abs(cam.fov - targetFov) > 0.05) {
      cam.fov = THREE.MathUtils.damp(cam.fov, targetFov, 6, dt)
      cam.updateProjectionMatrix()
    }

    const isCut = !startedRef.current
    startedRef.current = true

    // Sala de interrogatório em [0, 0, 0]: enquadra o suspeito de suspectId
    const idx = suspectId
      ? suspects.findIndex((s) => s.id === suspectId)
      : 0
    const validIdx = idx >= 0 ? idx : 0
    const sx = getSuspectX(validIdx)
    const driftX = reduced ? 0 : Math.sin(t * 0.55) * 0.032
    const driftY = reduced ? 0 : Math.cos(t * 0.45) * 0.018

    if (isPortrait) {
      desiredPos.set(sx * 0.72 + driftX, 1.36 + driftY, 1.82)
      desiredLookAt.set(sx, 1.0, -0.85)
    } else {
      desiredPos.set(sx * 0.62 + driftX, 1.42 + driftY, 1.98)
      desiredLookAt.set(sx, 1.08, -0.85)
    }

    if (isCut) {
      // Corte seco de câmera entre sets distantes
      cam.position.copy(desiredPos)
      currentLookAt.current.copy(desiredLookAt)
    } else {
      const dampSpeed = 4.2
      cam.position.x = THREE.MathUtils.damp(
        cam.position.x,
        desiredPos.x,
        dampSpeed,
        dt,
      )
      cam.position.y = THREE.MathUtils.damp(
        cam.position.y,
        desiredPos.y,
        dampSpeed,
        dt,
      )
      cam.position.z = THREE.MathUtils.damp(
        cam.position.z,
        desiredPos.z,
        dampSpeed,
        dt,
      )

      currentLookAt.current.x = THREE.MathUtils.damp(
        currentLookAt.current.x,
        desiredLookAt.x,
        dampSpeed + 0.5,
        dt,
      )
      currentLookAt.current.y = THREE.MathUtils.damp(
        currentLookAt.current.y,
        desiredLookAt.y,
        dampSpeed + 0.5,
        dt,
      )
      currentLookAt.current.z = THREE.MathUtils.damp(
        currentLookAt.current.z,
        desiredLookAt.z,
        dampSpeed + 0.5,
        dt,
      )
    }

    cam.lookAt(currentLookAt.current)
    cam.rotation.z = 0
  })

  return null
}
