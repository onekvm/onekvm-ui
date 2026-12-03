/** Translate known Wi-Fi failures while preserving unexpected diagnostic details. */
export function wifiErrorText(raw: string, translate: (path: string, fallback: string) => string): string {
  if (raw === 'Wi-Fi association timed out; previous saved networks restored') {
    return translate('network.wifi.connectionTimeout', 'Could not connect to Wi-Fi in time. Previous saved network settings have been restored. Check the password and signal, then try again.')
  }
  if (raw === 'Wi-Fi connection already in progress') {
    return translate('network.wifi.connectionInProgress', 'A Wi-Fi connection is already in progress. Please wait.')
  }
  if (raw === "WPS timed out. Press the router's WPS button and try again.") {
    return translate('network.wifi.wpsTimeout', 'WPS timed out. Press the WPS button on your router and try again.')
  }
  if (raw === 'WPS cancelled') {
    return translate('network.wifi.wpsCancelled', 'WPS pairing cancelled.')
  }
  if (raw.startsWith('WPS ') || raw.includes(' WPS')) {
    return translate('network.wifi.wpsFailed', 'WPS pairing failed. Check that your router supports WPS and try again.')
  }
  return raw
}
