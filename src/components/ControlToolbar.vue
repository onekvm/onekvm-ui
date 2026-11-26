<script setup lang="ts">
import { useAsyncDialog } from '@/composables/useAsyncDialog'
import { cloudDeviceName, serviceURL } from '@/api/service-url'
import { computed, h, nextTick, onBeforeUnmount, onMounted, provide, ref, shallowRef, useTemplateRef, watch } from 'vue'
import {
  Bell,
  Camera,
  Check,
  CircleQuestionMark,
  CircleUserRound,
  Command,
  Disc3,
  ArrowBigUpDash,
  ArrowDownUp,
  FolderSync,
  HardDrive,
  GripVertical,
  Gamepad2,
  Hash,
  Keyboard,
  Languages,
  Layers,
  LogOut,
  Activity,
  Maximize,
  Minimize,
  Monitor,
  MousePointer2,
  Palette,
  Pencil,
  Power,
  Settings,
  TextCursorInput,
  Server,
  UserRound,
  Volume2,
} from '@/icons'
import { NIcon, NTooltip, useMessage, type DialogReactive, type DropdownOption } from 'naive-ui'

import { api, type KeyboardLayout, type KeyboardShortcut, type MSDStatus, type OneKVMStatus, type ToolbarIconId } from '@/api/client'
import type { BrowserISOProgress } from '@/lib/browser-iso'
import { type MouseMode } from '@/composables/useMouse'
import { useOverlayMount } from '@/composables/useOverlayMount'
import { usePerformanceDock } from '@/composables/usePerformanceDock'
import { useToolbarPinMotion } from '@/composables/useToolbarPinMotion'
import { useJellyAnimation } from '@/composables/useJellyAnimation'
import type { VideoFit, VideoRotation } from '@/lib/video-fit'
import { effectiveVideoCodec } from '@/lib/video-transport'
import { currentLanguage, languageOptions, setLanguage, t } from '@/i18n/runtime'
import ToolboxMenu from './toolbox/ToolboxMenu.vue'
import PinnedTools from './toolbox/PinnedTools.vue'
import ToolbarCollectionMenu from './ToolbarCollectionMenu.vue'
import ToolbarIconSlot from './ToolbarIconSlot.vue'
import { useToolboxContext } from '@/composables/useToolbox'
import { toolbarItemsFor } from '@/extensions/pluginUi'
import { hidIndicatorState } from '@/lib/hid-status'
import { clientModifierNames, MAGIC_KEY_CODES, magicKeyLabel, sanitizeMagicKey, type ChordNameSet } from '@/lib/keyboard-magic'
import { USB_GAMEPAD_UI_ENABLED } from '@/lib/ui-features'
import { dismissControlOverlays } from '@/lib/overlay-target'
import { anchoredProblem, problemAnchors } from '@/lib/console-problem-anchor'
import { appliedFrameCropNotice, displayedCropEdges, savedFrameCropNotice, type FrameCropNotice } from '@/lib/frame-crop-notice'
import { sameFrameArea, type FrameArea } from '@/lib/frame-area'
import type { ConsoleProblemAnchor } from '@/lib/console-problems'
import { resolveConsoleSubtitle } from '@/lib/console-title'
import { isKeyboardActionToolbarIcon, isRootOnlyToolbarIcon, isToolbarIconId, normalizeToolbarIcons, setToolbarIconPlacement, toolbarIconCollectable, toolbarIconHidden, toolbarIconPlacement, toolbarIconRemoved } from '@/lib/toolbar-icons'
import { machineDisplayName } from '@/lib/machine'
import { onekvm, type InputActivity, type TransportState } from '@/lib/onekvm'
import { sendShortcut, shortcutChordLabel } from '@/lib/keyboard-shortcuts'
import { useThemeMenu } from '@/composables/useThemeMenu'
import { hasPermission } from '@/build'
import { useAuth } from '@/composables/useAuth'
import { toolbarItemLabelKey, useToolbarLayout } from '@/composables/useToolbarLayout'
import { useToolbarItemDrag } from '@/composables/useToolbarItemDrag'
import { useToolbarContextMenu } from '@/composables/useToolbarContextMenu'
import { useToolbarFolderOptions } from '@/composables/useToolbarFolderOptions'
import { MAX_TOOLBAR_FOLDERS, groupToolbarItems, isToolbarSeparator, moveToolbarItem, removeToolbarFolder, setToolbarItemLabel, toolbarFolderFor, upsertToolbarFolder, visibleToolbarSeparators } from '@/lib/toolbar-layout'
import type { ToolbarFolder } from '@/api/client'
import ToolbarFolderDialog from './ToolbarFolderDialog.vue'

import {
  clampToolbarPosition,
  parseToolbarDock,
  parseToolbarLauncher,
  previewToolbarSnap,
  toolbarSnapHintI18nKey,
  resolveToolbarLauncherPosition,
  snapToolbarDock,
  dockedToolbarBox,
  floatingToolbarHideEdge,
  launcherHideEdge,
  toolbarGrabOffset,
  toolbarHandleVisible as handleVisibleForDock,
  toolbarHideOffset,
  toolbarLauncherActive,
  toolbarLauncherMenuAlign,
  toolbarMenuPlacement,
  toolbarMorphDuration,
  toolbarMorphEase,
  toolbarMorphFromRects,
  toolbarMorphKeyframes,
  toolbarMorphNeeded,
  toolbarMorphOriginInLast,
  toolbarRevealHotspot,
  TOOLBAR_AUTO_HIDE_MS,
  TOOLBAR_DOCK_KEY,
  TOOLBAR_DRAG_THRESHOLD_PX,
  TOOLBAR_LAUNCHER_KEY,
  TOOLBAR_LAUNCHER_PEEK_PX,
  TOOLBAR_LAUNCHER_PX,
  TOOLBAR_LAUNCHER_QUERY,
  type ToolbarBox,
  type ToolbarDock,
  type ToolbarDockState,
  type ToolbarHideEdge,
  type ToolbarLauncherPosition,
  type ToolbarOrigin,
  type ToolbarSnapPreview,
} from '@/lib/toolbar-dock'

import DisplaySettingsPopover from './DisplaySettingsPopover.vue'
import KeyboardControlPopover from './KeyboardControlPopover.vue'
import KeyboardTextWindow from './KeyboardTextWindow.vue'
import KeyboardChordIcon from './KeyboardChordIcon'
import GamepadPopover from './GamepadPopover.vue'
import { Pencil as CalibrationMark } from '@/icons'
import MouseSettingsPopover from './MouseSettingsPopover.vue'
import PowerControlPopover from './PowerControlPopover.vue'
import NotificationCenterPopover from './NotificationCenterPopover.vue'
import { useNotifications } from '@/composables/useNotifications'
import HddActivityIndicator from './HddActivityIndicator.vue'
import AudioPopover from './AudioPopover.vue'
import CameraPopover from './CameraPopover.vue'
import ConsoleProblemPopover from './ConsoleProblemPopover.vue'
import AnchoredToolbarPopover from './AnchoredToolbarPopover.vue'
import FrameCalibration from './FrameCalibration.vue'
import FrameCropNoticeContent from './FrameCropNoticeContent.vue'
import { cameraShare } from '@/lib/camera-share'
import MediaTransferIndicator from './MediaTransferIndicator.vue'
import type { MediaTransferState } from '@/lib/media-transfer'
import ControlOverlay from './ControlOverlay.vue'
import ConsoleBrandCopy from './ConsoleBrandCopy.vue'
import CloudBackButton from './CloudBackButton.vue'

const props = defineProps<{
  state: TransportState
  pipActive: boolean
  pipBusy: boolean
  pipSupported: boolean
  canSettings: boolean
  canChangeVideo: boolean
  canPower: boolean
  brandBadge: string
  consoleTitle: string
  username: string
  mouseMode: MouseMode
  ipadPageSwipe?: boolean
  scrollInterval: number
  mouseReportRate: number
  hideLocalCursor?: boolean
  trackpad?: boolean
  videoFit: VideoFit
  videoRotation: VideoRotation
  status: OneKVMStatus | null
  displayedCrop: FrameArea | null
  msdStatus: MSDStatus | null
  browserIsoProgress?: BrowserISOProgress | null
  mediaTransfer: MediaTransferState
  canvasWidth: number
  canvasHeight: number
  videoFps: number
  videoBitrate: number
  fullscreen: boolean
  performanceOpen: boolean
  rightControlAsMeta: boolean
  swapCommandCtrl: boolean
  magicKey: string
  keyboardLayout: KeyboardLayout
  userShortcuts: KeyboardShortcut[]
  deviceShortcuts: KeyboardShortcut[]
  concealLauncher?: boolean
}>()

const configuredCrop = computed(() => props.status?.hid.active_area)
const areaAdjusted = computed(() => Boolean(props.displayedCrop))
const calibrating = ref(false)
const cropNotice = shallowRef<FrameCropNotice | null>(null)
const restoringCrop = ref(false)
const cropRestoreFailed = ref(false)
const cropEdges = computed(() => {
  const area = props.displayedCrop
  return appliedFrameCropNotice(cropNotice.value, configuredCrop.value, area)
    ? displayedCropEdges(area, props.videoRotation)
    : null
})
const cropEdgeMessage = computed(() => {
  switch (cropEdges.value) {
    case 'left': return t('mouse.autoCropLeft', 'The black bar on the left is hidden.')
    case 'right': return t('mouse.autoCropRight', 'The black bar on the right is hidden.')
    case 'top': return t('mouse.autoCropTop', 'The black bar at the top is hidden.')
    case 'bottom': return t('mouse.autoCropBottom', 'The black bar at the bottom is hidden.')
    case 'leftRight': return t('mouse.autoCropLeftRight', 'The black bars on the left and right are hidden.')
    case 'topBottom': return t('mouse.autoCropTopBottom', 'The black bars at the top and bottom are hidden.')
    default: return ''
  }
})

function dismissCropNotice() {
  if (cropNotice.value) cropNotice.value = { ...cropNotice.value, dismissed: true }
}

function finishFrameCalibration(area: FrameArea | null, automatic: boolean) {
  cropRestoreFailed.value = false
  cropNotice.value = savedFrameCropNotice(cropNotice.value, area, automatic)
}

async function restoreFullFrame() {
  if (restoringCrop.value) return
  restoringCrop.value = true
  cropRestoreFailed.value = false
  try {
    await api.saveActiveArea(null)
    finishFrameCalibration(null, false)
  } catch {
    cropRestoreFailed.value = true
  } finally {
    restoringCrop.value = false
  }
}

watch(configuredCrop, (next, previous) => {
  const notice = cropNotice.value
  if (notice && sameFrameArea(notice.area, previous) && !sameFrameArea(notice.area, next)) cropNotice.value = null
})

const emit = defineEmits<{
  settings: []
  account: []
  logout: []
  keyboard: []
  media: []
  'restore-media-transfer': []
  fullscreen: []
  'picture-in-picture': []
  'update:performanceOpen': [open: boolean, event?: MouseEvent]
  'update:rightControlAsMeta': [enabled: boolean]
  'update:swapCommandCtrl': [enabled: boolean]
  'update:magicKey': [key: string]
  'edit-user-shortcuts': []
  overlay: [visible: boolean]
  dock: [dock: ToolbarDock]
  'update:mouseMode': [mode: MouseMode]
  'update:ipadPageSwipe': [enabled: boolean]
  'update:scrollInterval': [interval: number]
  'update:mouseReportRate': [rate: number]
  'update:hideLocalCursor': [hidden: boolean]
  'update:trackpad': [open: boolean]
  'update:videoFit': [fit: VideoFit]
  'update:videoRotation': [rotation: VideoRotation]
}>()

type DeviceState = 'ready' | 'waiting' | 'error'
type MenuName = 'display' | 'mouse' | 'keyboard' | 'gamepad' | 'power' | 'audio' | 'camera' | 'notifications' | 'language' | 'account'
const dialog = useAsyncDialog()
const overlayTo = useOverlayMount()
const message = useMessage()
type PowerAction = 'on' | 'off' | 'reset'
const powerAction = ref<PowerAction | null>(null)
const HDD_INDICATOR_KEY = 'onekvm.hddIndicator'
const showHddIndicator = shallowRef(readHddIndicatorPreference())
const hddIndicatorVisible = computed(() => showHddIndicator.value
  && Boolean(props.status?.power?.available)
  && typeof props.status?.power?.hdd_led === 'boolean')

function readHddIndicatorPreference() {
  try { return localStorage.getItem(HDD_INDICATOR_KEY) === '1' } catch { return false }
}

function updateHddIndicatorPreference(show: boolean) {
  showHddIndicator.value = show
  try { localStorage.setItem(HDD_INDICATOR_KEY, show ? '1' : '0') } catch { /* Display remains usable without browser storage. */ }
}

