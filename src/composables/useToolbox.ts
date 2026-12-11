import { computed, inject, markRaw, onBeforeUnmount, onMounted, provide, reactive, ref, shallowRef, watch, type InjectionKey } from 'vue'
import { useMessage } from 'naive-ui'
import { api, extensionLocalizedText, type ExtensionStatus, type ConsoleExtension, type ExtensionToolboxItem } from '@/api/client'
import { toolbarLauncherActive } from '@/lib/toolbar-dock'
import { extensionHostErrorText } from '@/lib/extension-host-error'
import { useAuth } from './useAuth'
import { hasPermission } from '@/build'
import { currentLanguage, t } from '@/i18n/runtime'
import { invalidateToolResources, toolCacheKey, type HIDRecordingActivity } from '@/extensions/toolboxRuntime'
import { createToolChildWindows, type ToolChildWindow } from '@/lib/tool-child-windows'
import { parseToolboxPins, reorderToolboxPins, toolboxPinStorageKey, type ToolboxPin } from '@/lib/toolbox-pins'
import { registerConsoleWindowLayer } from './useConsoleWindowLayer'
import { CONSOLE_WINDOW_LAYER } from '@/lib/console-window-stack'

export interface ToolboxTool {
  id: string
  title: string
  subtitle: string
  extension: ConsoleExtension
  item: ExtensionToolboxItem
}
export interface ToolInstance {
  id: string
  tool: ToolboxTool
  extension: ExtensionStatus
  cacheKey: string
  sequence: number
  trigger: HTMLElement | null
  windowSize?: { width: number; height: number }
  windowState?: 'normal' | 'maximized' | 'minimized'
  restoreState?: 'normal' | 'maximized'
}
export interface ToolActions { closeCheck: () => Promise<boolean>; cancelClose?: () => void }
const key: InjectionKey<ReturnType<typeof useToolbox>> = Symbol('toolbox')

