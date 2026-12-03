// Fingers on the picture become contacts of the controlled device's USB
// touchscreen. Every report lists each finger still touching (flags 1) and,
// once, each finger that has lifted (flags 0); after that its id is free.

import { COARSE_POINTER_QUERY } from './mobile-viewport.ts'

export type MouseMode = 'absolute' | 'relative' | 'touchscreen'
export type UsbTouchMode = 'touchscreen' | 'ipad' | 'ipad_pointer' | 'ipad_trackpad'
type UsbTouchStatus = { touch_mode?: UsbTouchMode; touch_modes?: UsbTouchMode[]; ipad_pointer?: boolean }

export function supportsIpadTrackpad(hid?: UsbTouchStatus | null) {
  return hid?.touch_modes?.includes('ipad_trackpad') === true
}

export function usbTouchMode(hid?: UsbTouchStatus | null): UsbTouchMode {
  const mode = hid?.touch_mode
  if (mode && (mode !== 'ipad_trackpad' || supportsIpadTrackpad(hid))) return mode
  return hid?.ipad_pointer ? 'ipad_pointer' : 'touchscreen'
}

/** Phones and tablets, where a finger is the primary pointer. */
export function primaryTouchDevice() {
  return typeof window !== 'undefined' && window.matchMedia?.(COARSE_POINTER_QUERY)?.matches === true
}

/** Touchscreen is offered on phones and tablets only. */
export function mouseModesFor(touchDevice: boolean): readonly MouseMode[] {
  return touchDevice ? ['absolute', 'relative', 'touchscreen'] : ['absolute', 'relative']
}

/** A stored Touchscreen choice works like Absolute for a mouse elsewhere. */
export function parseMouseMode(stored: string | null, touchDevice: boolean): MouseMode {
  if (stored === 'relative') return 'relative'
  if (stored === 'touchscreen' && touchDevice) return 'touchscreen'
  return 'absolute'
}

/**
 * What a pointer on the picture does in each mouse mode: fingers click where
 * they touch in Absolute, drive a full-screen touchpad in Relative and become
 * touchscreen contacts in Touchscreen. In iPad Touch an absolute mouse
 * supplies one contact with its primary button.
 */
export type PointerRole = 'mouse' | 'direct' | 'touchpad' | 'contacts' | 'ipad-mouse'

export function pointerRole(mode: MouseMode, pointerType: string, usbMode?: UsbTouchMode): PointerRole {
  if (usbMode === 'ipad_trackpad') return 'contacts'
  if (pointerType === 'mouse') return usbMode === 'ipad' && mode !== 'relative' ? 'ipad-mouse' : 'mouse'
  if (mode === 'touchscreen') return 'contacts'
  if (mode === 'relative' && pointerType === 'touch') return 'touchpad'
  return 'direct'
}

/** Where the Relative-mode Left/Right buttons sit, as percent of the stage. */
export const TOUCH_BUTTONS_POSITION_KEY = 'onekvm-touch-buttons-position'

export function parseTouchButtonsPosition(stored: string | null): { x: number; y: number } | null {
  if (!stored) return null
  try {
    const value = JSON.parse(stored) as unknown
    if (typeof value !== 'object' || value === null) return null
    const { x, y } = value as Record<string, unknown>
    if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return null
    return { x: Math.max(0, Math.min(100, x)), y: Math.max(0, Math.min(100, y)) }
  } catch {
    return null
  }
}

export const TOUCHSCREEN_MAX_CONTACTS = 10
/** A held contact is sent again at this interval; OneKVM lifts it after 1 s without one. */
export const TOUCHSCREEN_KEEPALIVE_MS = 200
export const TOUCH_REPORT_TYPE = 5
export const TOUCH_CONTACT_TOUCHING = 1
const TOUCH_REPORT_COMPLETED = 0x80
const TOUCH_CONTACT_BYTES = 6
const TOUCH_ABSOLUTE_MAX = 0x7fff
export type IpadTrackpadReport = 'update' | 'release' | 'cancel'

