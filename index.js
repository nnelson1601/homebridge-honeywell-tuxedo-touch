"use strict";

import CryptoJS from "crypto-js";
import https from "https";
import axios from "axios";
import crypto from "crypto";

let Service, Characteristic;

var apibasepath = "/system_http_api/API_REV01";
var hPath = "API_REV01";

var alarmStatus = {
  "Armed Stay": 0,
  "Armed Stay Fault": 0,
  "Armed Away": 1,
  "Armed Away Fault": 1,
  "Armed Night": 2,
  "Armed Instant": 2,
  "Armed Instant Fault": 2,
  "Armed Night Fault": 2,
  "Ready Fault": 3,
  "Ready To Arm": 3,
  "Not Ready": 3,
  "Not Ready Fault": 3,
  "Entry Delay Active": 4,
  "Not Ready Alarm": 4,
  "Armed Stay Alarm": 4,
  "Armed Night Alarm": 4,
  "Armed Away Alarm": 4,
  "Not available": 5, // At certain times, tuxedo API returns a Not available value with a successful API response, set accessory to general fault when this happens
  "Error": 5, // Tuxedo api can be temperamental at times, when the API call fails, we set the accessory to general fault.
};

export default (homebridge) => {
  Service = homebridge.hap.Service;
  Characteristic = homebridge.hap.Characteristic;
  homebridge.registerAccessory(
    "homebridge-honeywell-tuxedo-touch",
    "Honeywell Tuxedo Touch",
    HoneywellTuxedoAccessory
  );
};

function HoneywellTuxedoAccessory(log, config) {
  this.log = log;
  this.config = config;
  this.debug = config.debug || false;
  this.polling = config.polling || false;
  this.pollInterval = config.pollInterval || 30000;

  // Initialize instance state defaults
  this.lastTargetState = 3;
  this.lastValidCurrentState = 3;

  // extract name from config
  this.name = config.name || "Honeywell Tuxedo Security";

  this.protocol = config.protocol || "https";
  this.host = config.host;
  this.port = config.port || "";

  this.mac = config.mac;
  this.api_key_enc = config.private_key.substring(0, 64);
  this.api_iv_enc = config.private_key.substring(64, 96);

  if (!config.alarmCode) {
    this.log("Alarm code is missing from config");
  }
  this.uCode = config.alarmCode;

  // Reuse a single HTTPS agent with legacy TLS/DH support for Tuxedo Touch
  this.httpsAgent = new https.Agent({
    rejectUnauthorized: false,
    ciphers: "DEFAULT@SECLEVEL=0",
    secureOptions: crypto.constants.SSL_OP_LEGACY_SERVER_CONNECT,
  });

  // create a new Security System service
  this.SecuritySystem = new Service.SecuritySystem(this.name);

  // create handlers for required characteristics
  this.SecuritySystem.getCharacteristic(
    Characteristic.SecuritySystemCurrentState
  ).on("get", this.handleSecuritySystemCurrentStateGet.bind(this));

  this.SecuritySystem.getCharacteristic(
    Characteristic.SecuritySystemTargetState
  )
    .on("get", this.handleSecuritySystemTargetStateGet.bind(this))
    .on("set", this.handleSecuritySystemTargetStateSet.bind(this));

  if (this.debug) this.log("Service creation complete");

  // Start polling if enabled in config
  this.init();
}

