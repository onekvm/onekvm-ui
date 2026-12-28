import assert from 'node:assert/strict'
import { BrowserBitrate } from '../src/lib/browser-bitrate.ts'

function harness() {
  const commands: number[] = []
  const modes: number[] = []
  const controller = new BrowserBitrate({ readyState: 'open', bufferedAmount: 0,
    send(message: ArrayBuffer) { commands.push(new DataView(message).getUint32(4)); modes.push(new DataView(message).getUint32(0)) },
  } as unknown as RTCDataChannel)
  let time = 0, bytes = 0, packets = 0, lost = 0, frames = 0, decode = 0, delay = 0
  function status(maximum: number, cap: number) {
    const message = new ArrayBuffer(12)
    const view = new DataView(message)
    view.setUint32(0, 0x4f4b4253); view.setUint32(4, maximum); view.setUint32(8, cap)
    controller.status(message)
  }
  function sample(kbps = 2800, loss = 0, rtt: number | null = 2, options: {
    gap?: number; hidden?: boolean; decodeMs?: number; frames?: number; route?: string
    nackCount?: number; packets?: number
  } = {}) {
    time += options.gap ?? 1000
    bytes += kbps * (options.gap ?? 1000) / 8; packets += options.packets ?? 300; lost += loss; frames += options.frames ?? 60
    decode += (options.decodeMs ?? 1) * (options.frames ?? 60) / 1000; delay += 0.002 * 60
    controller.sample([{ id: 'video', type: 'inbound-rtp', kind: 'video', timestamp: time,
      bytesReceived: bytes, packetsReceived: packets, packetsLost: lost, framesDecoded: frames, nackCount: options.nackCount,
      totalDecodeTime: decode, jitterBufferDelay: delay, jitterBufferEmittedCount: frames,
    } as unknown as RTCStats], rtt, options.route ?? 'lan', !options.hidden)
    return commands.at(-1)!
  }
  status(10000, 3000)
  return { controller, commands, modes, status, sample }
}
const loss = harness()
loss.sample()
assert.equal(loss.sample(1800, 40), 3000, 'one heavy-loss second keeps the recovery ceiling')
assert.ok(loss.sample(1800, 40) < 1800, 'repeated severe loss should reduce below delivered throughput')
assert.equal(loss.controller.cap, 3000, 'unacknowledged request is not displayed')
assert.equal(loss.modes.at(-1), 0x4f4b4250, 'congestion requests a wire budget')
const reduced = loss.commands.at(-1)!
loss.status(10000, reduced)
assert.equal(loss.sample(1450), reduced, 'reassert unchanged cap after a lost command')
assert.equal(loss.modes.at(-1), 0x4f4b4250, 'reassert constrained-path mode')
for (let i = 0; i < 8; i++) loss.sample(1450)
assert.ok(loss.commands.slice(3).some(cap => cap > reduced), 'clean busy traffic should recover')

const staticDesktop = harness()
for (let i = 0; i < 25; i++) staticDesktop.sample(150)
assert.ok(staticDesktop.commands.every(cap => cap === 0 || cap === 3000), 'application-limited traffic must hold its cap')

const queue = harness()
queue.sample()
queue.sample(2800, 0, 120)
queue.sample(2800, 0, 140)
assert.equal(queue.sample(2800, 0, 140), 3000, 'a brief RTT spike keeps the recovery ceiling')
assert.ok(queue.sample(2800, 0, 140) < 3000, 'sustained RTT growth should reduce cap')

const blip = harness()
blip.status(10000, 8000)
for (let i = 0; i < 10; i++) blip.sample(450)
blip.sample(450, 0, 120)
assert.ok(blip.sample(450, 0, 140) >= 6000, 'an RTT spike on an application-limited stream must not cut to its idle rate')

