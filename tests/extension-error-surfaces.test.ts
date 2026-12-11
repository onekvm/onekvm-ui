import assert from 'node:assert/strict'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'
import { createRenderer, defineComponent, h, nextTick, ref } from 'vue'
import { compileScript, parse } from 'vue/compiler-sfc'
import { createServer, transformWithEsbuild } from 'vite'
import simplified from '../src/i18n/locales/zh.ts'

interface Element {
  tag: string
  text: string
  children: Element[]
  props: Record<string, unknown>
  querySelector(): null
  scrollTo(): void
}

function node(tag = 'root', text = ''): Element {
  return { tag, text, children: [], props: {}, querySelector: () => null, scrollTo() {} }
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
const body = node('body')
const renderer = createRenderer<Element, Element>({
  createElement: tag => node(tag),
  createText: text => node('#text', text),
  createComment: () => node('#comment'),
  insert(child, parent, anchor) {
    const oldSiblings = parents.get(child)?.children
    const oldIndex = oldSiblings?.indexOf(child) ?? -1
    if (oldIndex !== -1) oldSiblings?.splice(oldIndex, 1)
    parents.set(child, parent)
    const at = anchor ? parent.children.indexOf(anchor) : -1
    if (at < 0) parent.children.push(child)
    else parent.children.splice(at, 0, child)
  },
  remove(child) {
    const parent = parents.get(child)
    const at = parent?.children.indexOf(child) ?? -1
    if (at >= 0) parent?.children.splice(at, 1)
    parents.delete(child)
  },
  patchProp(element, key, _previous, value) { element.props[key] = value },
  setText: (element, text) => { element.text = text },
  setElementText: (element, text) => { element.text = text },
  parentNode: child => parents.get(child) ?? null,
  querySelector: () => body,
  nextSibling: child => {
    const siblings = parents.get(child)?.children
    return siblings?.[(siblings.indexOf(child) ?? -1) + 1] ?? null
  },
})
const fixtureComponents = {
  'n-alert': defineComponent({ setup(_, { slots }) { return () => h('notice', slots.default?.()) } }),
  'n-spin': defineComponent({ setup(_, { slots }) { return () => h('panel', slots.default?.()) } }),
  'n-button': defineComponent({ setup(_, { attrs, slots }) { return () => h('button', attrs, slots.default?.()) } }),
  'n-tooltip': defineComponent({ setup(_, { slots }) { return () => h('tooltip', slots.trigger?.()) } }),
  'n-input': defineComponent({ emits: ['update:value'], setup(_, { emit }) { return () => h('input', { onInput: () => emit('update:value', 'draft') }) } }),
}
const passthrough = fixtureComponents['n-spin']
const permissionDenied = async () => { throw Object.assign(new Error('onekvm-extension-host: permission denied'), { status: 403 }) }
const marketplace = { id: 'plugin-marketplace', enabled: true, installed: true, shell: { entrypoint: 'web/shell.js' } }
const service = { id: 'fixture-cloud', name: 'Fixture cloud service' }
let listCatalog: () => Promise<unknown> = permissionDenied
let loadLayout: () => Promise<unknown> = permissionDenied
const prepareFailure = async () => { throw new Error('onekvm-extension-host: no space left on device') }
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
    getExtension: permissionDenied,
    getExtensions: () => listCatalog(),
    getExtensionLayout: () => loadLayout(),
    serviceAction: permissionDenied,
    removeExtension: permissionDenied,
    getConfig: async () => ({ network: {}, video: {}, audio: {} }),
    getConfigSchema: async () => ({ capabilities: {} }),
    getNetworkApplyStatus: async () => null,
    getNetworkDNS: async () => ({ automatic: [] }),
    getNetworkInterfaces: async () => [],
  },
  prepareFailure,
  uninstallDialog: ref({ show: true, loading: false, id: 'fixture', name: 'Fixture', deleteData: false }).value,
  cloud: {
    activeService: ref(null), featuredService: ref(service), installedServices: ref([]), otherServices: ref([]),
    marketplaceState: ref('ready'), marketplaceUsable: ref(true), operation: ref(''), operationId: ref(''),
    activate: permissionDenied, stop: permissionDenied, loadMarketplace: async () => {},
  },
  cloudCard: defineComponent({
    emits: ['install', 'start', 'stop'],
    props: ['service'],
    setup(props, { emit }) {
      return () => h('div', (['install', 'start', 'stop'] as const).map(action =>
        h('button', { onClick: () => emit(action, props.service) }, action)))
    },
  }),
  network: defineComponent({
    emits: ['install-environment'],
    setup(_, { emit }) {
      return () => h('button', { onClick: () => emit('install-environment', 'wireguard', () => {}) }, 'Install environment')
    },
  }),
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
  '@/api/client': 'export const api=globalThis.__extensionViewFixture.api, extensionAssetURL=()=>"", extensionTranslation=value=>value, extensionLocalizedText=(_value,_language,fallback)=>fallback; export class APIError extends Error {}',
  '@/i18n/runtime': 'export const currentLanguage={value:"zh"}, t=globalThis.__extensionViewFixture.translate, languageOptions={value:[]}, setLanguage=()=>{}',
  '@/extensions/pluginUi': 'export const ensureExtensionShell=async()=>{}, invokeExtensionShell=globalThis.__extensionViewFixture.install, validateExtensionSettings=()=>null, loadVueExtensionPage=async()=>{ throw Object.assign(new Error("onekvm-extension-host: permission denied"), {status:403}) }',
  '@/extensions/toolboxRuntime': 'export const loadExtensionTool=async()=>({component:globalThis.__extensionViewFixture.tool,dispose(){}})',
  '@/extensions/independentWindows': 'export const registerIndependentWindowHost=()=>()=>{}',
  '@/composables/useToolbox': 'export const useToolboxContext=()=>({registerActions:()=>()=>{},finishOpening(){}})',
  '@/composables/useAsyncDialog': 'export const useAsyncDialog=()=>({})',
  '@/composables/useOverlayMount': 'export const useOverlayMount=()=>null',
  '@/composables/useUninstallExtension': 'export const uninstallExtension=async()=>true, uninstallDialog=globalThis.__extensionViewFixture.uninstallDialog, settleUninstall=()=>{}',
  '@/composables/useCloudServices': 'export const useCloudServices=()=>globalThis.__extensionViewFixture.cloud',
  '@/composables/useAuth': 'export const useAuth=()=>({auth:{permissions:["settings.view","settings.manage"]}, logout(){}, refresh(){}})',
  '@/composables/useThemeMenu': 'export const useThemeMenu=()=>({themeChoices:{value:[]},selectedThemeChoice:{value:""}})',
  '@/lib/onekvm': 'export const onekvm={}',
  '@/lib/console-frame': 'export const captureConsoleFrame=()=>null,captureConsoleSelectionFrame=()=>null',
  '@/lib/plugin-icons': 'export const pluginIcon=()=>({ url:"", component:null }), brandPluginIconUrl=()=>"", namedPluginIcon=()=>null',
  'naive-ui': 'const fixture=globalThis.__extensionViewFixture; export const NButton=fixture.components["n-button"], NAlert=fixture.components["n-alert"], NModal=fixture.components["n-spin"], NTag=NModal, NCard=fixture.card, NProgress=NModal, NSpace=NModal,NIcon=NModal, useMessage=()=>({success(){},error:text=>fixture.notices.push(text)})',
  './CloudProviderCard.vue': 'export default globalThis.__extensionViewFixture.cloudCard',
  './NetworkInterfaceManager.vue': 'export default globalThis.__extensionViewFixture.network',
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
    resolveId(specifier, importer) {
      const key = Object.keys(mocks).find(key => key === specifier || (key.startsWith('@/') && specifier === root + 'src/' + key.slice(2)))
      if (key) return '\0extension-fixture:' + key
      if (importer?.endsWith('/AdvancedSettingsPage.vue') && specifier.startsWith('./') && specifier.endsWith('.vue'))
        return '\0settings-child-fixture'
      if (specifier === './VideoBitrateControl.vue') return '\0settings-child-fixture'
      if (specifier === '@/lib/marketplace-install-client' || specifier === root + 'src/lib/marketplace-install-client') {
        if (!importer?.endsWith('/MarketplaceInstallDialog.vue')) return '\0prepare-package-fixture'
      }
    },
    load(specifier) {
      if (specifier.startsWith('\0extension-fixture:')) return mocks[specifier.slice('\0extension-fixture:'.length)]
      if (specifier === '\0settings-child-fixture') return 'export default { render: () => null }'
      if (specifier === '\0prepare-package-fixture') return 'export const loadMarketplaceInstallPackage=globalThis.__extensionViewFixture.prepareFailure'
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
async function withView(name: string, props: Record<string, unknown>, check: (root: Element) => Promise<void>) {
  const { default: Component } = await server.ssrLoadModule('/src/components/' + name + '.vue')
  const root = node()
  const app = renderer.createApp(Component, props)
  for (const [name, component] of Object.entries({
    ...fixtureComponents,
    'n-tag': passthrough, 'n-empty': passthrough, 'n-space': passthrough, 'n-scrollbar': passthrough,
    'n-dropdown': passthrough, 'n-button-group': passthrough, 'n-checkbox': passthrough,
    'n-switch': passthrough, 'n-select': passthrough, 'n-slider': passthrough, 'n-input-number': passthrough,
    'n-collapse': passthrough, 'n-collapse-item': passthrough, 'n-progress': passthrough,
    'n-modal': passthrough, 'n-card': fixture.card,
  })) app.component(name, component)
  app.mount(root)
  try {
    await settle()
    await check(root)
  } finally { app.unmount() }
}

async function interact(root: Element, label: string, event = 'onClick') {
  const element = find(root, element => typeof element.props[event] === 'function' &&
    !element.props.disabled &&
    (element.props['aria-label'] === label || textContent(element).trim() === label))
  assert.ok(element, 'Missing control: ' + label)
  await (element.props[event] as () => unknown)()
  await settle()
}

function checkAlert(root: Element, expected: string) {
  assert.ok(find(root, element => element.tag === 'notice' && textContent(element).trim() === expected), textContent(root))
}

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

    await test('marketplace details dialog localizes a failed details request', async () => {
      await click('settings.plugins.details', 'Details')
      await settle()
      assert.equal(find(installerSurface, element => element.tag === 'details-error')?.text, forbidden)
    })

    await install()
    await nextTick()
    assert.equal(notice(), storageRequired)

    installStatus = 'rejected'
    await install()
    await nextTick()
    assert.equal(notice(),
      fixture.translate('network.wireguard.installRejected', 'The Plugin Marketplace could not start this installation.'))
  } finally { installer.unmount() }

  const extension = { ...plugin, settings: { label: 'original' }, settings_schema: { properties: { label: { type: 'string' } } } }
  await test('layout loading, reloading and saving display localized host errors', async () => {
    await withView('ExtensionLayoutPage', { extension }, async root => checkAlert(root, forbidden))
    loadLayout = async () => ({ sections: [{ title: 'Settings', settings: ['label'] }] })
    await withView('ExtensionLayoutPage', { extension }, async root => {
      await interact(root, '', 'onInput')
      await interact(root, fixture.translate('common.save', 'Save'))
      assert.equal(notices.at(-1), requestTooLarge)
      await interact(root, fixture.translate('common.reload', 'Reload'))
      checkAlert(root, forbidden)
    })
  })

  await test('recovering a stopped service displays the host refusal', async () => {
    await withView('ExtensionServiceRecovery', {
      extension: { ...extension, services: [{ id: 'fixture-service', name: 'Fixture service', running: false }] },
    }, async root => {
      await interact(root, fixture.translate('settings.plugins.startService', 'Start'))
      assert.equal(notices.at(-1), forbidden)
    })
  })

  await test('cloud package preparation, start and stop display localized failures', async () => {
    const storageFull = simplified.translation.settings.plugins.operationStorageFull
    await withView('CloudProvidersPage', { catalog: [marketplace] }, async root => {
      for (const [button, expected] of [['install', storageFull], ['start', forbidden], ['stop', forbidden]]) {
        notices.length = 0
        await interact(root, button)
        assert.deepEqual(notices, [expected], button)
      }
    })
  })

  await test('firewall package preparation displays the mapped storage error', async () => {
    await withView('FirewallInstallCard', { catalog: [marketplace] }, async root => {
      await interact(root, fixture.translate('settings.firewall.installation.install', 'Install firewall'))
      checkAlert(root, simplified.translation.settings.plugins.operationStorageFull)
    })
  })

  await test('uninstall confirmation displays the host refusal', async () => {
    notices.length = 0
    await withView('UninstallExtensionDialog', {}, async root => {
      await interact(root, fixture.translate('settings.plugins.uninstall', 'Uninstall'))
      assert.deepEqual(notices, [forbidden])
    })
  })

  await test('advanced settings maps catalog, details, and environment preparation failures', async () => {
    const windowFixture = Object.assign(new EventTarget(), {
      matchMedia: () => Object.assign(new EventTarget(), { matches: false }),
      innerWidth: 1200, setInterval: () => 0, clearInterval() {},
    })
    Object.assign(globalThis, { window: windowFixture })
    const settings = { status: null, canChangeVideo: false, videoSessionId: '', mediaTransfer: {} }
    try {
      await withView('AdvancedSettingsPage', { ...settings, route: 'plugins' }, async root => {
        checkAlert(root, forbidden)
      })
      const summary = { ...extension, has_page: true }
      listCatalog = async () => [marketplace, summary]
      await withView('AdvancedSettingsPage', { ...settings, route: 'plugins/fixture' }, async root => {
        checkAlert(root, forbidden)
      })
      await withView('AdvancedSettingsPage', { ...settings, route: 'network' }, async root => {
        notices.length = 0
        await interact(root, 'Install environment')
        assert.deepEqual(notices, [simplified.translation.settings.plugins.operationStorageFull])
      })
      await withView('AdvancedSettingsPage', { ...settings, route: 'plugins' }, async root => {
        listCatalog = permissionDenied
        windowFixture.dispatchEvent(new Event('onekvm:extensions-changed'))
        await settle()
        checkAlert(root, forbidden)
      })
    } finally { Reflect.deleteProperty(globalThis, 'window') }
  })
} finally {
  await server.close()
  Reflect.deleteProperty(globalThis, '__extensionViewFixture')
}
