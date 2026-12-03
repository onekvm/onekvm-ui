import type { FrameArea } from '@/lib/frame-area'
import { onBeforeUnmount, watch, type Ref } from 'vue'

import { KeyboardCodes } from '@/input/keyboard'
import { sendRelativeMotion } from '@/lib/hid-mouse'
import { IpadTouchGesture, type IpadTouchAction } from '@/lib/ipad-touch'
import { onekvm } from '@/lib/onekvm'
import {
  TOUCHPAD_HOLD_MS,
  TouchpadGesture,
  touchpadHidDelta,
  type TouchpadAction,
} from '@/lib/touchpad-gestures'
import { TOUCHSCREEN_KEEPALIVE_MS, TouchscreenContacts, pointerRole, type MouseMode, type UsbTouchMode } from '@/lib/touchscreen'
import { mapAbsoluteMouse, unrotateMouseDelta, type VideoFit, type VideoRotation } from '@/lib/video-fit'

export type { MouseMode }

const buttonBits = [1, 4, 2, 8, 16]
const ipadPageKeySource = 'ipad-page-swipe'

export function useMouse(
  video: Readonly<Ref<HTMLVideoElement | HTMLImageElement | HTMLCanvasElement | null>>,
  mode: Ref<MouseMode>,
  scrollInterval: Ref<number>,
  reportRate: Ref<number>,
  videoFit: Ref<VideoFit> = { value: 'original' } as Ref<VideoFit>,
  surface?: Readonly<Ref<HTMLElement | null>>,
  enabled?: Readonly<Ref<boolean>>,
  rotation?: Readonly<Ref<VideoRotation>>,
  picture?: Readonly<Ref<HTMLElement | null>>,
  crop?: Readonly<Ref<FrameArea | null>>,
  touchMode?: Readonly<Ref<UsbTouchMode>>,
  ipadPageSwipe?: Readonly<Ref<boolean | undefined>>,
) {
  let buttons = 0
  // Buttons held down on the floating Left/Right buttons.
  let floatingHeld = 0
  let moveTimer = 0
  let lastMoveSent = 0
  let pendingX = 0
  let pendingY = 0
  let absoluteX = 0x4000
  let absoluteY = 0x4000
  let lastScroll = 0
  let activeTouchId: number | null = null
  let mousePointerId: number | null = null
  let lastClientX = 0
  let lastClientY = 0
  let removeListeners = () => undefined
  const gesture = new TouchpadGesture()
  let holdTimer = 0
  let pageKeyTimer = 0
  let touchX = absoluteX
  let touchY = absoluteY
  const contacts = new TouchscreenContacts()
  const ipadTouch = new IpadTouchGesture()
  let contactTimer = 0
  let keepaliveTimer = 0
  let lastContactSent = 0
  let trackpadContacts = false
  let controlReady = false

  const hidEnabled = () => enabled?.value !== false
  const ipadTrackpad = () => touchMode?.value === 'ipad_trackpad'
  // A mouse in Touchscreen mode moves the pointer as in Absolute mode.
  const absolute = () => mode.value !== 'relative'

  const sourceSize = (element: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement) => ({
    sourceWidth: crop?.value?.width ?? (element instanceof HTMLVideoElement
      ? element.videoWidth
      : element instanceof HTMLCanvasElement
        ? element.width
        : element.naturalWidth),
    sourceHeight: crop?.value?.height ?? (element instanceof HTMLVideoElement
      ? element.videoHeight
      : element instanceof HTMLCanvasElement
        ? element.height
        : element.naturalHeight),
  })

  const coordinates = (clientX: number, clientY: number) => {
    const element = video.value!
    const rect = (picture?.value ?? element).getBoundingClientRect()
    const { sourceWidth, sourceHeight } = sourceSize(element)
    return mapAbsoluteMouse(
      clientX,
      clientY,
      rect,
      sourceWidth,
      sourceHeight,
      videoFit.value,
      rotation?.value,
    )
  }

  const flushMove = () => {
    moveTimer = 0
    lastMoveSent = performance.now()
    if (absolute()) {
      onekvm.sendAbsoluteMouse(buttons, absoluteX, absoluteY)
    } else if (pendingX || pendingY) {
      // Keep fractions so slow touchpad slides still add up.
      const x = Math.round(pendingX)
      const y = Math.round(pendingY)
      pendingX -= x
      pendingY -= y
      sendRelativeMotion(buttons, x, y)
    }
  }

  const scheduleMove = () => {
    if (moveTimer) return
    const mouseReportIntervalMs = 1000 / Math.max(1, reportRate.value)
    const delay = Math.max(0, mouseReportIntervalMs - (performance.now() - lastMoveSent))
    moveTimer = window.setTimeout(flushMove, delay)
  }

  const eventTarget = () => surface?.value ?? video.value

  const buttonBit = (event: PointerEvent) => (
    event.pointerType === 'mouse' ? buttonBits[event.button] : 1
  )

  const stopContactTimers = () => {
    if (contactTimer) window.clearTimeout(contactTimer)
    contactTimer = 0
    if (keepaliveTimer) window.clearTimeout(keepaliveTimer)
    keepaliveTimer = 0
  }

  const flushContacts = (completed = false) => {
    stopContactTimers()
    const report = contacts.report()
    if (report.length) {
      lastContactSent = performance.now()
      const trackpadReport = trackpadContacts ? (completed ? 'release' : 'update') : undefined
      onekvm.sendTouch(report, trackpadReport)
    }
    // OneKVM lifts held contacts when the browser goes quiet for a second.
    if (contacts.active) keepaliveTimer = window.setTimeout(flushContacts, TOUCHSCREEN_KEEPALIVE_MS)
    else trackpadContacts = false
  }

  const scheduleContacts = () => {
    if (contactTimer) return
    const reportIntervalMs = 1000 / Math.max(1, reportRate.value)
    const delay = Math.max(0, reportIntervalMs - (performance.now() - lastContactSent))
    contactTimer = window.setTimeout(flushContacts, delay)
  }

  // Sends coalesced motion first so the host sees it before a finger change.
  const flushPendingContacts = () => {
    if (contactTimer) flushContacts()
  }

  const releaseContacts = () => {
    stopContactTimers()
    if (!contacts.cancel()) return
    if (trackpadContacts || ipadTrackpad()) {
      contacts.report()
      if (trackpadContacts && ipadTrackpad()) onekvm.sendTouch([], 'cancel')
      trackpadContacts = false
      return
    }
    flushContacts()
  }

  const cancelIpadTrackpad = () => {
    if (trackpadContacts) releaseContacts()
  }

  const releasePageKey = () => {
    if (!pageKeyTimer) return
    window.clearTimeout(pageKeyTimer)
    pageKeyTimer = 0
    onekvm.keyboardState.release(ipadPageKeySource)
  }

  const runIpadTouch = (id: number, actions: IpadTouchAction[]) => {
    for (const action of actions) {
      switch (action.kind) {
        case 'press':
          if (contacts.down(id, action.point.x, action.point.y)) flushContacts()
          break
        case 'move':
          if (contacts.move(id, action.point.x, action.point.y)) scheduleContacts()
          break
        case 'release':
          flushPendingContacts()
          if (contacts.up(id)) flushContacts()
          break
        case 'page': {
          const usage = KeyboardCodes.get(action.key)
          if (!usage || onekvm.keyboardState.active) break
          onekvm.keyboardState.set(ipadPageKeySource, [usage])
          pageKeyTimer = window.setTimeout(releasePageKey, 80)
          break
        }
      }
    }
  }

  const updateIpadHold = (id: number, previous: typeof ipadTouch.holdCandidate) => {
    if (previous === ipadTouch.holdCandidate) return
    clearHoldTimer()
    if (!ipadTouch.holdCandidate) return
    holdTimer = window.setTimeout(() => {
      holdTimer = 0
      runIpadTouch(id, ipadTouch.hold())
    }, TOUCHPAD_HOLD_MS)
  }

  const touchscreenDown = (event: PointerEvent) => {
    event.preventDefault()
    if (ipadTrackpad() && !controlReady) return
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if (contacts.has(event.pointerId) || ipadTouch.has(event.pointerId) || !video.value) return
    // A finger that lands outside the picture is not a contact.
    const point = coordinates(event.clientX, event.clientY)
    const pageSwipe = touchMode?.value === 'ipad_pointer' && ipadPageSwipe?.value === true
    if (!point.inside && !pageSwipe) return
    const target = eventTarget()
    if (point.inside) target?.focus({ preventScroll: true })
    try {
      target?.setPointerCapture(event.pointerId)
    } catch {
      // Capture is best-effort; touch still tracks on the surface.
    }
    if (pageSwipe) {
      const previous = ipadTouch.holdCandidate
      const { pointerId, clientX, clientY } = event
      const touchPoint = point.inside ? { ...point, clientX, clientY } : null
      runIpadTouch(pointerId, ipadTouch.down(pointerId, touchPoint, event.pointerType === 'pen'))
      updateIpadHold(pointerId, previous)
      return
    }
    flushPendingContacts()
    if (contacts.down(event.pointerId, point.x, point.y)) {
      trackpadContacts = ipadTrackpad()
      flushContacts()
    }
  }

  const touchscreenMove = (event: PointerEvent) => {
    if (ipadTouch.has(event.pointerId)) {
      event.preventDefault()
      if (!video.value) return
      const previous = ipadTouch.holdCandidate
      const { pointerId, clientX, clientY } = event
      const point = coordinates(clientX, clientY)
      runIpadTouch(pointerId, ipadTouch.move(pointerId, { ...point, clientX, clientY }, rotation?.value ?? 0, point.inside))
      updateIpadHold(pointerId, previous)
      return
    }
    if (!contacts.has(event.pointerId)) return
    event.preventDefault()
    if (!video.value) return
    // Outside the picture the contact stays on the nearest edge.
    const point = coordinates(event.clientX, event.clientY)
    if (contacts.move(event.pointerId, point.x, point.y)) scheduleContacts()
  }

  const touchscreenUp = (event: PointerEvent) => {
    if (ipadTouch.has(event.pointerId)) {
      event.preventDefault()
      const cancelled = event.type !== 'pointerup'
      if (!cancelled) touchscreenMove(event)
      const previous = ipadTouch.holdCandidate
      runIpadTouch(event.pointerId, ipadTouch.up(event.pointerId, cancelled))
      updateIpadHold(event.pointerId, previous)
      return
    }
    if (!contacts.has(event.pointerId)) return
    event.preventDefault()
    if (trackpadContacts && event.type !== 'pointerup') {
      releaseContacts()
      return
    }
    let moved = false
    if (event.type === 'pointerup' && video.value) {
      const point = coordinates(event.clientX, event.clientY)
      moved = contacts.move(event.pointerId, point.x, point.y)
    }
    // The last position goes out while still touching, then the lift.
    if (moved) flushContacts()
    else flushPendingContacts()
    contacts.up(event.pointerId)
    flushContacts(true)
  }

  const clearHoldTimer = () => {
    if (!holdTimer) return
    window.clearTimeout(holdTimer)
    holdTimer = 0
  }

  const armHoldTimer = () => {
    clearHoldTimer()
    if (!gesture.waitingForHold) return
    holdTimer = window.setTimeout(() => {
      holdTimer = 0
      runTouchpad(gesture.hold())
    }, TOUCHPAD_HOLD_MS)
  }

  // Sends any pending movement with the old buttons first, so a drag keeps
  // its last stretch before the button lifts.
  const setButtons = (next: number) => {
    if (moveTimer) {
      window.clearTimeout(moveTimer)
      flushMove()
    }
    buttons = next
    if (absolute()) onekvm.sendAbsoluteMouse(buttons, absoluteX, absoluteY)
    else onekvm.sendRelativeMouse(buttons)
  }

  const moveTouchpadCursor = (dx: number, dy: number) => {
    const element = video.value
    if (!element) return
    const { sourceWidth, sourceHeight } = sourceSize(element)
    const delta = touchpadHidDelta(
      dx,
      dy,
      (picture?.value ?? element).getBoundingClientRect(),
      sourceWidth,
      sourceHeight,
      videoFit.value,
      rotation?.value,
    )
    if (absolute()) {
      touchX = Math.max(1, Math.min(0x7fff, touchX + delta.x))
      touchY = Math.max(1, Math.min(0x7fff, touchY + delta.y))
      absoluteX = Math.round(touchX)
      absoluteY = Math.round(touchY)
    } else if (sourceWidth > 0 && sourceHeight > 0) {
      pendingX += delta.x * sourceWidth / 0x7ffe
      pendingY += delta.y * sourceHeight / 0x7ffe
    }
    scheduleMove()
  }

  function runTouchpad(actions: TouchpadAction[]) {
    for (const action of actions) {
      switch (action.kind) {
        case 'move':
          moveTouchpadCursor(action.dx, action.dy)
          break
        case 'click': {
          const bit = action.button === 'left' ? 1 : 2
          // A floating button already holds it: a tap must not let it go.
          if (floatingHeld & bit) break
          setButtons(buttons | bit)
          setButtons(buttons & ~bit)
          break
        }
        case 'press':
          setButtons(buttons | 1)
          break
        case 'release':
          setButtons(buttons & ~(1 & ~floatingHeld))
          break
        case 'wheel':
          onekvm.sendRelativeMouse(mode.value === 'relative' ? buttons : 0, 0, 0, action.delta)
          break
        case 'held':
          navigator.vibrate?.(12)
          break
      }
    }
  }

  const touchpadDown = (event: PointerEvent) => {
    event.preventDefault()
    const target = eventTarget()
    target?.focus({ preventScroll: true })
    try {
      target?.setPointerCapture(event.pointerId)
    } catch {
      // Capture is best-effort; touch still tracks on the surface.
    }
    if (!gesture.active) {
      touchX = absoluteX
      touchY = absoluteY
    }
    runTouchpad(gesture.down(event.pointerId, event.clientX, event.clientY))
    armHoldTimer()
  }

  const touchpadMove = (event: PointerEvent) => {
    event.preventDefault()
    const actions = gesture.move(event.pointerId, event.clientX, event.clientY)
    if (!gesture.waitingForHold) clearHoldTimer()
    runTouchpad(actions)
  }

  const touchpadUp = (event: PointerEvent) => {
    event.preventDefault()
    const actions = event.type === 'pointercancel' ? gesture.cancel() : gesture.up(event.pointerId)
    if (!gesture.waitingForHold) clearHoldTimer()
    runTouchpad(actions)
  }

  const mouseMove = (event: PointerEvent, pressed = event.buttons) => {
    if (event.pointerType !== 'mouse' && event.pointerId !== activeTouchId) return
    if (event.pointerType !== 'mouse') event.preventDefault()
    // Additional buttons pressed or released during a drag produce pointermove.
    if (event.pointerId === mousePointerId) {
      const next = (pressed & 31) | floatingHeld
      if (next !== buttons) setButtons(next)
    }
    if (absolute()) {
      if (!video.value) return
      const point = coordinates(event.clientX, event.clientY)
      if (!point.inside) return
      if (point.x === absoluteX && point.y === absoluteY) return
      absoluteX = point.x
      absoluteY = point.y
    } else {
      let dx = 0
      let dy = 0
      if (document.pointerLockElement === eventTarget()) {
        dx = event.movementX
        dy = event.movementY
      } else {
        if (event.pointerType === 'mouse' && event.buttons === 0) return
        dx = event.clientX - lastClientX
        dy = event.clientY - lastClientY
        lastClientX = event.clientX
        lastClientY = event.clientY
      }
      if (!dx && !dy) return
      const movement = unrotateMouseDelta(dx, dy, rotation?.value ?? 0)
      pendingX += movement.x
      pendingY += movement.y
    }
    scheduleMove()
  }

  const mouseDown = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') {
      if (activeTouchId !== null) return
      activeTouchId = event.pointerId
    }
    const bit = buttonBit(event)
    if (!bit) return
    event.preventDefault()
    const target = eventTarget()
    target?.focus({ preventScroll: true })
    lastClientX = event.clientX
    lastClientY = event.clientY
    try {
      target?.setPointerCapture(event.pointerId)
    } catch {
      // Capture is best-effort; touch still tracks on the surface.
    }
    if (mode.value === 'relative' && event.pointerType === 'mouse' && document.pointerLockElement !== target) {
      void target?.requestPointerLock()
      return
    }
    if (absolute()) {
      if (!video.value) return
      const point = coordinates(event.clientX, event.clientY)
      if (!point.inside) return
      absoluteX = point.x
      absoluteY = point.y
    }
    if (event.pointerType === 'mouse') mousePointerId = event.pointerId
    setButtons(buttons | bit)
  }

  const mouseUp = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse' && event.pointerId !== activeTouchId) return
    if (event.pointerType === 'mouse') {
      if (event.pointerId !== mousePointerId) return
      mousePointerId = null
    } else {
      activeTouchId = null
    }
    event.preventDefault()
    if (absolute()) {
      const point = video.value && event.type === 'pointerup' ? coordinates(event.clientX, event.clientY) : null
      if (point?.inside) {
        absoluteX = point.x
        absoluteY = point.y
      }
    }
    setButtons(floatingHeld)
  }

  // An absolute mouse acts as one fingertip in iPad Touch. Chorded
  // button changes arrive as pointermove, including the primary release.
  const ipadMouse = (event: PointerEvent) => {
    if (!controlReady) return
    const moving = event.type === 'pointermove'
    const ending = !moving && event.type !== 'pointerdown'
    if (!ending && event.button === 0 && (event.buttons & 1)) touchscreenDown(event)
    else if (ending || !(event.buttons & 1)) touchscreenUp(event)
    else touchscreenMove(event)

    // Keep secondary buttons on the ordinary mouse endpoint. Hover alone
    // must never produce absolute mouse reports on the iPad.
    const secondary = event.buttons & 30
    if (event.pointerId === mousePointerId) {
      if (ending || !secondary) mouseUp(event)
      else mouseMove(event, secondary)
    } else if (!ending && event.button > 0 && (buttonBit(event) & secondary)) {
      mouseDown(event)
    }
  }

  const handlePointer = (event: PointerEvent) => {
    if (!hidEnabled()) return
    const role = pointerRole(mode.value, event.pointerType, touchMode?.value)
    if (role === 'ipad-mouse') return ipadMouse(event)
    if (event.type === 'pointerdown') {
      if (role === 'contacts') return touchscreenDown(event)
      if (role === 'touchpad') return touchpadDown(event)
      return mouseDown(event)
    }
    if (event.type === 'pointermove') {
      if (role === 'contacts') {
        if (event.pointerType === 'mouse' && !(event.buttons & 1) && contacts.has(event.pointerId)) return releaseContacts()
        return touchscreenMove(event)
      }
      if (role === 'touchpad') return touchpadMove(event)
      return mouseMove(event)
    }
    if (role === 'contacts') return touchscreenUp(event)
    if (role === 'touchpad') {
      if (gesture.has(event.pointerId)) touchpadUp(event)
      return
    }
    mouseUp(event)
  }

  const wheel = (event: WheelEvent) => {
    if (!hidEnabled()) return
    event.preventDefault()
    if (ipadTrackpad()) return
    const now = performance.now()
    if (now - lastScroll < scrollInterval.value) return
    lastScroll = now
    onekvm.sendRelativeMouse(mode.value === 'relative' ? buttons : 0, 0, 0, -Math.sign(event.deltaY))
  }

  const releaseButtons = () => {
    if (moveTimer) window.clearTimeout(moveTimer)
    moveTimer = 0
    pendingX = pendingY = 0
    activeTouchId = null
    mousePointerId = null
    floatingHeld = 0
    clearHoldTimer()
    gesture.cancel()
    ipadTouch.cancel()
    releasePageKey()
    releaseContacts()
    if (buttons === 0) return
    buttons = 0
    onekvm.sendRelativeMouse(0)
    onekvm.sendAbsoluteMouse(0, absoluteX, absoluteY)
  }

  const lostCapture = (event: PointerEvent) => {
    if (ipadTouch.has(event.pointerId) || (trackpadContacts && contacts.has(event.pointerId))) {
      touchscreenUp(event)
    } else if (contacts.has(event.pointerId)) {
      contacts.up(event.pointerId)
      flushContacts()
    }
    if (gesture.has(event.pointerId)) {
      clearHoldTimer()
      runTouchpad(gesture.cancel())
    } else if (activeTouchId === event.pointerId || mousePointerId === event.pointerId) {
      releaseButtons()
    }
  }

  const surfaceBlur = () => {
    if (touchMode?.value === 'ipad') releaseButtons()
    else cancelIpadTrackpad()
  }

  const blockBrowserAction = (event: Event) => event.preventDefault()

  const bind = () => {
    removeListeners()
    removeListeners = () => undefined
    const target = eventTarget()
    if (!target || !hidEnabled()) return
    target.addEventListener('pointerdown', handlePointer)
    target.addEventListener('pointermove', handlePointer)
    target.addEventListener('blur', surfaceBlur)
    window.addEventListener('pointerup', handlePointer, true)
    target.addEventListener('lostpointercapture', lostCapture)
    window.addEventListener('pointercancel', handlePointer, true)
    window.addEventListener('blur', releaseButtons)
    window.addEventListener('pagehide', releaseButtons)
    window.addEventListener('orientationchange', releaseButtons)
    document.addEventListener('visibilitychange', releaseButtons)
    target.addEventListener('wheel', wheel, { passive: false })
    target.addEventListener('click', blockBrowserAction)
    target.addEventListener('auxclick', blockBrowserAction)
    target.addEventListener('dblclick', blockBrowserAction)
    target.addEventListener('contextmenu', blockBrowserAction)
    removeListeners = () => {
      target.removeEventListener('pointerdown', handlePointer)
      target.removeEventListener('pointermove', handlePointer)
      target.removeEventListener('blur', surfaceBlur)
      window.removeEventListener('pointerup', handlePointer, true)
      target.removeEventListener('lostpointercapture', lostCapture)
      window.removeEventListener('pointercancel', handlePointer, true)
      window.removeEventListener('blur', releaseButtons)
      window.removeEventListener('pagehide', releaseButtons)
      window.removeEventListener('orientationchange', releaseButtons)
      document.removeEventListener('visibilitychange', releaseButtons)
      target.removeEventListener('wheel', wheel)
      target.removeEventListener('click', blockBrowserAction)
      target.removeEventListener('auxclick', blockBrowserAction)
      target.removeEventListener('dblclick', blockBrowserAction)
      target.removeEventListener('contextmenu', blockBrowserAction)
    }
  }

  const unsubscribeTransport = onekvm.subscribe((state) => {
    controlReady = state.controlReady && state.connection === 'connected'
    if (!controlReady) surfaceBlur()
  })

  watch([mode, () => rotation?.value, () => crop?.value, () => touchMode?.value, () => ipadPageSwipe?.value], () => {
    releaseButtons()
    if (document.pointerLockElement) void document.exitPointerLock()
  })

  watch([video, () => surface?.value, () => hidEnabled()], () => {
    releaseButtons()
    if (document.pointerLockElement && document.pointerLockElement === eventTarget()) void document.exitPointerLock()
    bind()
  }, { immediate: true, flush: 'post' })
  onBeforeUnmount(() => {
    removeListeners()
    unsubscribeTransport()
    if (moveTimer) window.clearTimeout(moveTimer)
    releaseButtons()
  })

  /** A floating Left/Right button went down or up (Relative mode). */
  const floatingButton = (bit: number, down: boolean) => {
    if (!hidEnabled()) return
    floatingHeld = down ? floatingHeld | bit : floatingHeld & ~bit
    setButtons(down ? buttons | bit : buttons & ~bit)
  }

  /** A finger slid on a held floating button: move like the touchpad. */
  const floatingMove = (dx: number, dy: number) => {
    if (!hidEnabled() || (!dx && !dy)) return
    moveTouchpadCursor(dx, dy)
  }

  return { floatingButton, floatingMove, cancelIpadTrackpad }
}
