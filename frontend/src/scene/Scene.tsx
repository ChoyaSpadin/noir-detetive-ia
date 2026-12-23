import { memo, useLayoutEffect, useState } from 'react'
import { Canvas, useThree } from '@react-three/fiber'
import { PerformanceMonitor } from '@react-three/drei'
import {
  EffectComposer,
  Bloom,
  Vignette,
  Noise,
  ToneMapping,
  SMAA,
} from '@react-three/postprocessing'
import { ToneMappingMode } from 'postprocessing'
import { NoToneMapping } from 'three'
import type { Emotion, PrologueShot, PublicSuspect } from '../api'
import { Room } from './Room'
import { Rain } from './Rain'
import { Suspect, SuspectLights } from './Suspect'
import { CameraRig } from './CameraRig'
import { CutsceneCamera } from './CutsceneCamera'

export interface CutsceneState {
  shot: PrologueShot
  suspectId: string | null
  lineIndex: number
}

export interface SceneProps {
  suspects: PublicSuspect[]
  selectedId: string | null
  emotions: Record<string, Emotion>
  speakingId: string | null
  cutscene: CutsceneState | null
  onSelect: (id: string) => void
}

const PLACEHOLDER_SUSPECTS: PublicSuspect[] = [
  {
    id: 'preview-1',
    name: 'Suspeito I',
    role: 'Silhueta',
    description: '',
    look: { color: '#242b38', accent: '#8c3b35', hat: true, height: 1.04 },
  },
  {
    id: 'preview-2',
    name: 'Suspeito II',
    role: 'Silhueta',
    description: '',
    look: { color: '#2f242c', accent: '#c9974c', hat: false, height: 0.96 },
  },
  {
    id: 'preview-3',
    name: 'Suspeito III',
    role: 'Silhueta',
    description: '',
    look: { color: '#1f2d2b', accent: '#4e7a8c', hat: true, height: 1.0 },
  },
]

const RAIN_POS_ROOM: [number, number, number] = [0, 0, 0]

// Warm each lighting variant before the first draw after a set/quality change.
function WarmShaders({ sceneKey }: { sceneKey: string }) {
  const { gl, scene, camera } = useThree()
  useLayoutEffect(() => {
    gl.compile(scene, camera)
  }, [gl, scene, camera, sceneKey])
  return null
}

export const Scene = memo(function Scene({
  suspects,
  selectedId,
  emotions,
  speakingId,
  cutscene,
  onSelect,
}: SceneProps) {
  const [dpr, setDpr] = useState<[number, number]>(() => [1, typeof window !== 'undefined' && window.innerWidth < 768 ? 1.5 : 1.75])
  const [highQuality, setHighQuality] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true
    return window.innerWidth >= 768
  })

  const visibleSuspects =
    suspects.length > 0 ? suspects : PLACEHOLDER_SUSPECTS

  const isRoomActive = !cutscene || cutscene.shot === 'suspect'

  const effectiveSelectedId = cutscene
    ? cutscene.shot === 'suspect'
      ? cutscene.suspectId
      : null
    : selectedId

  return (
    <div className="scene-container">
      <Canvas
        frameloop={isRoomActive ? 'always' : 'never'}
        dpr={dpr}
        shadows
        camera={{ position: [0, 1.48, 2.8], fov: 46, near: 0.1, far: 25 }}
        gl={{ antialias: false, powerPreference: 'high-performance', toneMapping: NoToneMapping, toneMappingExposure: 1.15 }}
      >
        <color attach="background" args={['#07080c']} />
        <fog attach="fog" args={['#07080c', 3.8, 12.2]} />

        <WarmShaders sceneKey={`${cutscene?.shot ?? 'room'}-${highQuality}`} />
        <PerformanceMonitor flipflops={1}
          onDecline={() => {
            setDpr([1, 1])
            setHighQuality(false)
          }}
          onFallback={() => {
            setDpr([1, 1])
            setHighQuality(false)
          }}
        />

        {cutscene?.shot === 'suspect' ? (
          <CutsceneCamera
            suspectId={cutscene.suspectId}
            suspects={visibleSuspects}
          />
        ) : (
          <CameraRig suspects={visibleSuspects} selectedId={selectedId} />
        )}

        <Rain highQuality={highQuality} position={RAIN_POS_ROOM} />

        {/* Set 3: Sala de interrogatório (suspect + jogo principal) */}
        <group visible={isRoomActive}>
          <Room highQuality={highQuality} active={isRoomActive} />
          <SuspectLights suspects={visibleSuspects} selectedId={effectiveSelectedId} active={isRoomActive} />
          {visibleSuspects.map((suspect, index) => (
            <Suspect
              key={suspect.id}
              active={isRoomActive}
              suspect={suspect}
              index={index}
              emotion={emotions[suspect.id] ?? 'calmo'}
              isSpeaking={speakingId === suspect.id}
              isIntroducing={
                cutscene?.shot === 'suspect' &&
                cutscene.suspectId === suspect.id
              }
              onSelect={(id) => {
                if (!cutscene && suspects.length > 0) {
                  onSelect(id)
                }
              }}
            />
          ))}
        </group>

        <EffectComposer multisampling={0}>
            {highQuality && <Bloom
              luminanceThreshold={0.78}
              luminanceSmoothing={0.35}
              intensity={0.3}
              mipmapBlur
            />}
            <ToneMapping mode={ToneMappingMode.ACES_FILMIC} />
            <SMAA />
            <Vignette offset={0.24} darkness={0.42} />
            <Noise opacity={highQuality ? 0.018 : 0} premultiply />
        </EffectComposer>
      </Canvas>
    </div>
  )
})