// Wi-Fi drops a few packets and spikes RTT; a static desktop using a tenth of
// its cap is not what fills the path, and its cap must keep motion headroom.
const wifi = harness()
wifi.status(10000, 10000)
for (let i = 0; i < 9; i++) wifi.sample(1100, 0, 3, { gap: 1000 })
for (let i = 0; i < 40; i++) {
  const cap = wifi.sample(1100, i % 3 === 0 ? 9 : 2, i % 4 === 0 ? 60 : 3)
  if (cap && cap !== wifi.controller.cap) wifi.status(10000, cap)
}
assert.ok(wifi.commands.every(cap => cap === 0 || cap >= 3000), 'link loss must not ratchet an application-limited cap to its idle rate')

// Measured on Wi-Fi: RTT +60 ms for three samples every six, with the encoder
// using most of its cap. Each spike must not cut the cap further.
const spikes = harness()
spikes.status(10000, 10000)
for (let i = 0; i < 60; i++) {
  const cap = spikes.controller.cap!
  const sent = spikes.sample(Math.min(4000, cap * 0.8), i % 6 < 3 ? 2 : 0, i % 6 < 3 ? 65 : 5, { gap: i < 16 ? 500 : 1000 })
  if (sent && sent !== cap) spikes.status(10000, sent)
}
assert.ok(spikes.commands.every(cap => cap === 0 || cap >= 3000), 'delay spikes must not ratchet the cap below the recovery ceiling')

// A path slower than even the idle stream keeps losing heavily: cut below it.
const slowPath = harness()
slowPath.status(10000, 10000)
for (let i = 0; i < 9; i++) slowPath.sample(1100)
const burst = slowPath.sample(700, 120)
assert.equal(burst, 3000, 'one heavy-loss burst keeps the recovery ceiling')
slowPath.status(10000, burst)
slowPath.sample(700, 120)
assert.ok(slowPath.sample(700, 120) < 700, 'sustained heavy loss cuts below delivery')

const decoder = harness()
for (let i = 0; i < 15; i++) decoder.sample(2800, 0, 2, { decodeMs: 40 })
assert.ok(decoder.commands.every(cap => cap === 0 || cap === 3000), 'decoder load alone must not change bitrate')

const paused = harness()
paused.sample()
assert.equal(paused.sample(2800, 100, 100, { gap: 15000 }), 0, 'discard background-sized interval')
assert.equal(paused.sample(2800, 100, 100, { hidden: true }), 0)
assert.equal(paused.sample(2800, 100, 100), 0, 'resume starts fresh')
assert.equal(paused.sample(2800, 100, 100, { route: 'new-route' }), 0, 'new route starts fresh')
paused.status(0, 0)
assert.equal(paused.controller.cap, null)
assert.equal(paused.sample(), 0, 'manual setting disables requests')
paused.status(200, 0)
assert.equal(paused.sample(), 200, 'small backend maximum is respected')
paused.controller.status(new ArrayBuffer(5))
assert.equal(paused.controller.cap, null)

const keyframeWait = harness()
keyframeWait.sample()
for (let i = 0; i < 8; i++) keyframeWait.sample(2800, 0, 2, { frames: 0 })
assert.ok(keyframeWait.commands.some(cap => cap > 3000), 'healthy utilized path must recover while awaiting decodable frames')
const busyStall = harness()
busyStall.sample()
busyStall.sample(2800, 0, 2, { decodeMs: 40 })
for (let i = 0; i < 8; i++) busyStall.sample(2800, 0, 2, { frames: 0 })
assert.ok(busyStall.commands.every(cap => cap === 0 || cap === 3000), 'remember decoder pressure through stalled samples')