const openMenu = ref<MenuName | null>(null)
const toolbox = useToolboxContext()
const { unread: unreadNotifications } = useNotifications()
const unreadNotificationsLabel = computed(() => unreadNotifications.value > 99 ? '99+' : String(unreadNotifications.value))
const { auth } = useAuth()
const canArrangeToolbar = computed(() => hasPermission(auth, 'settings.manage'))
const toolbarLayout = useToolbarLayout(() => props.status?.identity)
provide(toolbarItemLabelKey, toolbarLayout.labelShown)
/** Items without their own text setting follow the toolbar-wide one. */
const defaultLabelAttr = computed(() => toolbarLayout.layout.value.toolbar_show_labels ? '' : undefined)
const labelAttr = (id: string) => toolbarLayout.labelShown(id) ? '' : undefined
function setItemLabel(id: string, show: boolean) {
  void toolbarLayout.save(layout => setToolbarItemLabel(layout, id, show))
}
const folderOptions = useToolbarFolderOptions()
const folderOpen = ref('')
const folderEditorOpen = ref(false)
const editingFolder = shallowRef<ToolbarFolder | null>(null)
const folderTargets = shallowRef<Record<string, HTMLElement | null>>({})
const toolbarContext = useToolbarContextMenu({
  canArrange: () => canArrangeToolbar.value && !toolbarLayout.saving.value,
  canCreateFolder: () => toolbarLayout.folders.value.length < MAX_TOOLBAR_FOLDERS,
  createFolder: () => openFolderEditor(),
  editFolder: id => openFolderEditor(toolbarLayout.folders.value.find(folder => folder.id === id) ?? null),
  removeFolder: id => {
    setFolderOpen(id, false)
    const order = toolbarLayout.order.value
    void toolbarLayout.save(layout => removeToolbarFolder(layout, id, order))
  },
  addSeparator: before => {
    const id = `separator:${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    const order = [...toolbarLayout.order.value]
    const index = before ? order.indexOf(before) : -1
    order.splice(index < 0 ? order.length : index, 0, id)
    void toolbarLayout.save(layout => ({ ...layout, toolbar_order: order }))
  },
  removeSeparator: id => { void toolbarLayout.save(layout => ({ ...layout, toolbar_order: toolbarLayout.order.value.filter(item => item !== id) })) },
  iconPlacement: id => isToolbarIconId(id) && !isRootOnlyToolbarIcon(id) ? toolbarIconPlacement(toolbarLayout.layout.value.toolbar_icons, id) : undefined,
  iconCollectable: id => isToolbarIconId(id) && toolbarIconCollectable(id),
  setIconPlacement: (id, placement) => {
    if (isToolbarIconId(id)) void toolbarLayout.save(layout => ({ ...layout, toolbar_icons: setToolbarIconPlacement(layout.toolbar_icons, id, placement) }))
  },
  itemLabel: id => id && !isToolbarSeparator(id) ? toolbarLayout.labelShown(id) : undefined,
  setItemLabel,
})
const toolbarSeparators = computed(() => {
  const visible = new Set(toolbarLayout.order.value.filter(id => {
    if (id.startsWith('folder:')) return true
    if (id === 'settings' && !props.canSettings) return false
    return !folderForItem(id) && folderItemAvailable(id)
  }))
  return visibleToolbarSeparators(toolbarLayout.order.value, visible)
})
const itemDrag = useToolbarItemDrag({
  enabled: () => canArrangeToolbar.value && !toolbarLayout.saving.value && !toolbarContext.locked.value,
  order: () => toolbarLayout.order.value,
  folderItems: id => toolbarLayout.folders.value.find(folder => folder.id === id)?.items ?? [],
  vertical: () => toolbarVertical.value || toolbarLauncher.value,
  openFolder: id => setFolderOpen(id, true),
  canCreateFolder: () => toolbarLayout.folders.value.length < MAX_TOOLBAR_FOLDERS,
  commit: (item, target) => {
    const order = toolbarLayout.order.value
    const folder: ToolbarFolder = { id: `folder-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, name: t('toolbar.folders.defaultName', 'Folder'), icon: 'Folder', items: [] }
    void toolbarLayout.save(layout => target.merge
      ? groupToolbarItems(layout, item, target.merge, folder, order)
      : moveToolbarItem(layout, item, target, order))
  },
})
watch([folderOpen, folderEditorOpen, itemDrag.dragging, toolbarContext.show], () => { emitToolbarOverlay(); armToolbarHide() })
function openToolbarContext(event: MouseEvent) {
  // The phone toolbar sheet stays open so the menu stays beside the icon it acts on.
  dismissOverlays({ keepLauncher: true })
  toolbarContext.open(event)
}
// Keeps the collection or folder open so several icons can be restored in turn.
function openMenuItemContext(event: MouseEvent) {
  if (openMenu.value !== null) openMenu.value = null
  toolbarContext.open(event, { menu: true })
}
function openKeyboardActionContext(event: MouseEvent, id: ToolbarIconId) {
  toolbarContext.open(event, { id, menu: true })
}
function folderForItem(id: string) { return toolbarFolderFor(toolbarLayout.folders.value, id) }
function setFolderTarget(id: string, target: HTMLElement | null) { folderTargets.value = { ...folderTargets.value, [id]: target } }
function setFolderOpen(id: string, open: boolean) {
  if (open) { collectionMenuOpen.value = false; folderOpen.value = id }
  else if (folderOpen.value === id) folderOpen.value = ''
}
function openFolderEditor(folder: ToolbarFolder | null = null) {
  dismissOverlays()
  editingFolder.value = folder
  folderEditorOpen.value = true
}
async function saveFolder(folder: ToolbarFolder) {
  if (await toolbarLayout.save(layout => upsertToolbarFolder(layout, folder))) folderEditorOpen.value = false
}
function onPinnedToolActivate() {
  folderOpen.value = ''
  setLauncherMenuOpen(false)
}
function folderItemAvailable(id: string) {
  if (id === 'collection') return collectedIcons.value.length > 0
  if (id.startsWith('tool:')) return toolbox.pinned.some(({ tool }) => `tool:${tool.id}` === id)
  if (id === 'gamepad') return USB_GAMEPAD_UI_ENABLED && Boolean(props.status?.hid?.gamepad)
  if (id === 'audio' && !audioControlAvailable.value) return false
  if (id === 'camera' && !cameraAvailable.value) return false
  if (id === 'toolbox' && !toolbox.allowed) return false
  return normalizeToolbarIcons(toolbarLayout.layout.value.toolbar_icons).some(icon => icon.id === id && !icon.hidden)
}
function folderItemCount(folder: ToolbarFolder) { return folder.items.filter(folderItemAvailable).length }
function toolbarItemTarget(id: ToolbarIconId) {
  // Removed icons have no place to go, so their slot stays hidden.
  if (toolbarIconRemoved(toolbarLayout.layout.value.toolbar_icons, id)) return null
  const folder = !toolbarIconHidden(toolbarLayout.layout.value.toolbar_icons, id) && folderForItem(id)
  return folder ? folderTargets.value[folder.id] ?? null : collectedIconsTarget.value
}
function toolbarItemOrder(id: string) {
  const folder = folderForItem(id)
  return folder ? (folder.items.indexOf(id) + 1) * 2 : (toolbarLayout.order.value.indexOf(id) + 1) * 2 + 10
}
const pinnedOverflowOpen = ref(false)
const collectionMenuOpen = shallowRef(false)
const collectedIconsTarget = shallowRef<HTMLElement | null>(null)
const mouseLed = ref<HTMLElement | null>(null)
const keyboardLed = ref<HTMLElement | null>(null)
const gamepadLed = ref<HTMLElement | null>(null)
const toolbarEl = ref<HTMLElement | null>(null)
const performanceDock = usePerformanceDock()
const performanceTarget = shallowRef<HTMLElement | null>(null)
const trayEl = shallowRef<HTMLElement | null>(null)
const brandLogoJelly = ref(false)
useJellyAnimation(brandLogoJelly)
const BRAND_LOGO_CLICK_GAP_MS = 800
let brandLogoClicks = 0
let brandLogoLastClick = 0
const toolbarDock = ref<ToolbarDockState>(parseToolbarDock(localStorage.getItem(TOOLBAR_DOCK_KEY)))
const toolbarDragging = ref(false)
const toolbarMorphing = ref(false)
const toolbarLiftPending = ref(false)
useToolbarPinMotion(toolbarEl, trayEl, () => `${performanceDock.docked.value}:${performanceDock.visible.value}:${performanceDock.dragging.value}:${hddIndicatorVisible.value}:${toolbox.pinned.map(({ tool }) => tool.id).join(',')}`, () => !toolbarDragging.value && !toolbarMorphing.value && !itemDrag.dragging.value)
const toolbarSnapHint = ref<ToolbarSnapPreview>(null)
const toolbarSnapHintText = computed(() => {
  if (!toolbarSnapHint.value) return ''
  const key = toolbarSnapHintI18nKey(toolbarSnapHint.value)
  return t(key, key)
})
const viewport = ref({ width: window.innerWidth, height: window.innerHeight })
const toolbarLauncher = shallowRef(toolbarLauncherActive(window.innerWidth, window.innerHeight))
const launcherMenuOpen = shallowRef(false)
const launcherPos = ref<ToolbarLauncherPosition>(
  resolveToolbarLauncherPosition(
    parseToolbarLauncher(localStorage.getItem(TOOLBAR_LAUNCHER_KEY)),
    window.innerWidth,
    window.innerHeight,
  ),
)
let toolbarPointerId: number | null = null
let toolbarGrab = { x: 0, y: 0 }
let toolbarDragOffset = { x: 0, y: 0 }
let toolbarDragMoved = false
let toolbarDragReady = false
let toolbarDragPoint = { x: 0, y: 0 }
let toolbarMorphAnimation: Animation | null = null
let toolbarMorphToken = 0
let toolbarMorphFirst: ToolbarBox | null = null
let toolbarMorphExpand = false
let toolbarMorphOrigin: ToolbarOrigin = { x: 0, y: 0 }
let toolbarGrabSource: { selector: '.toolbar-handle' | '.toolbar-spacer' | '.toolbar-launcher' | '.brand'; fx: number; fy: number } | null = null
const toolbarPin = ref<ToolbarBox | null>(null)
const hideEdge = ref<ToolbarHideEdge | null>(null)
const edgeHidden = ref(false)
const pointerOnToolbarChrome = ref(false)
const toolbarSize = ref({ width: 0, height: 0 })
let toolbarHideTimer = 0
let launcherMedia: MediaQueryList | undefined

const toolbarVertical = computed(
  () => !toolbarLauncher.value && !toolbarDragging.value && (toolbarDock.value.dock === 'left' || toolbarDock.value.dock === 'right'),
)
watch([performanceTarget, toolbarEl, toolbarLauncher], ([target, toolbar, launcher]) => {
  performanceDock.register(launcher ? null : target, launcher ? null : toolbar)
}, { flush: 'post', immediate: true })
const toolbarCompact = computed(
  () => toolbarLauncher.value || toolbarDragging.value || toolbarDock.value.dock === 'float' || toolbarVertical.value,
)
const toolbarHandleVisible = computed(() =>
  !toolbarLauncher.value && handleVisibleForDock(toolbarDock.value.dock, toolbarDragging.value),
)
const launcherAlign = computed(() =>
  toolbarLauncherMenuAlign(
    launcherPos.value.x,
    launcherPos.value.y,
    viewport.value.width,
    viewport.value.height,
  ),
)
const launcherLogoStyle = computed(() => ({
  transformOrigin: launcherPos.value.x + TOOLBAR_LAUNCHER_PX / 2 < viewport.value.width / 2
    ? 'left bottom'
    : 'right bottom',
}))
const menuPlacement = computed(() => {
  if (!toolbarLauncher.value) return toolbarMenuPlacement(toolbarDock.value.dock)
  return launcherAlign.value.above ? 'top-end' : 'bottom-end'
})
const launcherTrayClass = computed(() => ({
  'is-centered': true,
}))
const toolbarClass = computed(() => ({
  'has-context-menu': toolbarContext.show.value,
  'has-text-labels': toolbarLayout.showLabels.value,
  'is-item-dragging': itemDrag.dragging.value,
  'is-launcher': toolbarLauncher.value,
  'is-launcher-open': toolbarLauncher.value && launcherMenuOpen.value,
  'is-launcher-concealed': toolbarLauncher.value && props.concealLauncher,
  'is-floating': toolbarLauncher.value || toolbarDock.value.dock === 'float' || toolbarDragging.value,
  'is-docked-bottom': !toolbarLauncher.value && toolbarDock.value.dock === 'bottom' && !toolbarDragging.value,
  'is-docked-left': !toolbarLauncher.value && toolbarDock.value.dock === 'left' && !toolbarDragging.value,
  'is-docked-right': !toolbarLauncher.value && toolbarDock.value.dock === 'right' && !toolbarDragging.value,
  'is-vertical': toolbarVertical.value,
  'is-compact': toolbarCompact.value,
  'is-dragging': toolbarDragging.value,
  'is-morphing': toolbarMorphing.value,
  'is-lifting': toolbarLiftPending.value,
  'is-pinned': toolbarPin.value !== null,
  'is-edge-hidden': edgeHidden.value && hideEdge.value !== null,
}))
const toolbarStyle = computed(() => {
  if (toolbarLauncher.value) {
    const offset = edgeHidden.value && hideEdge.value
      ? toolbarHideOffset(
        hideEdge.value,
        launcherPos.value.x,
        launcherPos.value.y,
        TOOLBAR_LAUNCHER_PX,
        TOOLBAR_LAUNCHER_PX,
        viewport.value.width,
        viewport.value.height,
        TOOLBAR_LAUNCHER_PEEK_PX,
      )
      : { x: 0, y: 0 }
    return {
      left: `${launcherPos.value.x}px`,
      top: `${launcherPos.value.y}px`,
      '--toolbar-hide-x': `${offset.x}px`,
      '--toolbar-hide-y': `${offset.y}px`,
    }
  }
  if (toolbarPin.value) {
    return {
      left: `${toolbarPin.value.left}px`,
      top: `${toolbarPin.value.top}px`,
      width: `${toolbarPin.value.width}px`,
      height: `${toolbarPin.value.height}px`,
    }
  }
  if (!toolbarDragging.value && toolbarDock.value.dock !== 'float') return undefined
  const offset = edgeHidden.value && hideEdge.value
    ? toolbarHideOffset(
      hideEdge.value,
      toolbarDock.value.x,
      toolbarDock.value.y,
      toolbarSize.value.width,
      toolbarSize.value.height,
      viewport.value.width,
      viewport.value.height,
    )
    : { x: 0, y: 0 }
  return {
    left: `${toolbarDock.value.x}px`,
    top: `${toolbarDock.value.y}px`,
    '--toolbar-hide-x': `${offset.x}px`,
    '--toolbar-hide-y': `${offset.y}px`,
  }
})

const revealHotspotStyle = computed(() => {
  if (!hideEdge.value || !edgeHidden.value) return undefined
  const box = toolbarLauncher.value
    ? toolbarRevealHotspot(
      hideEdge.value,
      launcherPos.value.x,
      launcherPos.value.y,
      TOOLBAR_LAUNCHER_PX,
      TOOLBAR_LAUNCHER_PX,
      viewport.value.width,
      viewport.value.height,
      TOOLBAR_LAUNCHER_PX,
    )
    : toolbarRevealHotspot(
      hideEdge.value,
      toolbarDock.value.x,
      toolbarDock.value.y,
      toolbarSize.value.width,
      toolbarSize.value.height,
      viewport.value.width,
      viewport.value.height,
    )
  return {
    left: `${box.left}px`,
    top: `${box.top}px`,
    width: `${box.width}px`,
    height: `${box.height}px`,
  }
})

function workspaceDock(): ToolbarDock {
  return toolbarLauncher.value ? 'float' : toolbarDock.value.dock
}

function persistToolbarDock() {
  localStorage.setItem(TOOLBAR_DOCK_KEY, JSON.stringify(toolbarDock.value))
  emit('dock', workspaceDock())
}

function persistLauncherPos() {
  localStorage.setItem(TOOLBAR_LAUNCHER_KEY, JSON.stringify(launcherPos.value))
}

