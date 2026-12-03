export interface FrameArea {
  frame_width: number
  frame_height: number
  x: number
  y: number
  width: number
  height: number
}

export function sameFrameArea(a: FrameArea | null | undefined, b: FrameArea | null | undefined): boolean {
  return a === b || Boolean(a && b && a.frame_width === b.frame_width && a.frame_height === b.frame_height &&
    a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height)
}

export function isCroppedFrame(area: FrameArea | null | undefined): area is FrameArea {
  return Boolean(area && (area.width < area.frame_width || area.height < area.frame_height))
}

/** Scale saved pixel edges to the current stream or screenshot. */
export function scaledFrameArea(area: FrameArea | null | undefined, w: number, h: number): FrameArea | null {
  if (!area || !w || !h || area.frame_width * h !== area.frame_height * w) return null
  const x = Math.round(area.x * w / area.frame_width)
  const y = Math.round(area.y * h / area.frame_height)
  const width = Math.round((area.x + area.width) * w / area.frame_width) - x
  const height = Math.round((area.y + area.height) * h / area.frame_height) - y
  if (x < 0 || y < 0 || width < 2 || height < 2 || x + width > w || y + height > h) return null
  return { frame_width: w, frame_height: h, x, y, width, height }
}

/** Find flat, dark outer strips. Confirmation on multiple live frames is
 * required before presenting a suggestion. Entirely dark scenes are unusable. */
export type CropAxis = 'horizontal' | 'vertical'

export function detectFrameArea(pixels: Uint8ClampedArray, w: number, h: number, axis: CropAxis): FrameArea | null {
  const brightness = (x: number, y: number) => {
    const i = (y * w + x) * 4
    return Math.max(pixels[i], pixels[i + 1], pixels[i + 2])
  }
  let bright = 0
  let sampled = 0
  for (let y = 0; y < h; y += 4) {
    for (let x = 0; x < w; x += 4) {
      if (brightness(x, y) >= 48) bright++
      sampled++
    }
  }
  if (bright < sampled * 0.15) return null
  const horizontal = axis === 'horizontal'
  const length = horizontal ? w : h
  const across = horizontal ? h : w
  function margin(reverse: boolean) {
    for (let i = 0; i < length; i++) {
      const at = reverse ? length - 1 - i : i
      let content = 0
      for (let j = 0; j < across; j += 4) {
        if ((horizontal ? brightness(at, j) : brightness(j, at)) > 26) content++
      }
      if (content >= Math.max(2, across * 0.01)) return i
    }
    return length
  }
  const near = margin(false), far = margin(true)
  if (length - near - far < length / 4 || (!near && !far)) return null
  return {frame_width: w, frame_height: h, x: horizontal ? near : 0, y: horizontal ? 0 : near,
    width: horizontal ? w - near - far : w, height: horizontal ? h : h - near - far}
}

export function centeredFrameArea(w: number, h: number, ratio: number): FrameArea {
  const width = Math.min(w, Math.round(h * ratio))
  const height = Math.min(h, Math.round(w / ratio))
  return {frame_width: w, frame_height: h, x: Math.floor((w - width) / 2), y: Math.floor((h - height) / 2), width, height}
}
