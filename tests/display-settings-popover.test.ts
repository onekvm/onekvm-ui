import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createRenderer, h, nextTick } from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'
import { createServer, transformWithEsbuild } from 'vite'

interface Element {
  tag: string
  text: string
  attrs: Record<string, unknown>
  children: Element[]
  parent: Element | null
}

function element(tag: string, text = ''): Element {
  return { tag, text, attrs: {}, children: [], parent: null }
}

function remove(node: Element) {
  const siblings = node.parent?.children
  if (siblings) siblings.splice(siblings.indexOf(node), 1)
  node.parent = null
}

const renderer = createRenderer<Element, Element>({
  createElement: element,
  createText: (value) => element('#text', value),
  createComment: () => element('#comment'),
  setText: (node, value) => { node.text = value },
  setElementText: (node, value) => { node.text = value },
  patchProp: (node, key, _, value) => { node.attrs[key] = value },
  parentNode: (node) => node.parent,
  nextSibling: (node) => node.parent?.children[node.parent.children.indexOf(node) + 1] ?? null,
  remove,
  insert(node, parent, anchor) {
    remove(node)
    parent.children.splice(anchor ? parent.children.indexOf(anchor) : parent.children.length, 0, node)
    node.parent = parent
  },
})

function find(node: Element, predicate: (node: Element) => boolean): Element | undefined {
  if (predicate(node)) return node
  for (const child of node.children) {
    const match = find(child, predicate)
    if (match) return match
  }
}

function textContent(node: Element): string {
  return node.text + node.children.map(textContent).join('')
}

const calls: string[] = []
const messages: string[] = []
const fixture = {
  transport: {
    suspend: () => { calls.push('suspend'); return () => { calls.push('resume') } },
    reconnect: async () => { calls.push('reconnect') },
  },
  messages: {
    success: (text: string) => messages.push(text),
    error: (text: string) => messages.push(text),
  },
  overlay: {
    emits: ['update:show'],
    setup(_: unknown, { emit, slots }) {
      return () => h('overlay', { onOpen: () => emit('update:show', true) }, slots.panel?.())
    },
  },
  group: { setup: (_, { slots }) => () => h('group', slots.default?.()) },
}

const initialVideo = {
  codec: 'mjpeg', resolution: 0, fps: 30, quality_factor: 0.8,
  h26x: { gop: 0 }, mjpeg: { frame_detect: false },
}
let video = { ...initialVideo }
let write: 'saved' | 'error' | 'applied' | 'not-applied' | 'unknown'
let readFails = false
Object.assign(globalThis, {
  __displayPopoverFixture: fixture,
  document: { querySelector: () => null, createElement: () => ({}) },
  window: Object.assign(new EventTarget(), { location: new URL('https://example.invalid/') }),
  localStorage: { getItem: () => null },
  fetch: async (url: string, options: RequestInit) => {
    switch (new URL(url).pathname) {
      case '/api/config':
        if (options.method === 'PATCH') {
          calls.push('PATCH')
          assert.deepEqual(JSON.parse(String(options.body)), { key: 'video.codec', value: 'h264' })
          if (write === 'error') return Response.json({ error: 'write rejected' }, { status: 409 })
          if (write === 'saved' || write === 'applied') video.codec = 'h264'
          if (write === 'saved') return Response.json({})
          readFails = write === 'unknown'
          throw new DOMException('write timeout', 'TimeoutError')
        }
        calls.push('GET')
        if (readFails) throw new Error('read failed')
        return Response.json({ video })
      case '/api/config/schema': return Response.json({ video_codecs: ['mjpeg', 'h264'] })
      case '/api/video/edid': return Response.json({ supported: false })
      default: assert.fail('Unexpected fixture request')
    }
  },
})

