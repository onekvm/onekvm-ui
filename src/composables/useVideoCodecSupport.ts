import { computed, onMounted, readonly, shallowRef, toValue, type MaybeRefOrGetter } from 'vue'

import { t } from '@/i18n/runtime'
import { detectH265WebRTCVideoSupport, h265SupportForTransport, SHOW_MJPEG_KEY, visibleVideoCodecOptions, type EncodedVideoTransport } from '@/lib/video-transport'
import { detectH265WebSocketVideoSupport } from '@/lib/websocket-video-support'

const mjpegPreference = shallowRef(localStorage.getItem(SHOW_MJPEG_KEY) === 'true')
const showMjpeg = computed({
  get: () => mjpegPreference.value,
  set: (show: boolean) => {
    localStorage.setItem(SHOW_MJPEG_KEY, String(show))
    mjpegPreference.value = show
  },
})

export function useVideoCodecSupport(
  transport: MaybeRefOrGetter<EncodedVideoTransport>,
  currentCodec: () => string,
  supported: () => readonly string[],
) {
  const h265WebRTCSupported = shallowRef<boolean | null>(null)
  const h265WebSocketSupported = shallowRef<boolean | null>(null)
  const h265Supported = computed(() => h265SupportForTransport(
    toValue(transport), h265WebRTCSupported.value, h265WebSocketSupported.value,
  ))
  const h265Option = computed(() => ({
    label: h265Supported.value === null
      ? t('screen.h265Checking', 'H.265 (checking…)')
      : h265Supported.value
        ? 'H.265'
        : t('screen.h265Unavailable', 'H.265 (unavailable with this protocol)'),
    value: 'h265',
    disabled: h265Supported.value !== true,
  }))
  const codecOptions = computed(() => visibleVideoCodecOptions<
    { label: string; value: string; disabled?: boolean }
  >([
    { label: t('screen.auto', 'Automatic'), value: 'auto' },
    { label: 'H.264', value: 'h264' },
    h265Option.value,
    { label: 'MJPEG', value: 'mjpeg' },
  ], supported(), currentCodec(), showMjpeg.value))

  onMounted(() => {
    void detectH265WebRTCVideoSupport().then((supported) => {
      h265WebRTCSupported.value = supported
    })
    void detectH265WebSocketVideoSupport().then((supported) => {
      h265WebSocketSupported.value = supported
    })
  })

  return {
    h265WebRTCSupported: readonly(h265WebRTCSupported),
    h265WebSocketSupported: readonly(h265WebSocketSupported),
    codecOptions,
    showMjpeg,
  }
}
