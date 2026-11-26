import { TOUCHPAD_TAP_SLOP } from './touchpad-gestures.ts'
import { unrotateMouseDelta, type VideoRotation } from './video-fit.ts'

interface Point { x: number; y: number }
interface TouchPoint extends Point { clientX: number; clientY: number }

export type IpadTouchAction =
  | { kind: 'press' | 'move'; point: Point }
  | { kind: 'release' }
  | { kind: 'page'; key: 'PageUp' | 'PageDown' }

interface PrimaryTouch {
  id: number
  start: TouchPoint
  rest: TouchPoint
  phase: 'pending' | 'drag' | 'page' | 'cancelled'
  pageKey: 'PageUp' | 'PageDown' | null
}

const HOLD_SLOP = 4
const PAGE_SWIPE_DISTANCE = 36
const ABSOLUTE_MAX = 0x7fff

function startsNearHomeIndicator({ x, y }: Point) {
  return y >= ABSOLUTE_MAX * 0.95 && x >= ABSOLUTE_MAX * 0.35 && x <= ABSOLUTE_MAX * 0.65
}

export class IpadTouchGesture {
  private readonly fingers = new Set<number>()
  private primary: PrimaryTouch | null = null

  get holdCandidate() {
    return this.primary?.phase === 'pending' ? this.primary.rest : null
  }

  has(id: number) {
    return this.fingers.has(id)
  }

  down(id: number, point: TouchPoint | null, pen: boolean): IpadTouchAction[] {
    this.fingers.add(id)
    // All fingers must lift before a new primary can take over.
    if (this.fingers.size !== 1) {
      if (this.primary && this.primary.phase !== 'drag') this.primary.phase = 'cancelled'
      return []
    }
    if (!point) return []
    this.primary = { id, start: point, rest: point, phase: 'pending', pageKey: null }
    // Preserve the original immediate pointer drag at the iPad home indicator.
    return pen || startsNearHomeIndicator(point) ? this.hold() : []
  }

  hold(): IpadTouchAction[] {
    if (this.primary?.phase !== 'pending') return []
    this.primary.phase = 'drag'
    return [{ kind: 'press', point: this.primary.rest }]
  }

  move(id: number, point: TouchPoint, rotation: VideoRotation, inside = true): IpadTouchAction[] {
    const touch = this.primary
    if (touch?.id !== id || touch.phase === 'cancelled') return []
    if (touch.phase === 'drag') return [{ kind: 'move', point }]
    if (!inside) {
      touch.phase = 'cancelled'
      return []
    }
    const { x, y } = unrotateMouseDelta(point.clientX - touch.start.clientX, point.clientY - touch.start.clientY, rotation)
    const vertical = Math.abs(y) >= Math.abs(x) * 1.4
    if (touch.phase === 'pending') {
      const distance = Math.hypot(x, y)
      if (distance < TOUCHPAD_TAP_SLOP) {
        if (Math.hypot(point.clientX - touch.rest.clientX, point.clientY - touch.rest.clientY) >= HOLD_SLOP) touch.rest = point
        return []
      }
      if (!vertical) {
        touch.phase = 'drag'
        return [
          { kind: 'press', point: touch.start },
          { kind: 'move', point },
        ]
      }
      touch.phase = 'page'
    }
    touch.pageKey = vertical && Math.abs(y) >= PAGE_SWIPE_DISTANCE ? (y < 0 ? 'PageDown' : 'PageUp') : null
    return []
  }

  up(id: number, cancelled: boolean): IpadTouchAction[] {
    this.fingers.delete(id)
    const touch = this.primary
    if (touch?.id !== id) return []
    this.primary = null
    if (touch.phase === 'drag') return [{ kind: 'release' }]
    if (cancelled) return []
    if (touch.phase === 'pending') {
      return [{ kind: 'press', point: touch.start }, { kind: 'release' }]
    }
    return touch.phase === 'page' && touch.pageKey ? [{ kind: 'page', key: touch.pageKey }] : []
  }

  cancel() {
    this.primary = null
    this.fingers.clear()
  }
}
