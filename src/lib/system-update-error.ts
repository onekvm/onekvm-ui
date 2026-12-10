/** Recognize stable helper codes and diagnostics returned by older images. */
export function systemUpdateErrorText(raw: string, translate: (key: string, fallback: string) => string): string {
  const text = raw.toLowerCase()
  // Older Core sent bare diagnostics; a coded message is matched by its code only.
  const legacy = !/\[update_[a-z_]+\]/.test(text)
  let kind: string
  let fallback: string
  if (text.includes('[update_unsupported]')) {
    kind = 'unsupported'
    fallback = 'This device does not support system updates. To update, flash new firmware to its storage.'
  } else if (text.includes('[update_payload_corrupted]') || text.includes('bundle payload is corrupted') || text.includes('verification of data area failed')) {
    kind = 'payloadCorrupted'
    fallback = 'Update file data verification failed. Download the firmware again, compare its SHA-256 with the published checksum, then upload it again.'
  } else if (text.includes('[update_signature_invalid]') || text.includes('signature verification failed') || text.includes('failed to verify signature') || text.includes('no matching key found')) {
    kind = 'signatureInvalid'
    fallback = 'Update signature verification failed. Use firmware signed for this device and check the device date and time.'
  } else if (text.includes('target-kernel-metadata') || text.includes('target image is missing kernel magic metadata')) {
    kind = 'kernelMetadataMissing'
    fallback = 'The upgrade plan is missing target kernel compatibility metadata. Cancel this update and upload the latest complete firmware again. If this persists, export diagnostics. This cannot be fixed by uploading a plugin package.'
  } else if (text.includes('[update_extract_failed]') || text.includes('extract verified update bundle:')) {
    kind = 'extractFailed'
    fallback = 'Could not verify or extract the update file. Check available storage and upload a complete firmware file again.'
  } else if (text.includes('[update_check_failed]') || (legacy && text.includes('check github releases:'))) {
    kind = 'checkFailed'
    fallback = "Couldn't get release information from GitHub. Check the device's network, then try again."
  } else if (text.includes('[update_network_disabled]')) {
    kind = 'networkDisabled'
    fallback = "This device's network policy blocks update downloads. Upload an update bundle instead."
  } else if (text.includes('[update_download_failed]') || (legacy && text.includes('download update:'))) {
    kind = 'downloadFailed'
    fallback = "Couldn't download the update bundle. Check the device's network, then try again."
  } else if (text.includes('[update_source_failed]')) {
    kind = 'sourceFailed'
    fallback = "Couldn't get the update bundle from the address you entered. Check the address and the device's network, then try again."
  } else if (text.includes('[update_source_unreadable]')) {
    kind = 'sourceUnreadable'
    fallback = "Couldn't read the selected update bundle. Make sure the file exists and is complete."
  } else if (text.includes('[update_size_mismatch]') || text.includes('update download is incomplete')) {
    kind = 'sizeMismatch'
    fallback = "The update bundle isn't the expected size and may be incomplete. Try again."
  } else if (text.includes('[update_too_large]')) {
    kind = 'tooLarge'
    fallback = "The update bundle is larger than 512 MiB and can't be installed."
  } else if (text.includes('[update_storage_failed]')) {
    kind = 'storageFailed'
    fallback = "Couldn't save the update bundle. Check the device's free storage, then try again."
  } else if (text.includes('[update_interrupted]')) {
    kind = 'interrupted'
    fallback = 'The update stopped before it was ready to install. Start it again.'
  } else if (text.includes('[update_rate_limited]')) {
    const retry = new Date(/try again after (\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ)/i.exec(raw)?.[1] || NaN)
    if (!Number.isNaN(retry.getTime())) {
      const time = [retry.getHours(), retry.getMinutes()].map(part => String(part).padStart(2, '0')).join(':')
      return translate('settings.advancedSettings.systemPage.updateErrors.rateLimited', 'GitHub request limit reached. Try again after {time}.').replace('{time}', time)
    }
    kind = 'rateLimitedLater'
    fallback = 'GitHub request limit reached. Try again later.'
  } else return raw
  return translate(`settings.advancedSettings.systemPage.updateErrors.${kind}`, fallback)
}
