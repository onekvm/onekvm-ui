import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { createRenderer, defineComponent, h, nextTick } from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'
import { createServer, transformWithEsbuild } from 'vite'
import simplified from '../src/i18n/locales/zh.ts'

interface Element {
  tag: string
  text: string
  children: Element[]
  props: Record<string, unknown>
}

function node(tag = 'root', text = ''): Element {
  return { tag, text, children: [], props: {} }
}

function find(element: Element, predicate: (element: Element) => boolean): Element | undefined {
  if (predicate(element)) return element
  for (const child of element.children) {
    const match = find(child, predicate)
    if (match) return match
  }
}

function textContent(element: Element): string {
  return element.text + element.children.map(textContent).join('')
}

const parents = new WeakMap<Element, Element>()
const renderer = createRenderer<Element, Element>({
  createElement: tag => node(tag),
  createText: text => node('#text', text),
  createComment: () => node('#comment'),
  insert(child, parent, anchor) {
    parents.set(child, parent)
    const at = anchor ? parent.children.indexOf(anchor) : -1
    if (at < 0) parent.children.push(child)
    else parent.children.splice(at, 0, child)
  },
  remove(child) {
    const parent = parents.get(child)
    const at = parent?.children.indexOf(child) ?? -1
    if (at >= 0) parent?.children.splice(at, 1)
  },
  patchProp(element, key, _previous, value) { element.props[key] = value },
  setText: (element, text) => { element.text = text },
  setElementText: (element, text) => { element.text = text },
  parentNode: child => parents.get(child) ?? null,
  nextSibling: child => {
    const siblings = parents.get(child)?.children
    return siblings?.[(siblings.indexOf(child) ?? -1) + 1] ?? null
  },
})
const fixtureComponents = {
  'n-alert': defineComponent({ setup(_, { slots }) { return () => h('notice', slots.default?.()) } }),
  'n-spin': defineComponent({ setup(_, { slots }) { return () => h('panel', slots.default?.()) } }),
  'n-button': defineComponent({ setup(_, { attrs, slots }) { return () => h('button', attrs, slots.default?.()) } }),
}
const plugin = { id: 'fixture', name: 'Fixture', version: '1.0', installed: true, enabled: true }
const forbidden = simplified.translation.settings.plugins.operationForbidden
const requestTooLarge = simplified.translation.settings.plugins.requestTooLarge
const notices: string[] = []
const storageRequired = simplified.translation.settings.plugins.installationSpaceRequired
  .replace('{required}', '8192').replace('{available}', '4096')
let installStatus = 'space'
const fixture = {
  components: fixtureComponents,
  card: defineComponent({ setup(_, { slots }) { return () => h('card', [slots.default?.(), slots.footer?.()]) } }),
  details: defineComponent({ props: ['show', 'error'], setup(props) { return () => props.show ? h('details-error', props.error) : null } }),
  api: {
    updateExtension: async () => { throw Object.assign(new Error('request body is too large'), { status: 413 }) },
    getExtension: async () => { throw Object.assign(new Error('permission denied'), { status: 403 }) },
  },
  install: async () => {
    if (installStatus !== 'space') return { status: 'rejected' }
    throw new Error('onekvm-extension-host: extension installation requires 8192 free bytes on /data (available: 4096)')
  },
  translate(key: string, fallback: string) {
    let value: unknown = simplified.translation
    for (const part of key.split('.')) value = (value as Record<string, unknown> | undefined)?.[part]
    return typeof value === 'string' ? value : fallback || key
  },
  notices,
  tool: defineComponent({
    props: ['host'],
    setup(props) {
      props.host.registerSettings({
        dirty: { value: true }, valid: { value: true }, collect: () => ({ value: 'draft' }), reset() {},
      })
      return () => null
    },
  }),
}

