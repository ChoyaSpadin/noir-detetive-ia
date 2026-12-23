import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'

// Small deterministic textures; created once per room, never per frame.
function surface(kind: 'wood' | 'plaster' | 'floor' | 'blinds') {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')!
  let seed = 47
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
  if (kind === 'blinds') {
    for (let y = 0; y < 256; y += 28) {
      const gradient = ctx.createLinearGradient(0, y, 0, y + 17)
      gradient.addColorStop(0, 'rgba(0,0,0,0)')
      gradient.addColorStop(0.25, 'rgba(0,0,0,0.9)')
      gradient.addColorStop(0.75, 'rgba(0,0,0,0.9)')
      gradient.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = gradient
      ctx.fillRect(0, y, 256, 17)
    }
  } else {
    ctx.fillStyle = kind === 'wood' ? '#785035' : kind === 'floor' ? '#414850' : '#626a73'
    ctx.fillRect(0, 0, 256, 256)
    for (let i = 0; i < 7000; i++) {
      const value = Math.floor(65 + random() * 130)
      ctx.fillStyle = `rgba(${value},${value},${value},${kind === 'wood' ? 0.08 : 0.16})`
      const x = random() * 256, y = random() * 256
      ctx.fillRect(x, y, kind === 'wood' ? 12 + random() * 70 : 1 + random() * 3, 1)
    }
    ctx.strokeStyle = kind === 'wood' ? '#34291f' : '#292e34'
    ctx.lineWidth = 1
    if (kind !== 'plaster') {
      for (let y = 0; y < 256; y += kind === 'wood' ? 64 : 128) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(256, y); ctx.stroke()
      }
      for (let i = 0; i < 40; i++) {
        const x = random() * 256, y = random() * 256
        ctx.strokeStyle = 'rgba(194,181,157,0.14)'
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 8 + random() * 30, y + random() * 2); ctx.stroke()
      }
    }
  }
  const texture = new CanvasTexture(canvas)
  texture.colorSpace = SRGBColorSpace
  if (kind !== 'blinds') {
    texture.wrapS = texture.wrapT = RepeatWrapping
    texture.repeat.set(kind === 'floor' ? 7 : kind === 'wood' ? 2 : 3, kind === 'floor' ? 7 : 2)
  }
  return texture
}

export function createRoomTextures() {
  return { wood: surface('wood'), plaster: surface('plaster'), floor: surface('floor'), blinds: surface('blinds') }
}
