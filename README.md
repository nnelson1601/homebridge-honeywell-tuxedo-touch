# homebridge-honeywell-tuxedo-touch

A personal [Homebridge](https://homebridge.io/) accessory plugin for integrating a **Honeywell Tuxedo Touch** security panel into Apple Home via the panel's local `API_REV01` interface.

## Features

* **Arm & Disarm:** Supports Stay, Away, Night, and Off (Disarm) modes directly from Apple Home and HomeKit automations.
* **Background Polling:** Optional single-request polling loop that keeps Apple Home in sync with physical keypad changes and external schedules.
* **Modern Node.js / OpenSSL 3 Support:** Configures a dedicated HTTPS agent with legacy TLS/DH cipher compatibility (`DEFAULT@SECLEVEL=0`) so it works out of the box on newer Raspberry Pi Homebridge images without global `NODE_OPTIONS` overrides.
* **Fault Handling:** Reports `StatusFault` when the panel temporarily returns `"Not available"` or times out, rather than overwriting HomeKit with stale states.

---

## Installation & Updating (Raspberry Pi Homebridge)

This plugin is installed locally from a packed tarball rather than published to npm.

### First-Time Setup
```bash
cd ~
git clone [https://github.com/nnelson1601/homebridge-honeywell-tuxedo-touch.git](https://github.com/nnelson1601/homebridge-honeywell-tuxedo-touch.git)
cd homebridge-honeywell-tuxedo-touch
npm install
npm pack

cd /var/lib/homebridge
npm install /home/homebridge/homebridge-honeywell-tuxedo-touch/homebridge-honeywell-tuxedo-touch-*.tgz
hb-service restart
```

### Pulling Updates
```bash
cd ~/homebridge-honeywell-tuxedo-touch
git pull
rm -f homebridge-honeywell-tuxedo-touch-*.tgz
npm pack

cd /var/lib/homebridge
npm install /home/homebridge/homebridge-honeywell-tuxedo-touch/homebridge-honeywell-tuxedo-touch-*.tgz
hb-service restart
```

---

## Configuration

Add the accessory to the `accessories` array in your Homebridge `config.json`. Running it on a **Child Bridge** is recommended so slow panel responses never block other HomeKit accessories.

```json
{
  "accessory": "Honeywell Tuxedo Touch",
  "name": "Home Alarm",
  "protocol": "https",
  "host": "192.168.1.50",
  "port": "",
  "mac": "AA:BB:CC:DD:EE:FF",
  "private_key": "YOUR_96_CHAR_HEX_KEY_AND_IV",
  "alarmCode": "1234",
  "polling": true,
  "pollInterval": 30000,
  "debug": false
}
```

### Config Options

| Key | Required | Default | Description |
| :--- | :---: | :---: | :--- |
| `accessory` | Yes | — | Must be `"Honeywell Tuxedo Touch"`. |
| `name` | No | `"Honeywell Tuxedo Security"` | Display name in Apple Home. |
| `protocol` | No | `"https"` | `"https"` or `"http"`. |
| `host` | Yes | — | Local IP address of the Tuxedo Touch panel. |
| `port` | No | `""` | Custom port if not using the default `443` / `80`. |
| `mac` | Yes | — | MAC address of the Tuxedo Touch panel. |
| `private_key` | Yes | — | 96-character hex string from the panel's API setup (first 64 chars = AES key, last 32 chars = IV). |
| `alarmCode` | Yes | — | Alarm user PIN as a string (preserves leading zeros). |
| `polling` | No | `false` | Enables background polling to sync external state changes. |
| `pollInterval` | No | `30000` | Polling interval in milliseconds (`30000`–`60000` recommended to avoid overloading the panel). |
| `debug` | No | `false` | Enables verbose request/response logging in Homebridge logs. |

---

## Local Verification

Before pushing changes to `master`:

```bash
node --check index.js && node test-local.mjs
```