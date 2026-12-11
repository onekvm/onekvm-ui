import assert from 'node:assert/strict'
import { createMjpegMultipartParser } from '../src/lib/mjpeg-multipart.ts'

const boundary = (size: number) =>
  Buffer.from('--frame\r\nContent-Type: image/jpeg\r\nContent-Length: ' + size + '\r\n\r\n')
const frame = (size: number, fill: number) => Buffer.alloc(size, fill)
const large = frame(4 * 1024 * 1024 - 1, 101)
const next = frame(2 * 1024 * 1024, 202)
const decoded: Uint8Array[] = []
const parse = createMjpegMultipartParser((data) => decoded.push(data))
const header = boundary(large.length)

parse(header.subarray(0, header.length - 1))
parse(Buffer.concat([header.subarray(-1), large.subarray(0, -1024)]))
assert.equal(decoded.length, 0)
// Chrome may coalesce the rest of a nearly complete frame, the next
// boundary, and most of a second frame into the same network chunk.
parse(Buffer.concat([large.subarray(-1024), Buffer.from('\r\n'), boundary(next.length), next.subarray(0, -1)]))
assert.equal(decoded.length, 1)
parse(Buffer.concat([next.subarray(-1), Buffer.from('\r')]))
parse(Buffer.concat([Buffer.from('\n'), boundary(3), frame(3, 55)]))
assert.deepEqual(decoded.map((part) => Buffer.from(part)), [large, next, frame(3, 55)])

// Both complete parts must be delivered even if there is no subsequent read.
const complete = [frame(3, 77), frame(4, 88)]
const coalesced: Buffer[] = []
const parseCoalesced = createMjpegMultipartParser((data) => coalesced.push(Buffer.from(data)))
parseCoalesced(Buffer.concat(complete.flatMap((part) => [boundary(part.length), part, Buffer.from('\r\n')])))
assert.deepEqual(coalesced, complete)

assert.throws(() => createMjpegMultipartParser(() => {})(boundary(4 * 1024 * 1024 + 1)),
  /Invalid MJPEG frame length/)
assert.throws(() => createMjpegMultipartParser(() => {})(Buffer.alloc(16 * 1024 + 4, 65)),
  /Invalid MJPEG multipart header/)