const mocks: Record<string, string> = {
  '@/api/client': 'export const api=globalThis.__extensionViewFixture.api, extensionAssetURL=()=>"", extensionTranslation=value=>value',
  '@/i18n/runtime': 'export const currentLanguage={value:"zh"}, t=globalThis.__extensionViewFixture.translate',
  '@/extensions/pluginUi': 'export const ensureExtensionShell=async()=>{}, invokeExtensionShell=globalThis.__extensionViewFixture.install, validateExtensionSettings=()=>null, loadVueExtensionPage=async()=>{ throw Object.assign(new Error("onekvm-extension-host: permission denied"), {status:403}) }',
  '@/extensions/toolboxRuntime': 'export const loadExtensionTool=async()=>({component:globalThis.__extensionViewFixture.tool,dispose(){}})',
  '@/extensions/independentWindows': 'export const registerIndependentWindowHost=()=>()=>{}',
  '@/composables/useToolbox': 'export const useToolboxContext=()=>({registerActions:()=>()=>{},finishOpening(){}})',
  '@/composables/useAsyncDialog': 'export const useAsyncDialog=()=>({})',
  '@/composables/useOverlayMount': 'export const useOverlayMount=()=>null',
  '@/composables/useUninstallExtension': 'export const uninstallExtension=async()=>true',
  '@/lib/onekvm': 'export const onekvm={}',
  '@/lib/console-frame': 'export const captureConsoleFrame=()=>null,captureConsoleSelectionFrame=()=>null',
  '@/lib/plugin-icons': 'export const pluginIcon=()=>({ url:"", component:null })',
  '@/icons': 'export const CircleCheck=()=>null, Download=()=>null, Info=()=>null, PackageCheck=()=>null',
  'naive-ui': 'const fixture=globalThis.__extensionViewFixture; export const NButton=fixture.components["n-button"], NAlert=fixture.components["n-alert"], NModal=fixture.components["n-spin"], NTag=NModal, NCard=fixture.card, NProgress={}, NSpace={}, useMessage=()=>({error:text=>fixture.notices.push(text)})',
  './ExtensionDetailsModal.vue': 'export default globalThis.__extensionViewFixture.details',
  './InstallLogDetails.vue': 'export default { render:()=>null }',
  './InstallEnableOption.vue': 'export default { render:()=>null }',
}
Object.assign(globalThis, { __extensionViewFixture: fixture })
const root = fileURLToPath(new URL('..', import.meta.url))
const server = await createServer({
  configFile: false, root,
  ssr: { noExternal: ['naive-ui'] },
  optimizeDeps: { noDiscovery: true, include: [] },
  resolve: { alias: { '@': fileURLToPath(new URL('../src', import.meta.url)) } },
  server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  plugins: [{
    name: 'extension-view-fixture',
    enforce: 'pre',
    resolveId(specifier) {
      const key = Object.keys(mocks).find(key => key === specifier || (key.startsWith('@/') && specifier === root + 'src/' + key.slice(2)))
      if (key) return '\0extension-fixture:' + key
    },
    load(specifier) {
      if (specifier.startsWith('\0extension-fixture:')) return mocks[specifier.slice('\0extension-fixture:'.length)]
    },
    async transform(source, id) {
      if (id.startsWith('\0') || !id.endsWith('.vue')) return
      const { descriptor } = parse(source, { filename: id })
      const script = compileScript(descriptor, { id, inlineTemplate: true })
      return transformWithEsbuild(script.content, id, { loader: 'ts' })
    },
  }],
})

const settle = async () => { await new Promise<void>(resolve => setImmediate(resolve)); await nextTick() }
try {
  const { default: Page } = await server.ssrLoadModule('/src/components/ExtensionVuePage.vue')
  const host = node()
  const page = renderer.createApp(Page, { extension: plugin })
  for (const [name, component] of Object.entries(fixtureComponents)) page.component(name, component)
  page.mount(host)
  try {
    await settle()
    assert.equal(textContent(host).trim(), forbidden, 'Page load failures use the localized permission message')
  } finally { page.unmount() }

  const { default: Tool } = await server.ssrLoadModule('/src/components/toolbox/ExtensionToolView.vue')
  const surface = node()
  const tool = renderer.createApp(Tool, {
    instance: { id: 'fixture', cacheKey: 'fixture-v1', extension: plugin, tool: { item: {} } },
    presentation: 'window',
  })
  for (const [name, component] of Object.entries(fixtureComponents)) tool.component(name, component)
  tool.mount(surface)
  try {
    await settle()
    const save = find(surface, element => element.tag === 'button' && (
      textContent(element).trim() === fixture.translate('toolbox.save', 'Save')
    ))
    assert.ok(save, textContent(surface))
    assert.equal(typeof save.props.onClick, 'function')
    await (save.props.onClick as () => Promise<void>)()
    assert.deepEqual(notices, [requestTooLarge], 'Tool save failures use the localized request size message')
  } finally { tool.unmount() }

  const { default: MarketplaceInstaller } = await server.ssrLoadModule('/src/components/MarketplaceInstallDialog.vue')
  const installerSurface = node()
  const installer = renderer.createApp(MarketplaceInstaller, {
    show: true,
    entry: { ...plugin, packageName: 'fixture-package', kind: 'environment', i18n: {} },
    onInstalled: async () => false,
  })
  installer.mount(installerSurface)
  try {
    const click = (key: string, fallback: string) => {
      const button = find(installerSurface, element => element.tag === 'button' &&
        textContent(element).trim() === fixture.translate(key, fallback))
      assert.ok(button, textContent(installerSurface))
      return (button.props.onClick as () => Promise<void>)()
    }
    const install = () => click('network.wireguard.installerInstall', 'Install')
    const notice = () => textContent(find(installerSurface, element => element.tag === 'notice')!).trim()

    await click('settings.plugins.details', 'Details')
    await settle()
    assert.equal(find(installerSurface, element => element.tag === 'details-error')?.text, forbidden)

    await install()
    await nextTick()
    assert.equal(notice(), storageRequired)

    installStatus = 'rejected'
    await install()
    await nextTick()
    assert.equal(notice(),
      fixture.translate('network.wireguard.installRejected', 'The Plugin Marketplace could not start this installation.'))
  } finally { installer.unmount() }
} finally {
  await server.close()
  Reflect.deleteProperty(globalThis, '__extensionViewFixture')
}