const mocks: Record<string, string> = {
  'naive-ui': 'export const useMessage = () => globalThis.__displayPopoverFixture.messages',
  '@/composables/useAsyncDialog': 'export const useAsyncDialog = () => ({})',
  '@/composables/useOverlayMount': 'export const useOverlayMount = () => ({ value: null })',
  '@/composables/useMJPEGStream': 'export const suspendMjpegStreams = globalThis.__displayPopoverFixture.transport.suspend',
  '@/lib/onekvm': 'export const onekvm = { sessionID: () => "", reconnect: globalThis.__displayPopoverFixture.transport.reconnect }',
  './ControlOverlay.vue': 'export default globalThis.__displayPopoverFixture.overlay',
  './DisplaySettingsGroup.vue': 'export default globalThis.__displayPopoverFixture.group',
}
const root = fileURLToPath(new URL('..', import.meta.url))
const server = await createServer({
  root, configFile: false,
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  ssr: { noExternal: ['naive-ui'] },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
  plugins: [{
    name: 'display-popover-fixture',
    enforce: 'pre',
    resolveId(id) {
      const key = Object.keys(mocks).find((key) => key === id || (key.startsWith('@/') && id === root + 'src/' + key.slice(2)))
      if (key) return '\0display-fixture:' + key
      if (id.endsWith('.vue') && !/DisplaySettingsPopover|DisplayConfigStatus/.test(id)) return '\0display-child'
    },
    load(id) {
      if (id.startsWith('\0display-fixture:')) return mocks[id.slice('\0display-fixture:'.length)]
      if (id === '\0display-child') return 'export default { render: () => null }'
    },
    transform(source, id) {
      if (!id.endsWith('.vue') || id.startsWith('\0')) return
      const { descriptor } = parse(source, { filename: id })
      const script = compileScript(descriptor, { id, inlineTemplate: true })
      return transformWithEsbuild(script.content, id, { loader: 'ts' })
    },
  }],
})

async function settle() {
  await new Promise<void>((resolve) => setImmediate(resolve))
  await nextTick()
}

try {
  const { default: Popover } = await server.ssrLoadModule('/src/components/DisplaySettingsPopover.vue')
  for (const response of ['saved', 'error', 'applied', 'not-applied', 'unknown'] as const) {
    write = response
    video = { ...initialVideo }
    const root = element('root')
    const app = renderer.createApp(Popover, {
      state: { videoMode: 'mjpeg', connection: 'connected' },
      pipActive: false, pipBusy: false, pipSupported: false, canChangeVideo: true,
      videoCodec: 'mjpeg', videoResolution: 0, targetFps: 30, videoFit: 'original', videoRotation: 0,
    })
    for (const tag of ['n-select', 'n-alert', 'n-input-number', 'n-switch', 'n-button', 'n-tooltip']) {
      app.component(tag, (_, { attrs, slots }) => h(tag, attrs, slots.default?.()))
    }
    app.mount(root)
    try {
      const overlay = find(root, (node) => node.tag === 'overlay')
      assert.ok(overlay)
      const open = overlay.attrs.onOpen as () => void
      open()
      await settle()
      assert.deepEqual(calls.splice(0), ['GET'])

      const codec = () => find(root, (node) => (node.attrs.options as { value: string }[] | undefined)
        ?.some((option) => option.value === 'h264') === true)
      assert.equal(codec()?.attrs.value, 'mjpeg')
      const selectCodec = codec()?.attrs['onUpdate:value'] as (codec: string) => void
      selectCodec('h264')
      await settle()

      const expected = ['suspend', 'PATCH']
      if (response !== 'saved' && response !== 'error') expected.push('GET')
      expected.push('resume')
      if (response === 'saved' || response === 'applied') expected.push('reconnect')
      if (response === 'error') expected.push('GET')
      assert.deepEqual(calls.splice(0), expected, `Resume order for ${response}`)
      assert.deepEqual(messages.splice(0), response === 'applied' ? ['Settings saved'] : response === 'error' ? ['write rejected'] : [])

      const notice = () => find(root, (node) => node.attrs.role === 'status')
      if (response === 'not-applied') {
        assert.match(textContent(notice()!), /not using all the requested display settings/)
        assert.equal(codec()?.attrs.value, 'mjpeg')
      }
      if (response === 'unknown') {
        assert.match(textContent(notice()!), /Could not check whether/)
        readFails = false
        video.codec = 'h264'
        const retry = find(root, (node) => node.tag === 'n-button' && textContent(node) === 'Check again')
        assert.ok(retry)
        const click = retry.attrs.onClick as () => void
        click()
        await settle()
        assert.deepEqual(calls.splice(0), ['suspend', 'GET', 'resume', 'reconnect'])
        assert.deepEqual(messages.splice(0), ['Settings saved'])
        assert.equal(notice(), undefined)
        assert.equal(codec()?.attrs.value, 'h264')
      }
    } finally {
      app.unmount()
    }
  }
} finally {
  await server.close()
}
