import assert from 'node:assert/strict'
import { test } from 'node:test'
import { appliedFrameCropNotice, displayedCropEdges, savedFrameCropNotice } from '../src/lib/frame-crop-notice.ts'
import { scaledFrameArea, type FrameArea } from '../src/lib/frame-area.ts'

const crop: FrameArea = { frame_width: 1920, frame_height: 1080, x: 192, y: 0, width: 1536, height: 1080 }
const displayed = scaledFrameArea(crop, 1280, 720)

test('shows the automatic notice only after save, status confirmation and display', () => {
  const notice = savedFrameCropNotice(null, crop, true)
  assert.ok(notice)
  assert.equal(appliedFrameCropNotice(null, crop, displayed), false)
  assert.equal(appliedFrameCropNotice(notice, null, displayed), false)
  assert.equal(appliedFrameCropNotice(notice, crop, null), false)
  assert.equal(appliedFrameCropNotice(notice, { ...crop, x: 100 }, displayed), false)
  assert.equal(appliedFrameCropNotice(notice, crop, { ...displayed!, x: 100 }), false)
  assert.equal(appliedFrameCropNotice(notice, { ...crop }, displayed), true)
})

test('does not reopen a dismissed crop or treat manual and full-frame saves as automatic', () => {
  const dismissed = { area: crop, dismissed: true }
  assert.equal(savedFrameCropNotice(dismissed, { ...crop }, true), dismissed)
  assert.equal(appliedFrameCropNotice(dismissed, crop, displayed), false)
  assert.equal(savedFrameCropNotice(dismissed, crop, false), null)
  assert.equal(savedFrameCropNotice(dismissed, null, false), null)
  assert.equal(savedFrameCropNotice(dismissed, { ...crop, x: 0, width: 1920 }, true), null)
  assert.equal(savedFrameCropNotice(dismissed, { ...crop, x: 170 }, true)?.dismissed, false)
})

test('describes only the cropped edges in the displayed orientation', () => {
  assert.equal(displayedCropEdges(crop, 0), 'leftRight')
  assert.equal(displayedCropEdges(crop, 90), 'topBottom')
  const left = { ...crop, width: 1728 }
  assert.equal(displayedCropEdges(left, 0), 'left')
  assert.equal(displayedCropEdges(left, 90), 'top')
  assert.equal(displayedCropEdges(left, 180), 'right')
  assert.equal(displayedCropEdges(left, 270), 'bottom')
})