export interface TouchContact {
  /** Contact id, 0..9. */
  id: number
  /** 1 while touching, 0 when lifted. */
  flags: number
  /** Absolute position, 0..32767 across the picture. */
  x: number
  y: number
}

interface ContactState {
  x: number
  y: number
  touching: boolean
}

export class TouchscreenContacts {
  private readonly ids = new Map<number, number>()
  private readonly contacts = new Map<number, ContactState>()

  /** At least one finger is still touching. */
  get active() {
    return this.ids.size > 0
  }

  /** The next report would carry at least one contact. */
  get pending() {
    return this.contacts.size > 0
  }

  has(pointerId: number) {
    return this.ids.has(pointerId)
  }

  /** Takes the lowest free id; false when the pointer is known or all ids are used. */
  down(pointerId: number, x: number, y: number) {
    if (this.ids.has(pointerId)) return false
    const id = this.freeId()
    if (id < 0) return false
    this.ids.set(pointerId, id)
    this.contacts.set(id, { x, y, touching: true })
    return true
  }

  /** Records the latest position; true when it changed. */
  move(pointerId: number, x: number, y: number) {
    const contact = this.contactOf(pointerId)
    if (!contact || (contact.x === x && contact.y === y)) return false
    contact.x = x
    contact.y = y
    return true
  }

  up(pointerId: number) {
    const contact = this.contactOf(pointerId)
    if (!contact) return false
    contact.touching = false
    this.ids.delete(pointerId)
    return true
  }

  /** Lifts every finger; true when a report is due. */
  cancel() {
    for (const id of this.ids.values()) {
      const contact = this.contacts.get(id)
      if (contact) contact.touching = false
    }
    this.ids.clear()
    return this.pending
  }

  /** Contacts for the next report, ordered by id. Lifted ids become free. */
  report(): TouchContact[] {
    const ids = [...this.contacts.keys()].sort((a, b) => a - b)
    const contacts: TouchContact[] = []
    for (const id of ids) {
      const contact = this.contacts.get(id)!
      contacts.push({ id, flags: contact.touching ? TOUCH_CONTACT_TOUCHING : 0, x: contact.x, y: contact.y })
      if (!contact.touching) this.contacts.delete(id)
    }
    return contacts
  }

  private contactOf(pointerId: number) {
    const id = this.ids.get(pointerId)
    return id === undefined ? undefined : this.contacts.get(id)
  }

  private freeId() {
    for (let id = 0; id < TOUCHSCREEN_MAX_CONTACTS; id += 1) {
      if (!this.contacts.has(id)) return id
    }
    return -1
  }
}

const clampTouchAxis = (value: number) =>
  Number.isFinite(value) ? Math.max(0, Math.min(TOUCH_ABSOLUTE_MAX, Math.round(value))) : 0

/**
 * Binary report: [5, n, n × (id u8, flags u8, x u16 LE, y u16 LE)], 1 ≤ n ≤ 10.
 * iPad trackpad uses [5, 0] to cancel and the count's high bit for a normal lift.
 */
export function encodeTouchReport(contacts: readonly TouchContact[], trackpad?: IpadTrackpadReport): Uint8Array | null {
  if (trackpad === 'cancel') return Uint8Array.of(TOUCH_REPORT_TYPE, 0)
  const count = Math.min(contacts.length, TOUCHSCREEN_MAX_CONTACTS)
  if (count < 1) return null
  const report = new Uint8Array(2 + count * TOUCH_CONTACT_BYTES)
  const view = new DataView(report.buffer)
  report[0] = TOUCH_REPORT_TYPE
  report[1] = count
  if (trackpad === 'release') report[1] |= TOUCH_REPORT_COMPLETED
  for (let index = 0; index < count; index += 1) {
    const contact = contacts[index]
    const offset = 2 + index * TOUCH_CONTACT_BYTES
    report[offset] = contact.id & 0xff
    report[offset + 1] = contact.flags & 0xff
    view.setUint16(offset + 2, clampTouchAxis(contact.x), true)
    view.setUint16(offset + 4, clampTouchAxis(contact.y), true)
  }
  return report
}
