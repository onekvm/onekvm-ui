# Service access checks for layout pages

A plugin with one optional service can provide the web UI with access rules.
Declare one `web.service-access` contribution and install a JSON file in the
same package. The contribution ID names the file under `web/`. The following
example loads `web/network.json`.

```json
{
  "contributions": [
    { "point": "web.service-access", "id": "network", "version": 1 }
  ]
}
```

```json
{
  "address": "bind",
  "authentication": "verify",
  "password": "passphrase",
  "minimumBytes": 8,
  "remote": ["cloud", "broker"],
  "addressNotice": {
    "default": "Use this listener only on a trusted network.",
    "zh": "请仅在可信网络中使用此服务。",
    "zh-TW": "請僅在可信任的網路中使用此服務。"
  },
  "requireAuthentication": {
    "default": "Turn on authentication for remote access.",
    "zh": "远程访问需要开启鉴权。",
    "zh-TW": "遠端存取需要開啟驗證。"
  },
  "requirePassword": {
    "default": "Enter a passphrase of 8–64 bytes. Spaces alone are invalid.",
    "zh": "请输入 8–64 字节的密码，不能全为空白字符。",
    "zh-TW": "請輸入 8–64 位元組的密碼，不能全為空白字元。"
  }
}
```

## Field references

Use a layout page with the host's writable boolean `service_enabled` setting.
Declare the following fields in `settings_schema.properties` and include them
in the layout. Keep the native service's validation in sync with the declaration.

| Entry | Meaning |
| --- | --- |
| `address` | Name of the string setting with format `network-address`. Only a literal IPv4 or IPv6 loopback address qualifies as local. |
| `remote` | Optional array of additional settings that allow remote access. Any true boolean or nonblank string counts as remote even on a loopback address. Never reference secrets here. |
| `authentication` | Name of the boolean that requires a password. A running service can opt out only for local access. |
| `password` | Name of a string with format `password` and `maxLength`. Register it in `secret_fields`. |
| `minimumBytes` | Minimum UTF-8 length of a nonblank password, between 1 and the field's `maxLength` in bytes. |
| `addressNotice` | Optional plain text below a non-loopback address. |
| `requireAuthentication`, `requirePassword` | Plain text shown when an access check fails. Supply a nonempty `default` and translations. Each string may contain up to 512 UTF-16 code units. |

The UI reads the declaration from plugin details, which are available while
the plugin is disabled. It requests the data file from that plugin's own
versioned assets. The declaration has no command or executable script.
An unreadable or unsupported declaration blocks the affected form and
activation. Stop and disable actions remain available. A plugin with no
declaration keeps its usual settings and lifecycle behavior.

Starting or restarting checks the current settings with the service switch on.
Enabling the plugin preserves the switch. If the saved settings would start an
invalid service, the user can cancel or confirm enabling only the plugin
with `service_enabled` set to false. A saved secret counts as present until
edited. The form omits an untouched secret on save and checks new values even
when the service is off. Only the plugin can validate a stored secret.

The checks provide feedback in the web interface. The native service must
enforce the same access restrictions before listening, including for CLI
requests, older web clients and automatic starts.
