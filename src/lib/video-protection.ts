import type { ConfigSchema, OneKVMConfig } from '../api/client'
import { t } from '@/i18n/runtime'

type Video = OneKVMConfig['video']
export type ProtectionKey = 'adaptive_compression' | 'webrtc_fec'

interface ProtectionOption {
  key: ProtectionKey
  label: string
  hint: string
}

export function videoProtectionOptions(video?: Video | null, capabilities?: ConfigSchema['capabilities']): ProtectionOption[] {
  if (!video || !capabilities || !['auto', 'h264', 'h265'].includes(video.codec)) return []
  const options: ProtectionOption[] = []
  const avc = capabilities.video_adaptive_compression_h264
  const hevc = capabilities.video_adaptive_compression_h265
  if (typeof video.h26x.adaptive_compression === 'boolean' &&
      ((avc && video.codec !== 'h265') || (hevc && video.codec !== 'h264'))) {
    const hint = t('screen.adaptiveCompressionTip', 'With automatic QP at 1080p60, compression increases when the bitrate ceiling falls to 2 Mbps or less. Small text may look softer.')
    options.push({
      key: 'adaptive_compression',
      label: t('screen.adaptiveCompression', 'Adaptive compression'),
      hint: hevc && !avc ? `${t('screen.hevcOnly', 'H.265 only.')} ${hint}` : hint,
    })
  }
  if (capabilities.video_webrtc_fec && typeof video.h26x.webrtc_fec === 'boolean') {
    options.push({
      key: 'webrtc_fec',
      label: t('screen.webrtcFec', 'Adaptive WebRTC FEC'),
      hint: t('screen.webrtcFecTip', 'From the next WebRTC connection, compatible browsers can recover lost video packets. This may use more bandwidth.'),
    })
  }
  return options
}
