import assert from 'node:assert/strict'

import { IpadTouchGesture } from '../src/lib/ipad-touch.ts'
import {
  TOUCHSCREEN_MAX_CONTACTS,
  TouchscreenContacts,
  encodeTouchReport,
  mouseModesFor,
  parseMouseMode,
  parseTouchButtonsPosition,
  pointerRole,
  supportsIpadTrackpad,
  usbTouchMode,
} from '../src/lib/touchscreen.ts'

// The floating buttons' stored position: percent, clamped; anything else is unset.
assert.deepEqual(parseTouchButtonsPosition('{"x":25,"y":80}'), { x: 25, y: 80 })
assert.deepEqual(parseTouchButtonsPosition('{"x":-5,"y":140}'), { x: 0, y: 100 })
for (const stored of [null, '', 'oops', '[]', '{"x":1}', '{"x":"1","y":2}', '{"x":null,"y":2}']) {
  assert.equal(parseTouchButtonsPosition(stored), null, String(stored))
}

// Phones and tablets add Touchscreen; Relative stays everywhere.
assert.deepEqual(mouseModesFor(true), ['absolute', 'relative', 'touchscreen'])
assert.deepEqual(mouseModesFor(false), ['absolute', 'relative'])
assert.equal(parseMouseMode('relative', true), 'relative')
assert.equal(parseMouseMode('relative', false), 'relative')
assert.equal(parseMouseMode('touchscreen', true), 'touchscreen')
assert.equal(parseMouseMode('touchscreen', false), 'absolute')
assert.equal(parseMouseMode('absolute', true), 'absolute')
assert.equal(parseMouseMode(null, true), 'absolute')
assert.equal(parseMouseMode('other', false), 'absolute')
assert.equal(usbTouchMode(null), 'touchscreen')
assert.equal(usbTouchMode({ ipad_pointer: true }), 'ipad_pointer')
assert.equal(usbTouchMode({ touch_mode: 'ipad', ipad_pointer: true }), 'ipad')
assert.equal(supportsIpadTrackpad({ touch_modes: ['touchscreen', 'ipad', 'ipad_pointer'] }), false)
assert.equal(usbTouchMode({ touch_mode: 'ipad_trackpad' }), 'touchscreen')
assert.equal(usbTouchMode({ touch_mode: 'ipad_trackpad', touch_modes: ['touchscreen', 'ipad_trackpad'] }), 'ipad_trackpad')

// Each mode gives fingers their own behaviour; a mouse follows the mode.
assert.equal(pointerRole('absolute', 'touch'), 'direct')
assert.equal(pointerRole('relative', 'touch'), 'touchpad')
assert.equal(pointerRole('touchscreen', 'touch'), 'contacts')
assert.equal(pointerRole('touchscreen', 'pen'), 'contacts')
assert.equal(pointerRole('relative', 'pen'), 'direct')
assert.equal(pointerRole('absolute', 'mouse', 'ipad'), 'ipad-mouse')
assert.equal(pointerRole('touchscreen', 'mouse', 'ipad'), 'ipad-mouse')
assert.equal(pointerRole('relative', 'mouse', 'ipad'), 'mouse')
assert.equal(pointerRole('absolute', 'mouse', 'ipad_pointer'), 'mouse')
assert.equal(pointerRole('absolute', 'mouse', 'touchscreen'), 'mouse')
assert.equal(pointerRole('touchscreen', 'touch', 'ipad'), 'contacts')
assert.equal(pointerRole('touchscreen', 'pen', 'ipad'), 'contacts')
for (const mode of ['absolute', 'relative', 'touchscreen'] as const) {
  assert.equal(pointerRole(mode, 'mouse'), 'mouse')
  assert.equal(pointerRole(mode, 'mouse', 'ipad_trackpad'), 'contacts')
  assert.equal(pointerRole(mode, 'touch', 'ipad_trackpad'), 'contacts')
  assert.equal(pointerRole(mode, 'pen', 'ipad_trackpad'), 'contacts')
}