const keyboardTextWindowOpen = ref(false)
const keyboardTextWindow = useTemplateRef<InstanceType<typeof KeyboardTextWindow>>('keyboardTextWindow')
function emitToolbarOverlay() {
  emit('overlay', calibrating.value || openMenu.value !== null || launcherMenuOpen.value || toolbox.menuOpen || collectionMenuOpen.value || pinnedOverflowOpen.value || keyboardTextWindowOpen.value || Boolean(folderOpen.value) || folderEditorOpen.value || itemDrag.dragging.value || toolbarContext.show.value)
}
function onKeyboardTextWindow(open: boolean) {
  if (open) { setLauncherMenuOpen(false); folderOpen.value = '' }
  if (open && keyboardTextWindowOpen.value) keyboardTextWindow.value?.focus()
  keyboardTextWindowOpen.value = open
  emitToolbarOverlay()
}

function setLauncherMenuOpen(open: boolean) {
  if (launcherMenuOpen.value === open) return
  launcherMenuOpen.value = open
  if (open) {
    edgeHidden.value = false
    clearToolbarHideTimer()
  } else {
    if (cropEdges.value && toolbarIconShown('display')) dismissCropNotice()
    void nextTick().then(() => {
      refreshHideEdge()
      armToolbarHide()
    })
  }
  emitToolbarOverlay()
}

function toggleLauncherMenu() {
  setLauncherMenuOpen(!launcherMenuOpen.value)
}

function recordBrandLogoClick() {
  const now = performance.now()
  brandLogoClicks = now - brandLogoLastClick <= BRAND_LOGO_CLICK_GAP_MS ? brandLogoClicks + 1 : 1
  brandLogoLastClick = now
  if (brandLogoClicks < 5) return
  brandLogoClicks = 0
  brandLogoJelly.value = !brandLogoJelly.value
}

function onBrandLogoClick(event: MouseEvent) {
  if (toolbarDragMoved && event.detail !== 0) return
  recordBrandLogoClick()
}

function onLauncherClick(event: MouseEvent) {
  if (toolbarDragMoved) {
    event.preventDefault()
    event.stopPropagation()
    return
  }
  recordBrandLogoClick()
  toggleLauncherMenu()
}

function isLauncherOverlayTarget(target: EventTarget | null) {
  if (!(target instanceof Element)) return false
  return Boolean(target.closest(
    '.toolbar, .toolbar-tray, .toolbar-launcher-mask, .control-popover, .control-sheet-mask, .trackpad-overlay, .keyboard-panel, .n-popover, .n-dropdown-menu, .n-modal, .n-modal-container, .n-dialog, .n-drawer, .n-base-select-menu, .folder-create-popover',
  ))
}

function onLauncherWindowPointerDown(event: PointerEvent) {
  if (!(event.target instanceof Element) || !event.target.closest('.brand-logo, .toolbar-launcher')) {
    brandLogoClicks = 0
  }
  if (!launcherMenuOpen.value) return
  if (isLauncherOverlayTarget(event.target)) return
  event.preventDefault()
  event.stopPropagation()
  setLauncherMenuOpen(false)
}

function onLauncherWindowKeydown(event: KeyboardEvent) {
  if (event.key !== 'Escape') return
  if (cropPopoverShown.value) {
    dismissCropNotice()
    return
  }
  if (!launcherMenuOpen.value || openMenu.value || collectionMenuOpen.value || toolbox.menuOpen || pinnedOverflowOpen.value || folderOpen.value || folderEditorOpen.value) return
  setLauncherMenuOpen(false)
}

function syncToolbarLauncher() {
  viewport.value = { width: window.innerWidth, height: window.innerHeight }
  const next = toolbarLauncherActive(viewport.value.width, viewport.value.height)
  launcherPos.value = resolveToolbarLauncherPosition(
    next ? launcherPos.value : parseToolbarLauncher(localStorage.getItem(TOOLBAR_LAUNCHER_KEY)),
    viewport.value.width,
    viewport.value.height,
  )
  if (next) persistLauncherPos()
  if (next === toolbarLauncher.value) {
    refreshHideEdge()
    armToolbarHide()
    return
  }
  toolbarLauncher.value = next
  if (!next && props.trackpad) emit('update:trackpad', false)
  launcherMenuOpen.value = false
  folderOpen.value = ''
  collectionMenuOpen.value = false
  openMenu.value = null
  stopToolbarMorph()
  toolbarDragging.value = false
  emit('dock', workspaceDock())
  emitToolbarOverlay()
}

function setToolbarDock(next: ToolbarDockState) {
  toolbarDock.value = next
  persistToolbarDock()
  void nextTick().then(() => {
    refreshHideEdge()
    armToolbarHide()
  })
}

function clearToolbarHideTimer() {
  window.clearTimeout(toolbarHideTimer)
  toolbarHideTimer = 0
}

function refreshHideEdge() {
  const toolbar = toolbarEl.value
  const width = toolbar?.offsetWidth ?? 0
  const height = toolbar?.offsetHeight ?? 0
  if (width > 0 && height > 0) toolbarSize.value = { width, height }
  if (toolbarLauncher.value) {
    if (toolbarDragging.value || launcherMenuOpen.value) {
      hideEdge.value = null
      return
    }
    hideEdge.value = launcherHideEdge(
      launcherPos.value.x,
      launcherPos.value.y,
      viewport.value.width,
      viewport.value.height,
    )
    return
  }
  if (
    toolbarDragging.value
    || toolbarDock.value.dock !== 'float'
    || width <= 0
    || height <= 0
  ) {
    hideEdge.value = null
    return
  }
  hideEdge.value = floatingToolbarHideEdge(
    toolbarDock.value.x,
    toolbarDock.value.y,
    width,
    height,
    viewport.value.width,
    viewport.value.height,
  )
}

/** A console problem points at its toolbar button while no toolbar menu covers it. */
const problemPopoverShown = computed(() => Boolean(anchoredProblem.value)
  && openMenu.value === null && !collectionMenuOpen.value && !pinnedOverflowOpen.value
  && !folderOpen.value && !toolbarContext.show.value)
const cropPopoverShown = computed(() => Boolean(cropEdges.value) && !calibrating.value && !props.pipActive &&
  toolbarIconShown('display') && (!toolbarLauncher.value || launcherMenuOpen.value) &&
  openMenu.value === null && !collectionMenuOpen.value && !pinnedOverflowOpen.value && !folderOpen.value && !toolbarContext.show.value && !toolbox.menuOpen)

function armToolbarHide() {
  clearToolbarHideTimer()
  if (!hideEdge.value) {
    edgeHidden.value = false
    return
  }
  if (
    openMenu.value
    || toolbox.menuOpen
    || collectionMenuOpen.value || pinnedOverflowOpen.value || folderOpen.value || folderEditorOpen.value || itemDrag.dragging.value || toolbarContext.show.value
    || launcherMenuOpen.value
    || problemPopoverShown.value
    || cropPopoverShown.value
    || pointerOnToolbarChrome.value
    || performanceDock.dragging.value
    || toolbarDragging.value
    || toolbarMorphing.value
    || toolbarLiftPending.value
  ) {
    edgeHidden.value = false
    return
  }
  if (edgeHidden.value) return
  toolbarHideTimer = window.setTimeout(() => {
    toolbarHideTimer = 0
    if (
      !hideEdge.value
      || openMenu.value
      || toolbox.menuOpen
      || collectionMenuOpen.value || pinnedOverflowOpen.value || folderOpen.value || folderEditorOpen.value || itemDrag.dragging.value || toolbarContext.show.value
      || launcherMenuOpen.value
      || problemPopoverShown.value
      || cropPopoverShown.value
      || pointerOnToolbarChrome.value
      || performanceDock.dragging.value
      || toolbarDragging.value
    ) return
    edgeHidden.value = true
  }, TOOLBAR_AUTO_HIDE_MS)
}

function isToolbarAutoHideChrome(target: EventTarget | null) {
  if (!(target instanceof Element)) return false
  return Boolean(target.closest('.toolbar, .toolbar-reveal-hotspot'))
}

function onToolbarChromePointerEnter() {
  pointerOnToolbarChrome.value = true
  edgeHidden.value = false
  clearToolbarHideTimer()
}

function onToolbarChromePointerLeave(event: PointerEvent) {
  if (isToolbarAutoHideChrome(event.relatedTarget)) return
  pointerOnToolbarChrome.value = false
  armToolbarHide()
}

function prefersToolbarMotion() {
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function copyToolbarBox(rect: ToolbarBox): ToolbarBox {
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height }
}

function measureToolbarLayout() {
  const toolbar = toolbarEl.value
  if (!toolbar) return null
  if (toolbarPin.value) return copyToolbarBox(toolbarPin.value)
  if (toolbarDragging.value || toolbarDock.value.dock === 'float') {
    return {
      left: toolbarDock.value.x,
      top: toolbarDock.value.y,
      width: toolbar.offsetWidth,
      height: toolbar.offsetHeight,
    }
  }
  return copyToolbarBox(toolbar.getBoundingClientRect())
}

function morphOriginFor(first: ToolbarBox, last: ToolbarBox, expand: boolean): ToolbarOrigin {
  if (expand) return toolbarMorphOriginInLast(first, last, toolbarDragOffset)
  return { x: toolbarDragOffset.x, y: toolbarDragOffset.y }
}

function clearToolbarPin() {
  const pinned = toolbarPin.value !== null
  toolbarPin.value = null
  if (!pinned) return
  const toolbar = toolbarEl.value
  if (!toolbar) return
  toolbar.style.removeProperty('width')
  toolbar.style.removeProperty('height')
  if (toolbarDock.value.dock !== 'float' && !toolbarDragging.value) {
    toolbar.style.removeProperty('left')
    toolbar.style.removeProperty('top')
  }
}

function clearToolbarMorphStyles() {
  const toolbar = toolbarEl.value
  if (!toolbar) return
  toolbar.style.removeProperty('transform')
  toolbar.style.removeProperty('border-radius')
  toolbar.style.removeProperty('box-shadow')
  toolbar.style.removeProperty('transform-origin')
}

function stopToolbarMorph() {
  toolbarMorphToken += 1
  toolbarMorphAnimation?.cancel()
  toolbarMorphAnimation = null
  toolbarMorphFirst = null
  toolbarMorphing.value = false
  toolbarLiftPending.value = false
  clearToolbarMorphStyles()
  clearToolbarPin()
}

function retargetToolbarMorph() {
  const toolbar = toolbarEl.value
  const animation = toolbarMorphAnimation
  const first = toolbarMorphFirst
  const last = measureToolbarLayout()
  const effect = animation?.effect
  if (!toolbar || !animation || !first || !last || !(effect instanceof KeyframeEffect)) return
  const time = animation.currentTime
  toolbarMorphOrigin = morphOriginFor(first, last, toolbarMorphExpand)
  effect.setKeyframes(toolbarMorphKeyframes(first, last, toolbarMorphExpand, toolbarMorphOrigin))
  animation.currentTime = time
}

function playToolbarMorph(first: ToolbarBox, expand: boolean) {
  const toolbar = toolbarEl.value
  if (!toolbar) return
  const last = measureToolbarLayout()
  if (!last) return
  const origin = morphOriginFor(first, last, expand)
  const morph = toolbarMorphFromRects(first, last, origin)
  if (!prefersToolbarMotion() || !toolbarMorphNeeded(morph)) {
    clearToolbarPin()
    return
  }

  const token = ++toolbarMorphToken
  toolbarMorphAnimation?.cancel()
  toolbarMorphFirst = copyToolbarBox(first)
  toolbarMorphExpand = expand
  toolbarMorphOrigin = origin
  toolbarMorphing.value = true

  const animation = toolbar.animate(
    toolbarMorphKeyframes(first, last, expand, origin),
    {
      duration: toolbarMorphDuration(expand),
      easing: toolbarMorphEase(expand),
      fill: 'both',
    },
  )
  toolbarMorphAnimation = animation
  void animation.finished.then(
    () => {
      if (token !== toolbarMorphToken) return
      animation.commitStyles()
      animation.cancel()
      toolbarMorphAnimation = null
      toolbarMorphFirst = null
      toolbarMorphing.value = false
      clearToolbarMorphStyles()
      clearToolbarPin()
      refreshHideEdge()
      armToolbarHide()
    },
    () => {
      if (token !== toolbarMorphToken) return
      toolbarMorphAnimation = null
      toolbarMorphFirst = null
      toolbarMorphing.value = false
      clearToolbarMorphStyles()
      clearToolbarPin()
      refreshHideEdge()
      armToolbarHide()
    },
  )
}

function waitToolbarPaint() {
  return new Promise<void>((resolve) => {
    requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
  })
}

async function liftToolbarFromDock(first: ToolbarBox | undefined, shouldMorph: boolean) {
  await nextTick()
  if (toolbarPointerId === null) {
    toolbarLiftPending.value = false
    return
  }
  await waitToolbarPaint()
  if (toolbarPointerId === null) {
    toolbarLiftPending.value = false
    return
  }
  captureToolbarDragOffset(toolbarDragPoint.x, toolbarDragPoint.y)
  toolbarDragReady = true
  if (shouldMorph && first) playToolbarMorph(first, false)
  toolbarLiftPending.value = false
}

async function settleToolbarToDock(first: ToolbarBox, next: ToolbarDockState) {
  if (next.dock === 'float') {
    setToolbarDock(next)
    return
  }
  const labels = toolbarLayout.showLabels.value
  const stackedLabels = ['top', 'bottom'].includes(toolbarLayout.layout.value.toolbar_label_position ?? 'right')
  toolbarPin.value = dockedToolbarBox(next.dock, window.innerWidth, window.innerHeight,
    labels && stackedLabels ? 64 : 42, labels && !stackedLabels ? 160 : 80)
  setToolbarDock(next)
  await nextTick()
  await waitToolbarPaint()
  playToolbarMorph(first, true)
}

function updateToolbarSnapHint(
  x: number,
  y: number,
  width: number,
  height: number,
  pointerX: number,
  pointerY: number,
) {
  toolbarSnapHint.value = previewToolbarSnap(
    x,
    y,
    width,
    height,
    window.innerWidth,
    window.innerHeight,
    pointerX,
    pointerY,
  )
}