const budgetStall = harness()
budgetStall.sample()
budgetStall.sample(1800, 40)
budgetStall.status(10000, 300)
for (let i = 0; i < 8; i++) budgetStall.sample(50, 0, 2, { frames: 0 })
assert.ok(budgetStall.commands.some(cap => cap >= 700 && cap <= 3000), 'healthy low-budget GOP stall should restore bounded startup headroom')
const decoderBudget = harness()
decoderBudget.sample()
decoderBudget.sample(1800, 40, 2, { decodeMs: 40 })
decoderBudget.status(10000, 300)
for (let i = 0; i < 8; i++) decoderBudget.sample(50, 0, 2, { frames: 0 })
assert.ok(decoderBudget.commands.slice(2).every(cap => cap === 0 || cap === 300), 'CPU-bound decoder must not trigger budget recovery')

const startup = harness()
startup.controller.start()
assert.equal(startup.commands.at(-1), 0xfffffffe, 'start requests the server-clamped automatic maximum, not release')
startup.status(20000, 20000)
assert.equal(startup.controller.sampleIntervalMs, 500)
startup.sample(19000, 0, 2, { gap: 500 })
const firstBackoff = startup.sample(2000, 20, 120, { gap: 500 })
assert.ok(firstBackoff <= 1700, 'the first congested startup interval backs off below delivery rate')
assert.equal(startup.controller.cap, 20000, 'only acknowledgements update the displayed cap')
startup.status(20000, 20000) // Server encoder throttle has not accepted it yet.
assert.equal(startup.sample(2000, 20, 120, { gap: 500 }), firstBackoff, 'retry a throttled reduction until acknowledged')
startup.status(20000, firstBackoff)
assert.equal(startup.controller.sampleIntervalMs, 1000, 'the first confirmed reduction ends the fast probe')
assert.equal(startup.sample(1000, 20, 120, { gap: 500 }), firstBackoff, 'residual startup loss uses normal congestion hysteresis')
for (let i = 0; i < 16; i++) startup.sample(1000, 0, 2, { gap: 500 })
assert.equal(startup.controller.sampleIntervalMs, 1000, 'fast sampling ends after the bounded startup window')

const quietStartup = harness()
quietStartup.status(10000, 10000)
for (let i = 0; i < 20; i++) quietStartup.sample(80, 0, 2, { gap: 500 })
assert.ok(quietStartup.commands.every(cap => cap === 0 || cap === 10000), 'static desktops keep the high ceiling without fake congestion')
quietStartup.status(0, 0)
assert.equal(quietStartup.controller.sampleIntervalMs, 1000, 'manual mode does not retain startup polling')
assert.equal(quietStartup.sample(), 0)

const probeQueue = harness()
probeQueue.status(10000, 10000)
probeQueue.sample(9000, 0, 2, { gap: 500 })
assert.ok(probeQueue.sample(9000, 0, 100, { gap: 500 }) <= 5000, 'startup reacts to growing queues before packet loss')

function playing() {
  const player = harness()
  player.status(10000, 10000)
  for (let i = 0; i < 10; i++) player.sample(3400, 0, 50, { nackCount: 100 })
  return player
}

// A queue can fill between ICE replies. The NACK counter is cumulative.
const overload = playing()
const first = overload.sample(2100, 60, 50, { nackCount: 163, frames: 3, packets: 210 })
assert.equal(first, 1400, 'leave headroom at the first high loss and feedback burst')
assert.equal(overload.modes.at(-1), 0x4f4b4250)
assert.equal(overload.controller.cap, 10000)
assert.equal(overload.sample(2000, 60, 180, { nackCount: 230 }), first, 'retry the outstanding cut')
overload.status(10000, first)
assert.equal(overload.sample(1600, 0, 51), first)
assert.equal(overload.sample(1600, 0, 51), first)
const rise = overload.sample(1600, 0, 51)
assert.ok(rise > first && rise <= 3000, 'sustained delivery with low RTT can unwind pacing')
assert.equal(overload.sample(1600, 0, 51), rise, 'retry an unacknowledged increase while healthy')
assert.ok(overload.sample(900, 70, 180) < first, 'renewed congestion must preempt an unacknowledged increase')