HoneywellTuxedoAccessory.prototype = {
  /**
   * Init method for regular polling of device state
   */
  init: function () {
    var self = this;

    if (self.debug) self.log("[init] Polling is set to : " + self.polling);
    if (!self.polling) return;

    self.log("Starting polling with an interval of %s ms", self.pollInterval);

    var pollOnce = function () {
      getAlarmMode.apply(self, [
        function (value) {
          var statusString = parseStatusString(value, self.log);
          var state = alarmStatus[statusString];

          if (state === undefined) {
            if (statusString.indexOf("Secs Remaining") !== -1) {
              return; // Transitional exit/entry delay; keep current state
            }
            self.log("[poll] Unknown alarm state: " + statusString);
            return;
          }

          if (state === 5) {
            // Panel returned "Not available" or "Error" — flag fault, don't overwrite with stale state
            self.SecuritySystem.getCharacteristic(
              Characteristic.StatusFault
            ).updateValue(1);
            if (self.debug)
              self.log(
                "[poll] Panel unavailable (" +
                  statusString +
                  "), skipping state update"
              );
            return;
          }

          // Valid state received
          self.lastValidCurrentState = state;
          self.SecuritySystem.getCharacteristic(
            Characteristic.SecuritySystemCurrentState
          ).updateValue(state);

          if (state !== 4) {
            self.lastTargetState = state;
            self.SecuritySystem.getCharacteristic(
              Characteristic.SecuritySystemTargetState
            ).updateValue(state);
          }

          self.SecuritySystem.getCharacteristic(
            Characteristic.StatusFault
          ).updateValue(0);
        },
      ]);
    };

    // Run once on startup, then on the configured interval
    pollOnce();
    setInterval(pollOnce, self.pollInterval);
  },

  getServices: function () {
    if (this.debug) this.log("Get Services called");
    if (!this.SecuritySystem) return [];
    const infoService = new Service.AccessoryInformation();
    infoService.setCharacteristic(
      Characteristic.Manufacturer,
      "Honeywell-Tuxedo"
    );
    return [infoService, this.SecuritySystem];
  },

  /**
   * Handle requests to get the current value of the "Security System Current State" characteristic
   */
  handleSecuritySystemCurrentStateGet: function (callback) {
    if (this.debug)
      this.log(
        "[handleSecuritySystemCurrentStateGet] Triggered GET SecuritySystemCurrentState"
      );
    getAlarmMode.apply(this, [returnCurrentState.bind(this)]);

    function returnCurrentState(value) {
      var statusString = parseStatusString(value, this.log);
      if (this.debug)
        this.log(
          "[returnCurrentState] Retrieved status string: " +
            statusString +
            ", alarmStatus is: " +
            alarmStatus[statusString]
        );
      let currentState =
        alarmStatus[statusString] === undefined
          ? 3
          : alarmStatus[statusString];

      if (
        alarmStatus[statusString] === undefined &&
        statusString.indexOf("Secs Remaining") == -1
      ) {
        this.log(
          "[handleSecuritySystemCurrentStateGet] Unknown alarm state: " +
            statusString +
            " please report this through a github issue to the developer"
        );
      }

      if (this.debug)
        this.log(
          "[returnCurrentState] Received value: " +
            value +
            ", corresponding current state: " +
            currentState
        );

      if (currentState != 5) {
        this.lastValidCurrentState = currentState;
      } else {
        currentState = this.lastValidCurrentState;
        if (this.debug)
          this.log(
            "[handleSecuritySystemCurrentStateGet] Current state was Not available / error, returning the last known good state: " +
              this.lastValidCurrentState
          );
      }

      callback(null, currentState);
    }
  },

  /**
   * Handle requests to get the current value of the "Security System Target State" characteristic
   */
  handleSecuritySystemTargetStateGet: function (callback) {
    if (this.debug) this.log("Triggered GET SecuritySystemTargetState");
    getAlarmMode.apply(this, [returnTargetState.bind(this)]);

    function returnTargetState(value) {
      var statusString = parseStatusString(value, this.log);
      let targetState;

      if (statusString.indexOf("Secs Remaining") != -1) {
        targetState = this.lastTargetState;
      } else {
        targetState =
          alarmStatus[statusString] === undefined
            ? 3
            : alarmStatus[statusString];

        // Homekit doesn't accept a targetState of 4 (triggered) or 5 (error), return lastTargetState
        if (targetState == 4 || targetState == 5) {
          targetState = this.lastTargetState;
          if (this.debug)
            this.log(
              "[handleSecuritySystemTargetStateGet] Target state was 4/5, returning lastTargetState: " +
                this.lastTargetState
            );
        }
      }

      if (
        alarmStatus[statusString] === undefined &&
        statusString.indexOf("Secs Remaining") == -1
      ) {
        this.log(
          "[handleSecuritySystemTargetStateGet] Unknown alarm state: " +
            statusString +
            " please report this through a github issue to the developer"
        );
      }

      if (this.debug)
        this.log(
          "[returnTargetState] Received value: " +
            value +
            ", corresponding target state: " +
            targetState
        );
      callback(null, targetState);
    }
  },

  /**
   * Handle requests to set the "Security System Target State" characteristic
   */
  handleSecuritySystemTargetStateSet: function (value, callback) {
    if (this.debug)
      this.log(
        "[handleSecuritySystemTargetStateSet] Triggered SET SecuritySystemTargetState:" +
          value
      );

    this.lastTargetState = value;

    if (value == 0) {
      armAlarm.apply(this, ["STAY", callback]);
    } else if (value == 1) {
      armAlarm.apply(this, ["AWAY", callback]);
    } else if (value == 2) {
      armAlarm.apply(this, ["NIGHT", callback]);
    } else if (value == 3) {
      disarmAlarm.apply(this, [callback]);
    } else {
      callback(new Error("Invalid target state: " + value));
    }
  },
};

function parseStatusString(value, log) {
  try {
    var parsed = JSON.parse(value);
    if (parsed && parsed.Status !== undefined && parsed.Status !== null) {
      return parsed.Status.toString().trim();
    }
  } catch (err) {
    if (log)
      log("[parseStatusString] Failed to parse response JSON: " + err.message);
  }
  return "Error";
}