function applyToolbarDragPosition(clientX: number, clientY: number) {
  const toolbar = toolbarEl.value
  if (!toolbar) return
  if (toolbarLauncher.value) {
    const next = clampToolbarPosition(
      clientX - toolbarDragOffset.x,
      clientY - toolbarDragOffset.y,
      TOOLBAR_LAUNCHER_PX,
      TOOLBAR_LAUNCHER_PX,
      window.innerWidth,
      window.innerHeight,
    )
    launcherPos.value = next
    toolbar.style.left = `${next.x}px`
    toolbar.style.top = `${next.y}px`
    return
  }
  const width = toolbar.offsetWidth
  const height = toolbar.offsetHeight
  const next = clampToolbarPosition(
    clientX - toolbarDragOffset.x,
    clientY - toolbarDragOffset.y,
    width,
    height,
    window.innerWidth,
    window.innerHeight,
  )
  toolbarDock.value = { dock: 'float', ...next }
  toolbar.style.left = `${next.x}px`
  toolbar.style.top = `${next.y}px`
  updateToolbarSnapHint(next.x, next.y, width, height, clientX, clientY)
  retargetToolbarMorph()
}

function rememberToolbarGrab(event: PointerEvent) {
  const target = event.target
  const toolbar = toolbarEl.value
  if (!(target instanceof Element) || !toolbar) {
    toolbarGrabSource = null
    return
  }
  const source = target.closest('.toolbar-handle, .toolbar-spacer, .toolbar-launcher, .brand')
  if (!(source instanceof Element)) {
    toolbarGrabSource = null
    return
  }
  const rect = source.getBoundingClientRect()
  toolbarGrabSource = {
    selector: source.classList.contains('toolbar-launcher')
      ? '.toolbar-launcher'
      : source.classList.contains('toolbar-handle')
        ? '.toolbar-handle'
        : source.classList.contains('brand') ? '.brand' : '.toolbar-spacer',
    fx: rect.width > 0 ? (event.clientX - rect.left) / rect.width : 0.5,
    fy: rect.height > 0 ? (event.clientY - rect.top) / rect.height : 0.5,
  }
}

function captureToolbarDragOffset(clientX: number, clientY: number) {
  const toolbar = toolbarEl.value
  if (!toolbar) return
  if (toolbarLauncher.value) {
    toolbarDragOffset = {
      x: Math.min(TOOLBAR_LAUNCHER_PX, Math.max(0, clientX - launcherPos.value.x)),
      y: Math.min(TOOLBAR_LAUNCHER_PX, Math.max(0, clientY - launcherPos.value.y)),
    }
    applyToolbarDragPosition(clientX, clientY)
    return
  }
  const grab = toolbarGrabSource
  const grabbed = grab ? toolbar.querySelector(grab.selector) : null
  const handle = toolbar.querySelector('.toolbar-handle')
  const spacer = toolbar.querySelector('.toolbar-spacer')
  const source = grabbed instanceof HTMLElement
    ? grabbed
    : handle instanceof HTMLElement ? handle : spacer instanceof HTMLElement ? spacer : null
  if (source) {
    const toolbarRect = toolbar.getBoundingClientRect()
    const sourceRect = source.getBoundingClientRect()
    toolbarDragOffset = toolbarGrabOffset(
      toolbarRect,
      sourceRect,
      grab ? grab.fx : 0.5,
      grab ? grab.fy : 0.5,
    )
  } else {
    const layout = measureToolbarLayout()
    const left = layout?.left ?? toolbar.getBoundingClientRect().left
    const top = layout?.top ?? toolbar.getBoundingClientRect().top
    toolbarDragOffset = {
      x: Math.min(toolbar.offsetWidth, Math.max(0, clientX - left)),
      y: Math.min(toolbar.offsetHeight, Math.max(0, clientY - top)),
    }
  }
  applyToolbarDragPosition(clientX, clientY)
}

function stopToolbarWindowDrag() {
  window.removeEventListener('pointermove', onToolbarWindowPointerMove)
  window.removeEventListener('pointerup', onToolbarWindowPointerUp)
  window.removeEventListener('pointercancel', onToolbarWindowPointerUp)
}

function onToolbarWindowPointerMove(event: PointerEvent) {
  if (event.pointerId !== toolbarPointerId) return
  toolbarDragPoint = { x: event.clientX, y: event.clientY }
  if (!toolbarDragMoved) {
    const moveX = event.clientX - toolbarGrab.x
    const moveY = event.clientY - toolbarGrab.y
    if (Math.hypot(moveX, moveY) < TOOLBAR_DRAG_THRESHOLD_PX) return
    toolbarDragMoved = true
    brandLogoClicks = 0
    dismissOverlays()
    if (toolbarLauncher.value) {
      toolbarDragReady = true
      toolbarDragging.value = true
      captureToolbarDragOffset(event.clientX, event.clientY)
      return
    }
    if (toolbarDock.value.dock === 'float') {
      toolbarDragging.value = true
      edgeHidden.value = false
      clearToolbarHideTimer()
      hideEdge.value = null
      captureToolbarDragOffset(event.clientX, event.clientY)
      toolbarDragReady = true
      return
    }
    toolbarDragReady = false
    const first = toolbarEl.value?.getBoundingClientRect()
    const shouldMorph = true
    if (shouldMorph) toolbarLiftPending.value = true
    toolbarDragging.value = true
    edgeHidden.value = false
    clearToolbarHideTimer()
    hideEdge.value = null
    toolbarDock.value = { dock: 'float', x: toolbarDock.value.x, y: toolbarDock.value.y }
    emit('dock', 'float')
    void liftToolbarFromDock(first, shouldMorph)
    return
  }
  if (!toolbarDragReady) return
  applyToolbarDragPosition(event.clientX, event.clientY)
}

function onToolbarWindowPointerUp(event: PointerEvent) {
  if (event.pointerId !== toolbarPointerId) return
  toolbarPointerId = null
  stopToolbarWindowDrag()
  if (toolbarLauncher.value) {
    toolbarDragReady = false
    toolbarSnapHint.value = null
    toolbarDragging.value = false
    if (toolbarDragMoved) persistLauncherPos()
    void nextTick().then(() => {
      refreshHideEdge()
      armToolbarHide()
    })
    return
  }
  if (!toolbarDragMoved) {
    toolbarDragging.value = false
    toolbarSnapHint.value = null
    return
  }
  toolbarDragReady = false
  toolbarSnapHint.value = null
  toolbarLiftPending.value = false
  const toolbar = toolbarEl.value
  if (!toolbar) {
    stopToolbarMorph()
    toolbarDragging.value = false
    return
  }
  const visual = copyToolbarBox(toolbar.getBoundingClientRect())
  const layout = measureToolbarLayout() ?? visual
  const next = snapToolbarDock(
    layout.left,
    layout.top,
    layout.width,
    layout.height,
    window.innerWidth,
    window.innerHeight,
    undefined,
    toolbarDragPoint.x,
    toolbarDragPoint.y,
  )
  toolbarDragging.value = false
  if (next.dock === 'float') {
    setToolbarDock(next)
    return
  }
  stopToolbarMorph()
  void settleToolbarToDock(visual, next)
}

function isToolbarDragChrome(target: EventTarget | null) {
  if (!(target instanceof Element)) return false
  if (toolbarLauncher.value) return Boolean(target.closest('.toolbar-launcher'))
  if (target.closest('.toolbar-handle, .toolbar-spacer, .brand')) return true
  if (target.closest('.device-controls, .toolbar-actions, .toolbar-account')) return false
  return target === toolbarEl.value
}

function startToolbarDrag(event: PointerEvent) {
  if (toolbarContext.locked.value) return
  if (event.button !== 0) return
  if (toolbarPointerId !== null) return
  stopToolbarMorph()
  toolbarPointerId = event.pointerId
  toolbarDragMoved = false
  toolbarDragReady = false
  toolbarGrab = { x: event.clientX, y: event.clientY }
  toolbarDragPoint = { x: event.clientX, y: event.clientY }
  rememberToolbarGrab(event)
  const origin = event.currentTarget
  if (origin instanceof HTMLElement) {
    try {
      origin.setPointerCapture(event.pointerId)
    } catch {
      // Capture is optional; window listeners still follow the pointer.
    }
  }
  window.addEventListener('pointermove', onToolbarWindowPointerMove)
  window.addEventListener('pointerup', onToolbarWindowPointerUp)
  window.addEventListener('pointercancel', onToolbarWindowPointerUp)
  if (!toolbarLauncher.value) event.preventDefault()
}

function onToolbarHandlePointerDown(event: PointerEvent) {
  startToolbarDrag(event)
}

function onToolbarChromePointerDown(event: PointerEvent) {
  if (!isToolbarDragChrome(event.target)) return
  startToolbarDrag(event)
}

function onToolbarWindowResize() {
  stopToolbarMorph()
  syncToolbarLauncher()
  if (toolbarLauncher.value || toolbarDock.value.dock !== 'float') return
  const toolbar = toolbarEl.value
  if (!toolbar) return
  const rect = toolbar.getBoundingClientRect()
  const next = clampToolbarPosition(
    toolbarDock.value.x,
    toolbarDock.value.y,
    rect.width,
    rect.height,
    window.innerWidth,
    window.innerHeight,
  )
  if (next.x === toolbarDock.value.x && next.y === toolbarDock.value.y) {
    refreshHideEdge()
    armToolbarHide()
    return
  }
  setToolbarDock({ dock: 'float', ...next })
}
let unsubscribeActivity: (() => void) | undefined
let mousePulseTimer = 0
let keyboardPulseTimer = 0
let gamepadPulseTimer = 0
let lastMousePulse = 0

const screenState = computed<DeviceState>(() => {
  if (props.state.connection === 'connected' && props.videoFps > 0) return 'ready'
  if (['idle', 'connecting', 'connected'].includes(props.state.connection)) return 'waiting'
  return 'error'
})

const inputState = computed<DeviceState>(() => hidIndicatorState(props.status?.hid))
function keyboardLockLabel(value: boolean | undefined) {
  if (value === undefined) return t('keyboard.lockUnknown', 'Unknown')
  return value ? t('keyboard.lockOn', 'On') : t('keyboard.lockOff', 'Off')
}
function keyboardLockDeviceState(value: boolean | undefined): DeviceState | 'off' | 'unknown' {
  if (value === true) return 'ready'
  if (value === false) return 'off'
  return 'unknown'
}
const keyboardLockToolbarItems = computed(() => [
  { id: 'caps_lock' as const, label: t('keyboard.capsLock', 'Caps Lock'), value: props.status?.hid?.caps_lock, icon: ArrowBigUpDash },
  { id: 'num_lock' as const, label: t('keyboard.numLock', 'Num Lock'), value: props.status?.hid?.num_lock, icon: Hash },
  { id: 'scroll_lock' as const, label: t('keyboard.scrollLock', 'Scroll Lock'), value: props.status?.hid?.scroll_lock, icon: ArrowDownUp },
])
const deviceControlExtensions = toolbarItemsFor('device-controls')
const actionStartExtensions = toolbarItemsFor('actions-start')
const actionEndExtensions = toolbarItemsFor('actions-end')
const toolbarIcons = computed(() => toolbarLayout.layout.value.toolbar_icons)
const audioControlAvailable = computed(() => Boolean(
  props.status?.audio.sources?.length || props.status?.audio.enabled || props.status?.audio.microphone_available,
))
const cameraAvailable = computed(() => Boolean(props.status?.camera?.enabled))
function toolbarIconShown(id: ToolbarIconId) {
  return !toolbarIconHidden(toolbarIcons.value, id) && !folderForItem(id)
}
function toolbarIconStyle(id: ToolbarIconId) {
  return { order: toolbarItemOrder(id) }
}
const collectedIcons = computed(() => normalizeToolbarIcons(toolbarIcons.value).filter(icon => {
  if (!icon.hidden || icon.removed) return false
  if (isKeyboardActionToolbarIcon(icon.id)) return false
  if (icon.id === 'gamepad') return USB_GAMEPAD_UI_ENABLED && Boolean(props.status?.hid?.gamepad)
  if (icon.id === 'audio') return audioControlAvailable.value
  if (icon.id === 'camera') return cameraAvailable.value
  if (icon.id === 'toolbox') return toolbox.allowed
  return true
}))
function onCollectedIconClick(id: ToolbarIconId) {
  if (toolbarIconShown(id)) return
  if (id === 'performance' || id === 'fullscreen' || id === 'virtual_media' || isKeyboardActionToolbarIcon(id)) {
    folderOpen.value = ''
    collectionMenuOpen.value = false
  }
}
watch(() => collectedIcons.value.length, count => {
  if (!count) collectionMenuOpen.value = false
})
const mediaTransferVisible = computed(() => props.mediaTransfer.uploading && props.mediaTransfer.minimized)
const deviceClusterShown = computed(() => {
  const builtin = (['display', 'mouse', 'keyboard', 'caps_lock', 'num_lock', 'scroll_lock', 'virtual_keyboard', 'keyboard_text', 'ctrl_alt_del', 'power', 'virtual_media'] as const).some(toolbarIconShown)
    || (USB_GAMEPAD_UI_ENABLED && Boolean(props.status?.hid?.gamepad) && toolbarIconShown('gamepad'))
    || (audioControlAvailable.value && toolbarIconShown('audio'))
    || (cameraAvailable.value && toolbarIconShown('camera'))
    || (hddIndicatorVisible.value && toolbarIconShown('power'))
  return builtin
    || deviceControlExtensions.value.length > 0
    || (performanceDock.docked.value && performanceDock.visible.value)
    || performanceDock.dragging.value
})
const actionClusterShown = computed(() => (
  collectedIcons.value.length > 0
  || (props.canSettings && toolbarIconShown('settings'))
  || toolbarIconShown('performance')
  || toolbarIconShown('fullscreen')
  || toolbarIconShown('notifications')
  || toolbarIconShown('language')
  || toolbarIconShown('account')
  || (toolbox.allowed && toolbarIconShown('toolbox'))
  || actionStartExtensions.value.length > 0
  || actionEndExtensions.value.length > 0
))
const extensionHostProps = computed(() => ({
  compact: toolbarCompact.value,
  placement: menuPlacement.value,
  status: props.status,
  state: props.state,
}))
const gamepadState = computed<DeviceState>(() => {
  if (!props.status?.hid?.gamepad) return 'waiting'
  return inputState.value
})

const powerState = computed<DeviceState>(() => {
  if (!props.status) return 'waiting'
  if (!props.status.power?.available) return 'error'
  if (props.status.power.pwr_led === true) return 'ready'
  return 'waiting'
})

