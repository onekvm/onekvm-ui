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
console.log('system update errors passed')
