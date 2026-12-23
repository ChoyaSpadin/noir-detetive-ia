import { Suspense, useMemo, useRef } from 'react'
import { useFrame, type ThreeEvent } from '@react-three/fiber'
import * as THREE from 'three'
import type { Emotion, PublicSuspect } from '../api'
import { Character, type ClipName } from './characters/Character'
import { outfitFor } from './characters/outfits'

interface SuspectProps {
  active?: boolean
  suspect: PublicSuspect
  index: number
  emotion: Emotion
  isSpeaking: boolean
  isIntroducing?: boolean
  onSelect: (id: string) => void
}

export function getSuspectX(index: number): number {
  return (index - 1) * 1.15
}

// Linguagem corporal por emoção, somada por cima da animação sentada.
const BODY: Record<Emotion, { speed: number; head: { x: number; y: number }; lean: number }> = {
  calmo: { speed: 1, head: { x: 0, y: 0 }, lean: 0 },
  nervoso: { speed: 1.7, head: { x: 0.08, y: 0.12 }, lean: -0.04 },
  irritado: { speed: 1.2, head: { x: -0.1, y: 0 }, lean: 0.2 },
  triste: { speed: 0.7, head: { x: 0.42, y: 0 }, lean: 0.1 },
  evasivo: { speed: 1, head: { x: 0.05, y: 0.55 }, lean: -0.06 },
}

export function Suspect({
  active = true,
  suspect,
  index,
  emotion,
  isSpeaking,
  isIntroducing = false,
  onSelect,
}: SuspectProps) {
  const outfit = useMemo(() => outfitFor(suspect.id, suspect.look, index, suspect.name), [suspect.id, suspect.look, index, suspect.name])
  const scale = 0.97 + ((suspect.look.height || 1) - 1) * 0.5

  // Na apresentação da intro o suspeito levanta a cabeça e encara a câmera.
  const body = BODY[emotion]
  const head = isIntroducing ? { x: -0.12, y: 0 } : body.head
  const clip: ClipName = isSpeaking || isIntroducing ? 'Sitting_Talking_Loop' : 'Sitting_Idle_Loop'

  const handleClick = (e: ThreeEvent<MouseEvent>) => {
    e.stopPropagation()
    onSelect(suspect.id)
  }

  return (
    <group position={[getSuspectX(index), 0, -0.85]}>
      <group
        scale={scale}
        position={[0, 0, 0.2]} // à frente do encosto: a animação sentada leva o quadril para trás
        onClick={handleClick}
        onPointerOver={() => {
          document.body.style.cursor = 'pointer'
        }}
        onPointerOut={() => {
          document.body.style.cursor = 'auto'
        }}
      >
        <Suspense fallback={null}>
          <Character active={active} outfit={outfit} clip={clip} speed={body.speed} headTilt={head} spineLean={isIntroducing ? 0 : body.lean} />
        </Suspense>
      </group>
    </group>
  )
}

// One shared pair follows the selected seat; the light count never changes on selection.
export function SuspectLights({ suspects, selectedId, active }: {
  suspects: PublicSuspect[]; selectedId: string | null; active: boolean
}) {
  const root = useRef<THREE.Group>(null)
  const key = useRef<THREE.PointLight>(null)
  const rim = useRef<THREE.PointLight>(null)
  const index = suspects.findIndex((suspect) => suspect.id === selectedId)
  useFrame((_, delta) => {
    if (!active || !root.current || !key.current || !rim.current) return
    const dt = Math.min(delta, 0.05)
    root.current.position.x = THREE.MathUtils.damp(root.current.position.x, index < 0 ? 0 : getSuspectX(index), 8, dt)
    key.current.intensity = THREE.MathUtils.damp(key.current.intensity, index < 0 ? 1.2 : 4.5, 6, dt)
    rim.current.intensity = THREE.MathUtils.damp(rim.current.intensity, index < 0 ? 0.8 : 3, 6, dt)
  })
  return <group ref={root} position={[0, 0, -0.85]}>
    <pointLight ref={key} position={[-0.35, 1.9, 0.85]} color="#ffcf94" intensity={1.2} distance={4} decay={1.8} />
    <pointLight ref={rim} position={[0.35, 1.85, -0.6]} color="#87b9ff" intensity={0.8} distance={3} decay={1.8} />
  </group>
}