const powerStateLabel = computed(() => {
  const led = props.status?.power?.pwr_led
  if (led === true) return t('power.on', 'Host is On')
  if (led === false) return t('power.off', 'Host is Off')
  return t('power.title', 'Power')
})

const audioSession = shallowRef({ speaker: false, microphone: false })
const audioState = computed<DeviceState>(() =>
  audioSession.value.speaker || audioSession.value.microphone ? 'ready' : 'waiting',
)
const audioStateLabel = computed(() => {
  const { speaker, microphone } = audioSession.value
  if (speaker && microphone) return `${t('usbAudio.speaker', 'Speaker')} + ${t('usbAudio.microphone', 'Microphone')}`
  if (speaker) return t('usbAudio.speaker', 'Speaker')
  if (microphone) return t('usbAudio.microphone', 'Microphone')
  return t('usbAudio.off', 'Off')
})

const cameraSession = shallowRef(cameraShare.state())
onBeforeUnmount(cameraShare.subscribe(state => { cameraSession.value = state }))
const cameraState = computed<DeviceState>(() => {
  if (cameraSession.value.error === 'connection') return 'error'
  return cameraSession.value.sharing ? 'ready' : 'waiting'
})
const cameraStateLabel = computed(() => cameraSession.value.sharing
  ? t('camera.sharing', 'Sharing')
  : t('usbAudio.off', 'Off'))
// Turning the USB camera off ends sharing in this browser too.
watch(() => props.status?.camera?.enabled, enabled => {
  if (enabled === false && cameraShare.state().sharing) cameraShare.stop()
})

const mediaOpen = computed(() =>
  Boolean(props.msdStatus?.available || props.msdStatus?.mtp_available))

