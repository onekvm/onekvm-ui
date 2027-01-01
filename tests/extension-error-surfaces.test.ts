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
  style: Record<string, string>
  querySelector(): null
  scrollTo(): void
}

function node(tag = 'root', text = ''): Element {
  return { tag, text, children: [], props: {}, style: {}, querySelector: () => null, scrollTo() {} }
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
const successes: string[] = []
class APIError extends Error {
  readonly status: number
  constructor(message: string, status: number) {
    super(message)
    this.status = status
  }
}
const channelDiagnostic = 'token rejected'
let getChannels: () => Promise<unknown>
let getServices: () => Promise<unknown>
let notificationConfigFailure: Error | undefined
const storageRequired = simplified.translation.settings.plugins.installationSpaceRequired
  .replace('{required}', '8192').replace('{available}', '4096')
let installStatus = 'space'
const accessFile = {
  address: 'bind', authentication: 'secure', password: 'passphrase', minimumBytes: 8,
  requireAuthentication: { default: 'Enable authentication' }, requirePassword: { default: 'Enter a passphrase' },
  addressNotice: { default: 'Use a trusted network' },
}
const accessDeclaration = {
  contributions: [{ point: 'web.service-access', id: 'network', version: 1 }],
  settings_schema: { properties: {
    bind: { type: 'string', format: 'network-address' },
    service_enabled: { type: 'boolean' }, secure: { type: 'boolean' },
    passphrase: { type: 'string', format: 'password', maxLength: 32 },
  } },
}
const fixture = {
  readAccess: async (url: string): Promise<unknown> => {
    assert.match(url, /\/web\/network\.json$/)
    return accessFile
  },
  dialog: {} as { warning?: (options: { onPositiveClick: () => Promise<void> }) => void },
  APIError,
  components: fixtureComponents,
  card: defineComponent({ setup(_, { slots }) { return () => h('card', [slots.default?.(), slots.footer?.()]) } }),
  details: defineComponent({ props: ['show', 'error'], setup(props) { return () => props.show ? h('details-error', props.error) : null } }),
  api: {
    updateExtension: async () => { throw Object.assign(new Error('request body is too large'), { status: 413 }) },
    getExtension: permissionDenied,
    getExtensions: () => listCatalog(),
    getExtensionLayout: () => loadLayout(),
    extensionAction: permissionDenied,
    serviceAction: permissionDenied,
    removeExtension: permissionDenied,
    getConfig: async () => ({ network: {}, video: {}, audio: {} }),
    getConfigSchema: async () => ({ capabilities: {} }),
    getNetworkApplyStatus: async () => null,
    getNetworkDNS: async () => ({ automatic: [] }),
    getNetworkInterfaces: async () => [],
    getServices: () => getServices(),
    getNotificationChannels: () => getChannels(),
    getNotificationConfig: async () => {
      if (notificationConfigFailure) throw notificationConfigFailure
      return {
        web_messages: true, sign_in: false, video_signal: false, network: false,
        channels: [
          { id: 'plugin', type: 'fixture/channel', name: '', enabled: true, min_level: 'info' },
          { id: 'webhook', type: 'webhook', name: '', enabled: true, min_level: 'info', settings: { url: 'https://example.com' } },
        ],
      }
    },
    saveNotificationConfig: async () => { throw new APIError('setting email: must be a string', 400) },
    testNotificationChannel: async (channel: { type: string }) => {
      throw new APIError(channel.type === 'webhook' ? 'Webhook timed out' : channelDiagnostic, 502)
    },
  },
  notificationList: { entries: ref([]), loading: ref(false), watchList: () => () => {}, clear() {}, remove() {} },
  notificationTabs: defineComponent({
    emits: ['update:value'],
    setup(_, { emit }) {
      return () => h('button', { onClick: () => emit('update:value', 'channels') }, 'Open channels')
    },
  }),
  notificationChannelCard: defineComponent({
    props: ['channel', 'status'],
    emits: ['test'],
    setup(props, { emit }) {
      return () => h('div', [
        h('p', { 'data-channel': props.channel.id }, props.status),
        h('button', { onClick: () => { props.channel.name = 'Draft' } }, 'Edit ' + props.channel.id),
        h('button', { onClick: () => emit('test') }, 'Test ' + props.channel.id),
      ])
    },
  }),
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
  displayForm: defineComponent({
    props: ['modelValue'],
    emits: ['update:modelValue'],
    setup(props, { emit }) {
      return () => h('button', {
        onClick: () => emit('update:modelValue', { ...props.modelValue, fps: 60 }),
      }, 'Set frame rate')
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
  successes,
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
  '@/api/client': 'const fixture=globalThis.__extensionViewFixture; export const api=fixture.api, APIError=fixture.APIError, extensionPagePath=(plugin,path)=>plugin.id+"/"+path, request=url=>fixture.readAccess(url), extensionAssetURL=()=>"", extensionTranslation=value=>value, extensionLocalizedText=(_value,_language,fallback)=>fallback',
  '@/i18n/runtime': 'export const currentLanguage={value:"zh"}, t=globalThis.__extensionViewFixture.translate, languageOptions={value:[]}, setLanguage=()=>{}',
  '@/extensions/pluginUi': 'export const ensureExtensionShell=async()=>{}, invokeExtensionShell=globalThis.__extensionViewFixture.install, validateExtensionSettings=()=>null, loadVueExtensionPage=async()=>{ throw Object.assign(new Error("onekvm-extension-host: permission denied"), {status:403}) }',
  '@/extensions/toolboxRuntime': 'export const loadExtensionTool=async()=>({component:globalThis.__extensionViewFixture.tool,dispose(){}})',
  '@/extensions/independentWindows': 'export const registerIndependentWindowHost=()=>()=>{}',
  '@/composables/useToolbox': 'export const useToolboxContext=()=>({registerActions:()=>()=>{},finishOpening(){}})',
  '@/composables/useAsyncDialog': 'export const useAsyncDialog=()=>globalThis.__extensionViewFixture.dialog',
  '@/composables/useOverlayMount': 'export const useOverlayMount=()=>null',
  '@/composables/useUninstallExtension': 'export const uninstallExtension=async()=>true, uninstallDialog=globalThis.__extensionViewFixture.uninstallDialog, settleUninstall=()=>{}',
  '@/composables/useCloudServices': 'export const useCloudServices=()=>globalThis.__extensionViewFixture.cloud',
  '@/composables/useNotifications': 'export const useNotifications=()=>globalThis.__extensionViewFixture.notificationList',
  '@/composables/useAuth': 'export const useAuth=()=>({auth:{permissions:["settings.view","settings.manage"]}, logout(){}, refresh(){}})',
  '@/composables/useThemeMenu': 'export const useThemeMenu=()=>({themeChoices:{value:[]},selectedThemeChoice:{value:""}})',
  '@/lib/onekvm': 'export const onekvm={subscribe:()=>()=>{},reconnect:async()=>{}}',
  '@/lib/console-frame': 'export const captureConsoleFrame=()=>null,captureConsoleSelectionFrame=()=>null',
  '@/lib/plugin-icons': 'export const pluginIcon=()=>({ url:"", component:null }), brandPluginIconUrl=()=>"", namedPluginIcon=()=>null',
  'naive-ui': 'const fixture=globalThis.__extensionViewFixture; export const NButton=fixture.components["n-button"], NAlert=fixture.components["n-alert"], NModal=fixture.components["n-spin"], NTag=NModal, NCard=fixture.card, NProgress=NModal, NSpace=NModal,NIcon=NModal,NTab=NModal,NTabs=fixture.notificationTabs, useMessage=()=>({success:text=>fixture.successes.push(text),error:text=>fixture.notices.push(text)})',
  './notifications/NotificationChannelCard.vue': 'export default globalThis.__extensionViewFixture.notificationChannelCard',
  './notifications/NotificationList.vue': 'export default { render: () => null }',
  './CloudProviderCard.vue': 'export default globalThis.__extensionViewFixture.cloudCard',
  './DisplaySettingsForm.vue': 'export default globalThis.__extensionViewFixture.displayForm',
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
      if (importer?.endsWith('/AdvancedSettingsPage.vue') && specifier.startsWith('./') &&
        specifier.endsWith('.vue') && specifier !== './DisplayConfigStatus.vue')
        return '\0settings-child-fixture'
      if (importer?.endsWith('/ServicesPage.vue') && specifier.endsWith('ServiceSettingsDrawer.vue'))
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

function settingsWindow() {
  let next = 0
  const timers = new Map<number, () => void>()
  return Object.assign(new EventTarget(), {
    matchMedia: () => Object.assign(new EventTarget(), { matches: false }),
    innerWidth: 1200, setInterval: () => 0, clearInterval() {},
    setTimeout(callback: () => void) {
      timers.set(++next, callback)
      return next
    },
    clearTimeout(id: number) { timers.delete(id) },
    timers,
    async runRetry() {
      assert.equal(timers.size, 1)
      const [id, callback] = timers.entries().next().value!
      timers.delete(id)
      callback()
      await settle()
    },
  })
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

  await test('only declared non-loopback fields show the plugin notice, independent of ID', async () => {
    const original = loadLayout
    loadLayout = async () => ({ sections: [{ title: 'Endpoint', settings: ['bind'] }] })
    try {
      for (const [id, bind, declared, visible] of [
        ['alpha', '0.0.0.0', true, true],
        ['beta', '2001:db8::1', true, true],
        ['alpha', '127.0.0.1', true, false],
        ['beta', '::1', true, false],
        ['alpha', '0.0.0.0', false, false],
      ] as const) {
        const detail = { ...plugin, id, ...accessDeclaration, settings: { bind },
          contributions: declared ? accessDeclaration.contributions : [] }
        await withView('ExtensionLayoutPage', { extension: detail }, async root => {
          assert.equal(textContent(root).includes(accessFile.addressNotice.default), visible, id + ' ' + bind)
        })
      }
    } finally {
      loadLayout = original
    }
  })

  await test('service shortcuts check current settings and route errors to the provider', async () => {
    const summary = { ...plugin, id: 'demo', has_page: true, has_settings: true }
    const row = { id: 'extension.demo.server', kind: 'extension', provider_id: summary.id,
      name: 'Demo server', actions: ['start', 'stop'], running: false, enabled: true }
    const settings = { service_enabled: false, secure: true, bind: '0.0.0.0' }
    const detail = { ...plugin, id: summary.id, ...accessDeclaration, services: [row], settings, secrets_configured: [] as string[] }
    const original = { ...fixture.api }
    const read = fixture.readAccess
    const calls: unknown[][] = []
    const routes: string[] = []
    const oldServices = getServices
    getServices = async () => [row]
    Object.assign(globalThis, { window: settingsWindow() })
    Object.assign(fixture.api, {
      getExtension: async () => detail,
      serviceAction: async (...args: unknown[]) => { calls.push(args) },
    })
    try {
      await withView('ExtensionServiceRecovery', { extension: detail }, async root => {
        await interact(root, fixture.translate('settings.plugins.startService', 'Start'))
        assert.equal(notices.at(-1), accessFile.requirePassword.default)
        assert.deepEqual(calls, [])
      })
      await withView('ServicesPage', {
        requestServices: fixture.api.getServices,
        extensions: [summary], onNavigate: (route: string) => routes.push(route),
      }, async root => {
        const start = fixture.translate('settings.advancedSettings.servicesPage.start', 'Start') + ' Demo server'
        await interact(root, start)
        assert.deepEqual(routes, ['plugins/demo'])
        assert.deepEqual(calls, [])
        fixture.readAccess = permissionDenied
        await interact(root, start)
        assert.equal(notices.at(-1), simplified.translation.settings.plugins.accessCheckFailed)
        assert.deepEqual(calls, [])
        fixture.readAccess = read
        detail.secrets_configured = ['/passphrase']
        await interact(root, start)
        assert.deepEqual(calls, [[row.id, 'start']])
      })
    } finally {
      fixture.readAccess = read
      Object.assign(fixture.api, original)
      getServices = oldServices
      Reflect.deleteProperty(globalThis, 'window')
    }
  })

  await test('enabling with old remote settings requires consent to leave the service off', async () => {
    const summary = { ...plugin, enabled: false, kind: 'protocol', has_page: true, has_settings: true }
    const settings = { service_enabled: true, secure: false, bind: '0.0.0.0' }
    const original = { ...fixture.api }
    const updates: unknown[][] = []
    let confirm: (() => Promise<void>) | undefined
    fixture.dialog.warning = options => { confirm = options.onPositiveClick }
    Object.assign(fixture.api, {
      getExtension: async () => ({ ...summary, ...accessDeclaration, settings }),
      getExtensions: async () => [summary],
      updateExtension: async (...args: unknown[]) => { updates.push(args) },
      extensionAction: async (...args: unknown[]) => { updates.push(args) },
    })
    try {
      await withView('ExtensionManager', { active: true, catalog: [summary] }, async root => {
        await interact(root, fixture.translate('settings.plugins.enable', 'Enable'))
        assert.deepEqual(updates, [])
        assert.ok(confirm)
        await confirm()
        assert.deepEqual(updates, [[summary.id, { enabled: true, settings: { service_enabled: false } }]])
      })
      updates.length = 0
      Object.assign(fixture.api, { getExtension: async () => ({ ...summary, settings }) })
      await withView('ExtensionManager', { active: true, catalog: [summary] }, async root => {
        await interact(root, fixture.translate('settings.plugins.enable', 'Enable'))
        assert.deepEqual(updates, [[summary.id, 'enable']])
      })
    } finally {
      delete fixture.dialog.warning
      Object.assign(fixture.api, original)
    }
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
    const windowFixture = settingsWindow()
    Object.assign(globalThis, { window: windowFixture })
    const settings = { status: null, canChangeVideo: false, videoSessionId: '', mediaTransfer: {}, requestCatalog: fixture.api.getExtensions }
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

  await test('standalone display rechecks ownership without reloading the draft or allowing an invalid bitrate', async () => {
    const { getConfig, getConfigSchema } = fixture.api
    const browser = settingsWindow()
    const resize = Object.getOwnPropertyDescriptor(globalThis, 'ResizeObserver')
    Object.assign(globalThis, { window: browser, ResizeObserver: class { observe() {} disconnect() {} } })
    const settings = { status: null, canChangeVideo: true, videoSessionId: '', mediaTransfer: {}, route: 'display', requestCatalog: fixture.api.getExtensions }
    let reads = 0, checks = 0, writable = false, bitrate = 2000
    Object.assign(fixture.api, {
      getConfig: async () => {
        reads++
        return { network: {}, audio: {}, video: { codec: 'h264', h26x: { bitrate_kbps: bitrate } } }
      },
      getConfigSchema: async () => {
        checks++
        return {
          capabilities: {},
          video_settings_writable: writable,
          video_bitrate_kbps: { minimum: 200, maximum: 4000, step: 100, default: 4000 },
        }
      },
    })
    const saveButton = (root: Element) => find(root, el =>
      el.tag === 'button' && textContent(el).trim() === simplified.translation.common.save)!
    try {
      await withView('AdvancedSettingsPage', settings, async root => {
        assert.equal(saveButton(root).props.disabled, true)
        await browser.runRetry()
        writable = true
        await browser.runRetry()
        assert.equal(saveButton(root).props.disabled, false)
        assert.equal(browser.timers.size, 0)
        assert.equal(reads, 1)
        assert.equal(checks, 3)
      })
      writable = false
      bitrate = 3000000
      await withView('AdvancedSettingsPage', settings, async root => {
        for (let i = 0; i < 3; i++) await browser.runRetry()
        assert.equal(browser.timers.size, 0)
        assert.equal(saveButton(root).props.disabled, true)
        assert.equal(checks, 7)
        writable = true
        await interact(root, simplified.translation.common.refresh)
        assert.equal(checks, 8)
        assert.equal(saveButton(root).props.disabled, true, 'Invalid stored ceiling still needs a user choice')
        bitrate = 0
        await interact(root, simplified.translation.common.refresh)
        assert.equal(saveButton(root).props.disabled, false)
      })
      writable = false
      await withView('AdvancedSettingsPage', settings, async () => { assert.equal(browser.timers.size, 1) })
      assert.equal(browser.timers.size, 0)
      await withView('AdvancedSettingsPage', { ...settings, embedded: true }, async root => {
        assert.equal(saveButton(root).props.disabled, false)
        assert.equal(browser.timers.size, 0)
      })
    } finally {
      Object.assign(fixture.api, { getConfig, getConfigSchema })
      if (resize) Object.defineProperty(globalThis, 'ResizeObserver', resize)
      else Reflect.deleteProperty(globalThis, 'ResizeObserver')
      Reflect.deleteProperty(globalThis, 'window')
    }
  })

  await test('advanced display save timeouts can be checked again without repeating the write', async () => {
    const getConfig = fixture.api.getConfig
    const deviceConfig = { network: {}, audio: {}, video: { codec: 'h264', fps: 30 } }
    const calls: string[] = []
    let readUnavailable = false
    Object.assign(globalThis, { window: settingsWindow() })
    Object.assign(fixture.api, {
      getConfig: async () => {
        calls.push('GET')
        if (readUnavailable) throw new Error('Config unavailable')
        return structuredClone(deviceConfig)
      },
      saveConfig: async (draft: typeof deviceConfig) => {
        calls.push('PUT')
        deviceConfig.video = { ...draft.video }
        readUnavailable = true
        throw new DOMException('Write timed out', 'TimeoutError')
      },
    })
    const display = simplified.translation.settings.advancedSettings.displayPage
    const unknown = (element: Element) =>
      element.props.role === 'status' && textContent(element).trim() === display.saveUnknown
    try {
      await withView('AdvancedSettingsPage', {
        requestCatalog: fixture.api.getExtensions,
        status: null, canChangeVideo: true, videoSessionId: '', mediaTransfer: {}, route: 'display',
      }, async root => {
        assert.deepEqual(calls.splice(0), ['GET'])
        notices.length = 0
        successes.length = 0
        await interact(root, 'Set frame rate')
        await interact(root, simplified.translation.common.save)
        assert.deepEqual(calls.splice(0), ['GET', 'PUT', 'GET'], 'Display Save must verify the write after a timeout')
        assert.equal(deviceConfig.video.fps, 60)
        assert.ok(find(root, unknown), 'A failed readback must show the unknown status')
        assert.deepEqual(notices, [])
        assert.deepEqual(successes, [])

        readUnavailable = false
        await interact(root, display.checkAgain)
        assert.deepEqual(calls, ['GET'], 'Check again must read the config without another write')
        assert.equal(find(root, unknown), undefined)
        assert.deepEqual(successes, [simplified.translation.settings.success])
        assert.deepEqual(notices, [])
      })
    } finally {
      fixture.api.getConfig = getConfig
      Reflect.deleteProperty(fixture.api, 'saveConfig')
      Reflect.deleteProperty(globalThis, 'window')
    }
  })

  await test('notification channel errors use the shared mapping on load, save, test and delivery', async () => {
    Object.assign(globalThis, {
      document: { documentElement: { lang: 'zh-CN' } },
      window: { setInterval: () => 0, clearInterval() {} },
    })
    const messages = simplified.translation.settings.plugins
    const unknown = messages.operationFailed + messages.operationFailureReason.replace('{reason}', channelDiagnostic)
    const notificationProps = { catalog: [plugin] }
    try {
      getChannels = async () => ({
        types: [], error: channelDiagnostic,
        results: { plugin: { ok: false, at_unix_ms: 1, error: 'onekvm-extension-helper: execute action: ' + channelDiagnostic } },
      })
      await withView('NotificationSettingsPage', notificationProps, async root => {
        await interact(root, 'Open channels')
        assert.ok(find(root, element => element.tag === 'p' && textContent(element).trim() === unknown),
          'Contribution errors in a successful response are localized')
        const delivery = find(root, element => element.props['data-channel'] === 'plugin')
        assert.ok(delivery && textContent(delivery).endsWith(unknown), 'Stored delivery errors are localized')

        await interact(root, 'Test plugin')
        assert.equal(notices.at(-1), unknown, 'Unprefixed plugin test failure')
        await interact(root, 'Test webhook')
        assert.equal(notices.at(-1), 'Webhook timed out', 'Built-in Webhook test keeps its reason')
        await interact(root, 'Edit plugin')
        await interact(root, fixture.translate('common.save', 'Save'))
        assert.equal(notices.at(-1),
          messages.operationInvalidSettings + messages.validationString.replace('{field}', 'email'),
          'Plugin channel configuration rejection')
      })
      getChannels = async () => { throw new APIError('HTTP 502', 502) }
      await withView('NotificationSettingsPage', notificationProps, async root => {
        await interact(root, 'Open channels')
        assert.ok(find(root, element => element.tag === 'p' &&
          textContent(element).trim() === messages.operationFailedWithStatus.replace('{status}', '502')),
          'Failed contribution requests retain their HTTP status')
      })
    } finally {
      Reflect.deleteProperty(globalThis, 'window')
      Reflect.deleteProperty(globalThis, 'document')
    }
  })

  await test('services refresh displays a localized HTTP status and preserves system details', async () => {
    let refresh: () => Promise<void>
    Object.assign(globalThis, { window: {
      setInterval: (callback: typeof refresh) => { refresh = callback; return 0 },
      clearInterval() {},
    } })
    try {
      getServices = async () => { throw new APIError('HTTP 500', 500) }
      await withView('ServicesPage', { extensions: [], requestServices: fixture.api.getServices }, async root => {
        checkAlert(root, simplified.translation.settings.plugins.operationFailedWithStatus.replace('{status}', '500'))
        getServices = async () => { throw new APIError('connect system bus: Connection refused', 500) }
        await refresh()
        await settle()
        checkAlert(root, 'connect system bus: Connection refused')
      })
    } finally { Reflect.deleteProperty(globalThis, 'window') }
  })

  await test('notification settings show a localized alert when configuration loading returns only HTTP status', async () => {
    Object.assign(globalThis, { window: { setInterval: () => 0, clearInterval() {} } })
    getChannels = async () => ({ types: [], results: {} })
    const reason = 'notification configuration is unavailable'
    try {
      for (const [error, expected] of [
        [new APIError('HTTP 500', 500), '无法加载通知设置（HTTP 500）。'],
        [new APIError(reason, 500), reason],
      ] as const) {
        notificationConfigFailure = error
        await withView('NotificationSettingsPage', {}, async root => {
          await interact(root, 'Open channels')
          checkAlert(root, expected)
        })
      }
    } finally {
      notificationConfigFailure = undefined
      Reflect.deleteProperty(globalThis, 'window')
    }
  })
} finally {
  await server.close()
  Reflect.deleteProperty(globalThis, '__extensionViewFixture')
}