assert.equal(playing().sample(2100, 60, 50, { nackCount: 104 }), 3000, 'a large old NACK total is not new feedback')
assert.equal(playing().sample(2100, 60, 50, { nackCount: 0 }), 3000, 'a counter reset is not a burst')
assert.equal(playing().sample(2100, 60, 50, { packets: 20, nackCount: 125 }), 3000, 'ignore tiny delivery samples')
assert.equal(playing().sample(2100, 0, 50, { nackCount: 180 }), 10000, 'NACKs alone do not signal overload')
assert.equal(playing().sample(2000, 0, 180, { nackCount: 160 }), 1333, 'queue and retries count even after losses are repaired')

for (const condition of ['idle', 'missing', 'decoder', 'rtt'] as const) {
  const player = playing()
  const cut = player.sample(2100, 60, 50, { nackCount: 163 })
  player.status(10000, cut)
  for (let i = 0; i < 3; i++) {
    assert.equal(player.sample(condition === 'idle' ? 300 : 1600, 0, condition === 'rtt' ? 80 : 51, {
      packets: condition === 'missing' ? 0 : 150, decodeMs: condition === 'decoder' ? 40 : 2,
    }), cut, 'no accelerated increase under ' + condition)
  }
}

// A bitrate-limited encoder can keep producing 60 small P pictures per
// second, all repeating the previous image. Wait for sustained evidence.
for (const condition of ['tiny', 'large', 'many packets', 'few packets', 'delay', 'loss', 'busy decoder'] as const) {
  const player = playing()
  const cut = player.sample(2100, 60, 50, { nackCount: 163 })
  player.status(10000, cut)
  const repeat = () => player.sample(condition === 'large' ? 160 : 80,
    condition === 'loss' ? 1 : 0, condition === 'delay' ? 79 : 51, {
      frames: 60, packets: condition === 'many packets' ? 100 : condition === 'few packets' ? 20 : 60,
      decodeMs: condition === 'busy decoder' ? 40 : 1,
    })
  assert.equal(repeat(), cut)
  assert.equal(repeat(), cut)
  assert.equal(repeat(), condition === 'tiny' ? cut + 400 : cut, condition)
}

// A recovered packet may cancel a loss before the next report, but the
// NACK counter still increases. Don't turn a small probe into a larger cut.
function probeWithRetries() {
  const player = playing()
  const cut = player.sample(2100, 60, 50, { nackCount: 163 })
  player.status(10000, cut)
  for (const nackCount of [168, 173]) {
    assert.equal(player.sample(2100, 0, 53, { nackCount }), cut)
  }
  const probe = player.sample(2100, 0, 53, { nackCount: 178 })
  assert.equal(probe, 1512, 'limit the probe when delivery still needs retries')
  player.status(10000, probe)
  return { player, cut, probe }
}

const rebound = probeWithRetries()
assert.equal(rebound.player.sample(2050, 0, 145, { nackCount: 185 }), rebound.cut,
  'undo a probe on a growing queue before another burst of losses')
assert.equal(rebound.player.controller.cap, rebound.probe)
assert.equal(rebound.player.sample(2000, 0, 70, { nackCount: 188 }), rebound.cut,
  'retry the rollback if the encoder throttled the change')
rebound.player.status(10000, rebound.cut)
for (let i = 0; i < 2; i++) assert.equal(rebound.player.sample(2100, 0, 51, { nackCount: 188 }), rebound.cut)
assert.equal(rebound.player.sample(2100, 0, 51, { nackCount: 188 }), 1800,
  'restore the regular step when retries stop')

const collapse = probeWithRetries()
collapse.player.sample(950, 120, 160, { nackCount: 230 })
assert.ok(collapse.player.sample(950, 120, 160, { nackCount: 290 }) < 950,
  'the previous cap no longer fits on a much slower path')
const expired = probeWithRetries()
for (let i = 0; i < 4; i++) expired.player.sample(400, 0, 50, { nackCount: 178 })
assert.ok(expired.player.sample(2100, 50, 180, { nackCount: 235 }) < expired.cut,
  'do not use a stale probe result for later congestion')