function formatMediaReadSpeed(value: number) {
  if (value >= 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MiB/s`
  if (value >= 1024) return `${Math.round(value / 1024)} KiB/s`
  return `${Math.max(0, Math.round(value))} B/s`
}

const activeMediaFeatures = computed(() => {
  const media = props.msdStatus
  const features: Array<'iso' | 'drive' | 'mtp'> = []
  if (!media) return features
  if (media.available && media.connected) {
    if (media.iso_mounted) features.push('iso')
    if (media.drive_mounted) features.push('drive')
  }
  if (media.mtp_available && media.mtp) features.push('mtp')
  return features
})

const mediaIcon = computed(() => {
  const features = activeMediaFeatures.value
  if (features.length > 1) return Layers
  if (features[0] === 'iso') return Disc3
  if (features[0] === 'drive') return HardDrive
  if (features[0] === 'mtp') return FolderSync
  return Disc3
})

const mediaState = computed<DeviceState>(() => {
  if (!props.msdStatus) return 'waiting'
  if (!mediaOpen.value) return 'error'
  return activeMediaFeatures.value.length > 0 ? 'ready' : 'waiting'
})

const mediaStateLabel = computed(() => {
  if (!props.msdStatus) return t('virtualMedia.connectingStatus', 'Connecting...')
  if (!mediaOpen.value) return t('virtualMedia.unavailable', 'Virtual media is unavailable')
  if (activeMediaFeatures.value.length > 0) {
    return activeMediaFeatures.value.map((feature) => {
      if (feature === 'iso') return t('virtualMedia.isoMounted', 'ISO image mounted')
      if (feature === 'drive') return t('virtualMedia.driveMounted', 'Virtual disk mounted')
      return t('virtualMedia.mtpOn', 'File transfer on')
    }).join(' + ')
  }
  if (props.msdStatus.available && props.msdStatus.connected) {
    return t('virtualMedia.noMountedFile', 'No mounted media')
  }
  return t('virtualMedia.disconnected', 'Disconnected')
})

const deviceModel = computed(() => machineDisplayName(props.status))
const consoleSubtitle = computed(() => resolveConsoleSubtitle(
  props.status?.identity,
  props.status?.network.hostname,
  deviceModel.value,
))
const cloudName = cloudDeviceName()
const displayConsoleTitle = computed(() => cloudName || props.consoleTitle)
const brandedConsoleTitle = computed(() => (
  props.brandBadge ? `${displayConsoleTitle.value} ${props.brandBadge}` : displayConsoleTitle.value
))
const brandLabel = computed(() => consoleSubtitle.value
  ? `${brandedConsoleTitle.value} · ${consoleSubtitle.value}`
  : brandedConsoleTitle.value)

const icon = (component: typeof Power) => () => h(NIcon, null, { default: () => h(component) })

function shortcutOptions(shortcuts: KeyboardShortcut[], scope: 'user' | 'device'): DropdownOption[] {
  if (!shortcuts.length) {
    return [{ key: `shortcut-empty:${scope}`, label: t('keyboard.shortcuts.empty', 'No shortcuts'), disabled: true }]
  }
  return shortcuts.map((shortcut, index) => ({
    key: `shortcut:${scope}:${index}`,
    label: shortcut.name || shortcutChordLabel(shortcut),
    extra: shortcut.name ? shortcutChordLabel(shortcut) : undefined,
  }))
}

const keyboardToolbarActions = computed(() => [
  { id: 'virtual_keyboard' as const, key: 'virtual', label: t('keyboard.virtualKeyboard', 'Virtual Keyboard'), icon: Keyboard },
  { id: 'keyboard_text' as const, key: 'send-text', label: t('keyboard.paste', 'Send text'), icon: TextCursorInput },
  { id: 'ctrl_alt_del' as const, key: 'cad', label: t('keyboard.ctrlaltdel', 'Ctrl+Alt+Del'), icon: KeyboardChordIcon },
].filter(action => !toolbarIconHidden(toolbarIcons.value, action.id)))

const keyboardOptions = computed<DropdownOption[]>(() => {
  const clientKeys = clientModifierNames()
  const tooltipTo = overlayTo.value
  const chordNames: ChordNameSet = {
    alt: clientKeys.alt,
    left: t('keyboard.magicSideLeft', 'Left'),
    menu: t('keyboard.magicMenu', 'Menu'),
    meta: clientKeys.meta,
    off: t('keyboard.magicOff', 'Off'),
    right: t('keyboard.magicSideRight', 'Right'),
  }
  const stopMenuEvent = (event: Event) => {
    event.stopPropagation()
  }
  const menuTooltip = {
    placement: 'top' as const,
    to: tooltipTo,
    zIndex: 4500,
    contentStyle: { maxWidth: '240px', whiteSpace: 'normal', lineHeight: '1.45' },
  }
  const menuChoice = (label: string, checked: boolean, tip?: string) => () => h('span', { class: 'keyboard-menu-choice' }, [
    tip
      ? h(NTooltip, menuTooltip, {
          trigger: () => h('span', label),
          default: () => tip,
        })
      : h('span', label),
    checked ? h('span', { class: 'keyboard-menu-check', 'aria-hidden': 'true' }, [h(Check, { size: 16 })]) : null,
  ])
  const magicHelp = t('keyboard.magicKeyTip', 'Double-tap Magic Key to start recording. Tap it once to insert a 100 ms pause and end the current shortcut. Double-tap it again to send once and exit. Esc cancels recording or sending. The selected key is not sent.')
  const magicCodes = ['', ...MAGIC_KEY_CODES.filter((code) => clientKeys.offerMeta || !code.startsWith('Meta'))]
  return [
  {
    type: 'group',
    key: 'keyboard-actions',
    label: t('keyboard.actions', 'Actions'),
    children: [
      { key: 'cad', label: t('keyboard.ctrlaltdel'), icon: icon(Command) },
      { key: 'virtual', label: t('keyboard.virtualKeyboard'), icon: icon(Keyboard) },
      { key: 'send-text', label: t('keyboard.paste', 'Send text'), icon: icon(TextCursorInput) },
    ],
  },
  {
    key: 'user-shortcuts',
    label: t('keyboard.shortcuts.userGroup', 'User shortcuts'),
    icon: icon(UserRound),
    extra: String(props.userShortcuts.length),
    children: [
      ...shortcutOptions(props.userShortcuts, 'user'),
      { key: 'edit-user-shortcuts', label: t('keyboard.shortcuts.editBrowser', 'Edit browser shortcuts'), icon: icon(Pencil) },
    ],
  },
  {
    key: 'device-shortcuts',
    label: t('keyboard.shortcuts.deviceGroup', 'Device shortcuts'),
    icon: icon(Server),
    extra: String(props.deviceShortcuts.length),
    children: shortcutOptions(props.deviceShortcuts, 'device'),
  },
  { type: 'divider', key: 'keyboard-options-divider' },
  {
    key: 'right-control-as-meta',
    label: menuChoice(t('keyboard.rightControlAsWin', 'Right Ctrl as remote Win'), props.rightControlAsMeta),
  },
  {
    key: 'swap-command-ctrl',
    label: menuChoice(
      t('keyboard.swapCommandCtrl', 'Swap Command and Ctrl'),
      props.swapCommandCtrl,
      t('keyboard.swapCommandCtrlTip', 'Command is sent as Ctrl. Ctrl is sent as Win. Right Ctrl is still sent as Win while that mapping is on.'),
    ),
  },
  {
    key: 'magic-key',
    label: () => h('span', { class: 'keyboard-menu-choice-label' }, [
      t('keyboard.magicKey', 'Magic Key'),
      h(NTooltip, menuTooltip, {
        trigger: () => h('button', {
          type: 'button',
          class: 'keyboard-menu-help',
          ariaLabel: t('keyboard.magicKeyHelp', 'Help'),
          onClick: stopMenuEvent,
          onPointerdown: stopMenuEvent,
        }, [h(CircleQuestionMark, { size: 14 })]),
        default: () => magicHelp,
      }),
    ]),
    extra: magicKeyLabel(props.magicKey, chordNames),
    children: magicCodes.map((code) => ({
      key: `magic-key:${code}`,
      label: menuChoice(magicKeyLabel(code, chordNames), props.magicKey === code),
    })),
  },
]
})

const languageMenuOptions = computed<DropdownOption[]>(() =>
  languageOptions.value.map((language) => ({
    key: language.value,
    label: language.label,
    disabled: language.value === currentLanguage.value,
  })),
)

const { themeChoices, selectedThemeChoice, selectThemeChoice, themeMenuProps } = useThemeMenu()

const accountOptions = computed<DropdownOption[]>(() => [
  {
    key: 'theme',
    label: t('settings.appearance.theme', 'Theme'),
    icon: icon(Palette),
    children: themeChoices.value.map((choice) => ({
      key: `theme-${choice.key}`,
      label: () => h('span', { class: 'theme-menu-choice' }, [
        h('span', choice.label),
        selectedThemeChoice.value === choice.key ? h(Check, { size: 16, 'aria-hidden': true }) : null,
      ]),
      icon: icon(choice.icon),
    })),
  },
  { type: 'divider', key: 'account-theme-divider' },
  { key: 'settings', label: t('settings.account.manage', 'Account settings'), icon: icon(CircleUserRound) },
  { key: 'logout', label: t('settings.account.logoutBtn', 'Logout'), icon: icon(LogOut) },
])

function deviceStateLabel(device: string, deviceState: DeviceState) {
  const labels = {
    ready: t('deviceStatus.ready', 'working'),
    waiting: t('deviceStatus.waiting', 'connecting'),
    error: t('deviceStatus.error', 'disconnected'),
  }
  return `${device}: ${labels[deviceState]}`
}

function sendCtrlAltDelete() {
  onekvm.sendKeyboard([76], 1 | 4)
  window.setTimeout(() => onekvm.sendKeyboard([]), 80)
}

function selectKeyboard(key: string | number) {
  if (props.pipActive) return
  if (key === 'cad') {
    setLauncherMenuOpen(false)
    sendCtrlAltDelete()
  }
  if (key === 'send-text') onKeyboardTextWindow(true)
  if (key === 'virtual') {
    setLauncherMenuOpen(false)
    emit('keyboard')
  }
  if (key === 'edit-user-shortcuts') emit('edit-user-shortcuts')
  if (key === 'right-control-as-meta') emit('update:rightControlAsMeta', !props.rightControlAsMeta)
  if (key === 'swap-command-ctrl') emit('update:swapCommandCtrl', !props.swapCommandCtrl)
  if (String(key).startsWith('magic-key:')) emit('update:magicKey', sanitizeMagicKey(String(key).slice('magic-key:'.length)))
  const match = String(key).match(/^shortcut:(user|device):(\d+)$/)
  if (!match) return
  const shortcuts = match[1] === 'user' ? props.userShortcuts : props.deviceShortcuts
  const shortcut = shortcuts[Number(match[2])]
  if (shortcut) sendShortcut(shortcut)
}

function selectAccount(key: string | number) {
  const value = String(key)
  if (value.startsWith('theme-')) {
    selectThemeChoice(value.slice('theme-'.length))
    return
  }
  if (key === 'settings') emit('account')
  if (key === 'logout') emit('logout')
}

function pickTheme(choice: string) {
  selectThemeChoice(choice)
  updateMenu('account', false)
}

function pickLanguage(value: string) {
  setLanguage(value)
  updateMenu('language', false)
}

function pickAccount(key: string) {
  selectAccount(key)
  updateMenu('account', false)
}

function selectPower(key: string | number) {
  if (powerAction.value) return
  const action = key as PowerAction
  let confirmation: DialogReactive
  const execute = async () => {
    powerAction.value = action
    confirmation.loading = true
    confirmation.positiveText = t('power.executing', 'Executing…')
    confirmation.negativeButtonProps = { disabled: true }
    confirmation.closable = false
    confirmation.maskClosable = false
    confirmation.closeOnEsc = false
    try {
      await api.power(action)
      const successMessage = {
        on: t('power.powerShortSent', 'Short power press sent'),
        off: t('power.powerLongSent', 'Long power press sent'),
        reset: t('power.resetSent', 'Reset command sent'),
      }[action]
      message.success(successMessage)
    } catch (error) {
      message.error(error instanceof Error ? error.message : String(error))
      return false
    } finally {
      powerAction.value = null
      confirmation.loading = false
      confirmation.positiveText = t('power.okBtn')
      confirmation.negativeButtonProps = undefined
      confirmation.closable = true
      confirmation.maskClosable = true
      confirmation.closeOnEsc = true
    }
  }

  confirmation = dialog.warning({
    title: t('power.title'),
    content: action === 'reset' ? t('power.resetConfirm') : t('power.powerConfirm'),
    positiveText: t('power.okBtn'),
    negativeText: t('power.cancelBtn'),
    onPositiveClick: execute,
  })
}

function updateMenu(name: MenuName, visible: boolean) {
  if (visible) {
    if (cropPopoverShown.value) dismissCropNotice()
    openMenu.value = name
    // Mobile controls use independent sheets, so their collection can close.
    if (toolbarLauncher.value && !toolbarIconShown(name)) { collectionMenuOpen.value = false; folderOpen.value = '' }
  }
  else if (openMenu.value === name) openMenu.value = null
  emitToolbarOverlay()
}

watch(() => {
  const available = !toolbarLauncher.value && !props.pipActive
  return { mouse: available && toolbarIconShown('mouse'), keyboard: available && toolbarIconShown('keyboard') }
}, (anchors) => Object.assign(problemAnchors, anchors), { immediate: true, deep: true })

function problemTarget(anchor: ConsoleProblemAnchor) {
  return toolbarEl.value?.querySelector<HTMLElement>(`[data-toolbar-item="${anchor}"] .device-indicator`) ?? null
}

watch(problemPopoverShown, () => armToolbarHide())
watch(cropPopoverShown, () => armToolbarHide())
watch(() => cropEdges.value && !calibrating.value && !props.pipActive, (ready) => {
  if (ready && toolbarLauncher.value && toolbarIconShown('display')) setLauncherMenuOpen(true)
})
watch(cropEdges, (edges, previous) => {
  if (!edges && previous && !props.displayedCrop) dismissCropNotice()
})

function cropTarget() {
  return trayEl.value?.querySelector<HTMLElement>('[data-toolbar-item="display"] .screen-device-indicator') ?? null
}

function openFrameCalibration() {
  dismissCropNotice()
  calibrating.value = true
  dismissOverlays()
}

function closeFrameCalibration() {
  calibrating.value = false
  emitToolbarOverlay()
}

function onTrackpadToggle(open: boolean) {
  emit('update:trackpad', open)
  if (!open) return
  updateMenu('mouse', false)
  setLauncherMenuOpen(false)
}

function dismissOverlays(options: { keepLauncher?: boolean } = {}) {
  folderOpen.value = ''
  collectionMenuOpen.value = false
  if (openMenu.value !== null) openMenu.value = null
  if (!options.keepLauncher) setLauncherMenuOpen(false)
  dismissControlOverlays()
  emitToolbarOverlay()
}

defineExpose({ dismissOverlays })

function pulseInputLed(activity: InputActivity) {
  const now = performance.now()
  if (activity === 'mouse' && now - lastMousePulse < 220) return
  if (activity === 'mouse') lastMousePulse = now

  const led = activity === 'mouse' ? mouseLed.value : activity === 'gamepad' ? gamepadLed.value : keyboardLed.value
  if (!led) return
  const timer = activity === 'mouse' ? mousePulseTimer : activity === 'gamepad' ? gamepadPulseTimer : keyboardPulseTimer
  window.clearTimeout(timer)
  led.classList.remove('device-led-active')
  void led.offsetWidth
  led.classList.add('device-led-active')
  const nextTimer = window.setTimeout(() => led.classList.remove('device-led-active'), 170)
  if (activity === 'mouse') mousePulseTimer = nextTimer
  else if (activity === 'gamepad') gamepadPulseTimer = nextTimer
  else keyboardPulseTimer = nextTimer
}

watch(
  [openMenu, () => toolbox.menuOpen, collectionMenuOpen, pinnedOverflowOpen, toolbarDragging, toolbarMorphing, toolbarLiftPending],
  () => {
    refreshHideEdge()
    armToolbarHide()
    emitToolbarOverlay()
  },
)
watch(performanceDock.dragging, (dragging) => {
  // A performance bar can be dragged onto an auto-hidden floating toolbar.
  // Keep the drop target visible for the whole gesture so its hit box follows
  // the pointer instead of remaining translated off-screen.
  if (dragging) {
    edgeHidden.value = false
    clearToolbarHideTimer()
  } else {
    refreshHideEdge()
    armToolbarHide()
  }
})

onMounted(() => {
  unsubscribeActivity = onekvm.subscribeActivity(pulseInputLed)
  launcherMedia = window.matchMedia(TOOLBAR_LAUNCHER_QUERY)
  launcherMedia.addEventListener('change', syncToolbarLauncher)
  emit('dock', workspaceDock())
  window.addEventListener('resize', onToolbarWindowResize)
  window.addEventListener('pointerdown', onLauncherWindowPointerDown, true)
  window.addEventListener('keydown', onLauncherWindowKeydown)
  void nextTick().then(() => {
    refreshHideEdge()
    armToolbarHide()
  })
})

onBeforeUnmount(() => {
  Object.assign(problemAnchors, { mouse: false, keyboard: false })
  performanceDock.register(null, null)
  clearToolbarHideTimer()
  window.clearTimeout(mousePulseTimer)
  window.clearTimeout(keyboardPulseTimer)
  window.clearTimeout(gamepadPulseTimer)
  window.removeEventListener('resize', onToolbarWindowResize)
  window.removeEventListener('pointerdown', onLauncherWindowPointerDown, true)
  window.removeEventListener('keydown', onLauncherWindowKeydown)
  launcherMedia?.removeEventListener('change', syncToolbarLauncher)
  stopToolbarWindowDrag()
  stopToolbarMorph()
  toolbarSnapHint.value = null
  unsubscribeActivity?.()
})
</script>

<template>
  <header
    ref="toolbarEl"
    class="toolbar"
    :class="toolbarClass"
    :style="toolbarStyle"
    :data-toolbar-label-position="toolbarLayout.layout.value.toolbar_label_position ?? 'right'"
    @pointerdown="onToolbarChromePointerDown"
    @pointerenter="onToolbarChromePointerEnter"
    @pointerleave="onToolbarChromePointerLeave"
    @contextmenu="openToolbarContext"
  >
    <button
      v-if="toolbarLauncher"
      type="button"
      class="toolbar-launcher"
      :aria-expanded="launcherMenuOpen"
      aria-haspopup="menu"
      :aria-label="launcherMenuOpen
        ? t('toolbar.closeMenu', 'Close controls')
        : t('toolbar.openMenu', 'Open controls')"
      @pointerdown="onToolbarHandlePointerDown"
      @click="onLauncherClick"
    >
      <img class="brand-mark" :class="{ 'is-jelly': brandLogoJelly }" :style="launcherLogoStyle" :src="serviceURL('/brand/onekvm-app-icon.svg')" :alt="brandLabel" draggable="false" />
      <span class="toolbar-launcher-pip" :data-state="screenState" aria-hidden="true" />
    </button>
    <div v-else class="brand">
      <CloudBackButton />
      <n-tooltip :disabled="!toolbarCompact">
        <template #trigger>
          <button
            type="button"
            class="brand-logo"
            :aria-label="brandLabel"
            :aria-pressed="brandLogoJelly"
            @pointerdown.stop="onToolbarHandlePointerDown"
            @click="onBrandLogoClick"
          >
            <img class="brand-mark" :class="{ 'is-jelly': brandLogoJelly }" :src="serviceURL('/brand/onekvm-app-icon.svg')" alt="" draggable="false" />
          </button>
        </template>
        <div class="toolbar-brand-tooltip">
          <strong>{{ brandedConsoleTitle }}</strong>
          <span v-if="consoleSubtitle">{{ consoleSubtitle }}</span>
        </div>
      </n-tooltip>
      <ConsoleBrandCopy
        v-if="!toolbarCompact"
        :title="displayConsoleTitle"
        :subtitle="consoleSubtitle"
        :badge="brandBadge"
      />
    </div>

    <div
      v-if="!toolbarLauncher"
      class="toolbar-spacer"
      :aria-label="toolbarHandleVisible ? undefined : t('toolbar.dragHandle', 'Drag menu bar')"
    >
      <button
        v-if="toolbarHandleVisible"
        type="button"
        class="toolbar-handle"
        :aria-label="t('toolbar.dragHandle', 'Drag menu bar')"
        @pointerdown.stop="onToolbarHandlePointerDown"
      >
        <GripVertical :size="14" />
      </button>
    </div>

    <Teleport :to="overlayTo" :disabled="!toolbarLauncher">
    <Transition name="toolbar-launcher-menu">
    <div
      v-show="!toolbarLauncher || launcherMenuOpen"
      class="toolbar-tray"
      ref="trayEl"
      @contextmenu="openToolbarContext"
      :class="toolbarLauncher ? launcherTrayClass : undefined"
      :inert="toolbarLauncher && !launcherMenuOpen"
    >
      <div v-if="toolbarLauncher" class="toolbar-tray-header">
        <CloudBackButton show-label />
        <strong>{{ brandedConsoleTitle }}</strong>
        <span v-if="consoleSubtitle">{{ consoleSubtitle }}</span>
      </div>
      <div class="toolbar-layout" :class="{ 'has-text-labels': toolbarLayout.showLabels.value }" :data-toolbar-label-position="toolbarLayout.layout.value.toolbar_label_position ?? 'right'" data-toolbar-surface>
      <div v-if="mediaTransferVisible" class="toolbar-icon-slot toolbar-temporary-actions" style="order: -3" data-toolbar-temporary-tasks :data-toolbar-label="defaultLabelAttr">
        <MediaTransferIndicator
          :state="mediaTransfer"
          :tooltip-disabled="toolbarLauncher"
          @restore="emit('restore-media-transfer')"
        />
      </div>
      <div v-if="mediaTransferVisible" class="toolbar-separator toolbar-temporary-separator" role="separator" :aria-orientation="toolbarVertical || toolbarLauncher ? 'horizontal' : 'vertical'" style="order: -2" />
      <div v-for="id in toolbarSeparators" :key="id" class="toolbar-separator" role="separator" :aria-orientation="toolbarVertical || toolbarLauncher ? 'horizontal' : 'vertical'" :data-toolbar-item="id" :style="{ order: toolbarItemOrder(id) }" />
      <div class="device-controls" :class="{ 'is-iconless': !deviceClusterShown }" :aria-label="t('deviceStatus.title', 'Device status')">
      <div
        ref="performanceTarget"
        v-show="!toolbarLauncher && ((performanceDock.docked.value && performanceDock.visible.value) || performanceDock.dragging.value)"
        class="toolbar-performance-slot"
        :style="{ order: -1 }"
        :class="{ 'is-drop-preview': performanceDock.preview.value, 'is-drop-target': performanceDock.dragging.value && !performanceDock.docked.value }"
      ><span v-if="performanceDock.dragging.value && !performanceDock.docked.value" class="toolbar-performance-drop-label">{{ t('screen.performanceDock', 'Drop into toolbar') }}</span></div>
      <ToolbarIconSlot
        :collected="!toolbarIconShown('display')"
        data-toolbar-item="display"
        :target="toolbarItemTarget('display')"
        :order="toolbarIconStyle('display').order"
        @activate="onCollectedIconClick('display')"
      >
      <DisplaySettingsPopover
        :state="state"
        :pip-active="pipActive"
        :pip-busy="pipBusy"
        :pip-supported="pipSupported"
        :video-codec="status ? effectiveVideoCodec(status.video) : ''"
        :video-resolution="status?.video.resolution ?? 0"
        :target-fps="status?.video.fps || 0"
        :can-change-video="canChangeVideo"
        :video-fit="videoFit"
        :video-rotation="videoRotation"
        :placement="menuPlacement"
        :sheet="toolbarLauncher"
        @update:show="updateMenu('display', $event)"
        @update:video-fit="emit('update:videoFit', $event)"
        @update:video-rotation="emit('update:videoRotation', $event)"
        @picture-in-picture="emit('picture-in-picture')"
      >
        <n-tooltip :disabled="!toolbarIconShown('display') || toolbarLauncher || openMenu === 'display'">
          <template #trigger>
            <n-button :role="toolbarIconShown('display') ? undefined : 'menuitem'"
              quaternary
              size="small"
              class="device-indicator screen-device-indicator"
              :data-state="screenState"
              :aria-label="deviceStateLabel(t('screen.title', 'Screen'), screenState)"
            >
              <template #icon><span class="calibration-icon"><Monitor /><span v-if="areaAdjusted" class="calibration-mark" role="img" :aria-label="t('mouse.cropActive', 'Screen cropped')" :title="t('mouse.cropActive', 'Screen cropped')"><CalibrationMark :size="9" /></span></span></template>
              <span class="device-led" />
              <span class="toolbar-action-label">{{ t('screen.title', 'Screen') }}</span>
            </n-button>
          </template>
          {{ deviceStateLabel(t('screen.title', 'Screen'), screenState) }}
        </n-tooltip>
        <template #crop>
          <FrameCropNoticeContent v-if="cropEdges" :edges="cropEdgeMessage" :absolute="mouseMode !== 'relative'"
            :restoring="restoringCrop" :restore-failed="cropRestoreFailed" @restore="restoreFullFrame"
            @adjust="openFrameCalibration" @dismiss="dismissCropNotice" />
          <n-button v-else-if="configuredCrop" size="small" @click="openFrameCalibration">{{ t('mouse.adjustCrop', 'Adjust or restore full frame') }}</n-button>
        </template>
      </DisplaySettingsPopover>
      </ToolbarIconSlot>

      <ToolbarIconSlot
        :collected="!toolbarIconShown('mouse')"
        data-toolbar-item="mouse"
        :target="toolbarItemTarget('mouse')"
        :order="toolbarIconStyle('mouse').order"
        @activate="onCollectedIconClick('mouse')"
      >
      <MouseSettingsPopover
        :mouse-mode="mouseMode"
        :ipad-page-swipe="ipadPageSwipe"
        :scroll-interval="scrollInterval"
        :mouse-report-rate="mouseReportRate"
        :hide-local-cursor="hideLocalCursor"
        :trackpad="trackpad"
        :hid="status?.hid"
        :placement="menuPlacement"
        :sheet="toolbarLauncher"
        @update:show="updateMenu('mouse', $event)"
        @update:mouse-mode="emit('update:mouseMode', $event)"
        @update:ipad-page-swipe="emit('update:ipadPageSwipe', $event)"
        @update:scroll-interval="emit('update:scrollInterval', $event)"
        @update:mouse-report-rate="emit('update:mouseReportRate', $event)"
        @update:hide-local-cursor="emit('update:hideLocalCursor', $event)"
        @update:trackpad="onTrackpadToggle"
        @calibrate="openFrameCalibration"
      >
        <n-tooltip :disabled="!toolbarIconShown('mouse') || toolbarLauncher || openMenu === 'mouse'">
          <template #trigger>
            <n-button :role="toolbarIconShown('mouse') ? undefined : 'menuitem'"
              quaternary
              size="small"
              class="device-indicator"
              :data-state="inputState"
              :aria-label="deviceStateLabel(t('mouse.title', 'Mouse'), inputState)"
              :disabled="pipActive"
            >
              <template #icon><span class="calibration-icon"><MousePointer2 /><span v-if="areaAdjusted && mouseMode !== 'relative'" class="calibration-mark" role="img" :aria-label="t('mouse.pointerAdjusted', 'Pointer coordinates adjusted')" :title="t('mouse.pointerAdjusted', 'Pointer coordinates adjusted')"><CalibrationMark :size="9" /></span></span></template>
              <span ref="mouseLed" class="device-led" />
              <span class="toolbar-action-label">{{ t('mouse.title', 'Mouse') }}</span>
            </n-button>
          </template>
          {{ deviceStateLabel(t('mouse.title', 'Mouse'), inputState) }}
        </n-tooltip>
      </MouseSettingsPopover>
      </ToolbarIconSlot>

      <ToolbarIconSlot
        :collected="!toolbarIconShown('keyboard')"
        data-toolbar-item="keyboard"
        :target="toolbarItemTarget('keyboard')"
        :order="toolbarIconStyle('keyboard').order"
        @activate="onCollectedIconClick('keyboard')"
      >
      <KeyboardControlPopover
        ref="keyboardControlPopover"
        :options="keyboardOptions"
        :input-suspended="pipActive"
        :layout="keyboardLayout"
        :hid="status?.hid"
        :num-lock="status?.hid?.num_lock"
        :caps-lock="status?.hid?.caps_lock"
        :scroll-lock="status?.hid?.scroll_lock"
        :placement="menuPlacement"
        :sheet="toolbarLauncher"
        @select="selectKeyboard"
        @action-contextmenu="openKeyboardActionContext"
        @update:show="updateMenu('keyboard', $event)"
        @text-window="onKeyboardTextWindow"
      >
        <n-tooltip :disabled="!toolbarIconShown('keyboard') || toolbarLauncher || openMenu === 'keyboard'">
          <template #trigger>
            <n-button :role="toolbarIconShown('keyboard') ? undefined : 'menuitem'"
              quaternary
              size="small"
              class="device-indicator"
              :data-state="inputState"
              :aria-label="deviceStateLabel(t('keyboard.title', 'Keyboard'), inputState)"
              :disabled="pipActive"
            >
              <template #icon><Keyboard /></template>
              <span ref="keyboardLed" class="device-led" />
              <span class="toolbar-action-label">{{ t('keyboard.title', 'Keyboard') }}</span>
            </n-button>
          </template>
          {{ deviceStateLabel(t('keyboard.title', 'Keyboard'), inputState) }}
        </n-tooltip>
      </KeyboardControlPopover>
      </ToolbarIconSlot>

      <ToolbarIconSlot
        v-for="item in keyboardLockToolbarItems"
        :key="item.id"
        :collected="!toolbarIconShown(item.id)"
        :data-toolbar-item="item.id"
        :target="toolbarItemTarget(item.id)"
        :order="toolbarItemOrder(item.id)"
        @activate="onCollectedIconClick(item.id)"
      >
        <n-tooltip :disabled="!toolbarIconShown(item.id) || toolbarLauncher">
          <template #trigger>
            <n-button :role="toolbarIconShown(item.id) ? undefined : 'menuitem'"
              quaternary
              size="small"
              class="device-indicator"
              :data-state="keyboardLockDeviceState(item.value)"
              :aria-label="`${item.label}: ${keyboardLockLabel(item.value)}`"
              :disabled="pipActive"
            >
              <template #icon><component :is="item.icon" /></template>
              <span class="device-led" />
              <span class="toolbar-action-label">{{ item.label }}</span>
            </n-button>
          </template>
          {{ item.label }}: {{ keyboardLockLabel(item.value) }}
        </n-tooltip>
      </ToolbarIconSlot>

      <ToolbarIconSlot
        v-for="action in keyboardToolbarActions"
        :key="action.id"
        :data-toolbar-item="action.id"
        :collected="!toolbarIconShown(action.id)"
        :target="toolbarItemTarget(action.id)"
        :order="toolbarItemOrder(action.id)"
        @activate="onCollectedIconClick(action.id)"
      >
        <n-tooltip :disabled="toolbarLauncher || !toolbarIconShown(action.id)">
          <template #trigger>
            <n-button
              :role="toolbarIconShown(action.id) ? undefined : 'menuitem'"
              quaternary
              size="small"
              :aria-label="action.label"
              :disabled="pipActive"
              @click="selectKeyboard(action.key)"
            >
              <template #icon><component :is="action.icon" aria-hidden="true" /></template>
              <span class="toolbar-action-label">{{ action.label }}</span>
            </n-button>
          </template>
          {{ action.label }}
        </n-tooltip>
      </ToolbarIconSlot>

      <ToolbarIconSlot v-if="USB_GAMEPAD_UI_ENABLED && status?.hid?.gamepad"
        :collected="!toolbarIconShown('gamepad')"
        data-toolbar-item="gamepad"
        :target="toolbarItemTarget('gamepad')"
        :order="toolbarIconStyle('gamepad').order"
        @activate="onCollectedIconClick('gamepad')"
      >
      <GamepadPopover
        :hid="status?.hid"
        :placement="menuPlacement"
        :sheet="toolbarLauncher"
        @update:show="updateMenu('gamepad', $event)"
      >
        <n-tooltip :disabled="!toolbarIconShown('gamepad') || toolbarLauncher || openMenu === 'gamepad'">
          <template #trigger>
            <n-button :role="toolbarIconShown('gamepad') ? undefined : 'menuitem'"
              quaternary
              size="small"
              class="device-indicator"
              :data-state="gamepadState"
              :aria-label="deviceStateLabel(t('gamepad.title', 'Gamepad'), gamepadState)"
            >
              <template #icon><Gamepad2 /></template>
              <span ref="gamepadLed" class="device-led" />
              <span class="toolbar-action-label">{{ t('gamepad.title', 'Gamepad') }}</span>
            </n-button>
          </template>
          {{ deviceStateLabel(t('gamepad.title', 'Gamepad'), gamepadState) }}
        </n-tooltip>
      </GamepadPopover>
      </ToolbarIconSlot>

      <ToolbarIconSlot
        :collected="!toolbarIconShown('power')"
        data-toolbar-item="power"
        :target="toolbarItemTarget('power')"
        :order="toolbarIconStyle('power').order"
        @activate="onCollectedIconClick('power')"
      >
      <PowerControlPopover
        :available="Boolean(status?.power?.available)"
        :can-power="canPower && Boolean(status?.power?.available)"
        :pwr-led="status?.power?.pwr_led"
        :hdd-led="status?.power?.hdd_led"
        :show-hdd-indicator="showHddIndicator"
        :loading-action="powerAction"
        :placement="menuPlacement"
        :sheet="toolbarLauncher"
        @action="selectPower"
        @update:show="updateMenu('power', $event)"
        @update:show-hdd-indicator="updateHddIndicatorPreference"
      >
        <n-tooltip :disabled="!toolbarIconShown('power') || toolbarLauncher || openMenu === 'power'">
          <template #trigger>
            <n-button :role="toolbarIconShown('power') ? undefined : 'menuitem'"
              quaternary
              size="small"
              class="device-indicator power-device-indicator"
              :data-state="powerState"
              :loading="powerAction !== null"
              :aria-label="`${t('power.title', 'Power')}: ${powerStateLabel}`"
            >
              <template #icon><Power /></template>
              <span class="device-led" />
              <span class="toolbar-action-label">{{ t('power.title', 'Power') }}</span>
            </n-button>
          </template>
          {{ t('power.title', 'Power') }}: {{ powerStateLabel }}
        </n-tooltip>
      </PowerControlPopover>
      </ToolbarIconSlot>

      <div
        v-if="hddIndicatorVisible && toolbarIconShown('power')"
        class="toolbar-icon-slot"
        :data-toolbar-label="defaultLabelAttr"
        :style="{ order: toolbarIconStyle('power').order + 1 }"
      >
      <HddActivityIndicator
        :available="Boolean(status?.power?.available)"
        :led="status?.power?.hdd_led"
        :expanded="toolbarLauncher"
      />
      </div>

      <ToolbarIconSlot v-if="audioControlAvailable"
        :collected="!toolbarIconShown('audio')"
        data-toolbar-item="audio"
        :target="toolbarItemTarget('audio')"
        :order="toolbarIconStyle('audio').order"
        @activate="onCollectedIconClick('audio')"
      >
      <AudioPopover
        :status="status"
        :placement="menuPlacement"
        :sheet="toolbarLauncher"
        @update:show="updateMenu('audio', $event)"
        @session="audioSession = $event"
      >
        <n-tooltip :disabled="!toolbarIconShown('audio') || toolbarLauncher || openMenu === 'audio'">
          <template #trigger>
            <n-button :role="toolbarIconShown('audio') ? undefined : 'menuitem'"
              quaternary
              size="small"
              class="device-indicator"
              :data-state="audioState"
              :aria-label="`${t('usbAudio.title', 'Audio')}: ${audioStateLabel}`"
            >
              <template #icon><Volume2 /></template>
              <span class="device-led" />
              <span class="toolbar-action-label">{{ t('usbAudio.title', 'Audio') }}</span>
            </n-button>
          </template>
          {{ t('usbAudio.title', 'Audio') }}: {{ audioStateLabel }}
        </n-tooltip>
      </AudioPopover>
      </ToolbarIconSlot>

      <ToolbarIconSlot v-if="cameraAvailable"
        :collected="!toolbarIconShown('camera')"
        data-toolbar-item="camera"
        :target="toolbarItemTarget('camera')"
        :order="toolbarIconStyle('camera').order"
        @activate="onCollectedIconClick('camera')"
      >
      <CameraPopover
        :status="status"
        :placement="menuPlacement"
        :sheet="toolbarLauncher"
        @update:show="updateMenu('camera', $event)"
      >
        <n-tooltip :disabled="!toolbarIconShown('camera') || toolbarLauncher || openMenu === 'camera'">
          <template #trigger>
            <n-button :role="toolbarIconShown('camera') ? undefined : 'menuitem'"
              quaternary
              size="small"
              class="device-indicator"
              :data-state="cameraState"
              :aria-label="`${t('camera.title', 'Camera')}: ${cameraStateLabel}`"
            >
              <template #icon><Camera /></template>
              <span class="device-led" />
              <span class="toolbar-action-label">{{ t('camera.title', 'Camera') }}</span>
            </n-button>
          </template>
          {{ t('camera.title', 'Camera') }}: {{ cameraStateLabel }}
        </n-tooltip>
      </CameraPopover>
      </ToolbarIconSlot>

      <ToolbarIconSlot
        :collected="!toolbarIconShown('virtual_media')"
        data-toolbar-item="virtual_media"
        :target="toolbarItemTarget('virtual_media')"
        :order="toolbarIconStyle('virtual_media').order"
        @activate="onCollectedIconClick('virtual_media')"
      >
      <n-tooltip :disabled="!toolbarIconShown('virtual_media') || toolbarLauncher">
        <template #trigger>
          <n-button :role="toolbarIconShown('virtual_media') ? undefined : 'menuitem'"
            quaternary
            size="small"
            class="device-indicator"
            :data-state="mediaState"
            :aria-label="`${t('virtualMedia.title', 'Virtual Media')}: ${mediaStateLabel}`"
            @click="emit('media')"
          >
            <template #icon><component :is="mediaIcon" /></template>
            <span class="device-led" />
            <span class="toolbar-action-label">{{ t('virtualMedia.title', 'Virtual Media') }}</span>
          </n-button>
        </template>
        {{ t('virtualMedia.title', 'Virtual Media') }}: {{ mediaStateLabel }}
        <template v-if="browserIsoProgress && msdStatus?.iso_mounted === 'browser'">
          <br />{{ browserIsoProgress.name }}
          <br />{{ t('virtualMedia.readSpeed', 'Read speed:') }} {{ formatMediaReadSpeed(browserIsoProgress.bytesPerSecond) }}
        </template>
      </n-tooltip>
      </ToolbarIconSlot>

      <div
        v-for="item in deviceControlExtensions"
        :key="`${item.extensionId}:${item.slot}:${item.order}`"
        class="toolbar-icon-slot"
        :data-toolbar-label="defaultLabelAttr"
        style="order: 1000"
      >
        <component :is="item.component" v-bind="extensionHostProps" />
      </div>

    </div>

    <PinnedTools :mobile="toolbarLauncher" :vertical="toolbarVertical" :placement="menuPlacement" :layout="toolbarLayout.layout.value" :order="toolbarLayout.order.value" :folder-targets="folderTargets" :show-labels="toolbarLayout.showLabels.value" :labels-editable="canArrangeToolbar && !toolbarContext.locked.value" @overlay="pinnedOverflowOpen = $event" @activate="onPinnedToolActivate" @label="setItemLabel" />

    <div v-for="folder in toolbarLayout.folders.value" :key="folder.id" class="toolbar-icon-slot toolbar-folder-slot" :data-toolbar-item="`folder:${folder.id}`" :data-toolbar-folder="folder.id" :data-toolbar-label="labelAttr(`folder:${folder.id}`)" :style="{ order: toolbarItemOrder(`folder:${folder.id}`) }">
      <ToolbarCollectionMenu :title="folder.name" :icon="folder.icon" :folder-id="folder.id" :show="folderOpen === folder.id" :count="folderItemCount(folder)" :mobile="toolbarLauncher" :child-open="openMenu !== null || toolbox.menuOpen || keyboardTextWindowOpen" :placement="menuPlacement" @update:show="setFolderOpen(folder.id, $event)" @target="setFolderTarget(folder.id, $event)" @contextmenu="openMenuItemContext">
        <template v-if="canArrangeToolbar && !toolbarContext.locked.value" #footer><n-button quaternary block class="toolbar-folder-edit-button" @click="openFolderEditor(folder)">{{ t('toolbar.folders.edit', 'Edit folder') }}</n-button></template>
      </ToolbarCollectionMenu>
    </div>

    <div class="toolbar-actions" :class="{ 'is-iconless': !actionClusterShown }">
      <div
        v-for="item in actionStartExtensions"
        :key="`${item.extensionId}:${item.slot}:${item.order}`"
        class="toolbar-icon-slot"
        :data-toolbar-label="defaultLabelAttr"
        style="order: 0"
      >
        <component :is="item.component" v-bind="extensionHostProps" />
      </div>

      <ToolbarIconSlot
        :collected="!toolbarIconShown('performance')"
        data-toolbar-item="performance"
        :target="toolbarItemTarget('performance')"
        :order="toolbarIconStyle('performance').order"
        @activate="onCollectedIconClick('performance')"
      >
      <n-tooltip :disabled="!toolbarIconShown('performance') || toolbarLauncher">
        <template #trigger>
          <n-button :role="toolbarIconShown('performance') ? undefined : 'menuitem'"
            quaternary
            size="small"
            :aria-pressed="performanceOpen"
            :aria-label="performanceOpen
              ? t('screen.hidePerformance', 'Hide performance overlay')
              : t('screen.showPerformance', 'Show performance overlay')"
            @click="emit('update:performanceOpen', !performanceOpen, $event)"
          >
            <template #icon><Activity /></template>
            <span class="toolbar-action-label">{{ t('toolbar.performance', 'Stats') }}</span>
          </n-button>
        </template>
        {{ performanceOpen
          ? t('screen.hidePerformance', 'Hide performance overlay')
          : t('screen.showPerformance', 'Show performance overlay') }}
      </n-tooltip>
      </ToolbarIconSlot>

      <ToolbarIconSlot
        :collected="!toolbarIconShown('fullscreen')"
        data-toolbar-item="fullscreen"
        :target="toolbarItemTarget('fullscreen')"
        :order="toolbarIconStyle('fullscreen').order"
        @activate="onCollectedIconClick('fullscreen')"
      >
      <n-tooltip :disabled="!toolbarIconShown('fullscreen') || toolbarLauncher">
        <template #trigger>
          <n-button :role="toolbarIconShown('fullscreen') ? undefined : 'menuitem'"
            quaternary
            size="small"
            :aria-label="t('fullscreen.toggle', 'Toggle fullscreen')"
            @click="emit('fullscreen')"
          >
            <template #icon><Minimize v-if="fullscreen" /><Maximize v-else /></template>
            <span class="toolbar-action-label">{{ t('toolbar.fullscreen', 'Full screen') }}</span>
          </n-button>
        </template>
        {{ t('fullscreen.toggle', 'Toggle fullscreen') }}
      </n-tooltip>
      </ToolbarIconSlot>

      <ToolbarIconSlot v-if="toolbox.allowed"
        :collected="!toolbarIconShown('toolbox')"
        data-toolbar-item="toolbox"
        :target="toolbarItemTarget('toolbox')"
        :order="toolbarIconStyle('toolbox').order"
        @activate="onCollectedIconClick('toolbox')"
      >
      <ToolboxMenu :menu-item="!toolbarIconShown('toolbox')" :mobile="toolbarLauncher || !toolbarIconShown('toolbox')" :placement="menuPlacement" />
      </ToolbarIconSlot>

      <ToolbarIconSlot
        :collected="!toolbarIconShown('notifications')"
        data-toolbar-item="notifications"
        :target="toolbarItemTarget('notifications')"
        :order="toolbarIconStyle('notifications').order"
        @activate="onCollectedIconClick('notifications')"
      >
      <NotificationCenterPopover
        :placement="menuPlacement"
        :sheet="toolbarLauncher"
        @update:show="updateMenu('notifications', $event)"
      >
        <n-tooltip :disabled="!toolbarIconShown('notifications') || toolbarLauncher || openMenu === 'notifications'">
          <template #trigger>
            <n-button :role="toolbarIconShown('notifications') ? undefined : 'menuitem'"
              quaternary
              size="small"
              class="notification-button"
              :aria-label="unreadNotifications
                ? `${t('notifications.title', 'Notifications')} (${unreadNotificationsLabel})`
                : t('notifications.title', 'Notifications')"
            >
              <template #icon><Bell /></template>
              <span v-if="unreadNotifications" class="notification-badge" aria-hidden="true">{{ unreadNotificationsLabel }}</span>
              <span class="toolbar-action-label">{{ t('notifications.title', 'Notifications') }}</span>
            </n-button>
          </template>
          {{ t('notifications.title', 'Notifications') }}
        </n-tooltip>
      </NotificationCenterPopover>
      </ToolbarIconSlot>

      <div v-if="collectedIcons.length" data-toolbar-item="collection" class="toolbar-icon-slot" :data-toolbar-label="labelAttr('collection')" :style="toolbarIconStyle('collection')">
        <ToolbarCollectionMenu
          :show="collectionMenuOpen"
          :count="collectedIcons.length"
          :mobile="toolbarLauncher"
          :child-open="openMenu !== null || toolbox.menuOpen || keyboardTextWindowOpen"
          :placement="menuPlacement"
          @update:show="collectionMenuOpen = $event"
          @target="collectedIconsTarget = $event"
          @contextmenu="openMenuItemContext"
        />
      </div>

      <div v-if="canSettings" data-toolbar-item="settings" class="toolbar-icon-slot" :data-toolbar-label="labelAttr('settings')" :style="toolbarIconStyle('settings')">
      <n-tooltip :disabled="toolbarLauncher">
        <template #trigger>
          <n-button quaternary size="small" :aria-label="t('settings.title')" @click="emit('settings')">
            <template #icon><Settings /></template>
            <span class="toolbar-action-label">{{ t('settings.title') }}</span>
          </n-button>
        </template>
        {{ t('settings.title') }}
      </n-tooltip>
      </div>

      <div
        v-for="item in actionEndExtensions"
        :key="`${item.extensionId}:${item.slot}:${item.order}`"
        class="toolbar-icon-slot"
        :data-toolbar-label="defaultLabelAttr"
        style="order: 2000"
      >
        <component :is="item.component" v-bind="extensionHostProps" />
      </div>

      <ToolbarIconSlot
        :collected="!toolbarIconShown('language')"
        data-toolbar-item="language"
        :target="toolbarItemTarget('language')"
        :order="toolbarIconStyle('language').order"
        @activate="onCollectedIconClick('language')"
      >
      <n-dropdown
        v-if="!toolbarLauncher"
        trigger="click"
        :show="openMenu === 'language'"
        :to="overlayTo"
        :placement="menuPlacement"
        :options="languageMenuOptions"
        :menu-props="() => ({ class: 'host-menu' })"
        @select="setLanguage(String($event))"
        @update:show="updateMenu('language', $event)"
      >
        <n-tooltip :disabled="openMenu === 'language' || !toolbarIconShown('language')">
          <template #trigger>
            <n-button :role="toolbarIconShown('language') ? undefined : 'menuitem'" quaternary size="small" :aria-label="t('settings.appearance.language')">
              <template #icon><Languages /></template>
              <span class="toolbar-action-label">{{ t('settings.appearance.language') }}</span>
            </n-button>
          </template>
          {{ t('settings.appearance.language') }}
        </n-tooltip>
      </n-dropdown>
      <ControlOverlay
        v-else
        :show="openMenu === 'language'"
        sheet
        @update:show="updateMenu('language', $event)"
      >
        <n-button :role="toolbarIconShown('language') ? undefined : 'menuitem'" quaternary size="small" :aria-label="t('settings.appearance.language')">
          <template #icon><Languages /></template>
          <span class="toolbar-action-label">{{ t('settings.appearance.language') }}</span>
        </n-button>
        <template #title>{{ t('settings.appearance.language') }}</template>
        <template #panel>
          <header class="control-popover-header">
            <strong>{{ t('settings.appearance.language') }}</strong>
          </header>
          <div class="control-sheet-list">
            <button
              v-for="language in languageOptions"
              :key="language.value"
              type="button"
              class="control-sheet-row"
              :aria-current="language.value === currentLanguage ? true : undefined"
              @click="pickLanguage(language.value)"
            >
              {{ language.label }}
            </button>
          </div>
        </template>
      </ControlOverlay>
      </ToolbarIconSlot>

      <ToolbarIconSlot :class="{ 'toolbar-account': toolbarIconShown('account') }"
        :collected="!toolbarIconShown('account')"
        data-toolbar-item="account"
        :target="toolbarItemTarget('account')"
        :order="toolbarIconStyle('account').order"
        @activate="onCollectedIconClick('account')"
      >
        <n-dropdown
          v-if="!toolbarLauncher"
          :style="toolbarIconStyle('account')"
          trigger="click"
          :show="openMenu === 'account'"
          :to="overlayTo"
          :placement="menuPlacement"
          :options="accountOptions"
          :menu-props="themeMenuProps"
          @select="selectAccount"
          @update:show="updateMenu('account', $event)"
        >
          <n-tooltip :disabled="openMenu === 'account' || !toolbarIconShown('account')">
            <template #trigger>
              <n-button :role="toolbarIconShown('account') ? undefined : 'menuitem'"
                quaternary
                size="small"
                class="account-button"
                :aria-label="t('settings.account.title', 'Account')"
              >
                <template #icon><CircleUserRound /></template>
                <span v-if="!toolbarIconShown('account') || toolbarVertical && toolbarLayout.labelShown('account')" class="toolbar-action-label">{{ t('settings.account.title', 'Account') }}</span>
                <span v-if="!toolbarVertical && toolbarIconShown('account')" class="button-label account-name">{{ username }}</span>
              </n-button>
            </template>
            {{ t('settings.account.title', 'Account') }}
          </n-tooltip>
        </n-dropdown>
        <ControlOverlay
          v-else
          :style="toolbarIconStyle('account')"
          :show="openMenu === 'account'"
          sheet
          @update:show="updateMenu('account', $event)"
        >
          <n-button :role="toolbarIconShown('account') ? undefined : 'menuitem'"
            quaternary
            size="small"
            class="account-button"
            :aria-label="t('settings.account.title', 'Account')"
          >
            <template #icon><CircleUserRound /></template>
            <span class="toolbar-action-label">{{ username }}</span>
          </n-button>
          <template #title>{{ t('settings.account.title', 'Account') }}</template>
          <template #panel>
            <header class="control-popover-header">
              <strong>{{ t('settings.account.title', 'Account') }}</strong>
            </header>
            <div class="control-sheet-list">
              <p class="control-sheet-label">{{ t('settings.appearance.theme', 'Theme') }}</p>
              <button
                v-for="choice in themeChoices"
                :key="choice.key"
                type="button"
                class="control-sheet-row theme-choice-row"
                :aria-current="selectedThemeChoice === choice.key ? true : undefined"
                @click="pickTheme(choice.key)"
              >
                <component :is="choice.icon" :size="18" aria-hidden="true" />
                <span>{{ choice.label }}</span>
                <Check v-if="selectedThemeChoice === choice.key" :size="16" aria-hidden="true" />
              </button>
              <button type="button" class="control-sheet-row" @click="pickAccount('settings')">
                {{ t('settings.account.manage', 'Account settings') }}
              </button>
              <button type="button" class="control-sheet-row" @click="pickAccount('logout')">
                {{ t('settings.account.logoutBtn', 'Logout') }}
              </button>
            </div>
          </template>
        </ControlOverlay>
      </ToolbarIconSlot>
    </div>
    </div>
    </div>
    </Transition>
    </Teleport>
  </header>
  <n-dropdown trigger="manual" :show="toolbarContext.show.value" :x="toolbarContext.position.value.x" :y="toolbarContext.position.value.y" :options="toolbarContext.menuOptions.value" :to="overlayTo" :menu-props="() => ({ class: 'host-menu' })" @select="toolbarContext.select" @clickoutside="toolbarContext.show.value = false" @update:show="toolbarContext.show.value = $event" />
  <ConsoleProblemPopover
    :problem="problemPopoverShown ? anchoredProblem : null"
    :target="problemTarget"
    :placement="menuPlacement"
  />
  <AnchoredToolbarPopover :show="cropPopoverShown" :target="cropTarget" :placement="menuPlacement" :z-index="1720">
    <FrameCropNoticeContent v-if="cropEdges" :edges="cropEdgeMessage" :absolute="mouseMode !== 'relative'"
      :restoring="restoringCrop" :restore-failed="cropRestoreFailed" @restore="restoreFullFrame"
      @adjust="openFrameCalibration" @dismiss="dismissCropNotice" />
  </AnchoredToolbarPopover>
  <FrameCalibration v-if="calibrating" :current="configuredCrop" @saved="finishFrameCalibration" @close="closeFrameCalibration" />
  <ToolbarFolderDialog :show="folderEditorOpen" :folder="editingFolder" :options="folderOptions" :saving="toolbarLayout.saving.value" @update:show="folderEditorOpen = $event" @save="saveFolder" />
  <KeyboardTextWindow
    ref="keyboardTextWindow"
    :show="keyboardTextWindowOpen"
    :layout="keyboardLayout"
    :input-suspended="pipActive"
    @update:show="onKeyboardTextWindow"
  />
  <Teleport :to="overlayTo">
    <div v-if="itemDrag.hint.value" class="toolbar-item-drop-hint" role="status" :style="{ left: `${itemDrag.hint.value.x}px`, top: `${itemDrag.hint.value.y}px` }">{{ itemDrag.hint.value.mode === 'merge' ? t('toolbar.folders.dropToCreate', 'Release to create a folder') : t('toolbar.folders.dropToAdd', 'Release to add to folder') }}</div>
    <div
      v-if="toolbarLauncher && launcherMenuOpen"
      class="toolbar-launcher-mask"
      @click="setLauncherMenuOpen(false)"
    />
    <div
      v-if="toolbarSnapHint && !toolbarLauncher"
      class="toolbar-snap-preview"
      :class="[`is-${toolbarSnapHint.dock}`, `is-${toolbarSnapHint.mode}`]"
      aria-hidden="true"
    />
    <div
      v-if="toolbarSnapHint && !toolbarLauncher"
      class="toolbar-snap-popover"
      :class="[`is-${toolbarSnapHint.dock}`, `is-${toolbarSnapHint.mode}`]"
      role="status"
    >
      {{ toolbarSnapHintText }}
    </div>
    <div
      v-if="hideEdge && edgeHidden"
      class="toolbar-reveal-hotspot"
      :class="`is-${hideEdge}`"
      :style="revealHotspotStyle"
      aria-hidden="true"
      @pointerenter="onToolbarChromePointerEnter"
      @pointerdown="onToolbarChromePointerEnter"
      @pointerleave="onToolbarChromePointerLeave"
    />
  </Teleport>
</template>

<style scoped>
.calibration-icon { display: inline-flex; position: relative; }
.calibration-mark { position: absolute; top: -4px; right: -6px; display: grid; place-items: center; width: 12px; height: 12px; border-radius: 50%; color: var(--n-color, white); background: var(--n-text-color, #333); pointer-events: none; }
</style>