export function useToolbox() {
  const { auth, refresh: refreshAuth } = useAuth()
  const message = useMessage()
  const catalog = shallowRef<ConsoleExtension[]>([])
  const instances = shallowRef<ToolInstance[]>([])
  const pins = ref<ToolboxPin[]>([])
  const menuOpen = ref(false)
  const localFocus = ref(false)
  const loading = ref(false)
  const openingIds = shallowRef<string[]>([])
  const error = ref('')
  const activeId = ref('')
  const minimizedId = ref('')
  const frameSelectionId = shallowRef('')
  let frameSelection: { id: string; cancel: () => void } | null = null
  const recording = shallowRef<HIDRecordingActivity | null>(null)
  const childWindowIds = shallowRef<string[]>([])
  const childWindows = createToolChildWindows(ids => { childWindowIds.value = ids })
  const windowGroups = new Map<string, ReturnType<typeof registerConsoleWindowLayer>>()
  watch([instances, childWindowIds], () => {
    for (const [id, group] of windowGroups) {
      if (!instances.value.some(instance => instance.id === id)) { group.dispose(); windowGroups.delete(id) }
    }
    for (const instance of instances.value) {
      let group = windowGroups.get(instance.id)
      if (!group) { group = registerConsoleWindowLayer(); windowGroups.set(instance.id, group) }
      group.reserve(1 + childWindowIds.value.filter(id => id === instance.id).length)
    }
  }, { flush: 'sync' })
  const mobile = ref(toolbarLauncherActive(window.innerWidth, window.innerHeight))
  const allowed = computed(() => auth.authenticated && hasPermission(auth, 'settings.view'))
  const namespace = computed(() => toolboxPinStorageKey(window.location.origin, auth.username))
  const tools = computed<ToolboxTool[]>(() => !allowed.value ? [] : catalog.value
    .filter(e => e.installed && e.enabled && e.version)
    .flatMap(extension => (extension.toolbox?.items || []).map(item => {
      const extensionName = extensionLocalizedText(
        Object.fromEntries(Object.entries(extension.i18n || {}).map(([locale, value]) => [locale, value.name])),
        currentLanguage.value,
        extension.name,
      )
      const subtitles = Object.fromEntries(Object.entries(item.i18n || {}).flatMap(([locale, value]) => (
        value.subtitle ? [[locale, value.subtitle]] : []
      )))
      return {
        id: `${extension.id}/${item.id}`, item, extension,
        title: extensionLocalizedText(Object.fromEntries(Object.entries(item.i18n || {}).map(([locale, value]) => [locale, value.title])), currentLanguage.value, item.title),
        subtitle: extensionLocalizedText(subtitles, currentLanguage.value, item.subtitle || extensionName),
      }
    }))
    .sort((a, b) => (a.item.order || 0) - (b.item.order || 0) || a.id.localeCompare(b.id)))
  const pinned = computed(() => pins.value.flatMap(pin => {
    const tool = tools.value.find(tool => tool.id === pin.toolId)
    return tool ? [{ pin, tool }] : []
  }).sort((a, b) => a.pin.order - b.pin.order || a.tool.id.localeCompare(b.tool.id)))
  const inputBlocked = computed(() => Boolean(frameSelectionId.value) || menuOpen.value || localFocus.value ||
    (mobile.value ? Boolean(activeId.value) : instances.value.some(i => i.tool.item.presentation === 'drawer' && i.windowState !== 'minimized')))
  const actions = new Map<string, ToolActions>()
  const opening = new Map<string, Promise<void>>()
  const closing = new Map<string, Promise<boolean>>()
  let generation = 0
  let sequence = 0
  let refreshPromise: Promise<void> | null = null
  let openingQueue: Promise<unknown> = Promise.resolve()

  function savePins() {
    try { localStorage.setItem(namespace.value, JSON.stringify({ schemaVersion: 2, items: pins.value })) } catch { /* In-memory preferences remain usable. */ }
  }
  function togglePin(id: string) {
    const exists = pins.value.some(p => p.toolId === id)
    pins.value = exists ? pins.value.filter(p => p.toolId !== id) : [...pins.value, { toolId: id, order: Math.max(0, ...pins.value.map(p => p.order)) + 1 }]
    savePins()
  }
  function reorderPin(sourceId: string, targetId: string) {
    const reordered = reorderToolboxPins(pins.value, sourceId, targetId)
    if (reordered === pins.value) return
    pins.value = reordered
    savePins()
  }
  function focus(id: string) {
    if (!instances.value.some(instance => instance.id === id) || (recording.value && minimizedId.value === id)) return
    cancelFrameSelection(false)
    activeId.value = id
    windowGroups.get(id)?.raise()
    if (minimizedId.value === id) minimizedId.value = ''
    instances.value = instances.value.map(i => i.id === id ? { ...i, windowState: i.windowState === 'minimized' ? i.restoreState || 'normal' : i.windowState, sequence: ++sequence } : i)
    localFocus.value = true
    if (document.pointerLockElement) void document.exitPointerLock()
    if (!childWindows.focus(id)) childWindows.activate(id)
  }
  function cancelFrameSelection(restore = true) {
    const current = frameSelection
    if (!current) return
    frameSelection = null
    frameSelectionId.value = ''
    current.cancel()
    if (restore && instances.value.some(instance => instance.id === current.id)) focus(current.id)
  }
  function beginFrameSelection(id: string, cancel: () => void) {
    if (!allowed.value || recording.value || closing.has(id) || !instances.value.some(instance => instance.id === id)) {
      throw new Error(t('toolbox.invalidated'))
    }
    cancelFrameSelection(false)
    const current = { id, cancel }
    frameSelection = current
    frameSelectionId.value = id
    activeId.value = ''
    localFocus.value = true
    if (document.pointerLockElement) void document.exitPointerLock()
    return () => {
      if (frameSelection !== current) return
      frameSelection = null
      frameSelectionId.value = ''
      if (instances.value.some(instance => instance.id === id)) focus(id)
    }
  }
  function minimizeForRecording(id: string) {
    if (!mobile.value || activeId.value !== id || !instances.value.some(instance => instance.id === id)) return
    minimizedId.value = id
    activeId.value = ''
    localFocus.value = false
    document.querySelector<HTMLElement>('.console-hid-layer')?.focus({ preventScroll: true })
  }
  function resizeWindow(id: string, size: { width: number; height: number }) {
    if (!instances.value.some(instance => instance.id === id)) return
    instances.value = instances.value.map(instance => instance.id === id ? { ...instance, windowSize: size } : instance)
  }
  function showRecordingStatus(id: string, activity: HIDRecordingActivity) {
    if (!allowed.value || !instances.value.some(instance => instance.id === id) || recording.value) {
      throw new Error(t('toolbox.invalidated'))
    }
    const current = markRaw(activity)
    recording.value = current
    minimizedId.value = id
    activeId.value = ''
    localFocus.value = false
    document.querySelector<HTMLElement>('.console-hid-layer')?.focus({ preventScroll: true })
    return () => {
      if (recording.value !== current) return
      recording.value = null
      if (instances.value.some(instance => instance.id === id) && minimizedId.value === id) focus(id)
    }
  }
  function registerChildWindow(id: string, child: ToolChildWindow) {
    if (!allowed.value || closing.has(id) || !instances.value.some(instance => instance.id === id)) throw new Error(t('toolbox.invalidated'))
    const unregister = childWindows.register(id, markRaw(child))
    let disposed = false
    return {
      layer: computed(() => { childWindowIds.value; return windowLayer(id) + (childWindows.index(id, child) + 1) * 2 }),
      active: computed(() => { childWindowIds.value; return windowActive(id) && activeId.value === id && childWindows.active(id) === child }),
      blocked: computed(() => { childWindowIds.value; return childWindows.blocked(id, child) }),
      visible: computed(() => instances.value.some(instance => instance.id === id && instance.windowState !== 'minimized') && minimizedId.value !== id && frameSelectionId.value !== id && (!mobile.value || activeId.value === id)),
      activate: () => {
        if (disposed || closing.has(id)) return
        if (childWindows.focus(id, false, child)) return
        const raise = activeId.value !== id || childWindows.active(id) !== child
        activeId.value = id
        localFocus.value = true
        windowGroups.get(id)?.raise()
        if (raise) {
          instances.value = instances.value.map(instance => instance.id === id ? { ...instance, sequence: ++sequence } : instance)
          childWindows.activate(id, child)
        }
      },
      attention: () => { childWindows.focus(id, true, child) },
      closeChildren: (force = false) => childWindows.close(id, child, force),
      dispose: () => {
        if (disposed) return
        disposed = true
        unregister()
        if (!closing.has(id) && minimizedId.value !== id && instances.value.some(instance => instance.id === id)) {
          if (child.owner) child.owner.focus(false)
          else focus(id)
        }
      },
    }
  }
  function windowBlocked(id: string) { childWindowIds.value; return childWindows.blocked(id) }
  function childWindowFocused(id: string) { childWindowIds.value; return Boolean(childWindows.active(id)) }
  function windowActive(id: string) { return windowGroups.get(id)?.active.value || false }
  function windowLayer(id: string) {
    return windowGroups.get(id)?.layer.value || CONSOLE_WINDOW_LAYER
  }
  function setWindowState(id: string, state: 'normal' | 'maximized' | 'minimized') {
    if (windowBlocked(id)) { childWindows.focus(id, true); return }
    instances.value = instances.value.map(instance => instance.id === id ? { ...instance, windowState: state, restoreState: state === 'minimized' ? instance.windowState === 'maximized' ? 'maximized' : 'normal' : instance.restoreState } : instance)
    if (state === 'minimized') {
      if (activeId.value === id) activeId.value = [...instances.value].filter(instance => instance.windowState !== 'minimized').sort((a, b) => b.sequence - a.sequence)[0]?.id || ''
      localFocus.value = false
      document.querySelector<HTMLElement>('.console-hid-layer')?.focus({ preventScroll: true })
    } else focus(id)
  }
  function finishOpening(id: string) {
    openingIds.value = openingIds.value.filter(openingId => openingId !== id)
  }
  async function closeNow(id: string, force: boolean) {
    const instance = instances.value.find(i => i.id === id)
    if (!instance) return true
    if (frameSelectionId.value === id) cancelFrameSelection(false)
    if (!force && actions.has(id) && !await actions.get(id)!.closeCheck()) return false
    if (!await childWindows.close(id, null, force)) return false
    instances.value = instances.value.filter(i => i.id !== id)
    finishOpening(id)
    if (minimizedId.value === id) minimizedId.value = ''
    actions.delete(id)
    if (activeId.value === id) activeId.value = [...instances.value].filter(instance => instance.windowState !== 'minimized' && minimizedId.value !== instance.id).sort((a, b) => b.sequence - a.sequence)[0]?.id || ''
    localFocus.value = false
    if (!force) {
      if (instance.trigger?.isConnected) instance.trigger.focus()
      else document.querySelector<HTMLElement>('.console-hid-layer')?.focus()
    }
    return true
  }
  function close(id: string, force = false): Promise<boolean> {
    const pending = closing.get(id)
    if (pending && !force) return pending
    if (pending && force) actions.get(id)?.cancelClose?.()
    const request = closeNow(id, force).finally(() => { if (closing.get(id) === request) closing.delete(id) })
    closing.set(id, request)
    return request
  }
  function closeAll() {
    for (const id of instances.value.map(instance => instance.id)) void close(id, true)
  }
  function acceptCatalog(next: ConsoleExtension[]) {
    catalog.value = next
    invalidateToolResources(allowed.value ? next : [])
    error.value = ''
    const wanted = new Map(tools.value.map(tool => [tool.id, tool]))
    for (const instance of instances.value) {
      const tool = wanted.get(instance.id)
      if (tool && toolCacheKey(tool.extension, tool.item) === instance.cacheKey) continue
      void close(instance.id, true)
      message.info(t('toolbox.invalidated'))
    }
    // Disabled extensions retain their pins; successful catalogs prove removals.
    const existingIds = new Set(next.filter(e => e.installed).flatMap(e => (e.toolbox?.items || []).map(i => `${e.id}/${i.id}`)))
    const failedIds = new Set(next.filter(e => e.error).map(e => e.id))
    pins.value = pins.value.filter(p => existingIds.has(p.toolId) || failedIds.has(p.toolId.split('/')[0]!))
    savePins()
  }
  async function refresh() {
    if (!allowed.value) return
    if (refreshPromise) return refreshPromise
    const current = generation
    loading.value = true
    refreshPromise = (async () => {
      try {
        const next = await api.getConsoleExtensions()
        if (generation === current) acceptCatalog(next)
      } catch (reason) {
        if (generation === current) error.value = extensionHostErrorText(reason, t)
      } finally {
        if (generation === current) loading.value = false
        refreshPromise = null
        if (generation !== current && allowed.value) void refresh()
      }
    })()
    return refreshPromise
  }
  async function openNow(id: string, trigger: HTMLElement | null, current: number) {
    if (!allowed.value || current !== generation) return
    menuOpen.value = false
    const existing = instances.value.find(i => i.id === id)
    if (existing) { focus(id); return }
    const tool = tools.value.find(t => t.id === id)
    if (!tool) return
    if (tool.item.presentation === 'drawer') {
      const drawer = instances.value.find(i => i.tool.item.presentation === 'drawer')
      if (drawer && !await close(drawer.id)) return
    }
    try {
      const extension = await api.getExtension(tool.extension.id)
      if (current !== generation || !allowed.value) return
      const item = extension.toolbox?.items.find(i => `${extension.id}/${i.id}` === id)
      if (!extension.enabled || !item || toolCacheKey(extension, item) !== toolCacheKey(tool.extension, tool.item)) {
        await refresh()
        message.error(t('toolbox.invalidated'))
        return
      }
      const updatedTool = { ...tool, extension, item }
      instances.value = [...instances.value, { id, tool: updatedTool, extension, trigger, sequence: ++sequence, cacheKey: toolCacheKey(extension, item) }]
      focus(id)
    } catch (reason) {
      message.error(extensionHostErrorText(reason, t, id =>
        id === tool.extension.id ? tool.extension.name : id))
    }
  }
  function open(id: string, trigger: HTMLElement | null = document.activeElement instanceof HTMLElement ? document.activeElement : null) {
    const existing = opening.get(id)
    if (existing) return existing
    if (instances.value.some(instance => instance.id === id)) {
      focus(id)
      return Promise.resolve()
    }
    const current = generation
    openingIds.value = [...openingIds.value, id]
    const request = openingQueue.then(() => openNow(id, trigger, current))
    openingQueue = request.catch(() => undefined)
    opening.set(id, request)
    const finish = () => {
      opening.delete(id)
      if (!instances.value.some(instance => instance.id === id)) finishOpening(id)
    }
    void request.then(finish, finish)
    return request
  }
  function registerActions(id: string, value: ToolActions) {
    actions.set(id, value)
    return () => { if (actions.get(id) === value) actions.delete(id) }
  }
  function resize() { mobile.value = toolbarLauncherActive(window.innerWidth, window.innerHeight) }
  function resume() { if (document.visibilityState === 'visible') { void refreshAuth(); void refresh() } }
  function onLocalFocus(event: Event) {
    const target = event.target
    if (!(target instanceof Element)) return
    if (target.closest('[data-toolbox-local]')) {
      localFocus.value = true
      if (document.pointerLockElement) void document.exitPointerLock()
    } else if (target.closest('.console-hid-layer, .console-stage')) localFocus.value = false
  }
  watch([() => auth.username, allowed, () => auth.permissions.join(',')], () => {
    generation++
    cancelFrameSelection(false)
    instances.value = []
    openingIds.value = []
    minimizedId.value = ''
    recording.value = null
    childWindows.clear()
    actions.clear()
    catalog.value = []
    menuOpen.value = localFocus.value = false
    invalidateToolResources([])
    try { pins.value = allowed.value ? parseToolboxPins(localStorage.getItem(namespace.value)) : [] } catch { pins.value = [] }
    void refresh()
  }, { immediate: true })
  onMounted(() => {
    document.addEventListener('visibilitychange', resume)
    window.addEventListener('online', resume)
    window.addEventListener('resize', resize)
    window.addEventListener('onekvm:extensions-changed', resume)
    document.addEventListener('pointerdown', onLocalFocus, true)
    document.addEventListener('focusin', onLocalFocus, true)
  })
  onBeforeUnmount(() => {
    cancelFrameSelection(false)
    generation++
    recording.value = null
    childWindows.clear()
    for (const group of windowGroups.values()) group.dispose()
    windowGroups.clear()
    invalidateToolResources([])
    document.removeEventListener('visibilitychange', resume)
    window.removeEventListener('online', resume)
    window.removeEventListener('resize', resize)
    window.removeEventListener('onekvm:extensions-changed', resume)
    document.removeEventListener('pointerdown', onLocalFocus, true)
    document.removeEventListener('focusin', onLocalFocus, true)
  })
  const toolbox = reactive({ allowed, tools, instances, pins, pinned, menuOpen, localFocus, inputBlocked, loading, openingIds, error, activeId, minimizedId, frameSelectionId, recording, childWindowIds,
    refresh, acceptCatalog, togglePin, reorderPin, open, focus, close, closeAll, beginFrameSelection, cancelFrameSelection, minimizeForRecording, showRecordingStatus, registerChildWindow,
    focusChildWindow: childWindows.focus, windowLayer, windowActive, windowBlocked, childWindowFocused, setWindowState, resizeWindow, finishOpening, registerActions })
  provide(key, toolbox)
  return toolbox
}

export function useToolboxContext() {
  const toolbox = inject(key)
  if (!toolbox) throw new Error('Toolbox workspace is missing')
  return toolbox
}