const moved = probeWithRetries()
assert.equal(moved.player.sample(2100, 0, 55, { route: 'wifi', nackCount: 178 }), 0)
assert.equal(moved.player.sample(2100, 0, 150, { route: 'wifi', nackCount: 183 }), moved.probe,
  'a different route did not participate in the probe')

// An encoder can switch to tiny skip pictures while the latest ICE reply
// still reflects the preceding burst. Do not cut again on stale RTT alone.
const draining = playing()
const high = draining.sample(2417, 60, 50, { nackCount: 163 })
assert.equal(high, 1611)
draining.status(10000, high)
assert.equal(draining.sample(2100, 0, 182, { nackCount: 170 }), high)
const lower = draining.sample(2100, 0, 182, { nackCount: 200 })
assert.equal(lower, 1208)
draining.status(10000, lower)
for (const nackCount of [202, 204, 206, 208]) {
  assert.equal(draining.sample(80, 0, 118, { packets: 60, nackCount }), lower,
    'an idle stream with lingering RTT must not ratchet down to 906')
}
assert.ok(draining.sample(500, 50, 130, { nackCount: 270 }) < 500,
  'renewed heavy loss must still cut an underused cap')

// A modest RTT increase alone does not indicate overload. With continued
// retries it is enough to defer another probe, including a pending one.
const repairDelay = playing()
const limited = repairDelay.sample(2100, 60, 50, { nackCount: 163 })
repairDelay.status(10000, limited)
for (const nackCount of [168, 173, 178, 183, 188, 193]) {
  assert.equal(repairDelay.sample(2100, 0, 83, { nackCount }), limited,
    'the normal five-interval increase must also respect delayed repairs')
}
const smallStep = repairDelay.sample(2100, 0, 53, { nackCount: 198 })
assert.equal(smallStep, 1512)
assert.equal(repairDelay.sample(2100, 0, 83, { nackCount: 203 }), limited,
  'cancel a still-unconfirmed increase if repairs slow down')
assert.equal(repairDelay.controller.cap, limited)
for (let i = 0; i < 3; i++) assert.equal(repairDelay.sample(2100, 0, 83, { nackCount: 203 }), limited)
assert.equal(repairDelay.sample(2100, 0, 83, { nackCount: 203 }), 1600,
  'moderate RTT drift alone does not block recovery')

// Repeated backoff can be throttled for several samples. The first
// sample after acceptance still sees queueing from the old cap.
const throttled = playing()
const initialCut = throttled.sample(2252, 60, 51, { packets: 200, nackCount: 162 })
assert.equal(initialCut, 1501)
throttled.status(10000, initialCut)
assert.equal(throttled.sample(2208, 0, 51, { packets: 200, nackCount: 207 }), initialCut)
const delayedCut = throttled.sample(2101, 0, 152, { packets: 189, nackCount: 243 })
assert.equal(delayedCut, 1125)
throttled.status(10000, initialCut)
assert.equal(throttled.sample(2222, 0, 152, { packets: 194, nackCount: 283 }), delayedCut,
  'retry the cut until it is acknowledged')
throttled.status(10000, delayedCut)
assert.equal(throttled.sample(1677, 0, 152, { packets: 148, nackCount: 297 }), delayedCut,
  'the retry interval must not count as time at 1125 kbit/s')
throttled.status(10000, delayedCut)
assert.equal(throttled.sample(1707, 0, 54, { packets: 149, nackCount: 300 }), delayedCut,
  'the previous queue drained without a cut to 843')
assert.ok(throttled.sample(900, 90, 156, { packets: 100, nackCount: 350 }) < 900,
  'renewed loss can still cut the acknowledged cap')