// One finger: touching while down, lifted once, then nothing to send.
let contacts = new TouchscreenContacts()
assert.equal(contacts.pending, false)
assert.deepEqual(contacts.report(), [])
assert.equal(contacts.down(41, 100, 200), true)
assert.equal(contacts.active, true)
assert.deepEqual(contacts.report(), [{ id: 0, flags: 1, x: 100, y: 200 }])
assert.equal(contacts.move(41, 100, 200), false)
assert.equal(contacts.move(41, 150, 250), true)
assert.deepEqual(contacts.report(), [{ id: 0, flags: 1, x: 150, y: 250 }])
assert.equal(contacts.up(41), true)
assert.equal(contacts.active, false)
assert.equal(contacts.pending, true)
assert.deepEqual(contacts.report(), [{ id: 0, flags: 0, x: 150, y: 250 }])
assert.equal(contacts.pending, false)
assert.deepEqual(contacts.report(), [])
assert.equal(contacts.up(41), false)
assert.equal(contacts.move(41, 1, 1), false)

// Unknown pointers and repeated downs are ignored.
contacts = new TouchscreenContacts()
assert.equal(contacts.move(7, 1, 1), false)
assert.equal(contacts.up(7), false)
assert.equal(contacts.down(7, 1, 1), true)
assert.equal(contacts.down(7, 2, 2), false)
assert.deepEqual(contacts.report(), [{ id: 0, flags: 1, x: 1, y: 1 }])

// Two fingers: every report lists all touching contacts; ids follow lowest free.
contacts = new TouchscreenContacts()
contacts.down(10, 1000, 1000)
contacts.down(11, 2000, 2000)
assert.deepEqual(contacts.report(), [
  { id: 0, flags: 1, x: 1000, y: 1000 },
  { id: 1, flags: 1, x: 2000, y: 2000 },
])
contacts.move(11, 2100, 2100)
assert.deepEqual(contacts.report(), [
  { id: 0, flags: 1, x: 1000, y: 1000 },
  { id: 1, flags: 1, x: 2100, y: 2100 },
])
contacts.up(10)
assert.deepEqual(contacts.report(), [
  { id: 0, flags: 0, x: 1000, y: 1000 },
  { id: 1, flags: 1, x: 2100, y: 2100 },
])
assert.deepEqual(contacts.report(), [{ id: 1, flags: 1, x: 2100, y: 2100 }])
// Id 0 is free again after its lift was reported.
contacts.down(12, 3000, 3000)
assert.deepEqual(contacts.report(), [
  { id: 0, flags: 1, x: 3000, y: 3000 },
  { id: 1, flags: 1, x: 2100, y: 2100 },
])

// A lifted id stays taken until its lift is reported.
contacts = new TouchscreenContacts()
contacts.down(1, 5, 5)
contacts.report()
contacts.up(1)
contacts.down(2, 6, 6)
assert.deepEqual(contacts.report(), [
  { id: 0, flags: 0, x: 5, y: 5 },
  { id: 1, flags: 1, x: 6, y: 6 },
])

