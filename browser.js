"use strict";

const { SessionClient, ModuleClient } = require("tlsclientwrapper");

const TLS_PROFILES = [
  "chrome_131",
  "chrome_131_PSK",
  "chrome_133",
  "chrome_133_PSK",
  "chrome_144",
  "chrome_146",
];

let moduleClient = null;

async function initModuleClient(threads) {
  moduleClient = new ModuleClient({ maxThreads: Math.min(threads, 96) });
  await moduleClient.open();
}

async function terminateModuleClient() {
  if (moduleClient) await moduleClient.terminate().catch(() => {});
}

function makeSession(proxy) {
  const proxyUrl = `http://${proxy.username}:${proxy.password}@${proxy.host}:${proxy.port}`;
  return new SessionClient(moduleClient, {
    proxyUrl,
    withRandomTLSExtensionOrder: true,
    tlsClientIdentifier:  "chrome_146",
    followRedirects:      false,
    timeoutSeconds:       8,
    retryIsEnabled:       false,
    withoutCookieJar:     true,
    insecureSkipVerify:   true,
    defaultHeaders:       {},
  });
}

function pickTLSProfile() {
  return TLS_PROFILES[Math.floor(Math.random() * TLS_PROFILES.length)];
}

const CHROME_VERSIONS = [
  {
    version:      "131",
    ua:           "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    full:         "131.0.6778.205",
    sec_ch_ua:    '"Chromium";v="131", "Not_A Brand";v="24", "Google Chrome";v="131"',
    sec_ch_full:  '"Chromium";v="131.0.6778.205", "Not_A Brand";v="24.0.0.0", "Google Chrome";v="131.0.6778.205"',
  },
  {
    version:      "133",
    ua:           "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/133.0.0.0 Safari/537.36",
    full:         "133.0.6943.142",
    sec_ch_ua:    '"Chromium";v="133", "Not_A Brand";v="24", "Google Chrome";v="133"',
    sec_ch_full:  '"Chromium";v="133.0.6943.142", "Not_A Brand";v="24.0.0.0", "Google Chrome";v="133.0.6943.142"',
  },
  {
    version:      "130",
    ua:           "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    full:         "130.0.6723.191",
    sec_ch_ua:    '"Chromium";v="130", "Not_A Brand";v="24", "Google Chrome";v="130"',
    sec_ch_full:  '"Chromium";v="130.0.6723.191", "Not_A Brand";v="24.0.0.0", "Google Chrome";v="130.0.6723.191"',
  },
  {
    version:      "132",
    ua:           "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36",
    full:         "132.0.6834.210",
    sec_ch_ua:    '"Chromium";v="132", "Not_A Brand";v="24", "Google Chrome";v="132"',
    sec_ch_full:  '"Chromium";v="132.0.6834.210", "Not_A Brand";v="24.0.0.0", "Google Chrome";v="132.0.6834.210"',
  },
];

const LOCALE_POOL = ["en-US", "en-GB", "de-DE", "fr-FR", "es-ES", "it-IT", "pl", "nl", "ro"];

const ACCEPT_LANGUAGE_MAP = {
  "en-US": ["en-US,en;q=0.9", "en-US,en;q=0.8", "en-US,en;q=0.9,es;q=0.8", "en-US,en;q=0.9,fr;q=0.8"],
  "en-GB": ["en-GB,en;q=0.9", "en-GB,en-US;q=0.9,en;q=0.8", "en-GB,en;q=0.8,en-US;q=0.7"],
  "de-DE": ["de-DE,de;q=0.9,en;q=0.8", "de-DE,de;q=0.9,en-US;q=0.8,en;q=0.7"],
  "fr-FR": ["fr-FR,fr;q=0.9,en;q=0.8", "fr-FR,fr;q=0.9,en-US;q=0.8,en;q=0.7"],
  "es-ES": ["es-ES,es;q=0.9,en;q=0.8", "es-ES,es;q=0.9,en-US;q=0.8,en;q=0.7"],
  "it-IT": ["it-IT,it;q=0.9,en;q=0.8", "it-IT,it;q=0.9,en-US;q=0.8,en;q=0.7"],
  "pl":    ["pl-PL,pl;q=0.9,en;q=0.8", "pl,en;q=0.9,en-US;q=0.8"],
  "nl":    ["nl-NL,nl;q=0.9,en;q=0.8", "nl,en;q=0.9"],
  "ro":    ["ro-RO,ro;q=0.9,en;q=0.8", "ro,en;q=0.9,en-US;q=0.8"],
};

const TIMEZONE_MAP = {
  "en-US": "America/New_York",
  "en-GB": "Europe/London",
  "de-DE": "Europe/Berlin",
  "fr-FR": "Europe/Paris",
  "es-ES": "Europe/Madrid",
  "it-IT": "Europe/Rome",
  "pl":    "Europe/Warsaw",
  "nl":    "Europe/Amsterdam",
  "ro":    "Europe/Bucharest",
};

function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function generateFingerprint() {
  const chrome  = pick(CHROME_VERSIONS);
  const locale  = pick(LOCALE_POOL);
  const lang    = pick(ACCEPT_LANGUAGE_MAP[locale] || ACCEPT_LANGUAGE_MAP["en-US"]);
  const tz      = TIMEZONE_MAP[locale] || "America/New_York";
  return { chrome, locale, lang, tz };
}

function getRequestHeaders(fp, inviteCode) {
  return {
    "accept":                    "*/*",
    "accept-encoding":           "gzip, deflate, br",
    "accept-language":           fp.lang,
    "priority":                  "u=1, i",
    "referer":                   `https://discord.com/invite/${inviteCode}`,
    "sec-ch-ua":                 fp.chrome.sec_ch_ua,
    "sec-ch-ua-full-version-list": fp.chrome.sec_ch_full,
    "sec-ch-ua-mobile":          "?0",
    "sec-ch-ua-platform":        '"Windows"',
    "sec-fetch-dest":            "empty",
    "sec-fetch-mode":            "cors",
    "sec-fetch-site":            "same-origin",
    "user-agent":                fp.chrome.ua,
    "x-debug-options":           "bugReporterEnabled",
    "x-discord-locale":          fp.locale,
    "x-discord-timezone":        fp.tz,
  };
}

module.exports = {
  generateFingerprint,
  getRequestHeaders,
  initModuleClient,
  terminateModuleClient,
  makeSession,
  pickTLSProfile,
};