// A busy stream may sit just above its soft cap for the entire recovery.
// Pin the hardware maximum so changes of mode cannot hide a cap change.
const paced = 0x4f4b4250, normal = 0x4f4b4251
function nearCap(cap = 4000) {
  const player = harness()
  player.status(cap, cap)
  for (let i = 0; i < 10; i++) player.sample(cap, 0, 50, { nackCount: 100 })
  assert.equal(player.sample(cap, 10, 50, { nackCount: 105 }), cap)
  assert.equal(player.modes.at(-1), paced)
  return player
}

const recovered = nearCap()
for (let i = 0; i < 9; i++) {
  assert.equal(recovered.sample(4100, 0, 51, { nackCount: 105 }), 4000)
  assert.equal(recovered.modes.at(-1), paced)
}
assert.equal(recovered.sample(4100, 0, 51, { nackCount: 105 }), 4000)
assert.equal(recovered.modes.at(-1), normal, 'stop pacing large pictures on a recovered busy path')
recovered.sample(4100, 0, 51, { nackCount: 105 })
assert.equal(recovered.modes.at(-1), normal, 'reassert the mode even if the last command was lost')
recovered.sample(4100, 0, 120, { nackCount: 106 })
assert.equal(recovered.modes.at(-1), paced, 'return to pacing on the first new queue signal')

for (const condition of ['missing NACKs', 'NACK', 'reset', 'loss', 'delay', 'missing RTT',
  'slow decoder', 'stalled', 'burst', 'gap', 'no video'] as const) {
  const player = nearCap()
  const previous = condition === 'reset' ? 106 : condition === 'NACK' ? 104 : 105
  for (let i = 0; i < 9; i++) player.sample(4100, 0, 51, { nackCount: previous })
  if (condition === 'no video') player.controller.sample([], 51, 'lan', true)
  else {
    player.sample(condition === 'burst' ? 5200 : 4100, condition === 'loss' ? 1 : 0,
      condition === 'delay' ? 61 : condition === 'missing RTT' ? null : 51, {
        nackCount: condition === 'missing NACKs' ? undefined : 105,
        decodeMs: condition === 'slow decoder' ? 35 : 1,
        frames: condition === 'stalled' ? 0 : 60, gap: condition === 'gap' ? 2000 : 1000,
      })
    assert.equal(player.modes.at(-1), paced, condition)
  }
  const fresh = () => player.sample(4100, 0, 51, { nackCount: 105 })
  if (condition === 'missing NACKs') fresh() // Need two reports to compare the counter.
  for (let i = 0; i < 4; i++) {
    fresh()
    assert.equal(player.modes.at(-1), paced, 'require five fresh reports after ' + condition)
  }
  fresh()
  assert.equal(player.modes.at(-1), normal, 'resume after ' + condition)
}

for (const condition of ['route', 'hidden', 'pause'] as const) {
  const player = nearCap()
  for (let i = 0; i < 9; i++) player.sample(4100, 0, 51, { nackCount: 105 })
  const route = condition === 'route' ? 'wifi' : 'lan'
  const fresh = () => player.sample(4100, 0, 51, { nackCount: 105, route })
  assert.equal(player.sample(4100, 0, 51, { nackCount: 105, route,
    hidden: condition === 'hidden', gap: condition === 'pause' ? 5000 : 1000 }), 0)
  if (condition === 'hidden') assert.equal(fresh(), 0)
  for (let i = 0; i < 9; i++) {
    fresh()
    assert.equal(player.modes.at(-1), paced, 'restart the observation window after ' + condition)
  }
  fresh()
  assert.equal(player.modes.at(-1), normal, condition)
}

const below = nearCap(2800)
for (let i = 0; i < 15; i++) below.sample(2800, 0, 51, { nackCount: 105 })
assert.equal(below.modes.at(-1), paced, 'keep the wire budget below the recovery ceiling')
const quiet = nearCap()
for (let i = 0; i < 10; i++) quiet.sample(800, 0, 51)
assert.equal(quiet.modes.at(-1), normal, 'retain the existing low-utilization exit without NACK stats')

console.log('browser bitrate policy tests passed')