async function callAPI_POST(url, data, paramlength, headers, callback) {
  const options = {
    url: url,
    method: "post",
    timeout: 5000,
    headers: {
      authtoken: headers,
      identity: this.api_iv_enc,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    data: "param=" + data + "&len=" + paramlength + "&tstamp=" + Math.random(),
    httpsAgent: this.httpsAgent,
  };

  if (this.debug)
    this.log(
      "[callAPI_POST]: Calling alarm API with url:" +
        options.url +
        "\nheaders - authtoken: " +
        options.headers["authtoken"] +
        " headers-identity: " +
        options.headers["identity"] +
        "\nbody: " +
        options.data
    );

  try {
    var response = await axios(options);
    var respFinal = response?.data?.Result;

    if (!respFinal) {
      this.log("[callAPI_POST] Empty or missing Result field in API response");
      callback('{"Status":"Error"}');
      return;
    }

    if (this.debug)
      this.log("[callAPI_POST] Trying to decrypt response: " + respFinal);
    var decryptedData = decryptData.apply(this, [respFinal]);
    callback(decryptedData);
  } catch (error) {
    if (this.debug) {
      this.log("[callAPI_POST] Error:", error);
    } else {
      this.log("[callAPI_POST] Error: " + error.message);
    }
    // Always invoke callback so Homebridge never hangs waiting for a response
    callback('{"Status":"Error"}');
  }
}

function getAlarmMode(callback) {
  var url = this.protocol + "://" + this.host;
  if (this.port != "") url += ":" + this.port;
  url += apibasepath + "/GetSecurityStatus";
  var header = "MACID:" + this.mac + ",Path:" + hPath + "/GetSecurityStatus";
  var data = encryptData.apply(this, ["mac=" + this.mac + "&operation=get"]);
  if (this.debug)
    this.log(
      "[getAlarmMode] About to call with, url: " +
        url +
        " header: " +
        header +
        " body: " +
        data
    );
  callAPI_POST.apply(this, [
    url,
    data,
    data.length,
    CryptoJS.HmacSHA1(header, this.api_key_enc),
    callback,
  ]);
}

function armAlarm(mode, callback) {
  var self = this;
  var pID = 1;
  var uCode = String(this.uCode).trim();
  var dataCnt = encryptData.apply(this, [
    "arming=" +
      mode +
      "&pID=" +
      pID +
      "&ucode=" +
      uCode +
      "&operation=set",
  ]);
  var url = this.protocol + "://" + this.host;
  if (this.port != "") url += ":" + this.port;
  url += apibasepath + "/AdvancedSecurity/ArmWithCode";
  var header =
    "MACID:" + this.mac + ",Path:" + hPath + "/AdvancedSecurity/ArmWithCode";
  if (this.debug)
    this.log(
      "[armAlarm] About to call API with, url:" +
        url +
        " dataCnt: " +
        dataCnt +
        " header: " +
        header
    );
  callAPI_POST.apply(this, [
    url,
    dataCnt,
    dataCnt.length,
    CryptoJS.HmacSHA1(header, this.api_key_enc),
    function (resp) {
      var status = parseStatusString(resp, self.log);
      if (status === "Error" || status === "Not available") {
        callback(new Error("Failed to arm alarm: " + status));
      } else {
        callback(null);
      }
    },
  ]);
}

function disarmAlarm(callback) {
  var self = this;
  var pID = 1;
  var uCode = String(this.uCode).trim();
  var dataCnt = encryptData.apply(this, [
    "pID=" + pID + "&ucode=" + uCode + "&operation=set",
  ]);
  var url = this.protocol + "://" + this.host;
  if (this.port != "") url += ":" + this.port;
  url += apibasepath + "/AdvancedSecurity/DisarmWithCode";
  var header =
    "MACID:" + this.mac + ",Path:" + hPath + "/AdvancedSecurity/DisarmWithCode";
  if (this.debug)
    this.log(
      "[disarmAlarm] About to call API with, url:" +
        url +
        " dataCnt: " +
        dataCnt +
        " header: " +
        header
    );
  callAPI_POST.apply(this, [
    url,
    dataCnt,
    dataCnt.length,
    CryptoJS.HmacSHA1(header, this.api_key_enc),
    function (resp) {
      var status = parseStatusString(resp, self.log);
      if (status === "Error" || status === "Not available") {
        callback(new Error("Failed to disarm alarm: " + status));
      } else {
        callback(null);
      }
    },
  ]);
}

function decryptData(data) {
  var encrypted = {};
  encrypted.ciphertext = CryptoJS.enc.Base64.parse(data);
  var decrypted = CryptoJS.AES.decrypt(
    encrypted,
    CryptoJS.enc.Hex.parse(this.api_key_enc),
    {
      iv: CryptoJS.enc.Hex.parse(this.api_iv_enc),
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    }
  );
  if (this.debug)
    this.log(
      "[decryptData] Returning: " + decrypted.toString(CryptoJS.enc.Latin1)
    );
  return decrypted.toString(CryptoJS.enc.Latin1);
}

function encryptData(data) {
  var encString = CryptoJS.AES.encrypt(
    data,
    CryptoJS.enc.Hex.parse(this.api_key_enc),
    {
      iv: CryptoJS.enc.Hex.parse(this.api_iv_enc),
      mode: CryptoJS.mode.CBC,
      padding: CryptoJS.pad.Pkcs7,
    }
  );
  return encodeURIComponent(encString);
}