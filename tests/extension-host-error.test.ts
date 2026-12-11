import assert from 'node:assert/strict'

import { extensionHostErrorText } from '../src/lib/extension-host-error.ts'
import simplified from '../src/i18n/locales/zh.ts'
import traditional from '../src/i18n/locales/zh_tw.ts'

const en = (path: string, fallback: string) => fallback
const zh = (path: string) => ({
  'settings.plugins.startRejected': '插件无法启动，系统拒绝了这项服务配置（错误 {code}）。',
  'settings.plugins.exitedDuringStartup': '{name} 在启动后立即退出，目前没有在运行。',
}[path] || path)

const stderr = [
  'extension screen-display: preparing legacy service',
  'extension screen-display: submitting transient service',
  'onekvm-extension-host: extension screen-display exited during startup',
].join('\n')

assert.equal(
  extensionHostErrorText('onekvm-extension-host: StartTransientUnit failed (-22)', en),
  'The plugin could not be started. The system rejected the service setup (error -22).',
)
assert.equal(
  extensionHostErrorText('onekvm-extension: StartTransientUnit failed (-22)', zh),
  '插件无法启动，系统拒绝了这项服务配置（错误 -22）。',
)
assert.equal(
  extensionHostErrorText(stderr, zh, (id) => id === 'screen-display' ? '屏幕显示设置' : id),
  '屏幕显示设置 在启动后立即退出，目前没有在运行。',
)
assert.equal(
  extensionHostErrorText('onekvm-extension-host: extension frp exited during startup', en, () => 'FRP'),
  'FRP exited immediately after starting and is not running.',
)

const unknown = 'onekvm-extension-host: memory budget is insufficient: required=1 available=0 used=1 total=1'
assert.equal(extensionHostErrorText(unknown, en), 'The plugin could not complete the operation. Please try again.')
assert.equal(
  extensionHostErrorText('onekvm-extension-host: onekvm-extension: localized-error: 此裝置無法播放 MP4。', en),
  '此裝置無法播放 MP4。',
)
assert.equal(
  extensionHostErrorText('localized-error: The media library is too large.', en),
  'The media library is too large.',
)
assert.equal(
  extensionHostErrorText('HTTP 413', en),
  'The plugin could not save the changes. The request is too large.',
)
assert.equal(
  extensionHostErrorText('onekvm-extension: localized-error: ', en),
  'The plugin could not complete the operation. Please try again.',
)

for (const [language, generic, tooLarge] of [
  [simplified, '插件未能完成操作。请重试。', '插件无法保存更改。请求过大。'],
  [traditional, '外掛程式未能完成操作。請重試。', '外掛程式無法儲存變更。請求過大。'],
] as const) {
  const translate = (key: string, fallback: string) => {
    const messages = language.translation.settings.plugins
    return messages[key.split('.').at(-1) as keyof typeof messages] || fallback
  }
  assert.equal(extensionHostErrorText(unknown, translate), generic)
  assert.equal(extensionHostErrorText('HTTP 413', translate), tooLarge)
}

console.log('extension-host-error tests passed')