// Ten fingers at most; an eleventh is ignored until an id frees up.
contacts = new TouchscreenContacts()
for (let finger = 0; finger < TOUCHSCREEN_MAX_CONTACTS; finger += 1) {
  assert.equal(contacts.down(100 + finger, finger, finger), true)
}
assert.equal(contacts.down(200, 9, 9), false)
assert.equal(contacts.has(200), false)
assert.equal(contacts.move(200, 1, 1), false)
let report = contacts.report()
assert.equal(report.length, TOUCHSCREEN_MAX_CONTACTS)
assert.deepEqual(report.map(contact => contact.id), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
contacts.up(103)
assert.equal(contacts.down(201, 50, 50), false)
report = contacts.report()
assert.deepEqual(report.find(contact => contact.id === 3), { id: 3, flags: 0, x: 3, y: 3 })
assert.equal(contacts.down(201, 50, 50), true)
assert.deepEqual(contacts.report().find(contact => contact.id === 3), { id: 3, flags: 1, x: 50, y: 50 })

// Cancel lifts every contact once.
contacts = new TouchscreenContacts()
assert.equal(contacts.cancel(), false)
contacts.down(1, 10, 10)
contacts.down(2, 20, 20)
contacts.report()
assert.equal(contacts.cancel(), true)
assert.equal(contacts.active, false)
assert.deepEqual(contacts.report(), [
  { id: 0, flags: 0, x: 10, y: 10 },
  { id: 1, flags: 0, x: 20, y: 20 },
])
assert.equal(contacts.cancel(), false)
assert.deepEqual(contacts.report(), [])
assert.equal(contacts.down(3, 30, 30), true)
assert.deepEqual(contacts.report(), [{ id: 0, flags: 1, x: 30, y: 30 }])

// Legacy reports use [5, n, n × (id, flags, x LE, y LE)].
assert.equal(encodeTouchReport([]), null)
assert.deepEqual(
  [...encodeTouchReport([{ id: 0, flags: 1, x: 0x1234, y: 0x7fff }])!],
  [5, 1, 0, 1, 0x34, 0x12, 0xff, 0x7f],
)
assert.deepEqual(
  [...encodeTouchReport([
    { id: 2, flags: 0, x: -5, y: 40000 },
    { id: 9, flags: 1, x: 16383.6, y: Number.NaN },
  ])!],
  [5, 2, 2, 0, 0, 0, 0xff, 0x7f, 9, 1, 0x00, 0x40, 0, 0],
)
const many = Array.from({ length: 12 }, (_, id) => ({ id, flags: 1, x: id, y: id }))
const capped = encodeTouchReport(many)!
assert.equal(capped[1], TOUCHSCREEN_MAX_CONTACTS)
assert.equal(capped.length, 2 + TOUCHSCREEN_MAX_CONTACTS * 6)

// Trackpad completion is distinct from a legacy lift and from cancellation.
const lifted = [{ id: 0, flags: 0, x: 7, y: 9 }]
assert.deepEqual(encodeTouchReport(lifted), Uint8Array.of(5, 1, 0, 0, 7, 0, 9, 0))
assert.deepEqual(encodeTouchReport(lifted, 'release'), Uint8Array.of(5, 0x81, 0, 0, 7, 0, 9, 0))
assert.deepEqual(encodeTouchReport([], 'cancel'), Uint8Array.of(5, 0))

// Paging mode waits for a lift before clicking or paging.
const ipad = new IpadTouchGesture()
const point = (clientX: number, clientY: number) => ({ clientX, clientY, x: clientX * 100, y: clientY * 100 })
const origin = point(80, 160)
assert.deepEqual(ipad.down(40, origin, false), [])
assert.deepEqual(ipad.up(40, true), [])
ipad.down(41, origin, false)
assert.deepEqual(ipad.up(41, false), [{ kind: 'press', point: origin }, { kind: 'release' }])

// Slow motion postpones drag; paging emits one correctly directed key at release.
ipad.down(42, origin, false)
assert.deepEqual(ipad.move(42, point(81, 155), 0), [])
assert.deepEqual(ipad.holdCandidate, point(81, 155))
assert.deepEqual(ipad.move(42, point(81, 149), 0), [])
assert.deepEqual(ipad.move(42, point(81, 143), 0), [])
assert.deepEqual(ipad.move(42, point(80, 110), 0), [])
assert.deepEqual(ipad.move(42, point(80, 64), 0), [])
assert.deepEqual(ipad.up(42, false), [{ kind: 'page', key: 'PageDown' }])
assert.deepEqual(ipad.up(42, false), [])

// A held drag releases on cancellation and never hands off to a second finger.
ipad.down(43, origin, false)
assert.deepEqual(ipad.hold(), [{ kind: 'press', point: origin }])
assert.deepEqual(ipad.down(44, point(80, 100), false), [])
assert.deepEqual(ipad.move(43, point(80, 100), 0), [{ kind: 'move', point: point(80, 100) }])
assert.deepEqual(ipad.up(43, true), [{ kind: 'release' }])
assert.deepEqual(ipad.move(44, origin, 0), [])
assert.deepEqual(ipad.up(44, false), [])

// Horizontal motion keeps direct drag, and a rotated screen uses the host axes.
ipad.down(45, origin, false)
const horizontal = point(125, 163)
assert.deepEqual(ipad.move(45, horizontal, 0), [{ kind: 'press', point: origin }, { kind: 'move', point: horizontal }])
assert.deepEqual(ipad.up(45, false), [{ kind: 'release' }])
ipad.down(46, origin, false)
assert.deepEqual(ipad.move(46, horizontal, 90), [])
assert.deepEqual(ipad.up(46, false), [{ kind: 'page', key: 'PageDown' }])

// The bottom bar preserves the original immediate drag, even with paging on.
const home = { clientX: 195, clientY: 556, x: 16384, y: 31395 }
const raised = { ...home, clientY: 530, y: 28482 }
assert.deepEqual(ipad.down(47, home, false), [{ kind: 'press', point: home }])
assert.deepEqual(ipad.move(47, raised, 0), [{ kind: 'move', point: raised }])
assert.deepEqual(ipad.move(47, { ...raised, clientY: 500, y: 25000 }, 0), [
  { kind: 'move', point: { ...raised, clientY: 500, y: 25000 } },
])
assert.deepEqual(ipad.up(47, false), [{ kind: 'release' }])
const corner = { ...home, x: 31000 }
assert.deepEqual(ipad.down(48, corner, false), [])
assert.deepEqual(ipad.move(48, { ...raised, x: corner.x }, 0), [])
assert.deepEqual(ipad.up(48, false), [])
assert.deepEqual(ipad.down(49, home, false), [{ kind: 'press', point: home }])
assert.deepEqual(ipad.up(49, false), [{ kind: 'release' }])
assert.deepEqual(ipad.down(50, home, false), [{ kind: 'press', point: home }])
assert.deepEqual(ipad.up(50, true), [{ kind: 'release' }])
ipad.down(51, origin, false)
assert.deepEqual(ipad.move(51, point(80, 205), 0), [])
assert.deepEqual(ipad.up(51, true), [])
ipad.down(52, origin, false)
assert.deepEqual(ipad.move(52, point(80, 205), 0), [])
assert.deepEqual(ipad.up(52, false), [{ kind: 'page', key: 'PageUp' }])
assert.deepEqual(ipad.down(53, origin, true), [{ kind: 'press', point: origin }])
assert.deepEqual(ipad.move(53, point(80, 205), 0), [{ kind: 'move', point: point(80, 205) }])
assert.deepEqual(ipad.up(53, false), [{ kind: 'release' }])

// A second finger invalidates a pending page even after it moves far enough.
const offset = point(80, 105)
ipad.down(54, origin, false)
ipad.move(54, offset, 0)
assert.deepEqual(ipad.down(55, point(30, 150), false), [])
assert.deepEqual(ipad.move(54, offset, 0), [])
assert.deepEqual(ipad.move(55, point(30, 105), 0), [])
assert.deepEqual(ipad.up(54, false), [])
assert.deepEqual(ipad.move(55, point(30, 65), 0), [])
assert.deepEqual(ipad.up(55, false), [])

// A short or stationary first touch followed by a pinch does not click.
ipad.down(56, origin, false)
ipad.down(57, point(30, 160), false)
assert.equal(ipad.holdCandidate, null)
assert.deepEqual(ipad.hold(), [])
assert.deepEqual(ipad.move(57, point(10, 160), 0), [])
assert.deepEqual(ipad.up(57, false), [])
assert.deepEqual(ipad.up(56, false), [])

// A drag already underway releases once. Additional fingers never take over.
ipad.down(58, origin, false)
assert.deepEqual(ipad.hold(), [{ kind: 'press', point: origin }])
ipad.down(59, point(30, 160), false)
ipad.down(60, point(110, 160), false)
assert.deepEqual(ipad.move(58, offset, 0), [{ kind: 'move', point: offset }])
assert.deepEqual(ipad.up(59, true), [])
assert.deepEqual(ipad.up(58, true), [{ kind: 'release' }])
assert.deepEqual(ipad.up(58, true), [])
assert.deepEqual(ipad.down(61, origin, false), [])
assert.deepEqual(ipad.move(60, offset, 0), [])
assert.deepEqual(ipad.move(61, offset, 0), [])
assert.deepEqual(ipad.up(60, false), [])
assert.deepEqual(ipad.up(61, false), [])
ipad.down(62, origin, false)
ipad.down(63, point(30, 160), false)
ipad.down(64, point(110, 160), false)
assert.deepEqual(ipad.move(62, offset, 0), [])
assert.deepEqual(ipad.up(63, false), [])
assert.deepEqual(ipad.up(62, false), [])
assert.deepEqual(ipad.up(64, false), [])
ipad.down(65, origin, false)
assert.deepEqual(ipad.move(65, offset, 0), [])
assert.deepEqual(ipad.up(65, false), [{ kind: 'page', key: 'PageDown' }])

// A second finger on the surrounding surface still prevents paging.
ipad.down(66, origin, false)
ipad.move(66, offset, 0)
ipad.down(67, null, false)
assert.deepEqual(ipad.up(66, false), [])
assert.deepEqual(ipad.up(67, false), [])

// An uncommitted gesture cannot page or click after leaving the picture.
ipad.down(68, origin, false)
ipad.move(68, offset, 0)
ipad.move(68, point(80, 20), 0, false)
assert.deepEqual(ipad.up(68, false), [])
ipad.down(69, origin, false)
ipad.move(69, point(80, 159), 90, false)
assert.deepEqual(ipad.up(69, false), [])

console.log('touchscreen tests passed')
