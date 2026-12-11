import assert from 'node:assert/strict'
import { test } from 'node:test'

import { extensionHostErrorText, hasExtensionHostErrorPrefix } from '../src/lib/extension-host-error.ts'
import english from '../src/i18n/locales/en.ts'
import simplified from '../src/i18n/locales/zh.ts'
import traditional from '../src/i18n/locales/zh_tw.ts'

const fallback = (_path: string, text: string) => text
const response = (message: string, status: number) => Object.assign(new Error(message), { status })

test('extension-provided text and startup failures retain their details', () => {
  const stderr = [
    'extension screen-display: preparing legacy service',
    'extension screen-display: submitting transient service',
    'onekvm-extension-host: extension screen-display exited during startup',
  ].join('\n')
  assert.equal(
    extensionHostErrorText('onekvm-extension-host: StartTransientUnit failed (-22)', fallback),
    'The plugin could not be started. The system rejected the service setup (error -22).',
  )
  assert.equal(
    extensionHostErrorText(stderr, fallback, id => id === 'screen-display' ? 'Screen display' : id),
    'Screen display exited immediately after starting and is not running.',
  )
  assert.equal(
    extensionHostErrorText('onekvm-extension-host: onekvm-extension: localized-error: 此裝置無法播放 MP4。', fallback),
    '此裝置無法播放 MP4。',
  )
  assert.equal(
    extensionHostErrorText('onekvm-extension: localized-error: ', fallback),
    english.translation.settings.plugins.operationFailed,
  )
})

test('Core and host wrappers are stripped only at the start of an error line', () => {
  const reason = 'token rejected'
  for (const prefix of [
    'execute action: ',
    'onekvm-extension-helper: ',
    'onekvm-extension-manager: ',
    'extension host unavailable: ',
    'write extension host request: ',
    'decode extension host response: ',
    'run controller: ',
    'ensure process: ',
    'remove process: ',
    'remove all processes: ',
    'restart process: ',
    'list processes: ',
    'controller action remove/worker: ',
    'read extension helper address: ',
    'decode method response: ',
    'start extension helper: ',
    'decode controller plan: ',
    'start controller: ',
    'prepare controller pipes: ',
    'attach managed process cgroup: ',
    'decode extension job result: ',
    'stop extension service before removal: ',
    'migrate extension configuration: ',
    'decode dynamic extension directories: ',
    'stop onekvm-extension-fixture@helper.service: ',
    'onekvm-extension-fixture@helper.service: ',
    'read manifest /data/apps/x/2:1.0/manifest.json: ',
    'inspect manifest for x/1.0: ',
    'decode manifest: ',
    'invalid state for x: ',
    'invalid legacy state for x: ',
    'read system plugin registrations: ',
    'decode system plugin registration a.json: ',
    'invalid machine extension_memory_budget: ',
    'read control: ',
    'read ar member control.tar.gz: ',
    'open IPKS archive: ',
    'verify IPKS publisher signature: ',
    'signed feed update failed: ',
    'reject package feed: ',
    'record refresh of feed index testing: ',
    'enable /data/pkg-state/opkg/feeds/testing: ',
    'inspect source public key: ',
    'switch feed symlink: ',
    'load network kernel module wireguard: ',
    'cannot read network policy: ',
    'read userdata write policy: ',
    'lock userdata for writing: ',
    'chown opkg config dir: ',
    'create extension account registry: ',
    'useradd: ',
    'inspect extension directory /run/onekvm/extensions/x: ',
    'runtime image x/2:1.0: ',
    'runtime image x/1.0: open data: ',
    'create runtime image authorization: ',
    'mount read-only SquashFS: ',
    'estimate rollback space for x: ',
    'recover x: ',
    'prepare extension upload directory /var/tmp/onekvm/uploads: ',
    'inspect extension upload directory /var/tmp/onekvm/uploads: ',
    'secure extension upload directory /var/tmp/onekvm/uploads: ',
    'create extension upload: ',
    'discard extension upload: ',
  ]) {
    assert.equal(hasExtensionHostErrorPrefix(new Error(prefix + reason)), true, prefix)
    assert.equal(
      extensionHostErrorText('onekvm-extension-host: ' + prefix + 'onekvm-extension-helper: ' + reason, fallback),
      'The plugin could not complete the operation. Reason: token rejected',
      prefix,
    )
  }
  assert.equal(
    extensionHostErrorText('onekvm-extension-helper: execute action: localized-error: 请检查令牌。', fallback),
    '请检查令牌。',
  )
  assert.equal(
    extensionHostErrorText('onekvm-extension-host: execute action: HTTP 502', fallback),
    'The plugin could not complete the operation (HTTP 502).',
  )
  assert.equal(
    extensionHostErrorText('Token issue during execute action: token rejected', fallback),
    'The plugin could not complete the operation. Reason: Token issue during execute action: token rejected',
  )
  assert.equal(
    extensionHostErrorText('onekvm-extension-host: start extension helper: StartTransientUnit failed (-22); see journal for onekvm-extension-image@fixture.service', fallback),
    'The plugin could not be started. The system rejected the service setup (error -22).',
  )
  assert.equal(
    extensionHostErrorText('onekvm-extension-host: installed extension failed validation: runtime images require a publisher-signed IPKS or a signed feed', fallback),
    'This plugin needs a signed package. Choose a publisher-signed IPKS or install from a signed source.',
  )
  assert.equal(
    extensionHostErrorText('onekvm-extension-host: runtime image x/1.0: usr/bin/app: unsafe runtime image ownership or permissions', fallback),
    'The plugin could not complete the operation. Reason: unsafe runtime image ownership or permissions',
  )
  assert.equal(
    extensionHostErrorText('onekvm-extension-host: signed feed update failed: origin timed out; restore feed configuration: switch feed symlink: I/O error', fallback),
    'The plugin could not complete the operation. Reason: origin timed out · I/O error',
  )
})

