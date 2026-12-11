const headerSeparator = Uint8Array.of(13, 10, 13, 10)
const maxHeaderSize = 16 * 1024
const maxFrameSize = 4 * 1024 * 1024

function findHeaderEnd(buffer: Uint8Array, from: number, to: number) {
  outer: for (let offset = from; offset <= to - headerSeparator.length; offset += 1) {
    for (let index = 0; index < headerSeparator.length; index += 1) {
      if (buffer[offset + index] !== headerSeparator[index]) continue outer
    }
    return offset
  }
  return -1
}

export function createMjpegMultipartParser(acceptFrame: (frame: Uint8Array) => void) {
  const decoder = new TextDecoder('ascii')
  const buffer = new Uint8Array(maxFrameSize + maxHeaderSize + headerSeparator.length)
  let start = 0
  let end = 0

  return (chunk: Uint8Array) => {
    let cursor = 0
    // Fetch may deliver the end of one JPEG and much of the next JPEG in
    // the same chunk. Consume complete parts before copying the rest.
    while (cursor < chunk.byteLength) {
      if (start > 0) {
        buffer.copyWithin(0, start, end)
        end -= start
        start = 0
      }
      const count = Math.min(chunk.byteLength - cursor, buffer.length - end)
      if (count === 0) throw new Error('MJPEG receive buffer overflow')
      buffer.set(chunk.subarray(cursor, cursor + count), end)
      cursor += count
      end += count

      while (start < end) {
        const headerEnd = findHeaderEnd(buffer, start, end)
        if (headerEnd < 0) {
          if (end - start > maxHeaderSize + headerSeparator.length - 1) {
            throw new Error('Invalid MJPEG multipart header')
          }
          break
        }
        if (headerEnd - start > maxHeaderSize) throw new Error('Invalid MJPEG multipart header')
        const header = decoder.decode(buffer.subarray(start, headerEnd))
        const lengthMatch = /content-length:\s*(\d+)/i.exec(header)
        if (!lengthMatch) throw new Error('MJPEG frame has no Content-Length')
        const length = Number(lengthMatch[1])
        if (!Number.isSafeInteger(length) || length <= 0 || length > maxFrameSize) {
          throw new Error('Invalid MJPEG frame length ' + length)
        }
        const payloadStart = headerEnd + headerSeparator.length
        const payloadEnd = payloadStart + length
        if (end < payloadEnd) break
        acceptFrame(buffer.slice(payloadStart, payloadEnd))
        start = payloadEnd
        if (start + 1 < end && buffer[start] === 13 && buffer[start + 1] === 10) start += 2
      }
      if (start === end) start = end = 0
    }
  }
}
