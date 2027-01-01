import assert from 'node:assert/strict'
import { test } from 'node:test'
import { effectScope, nextTick, ref } from 'vue'
import { usePanelRequest } from '../src/composables/usePanelRequest.ts'

test('only the first read consumes the request started on entry', async (t) => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const open = ref(false)
  let calls = 0
  const read = scope.run(() => usePanelRequest(() => open.value, async () => ++calls))!
  assert.equal(calls, 0)
  open.value = true
  await nextTick()
  assert.equal(calls, 1)
  assert.equal(await read(), 1)
  assert.equal(await read(), 2)
})

test('leaving before mount discards the pending response', async (t) => {
  const scope = effectScope()
  t.after(() => scope.stop())
  const open = ref(true)
  let calls = 0
  const signals: AbortSignal[] = []
  const read = scope.run(() => usePanelRequest(() => open.value, async (signal) => {
    signals.push(signal!)
    return ++calls
  }))!
  assert.equal(calls, 1)
  open.value = false
  await nextTick()
  assert.equal(signals[0].aborted, true)
  open.value = true
  await nextTick()
  assert.equal(calls, 2)
  assert.equal(await read(), 2)
  assert.equal(signals[1].aborted, false)
  scope.stop()
  assert.equal(signals[1].aborted, true)
})

test('an early failure reaches the mounted panel and does not poison refresh', async (t) => {
  const scope = effectScope()
  t.after(() => scope.stop())
  let calls = 0
  const read = scope.run(() => usePanelRequest(() => true, async () => {
    if (++calls === 1) throw new Error('catalog unavailable')
    return ['ready']
  }))!
  await new Promise<void>(resolve => setImmediate(resolve))
  await assert.rejects(read(), /catalog unavailable/)
  assert.deepEqual(await read(), ['ready'])
})
