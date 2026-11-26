import { isCroppedFrame, sameFrameArea, scaledFrameArea, type FrameArea } from './frame-area.ts'

export interface FrameCropNotice {
  area: FrameArea
  dismissed: boolean
}

export function savedFrameCropNotice(previous: FrameCropNotice | null, area: FrameArea | null, automatic: boolean) {
  if (!automatic || !isCroppedFrame(area)) return null
  return previous && sameFrameArea(previous.area, area) ? previous : { area, dismissed: false }
}

export function appliedFrameCropNotice(
  notice: FrameCropNotice | null,
  configured: FrameArea | null | undefined,
  displayed: FrameArea | null,
): displayed is FrameArea {
  return Boolean(notice && !notice.dismissed && sameFrameArea(notice.area, configured) && isCroppedFrame(displayed) &&
    sameFrameArea(scaledFrameArea(notice.area, displayed.frame_width, displayed.frame_height), displayed))
}

type CropEdge = 'top' | 'right' | 'bottom' | 'left'
export type CropEdges = CropEdge | 'leftRight' | 'topBottom'

export function displayedCropEdges(area: FrameArea, rotation: 0 | 90 | 180 | 270): CropEdges | null {
  const edges = ['top', 'right', 'bottom', 'left'] as const
  const cut = [area.y > 0, area.x + area.width < area.frame_width, area.y + area.height < area.frame_height, area.x > 0]
  const visible = edges.filter((_, index) => cut[(index - rotation / 90 + 4) % 4])
  if (visible.length === 1) return visible[0]
  if (visible.length === 2) return visible.includes('top') ? 'topBottom' : 'leftRight'
  return null
}
