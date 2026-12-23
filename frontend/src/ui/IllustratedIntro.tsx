import { useEffect } from 'react'
import type { PrologueLine, PrologueShot } from '../api'

function imagePath(libraryId: string | null, shot: PrologueShot): string {
  const generic = shot === 'officer' || (libraryId === 'hotel-aurora' && shot === 'arrival')
  return `/intro/${generic ? 'generic' : libraryId ?? 'generic'}/${shot}.webp`
}

export function IllustratedIntro({ libraryId, lines, index }: {
  libraryId: string | null; lines: PrologueLine[]; index: number
}) {
  const shot = lines[index]?.shot
  useEffect(() => {
    const next = lines.slice(index + 1).find((line) => line.shot !== 'suspect')
    if (!next) return
    const img = new Image()
    img.onerror = () => { img.onerror = null; img.src = imagePath(null, next.shot) }
    img.src = imagePath(libraryId, next.shot)
    return () => { img.onerror = null }
  }, [libraryId, lines, index])
  if (!shot || shot === 'suspect') return null
  return <div className="illustrated-intro" aria-hidden="true">
    <img key={`${libraryId}-${shot}`} src={imagePath(libraryId, shot)} alt="" onError={(event) => {
      const img = event.currentTarget
      img.onerror = null
      if (!img.src.endsWith(`/generic/${shot}.webp`)) img.src = imagePath(null, shot)
    }} />
    <div className="intro-rain" />
  </div>
}
