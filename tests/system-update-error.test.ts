import assert from 'node:assert/strict'
import { systemUpdateErrorText } from '../src/lib/system-update-error.ts'
const en = (_key: string, fallback: string) => fallback
const raw = "onekvm-extension: extract verified update bundle: Verified inline signature by 'CN = OneKVM'\nVerification failed at position 56430592.\nVerification of data area failed. Failed to extract bundle: bundle payload is corrupted"
assert.match(systemUpdateErrorText(raw, en), /data verification failed/)
assert.doesNotMatch(systemUpdateErrorText(raw, en), /signature verification failed/)
assert.match(systemUpdateErrorText('[update_payload_corrupted] failure', en), /SHA-256/)
assert.match(systemUpdateErrorText('signature verification failed', en), /device date and time/)
assert.match(systemUpdateErrorText('target-kernel-metadata', en), /cannot be fixed by uploading a plugin/)
assert.match(systemUpdateErrorText('extract verified update bundle: unknown failure', en), /available storage/)
assert.equal(systemUpdateErrorText('unrelated error', en), 'unrelated error')
assert.match(systemUpdateErrorText('[update_unsupported] This device does not support system updates.', en), /flash new firmware/)
assert.equal(systemUpdateErrorText('[update_unsupported] x', (key) => key), 'settings.advancedSettings.systemPage.updateErrors.unsupported')
assert.equal(systemUpdateErrorText(raw, (key) => key), 'settings.advancedSettings.systemPage.updateErrors.payloadCorrupted')
const limited = '[update_rate_limited] GitHub API rate limit reached (HTTP 403); try again after 2026-12-09T13:14:51Z'
assert.match(systemUpdateErrorText(limited, en), /^GitHub request limit reached\. Try again after \d{2}:\d{2}\.$/)
assert.equal(systemUpdateErrorText(limited, (key) => key), 'settings.advancedSettings.systemPage.updateErrors.rateLimited')
assert.equal(systemUpdateErrorText('[update_rate_limited] GitHub API rate limit reached (HTTP 429); try again later', en), 'GitHub request limit reached. Try again later.')
const key = (name: string) => name
const coded: Array<[string, string]> = [
  ['[update_check_failed] check GitHub releases: Connection Failed', 'checkFailed'],
  ['check GitHub releases: Connection Failed', 'checkFailed'],
  ['[update_network_disabled] update is disabled by the installed network policy', 'networkDisabled'],
  ['[update_download_failed] download update: https://github.com/x.fwup: status code 404', 'downloadFailed'],
  ['download update: http://127.0.0.1:9/update.fwup: Connection Failed', 'downloadFailed'],
  ['[update_source_failed] TFTP download failed: timeout', 'sourceFailed'],
  ['[update_source_unreadable] open update bundle: No such file or directory', 'sourceUnreadable'],
  ['[update_size_mismatch] update bundle is empty or incomplete', 'sizeMismatch'],
  ['update download is incomplete', 'sizeMismatch'],
  ['[update_too_large] update bundle exceeds 512 MiB', 'tooLarge'],
  ['[update_storage_failed] store update: No space left on device (os error 28)', 'storageFailed'],
  ['[update_interrupted] update download was interrupted', 'interrupted'],
  ['onekvm-extension: download update: https://github.com/x.fwup: status code 404', 'downloadFailed'],
  ['onekvm-extension: check GitHub releases: Connection Failed', 'checkFailed'],
  ['[update_source_failed] download update: http://127.0.0.1:9/update.fwup: Connection Failed', 'sourceFailed'],
  ['[update_source_unreadable] read NFS bundle: check GitHub releases: x', 'sourceUnreadable'],
]
for (const [error, kind] of coded) assert.equal(systemUpdateErrorText(error, key), `settings.advancedSettings.systemPage.updateErrors.${kind}`)
assert.match(systemUpdateErrorText('[update_download_failed] download update: x', en), /^Couldn't download the update bundle/)
console.log('system update errors passed')