for (const [language, dictionary] of [['en', english], ['zh-CN', simplified], ['zh-TW', traditional]] as const) {
  const messages = dictionary.translation.settings.plugins
  const translate = (key: string, fallbackText: string) =>
    messages[key.split('.').at(-1) as keyof typeof messages] ?? fallbackText
  const render = (reason: unknown) => extensionHostErrorText(reason, translate)
  const format = (message: string, values: Record<string, string>) =>
    message.replace(/\{(\w+)\}/g, (_, key) => values[key])
  const join = (summary: string, detail: string) => language === 'en' ? summary + ' ' + detail : summary + detail

  test(`${language} shows actionable permission, storage, size and configuration failures`, () => {
    assert.equal(render(response('permission denied', 403)), messages.operationForbidden)
    assert.equal(render(response('Forbidden', 403)), messages.operationForbidden)
    for (const reason of ['request body is too large', 'extension request is too large', 'HTTP 413']) {
      assert.equal(render(reason), messages.requestTooLarge)
    }
    assert.equal(render(response('custom body', 413)), messages.requestTooLarge)
    assert.equal(
      render('onekvm-extension-host: extension installation requires 8192 free bytes on /data (available: 4096)'),
      format(messages.installationSpaceRequired, { required: '8192', available: '4096' }),
    )
    assert.equal(render('onekvm-extension-host: copying package: No space left on device (os error 28)'), messages.operationStorageFull)
    assert.equal(render('onekvm-extension-host: invalid configuration'), messages.operationInvalidSettings)
    for (const [reason, detail] of [
      ['tcp and udp proxies require remote_port', messages.proxyRemotePortRequired],
      ['invalid EasyTier peer URI', messages.invalidEasyTierPeer],
      ['server_addr is required', format(messages.validationRequired, { field: 'server_addr' })],
      ['invalid legacy settings for frp: setting port: must be at most 65535', format(messages.validationUpperLimit, { field: 'port', limit: '65535' })],
      ['setting port: must be an integer', format(messages.validationInteger, { field: 'port' })],
    ]) {
      assert.equal(render('onekvm-extension-host: ' + reason), join(messages.operationInvalidSettings, detail))
    }
  })

  test(`${language} translates media validation codes and preserves unknown reasons`, () => {
    assert.equal(render('onekvm-extension-host: extension-error: media-library-too-large'), messages.mediaLibraryTooLarge)
    assert.equal(render('onekvm-extension-host: setting media_assets: exceeds maxLength 16777216'), messages.mediaLibraryTooLarge)
    assert.equal(render('onekvm-extension-host: extension-error: invalid-media-settings'), messages.invalidMediaSettings)
    assert.equal(render('onekvm-extension-host: setting media_assets: must be a string'), messages.invalidMediaSettings)

    const reason = 'storage mount returned error 5'
    assert.equal(
      render('onekvm-extension-host: onekvm-extension: ' + reason),
      join(messages.operationFailed, format(messages.operationFailureReason, { reason })),
    )
    assert.equal(
      render('onekvm-extension-host: extension-error: brand-new-code'),
      join(messages.operationFailed, format(messages.operationFailureReason, { reason: 'brand-new-code' })),
    )
  })

  test(`${language} introduces a bare status and preserves a concrete error detail`, () => {
    const expected = format(messages.operationFailedWithStatus, { status: '500' })
    for (const failure of ['HTTP 500', 'onekvm-extension-host: HTTP 500', response('', 500)]) {
      assert.equal(render(failure), expected)
    }
    const reason = 'storage mount returned error 5'
    assert.equal(
      render(response(reason + '\nHTTP 500', 500)),
      join(messages.operationFailed, format(messages.operationFailureReason, { reason })),
    )
  })

  test(`${language} preserves host status codes without exposing internal operation names`, () => {
    const expected = format(messages.operationFailedWithCode, { code: '-5' })
    for (const operation of [
      'Ping', 'Ensure', 'Remove', 'RemoveAll', 'Restart', 'Exec', 'RunController', 'ExecCapture',
      'extension host', 'extension host ApplyConfig', 'invoke extension method', 'system plugin D-Bus',
      'sd-bus host', 'sd-bus helper', 'query systemd unit', 'systemd stop onekvm-extension-fixture@helper.service',
    ]) {
      assert.equal(render('onekvm-extension-host: ' + operation + ' failed (-5)'), expected, operation)
    }
    assert.equal(render('/usr/sbin/modprobe failed with -5'), expected)
    const output = 'Collected errors: No space left on device'
    assert.equal(
      render(response('onekvm-extension-host: signed feed update failed: opkg failed with -5: ' + output, 500)),
      join(expected, format(messages.operationFailureReason, { reason: output })),
    )
    assert.equal(render('/usr/bin/opkg failed with -5:'), expected)
    assert.equal(render('unfinished extension transaction: fixture'), messages.previousOperationIncomplete)
    assert.equal(render('unresolved extension transaction: /data/pkg-state/txn/fixture'), messages.previousOperationIncomplete)
    assert.equal(render('extension directory is not a directory: /data/onekvm/app-data/fixture'), messages.runtimeDirectoryInvalid)
    assert.equal(
      render('runtime image has no publisher authorization: open ticket: I/O error'),
      join(messages.runtimeImageAuthorizationUnavailable, format(messages.operationFailureReason, { reason: 'I/O error' })),
    )
    assert.equal(
      render('bundled dependency libfoo: read control: invalid checksum'),
      join(format(messages.bundledDependencyFailed, { name: 'libfoo' }), format(messages.operationFailureReason, { reason: 'invalid checksum' })),
    )
    const unit = 'onekvm-extension-job@' + 'a'.repeat(32) + '.service'
    assert.equal(render(unit + ' ended without a result (failed); see its journal'), messages.operationResultUnavailable)
    assert.equal(render(unit + ' failed'), messages.operationFailed)
  })
}
