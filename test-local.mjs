import http from "http";
import CryptoJS from "crypto-js";
import registerPlugin from "./index.js";

// Dummy 96-char hex private_key (64-char key + 32-char IV)
const PRIVATE_KEY = "0123456789abcdef".repeat(6);
const KEY = CryptoJS.enc.Hex.parse(PRIVATE_KEY.substring(0, 64));
const IV = CryptoJS.enc.Hex.parse(PRIVATE_KEY.substring(64, 96));

let mockPanelStatus = "Armed Night";

function encryptResult(obj) {
  return CryptoJS.AES.encrypt(JSON.stringify(obj), KEY, {
    iv: IV,
    mode: CryptoJS.mode.CBC,
    padding: CryptoJS.pad.Pkcs7,
  }).toString();
}

// 1. Start a mock Tuxedo Touch server
const server = http.createServer((req, res) => {
  if (req.url.includes("DisarmWithCode")) mockPanelStatus = "Ready To Arm";
  if (req.url.includes("ArmWithCode")) mockPanelStatus = "Armed Night";

  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ Result: encryptResult({ Status: mockPanelStatus }) }));
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const { port } = server.address();

// 2. Minimal mock Homebridge API
let AccessoryClass;
const updates = [];

const mockCharacteristic = (name) => ({
  handlers: {},
  on(event, fn) { this.handlers[event] = fn; return this; },
  updateValue(val) { updates.push({ name, val }); return this; },
  setValue(val) { throw new Error(`BUG: polling called setValue(${val}) on ${name} instead of updateValue!`); },
});

const mockHomebridge = {
  hap: {
    Service: {
      SecuritySystem: class {
        constructor() { this.chars = new Map(); }
        getCharacteristic(c) {
          if (!this.chars.has(c)) this.chars.set(c, mockCharacteristic(c));
          return this.chars.get(c);
        }
      },
      AccessoryInformation: class { setCharacteristic() { return this; } },
    },
    Characteristic: {
      SecuritySystemCurrentState: "CurrentState",
      SecuritySystemTargetState: "TargetState",
      StatusFault: "StatusFault",
      Manufacturer: "Manufacturer",
    },
  },
  registerAccessory: (_p, _n, cls) => { AccessoryClass = cls; },
};

// 3. Instantiate plugin pointing at mock server
registerPlugin(mockHomebridge);
const accessory = new AccessoryClass(console.log, {
  name: "Test Alarm",
  protocol: "http",
  host: "127.0.0.1",
  port: String(port),
  mac: "AA:BB:CC:DD:EE:FF",
  private_key: PRIVATE_KEY,
  alarmCode: "0123",
  polling: true,
  pollInterval: 500,
  debug: false,
});

// 4. Verify initial poll -> Night (2), then remote disarm -> Off (3), then "Not available" -> Fault (1)
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

await wait(300);
console.log("After initial poll (expect Night=2):", updates.splice(0));

mockPanelStatus = "Ready To Arm"; // Simulate 5:30 AM remote disarm
await wait(600);
console.log("After remote disarm (expect Off=3):", updates.splice(0));

mockPanelStatus = "Not available"; // Simulate panel hiccup
await wait(600);
console.log("After Not available (expect Fault=1, no state overwrite):", updates.splice(0));

server.close();
process.exit(0);