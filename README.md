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