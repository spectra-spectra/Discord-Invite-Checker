"use strict";
const {
  generateFingerprint,
  getRequestHeaders,
  initModuleClient,
  terminateModuleClient,
  makeSession,
  pickTLSProfile,
} = require("./browser");
const { decompressBody } = require("./compression");
const L    = require("./logger");
const fs   = require("fs");
const path = require("path");

const BASE_DIR = process.pkg ? path.dirname(process.execPath) : __dirname;

function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }

function loadConfig() {
  const p = path.join(BASE_DIR, "input", "config.json");
  if (!fs.existsSync(p)) L.fatalError(`[ERROR] config.json nu exista: ${p}`);
  try { return JSON.parse(fs.readFileSync(p, "utf8")); }
  catch (e) { L.fatalError(`[ERROR] config.json invalid: ${e.message}`); }
}

function parseCode(raw) {
  return raw.trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^(www\.)?discord\.gg\//i, "")
    .replace(/^\.gg\//i, "")
    .split(/\s/)[0];
}

function parseProxy(raw) {
  const trimmed = raw.trim();
  const atIdx   = trimmed.lastIndexOf("@");
  const auth     = trimmed.substring(0, atIdx);
  const hostPort = trimmed.substring(atIdx + 1);
  const colonIdx = auth.indexOf(":");
  const username = auth.substring(0, colonIdx);
  const password = auth.substring(colonIdx + 1);
  const lastColon = hostPort.lastIndexOf(":");
  const host = hostPort.substring(0, lastColon);
  const port = parseInt(hostPort.substring(lastColon + 1));
  return { username, password, host, port };
}

function readLines(fp) {
  return fs.readFileSync(fp, "utf8")
    .split(/\r?\n/).map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("#"));
}

function readInvites(fp) { return readLines(fp).map(parseCode).filter((c) => c.length > 0); }
function readProxies(fp) { return readLines(fp).map(parseProxy); }
function randomProxy(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

const stats = { valid: 0, invalid: 0, rateLimit: 0, blacklisted: 0, errors: 0, dupGuild: 0, checked: 0, total: 0 };
const seenGuildIds = new Set();
let startTime = null;

const RATE_CAP   = 150;
const SLOT_MS    = 1000 / RATE_CAP;
let   nextSlotMs = Date.now();

async function acquireRateSlot() {
  const mySlot = nextSlotMs;
  nextSlotMs   = Math.max(nextSlotMs, Date.now()) + SLOT_MS;
  const waitMs = mySlot - Date.now();
  if (waitMs > 0) await sleep(waitMs);
}

let restartGen          = 0;
let recentRLCount       = 0;
let checkedSinceRestart = 0;
let lastLoggedGen       = 0;

function triggerAutoRestart() {
  restartGen++;
  recentRLCount       = 0;
  checkedSinceRestart = 0;
  nextSlotMs          = Date.now();
}

async function requestViaSession(code, session) {
  const fp      = generateFingerprint();
  const profile = pickTLSProfile();
  const headers = getRequestHeaders(fp, code);

  const resp = await session.get(
    `https://discord.com/api/v10/invites/${code}?with_counts=true&with_expiration=true`,
    {
      tlsClientIdentifier: profile,
      headers,
      headerOrder: Object.keys(headers),
    }
  );

  const decoded = decompressBody(resp.body, resp.headers);
  return { statusCode: resp.status, json: JSON.parse(decoded) };
}

async function checkInvite(code, sessionRef, proxies, maxRetries, showOnlyValid) {
  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const { statusCode, json } = await requestViaSession(code, sessionRef.value);

    if (statusCode === 200) {
      const guild = json.guild ?? {};
      return {
        status:  "valid",
        code,
        guildId: guild.id                         ?? "N/A",
        members: json.approximate_member_count    ?? "N/A",
        online:  json.approximate_presence_count  ?? "N/A",
        boosts:  guild.premium_subscription_count ?? 0,
        vanity:  guild.vanity_url_code            ?? false,
      };
    }

    if (statusCode === 429) {
      const waitMs = Math.floor(Math.random() * 4000) + 1000;
      stats.rateLimit++;
      recentRLCount++;
      if (recentRLCount >= 5) triggerAutoRestart();
      L.updateTitle(stats, startTime);
      L.printRateLimit(code, waitMs, attempt, maxRetries);
      sessionRef.value.destroySession().catch(() => {});
      sessionRef.value = makeSession(randomProxy(proxies));
      await sleep(waitMs);
      continue;
    }

    if (statusCode === 404) return { status: "invalid", code, reason: "Invite not found or expired" };
    return { status: "error", code, reason: `HTTP ${statusCode}: ${json.message ?? json.code ?? "unknown"}` };
  }

  return { status: "error", code, reason: "Rate limited after max retries" };
}

async function worker(queue, proxies, outputFile, blacklistedFile, validGuildIdsFile, blacklistedGuildIdsFile, saveVanity, blacklist, useBlacklist, maxRetries, showOnlyValid, minimumMembers, minimumBoosts, minimumOnline) {
  const sessionRef = { value: makeSession(randomProxy(proxies)), gen: restartGen };

  try {
    while (true) {
      if (queue.index >= queue.invites.length) break;

      if (sessionRef.gen !== restartGen) {
        if (lastLoggedGen !== restartGen) {
          lastLoggedGen = restartGen;
        }
        sessionRef.value.destroySession().catch(() => {});
        sessionRef.value = makeSession(randomProxy(proxies));
        sessionRef.gen   = restartGen;
      }

      const code = queue.invites[queue.index++];

      await acquireRateSlot();

      try {
        const result = await checkInvite(code, sessionRef, proxies, maxRetries, showOnlyValid);

        if (result.status === "valid") {
          if (useBlacklist && blacklist.has(result.guildId)) {
            stats.blacklisted++;
            fs.appendFileSync(blacklistedFile, result.code + "\n", "utf8");
            fs.appendFileSync(blacklistedGuildIdsFile, result.guildId + "\n", "utf8");
            if (!showOnlyValid) L.printBlacklist(result.code, result.guildId);
          } else {
            const belowMembers = minimumMembers > 0 && Number(result.members) < minimumMembers;
            const belowBoosts  = minimumBoosts  > 0 && Number(result.boosts)  < minimumBoosts;
            const belowOnline  = minimumOnline  > 0 && Number(result.online)  < minimumOnline;

            if (belowMembers || belowBoosts || belowOnline) {
              const reasons = [
                belowMembers ? "members" : null,
                belowBoosts  ? "boosts"  : null,
                belowOnline  ? "online"  : null,
              ].filter(Boolean).join(" & ");
              if (!showOnlyValid) L.printFiltered(result.code, result.members, result.online, result.boosts, reasons);
            } else if (seenGuildIds.has(result.guildId)) {
              stats.dupGuild++;
              L.printDuplicateGuild(result.code, result.guildId);
            } else {
              seenGuildIds.add(result.guildId);
              stats.valid++;
              const toSave = saveVanity && result.vanity ? result.vanity : result.code;
              fs.appendFileSync(outputFile, toSave + "\n", "utf8");
              fs.appendFileSync(validGuildIdsFile, result.guildId + "\n", "utf8");
              const vanityStr = result.vanity
                ? (result.vanity.length > 20 ? result.vanity.slice(0, 17) + "..." : result.vanity)
                : "false";
              L.printSuccess(result.code, vanityStr, result.members, result.online, result.boosts);
            }
          }
        } else if (result.status === "invalid") {
          stats.invalid++;
          if (!showOnlyValid) L.printInvalid(result.code, result.reason);
        } else {
          stats.errors++;
          L.printErrorEntry(result.code, result.reason);
        }
      } catch (err) {
        stats.errors++;
        L.printErrorEntry(code, err.message);
      }

      stats.checked++;
      checkedSinceRestart++;
      if (checkedSinceRestart >= 2200) triggerAutoRestart();
      L.updateTitle(stats, startTime);
    }
  } finally {
    sessionRef.value.destroySession().catch(() => {});
  }
}

async function main() {
  const cfg            = loadConfig();
  const threads        = Math.max(1, cfg.threads               ?? 1);
  const maxRetries     = Math.max(1, cfg.max_retries_rate_limit ?? 3);
  const saveVanity     = cfg.save_vanity     === true;
  const useBlacklist   = cfg.use_blacklist   === true;
  const showOnlyValid  = cfg.show_only_valid === true;
  const minimumMembers = cfg.minimum_members ?? 0;
  const minimumBoosts  = cfg.minimum_boosts  ?? 0;
  const minimumOnline  = cfg.minimum_online  ?? 0;
  const threadDelay    = 0.150;

  const invitesFile = path.join(BASE_DIR, "input", "invites.txt");
  const proxiesFile = path.join(BASE_DIR, "input", "proxies.txt");

  if (!fs.existsSync(invitesFile)) L.fatalError(`[ERROR] Nu exista: ${invitesFile}`);
  if (!fs.existsSync(proxiesFile)) L.fatalError(`[ERROR] Nu exista: ${proxiesFile}`);

  const invites = readInvites(invitesFile);
  const proxies = readProxies(proxiesFile);

  if (invites.length === 0) { L.info("invites.txt este gol."); return; }
  if (proxies.length === 0) { L.info("proxies.txt este gol."); return; }

  const seen = new Set();
  let duplicates = 0;
  for (const code of invites) {
    if (seen.has(code)) duplicates++;
    else seen.add(code);
  }

  stats.total = invites.length;
  startTime   = Date.now();

  L.printBanner();
  L.updateTitle(stats, startTime);

  L.printLoaded(invites.length, proxies.length, threads, duplicates);

  await sleep(1000);

  if (duplicates > 0) {
    const unique = [...new Set(invites)];
    fs.writeFileSync(invitesFile, unique.join("\n") + "\n", "utf8");
    L.printDedup(duplicates, invites.length, unique.length);
    invites.length = 0;
    for (let i = 0; i < unique.length; i++) invites[i] = unique[i];
    stats.total = unique.length;
    L.updateTitle(stats, startTime);
  }

  await sleep(3000);
  L.clearScreen();

  const blacklistFile           = path.join(BASE_DIR, "input",  "blacklist.txt");
  const outputDir               = path.join(BASE_DIR, "output");
  const outputFile              = path.join(outputDir, "valid.txt");
  const blacklistedFile         = path.join(outputDir, "blacklisted.txt");
  const validGuildIdsFile       = path.join(outputDir, "valid_guild_ids.txt");
  const blacklistedGuildIdsFile = path.join(outputDir, "blacklisted_guild_ids.txt");

  if (!fs.existsSync(blacklistFile))           fs.writeFileSync(blacklistFile,           "", "utf8");
  if (!fs.existsSync(outputDir))               fs.mkdirSync(outputDir);
  if (!fs.existsSync(outputFile))              fs.writeFileSync(outputFile,              "", "utf8");
  if (!fs.existsSync(blacklistedFile))         fs.writeFileSync(blacklistedFile,         "", "utf8");
  if (!fs.existsSync(validGuildIdsFile))       fs.writeFileSync(validGuildIdsFile,       "", "utf8");
  if (!fs.existsSync(blacklistedGuildIdsFile)) fs.writeFileSync(blacklistedGuildIdsFile, "", "utf8");

  const blacklist = new Set(useBlacklist ? readLines(blacklistFile) : []);

  await initModuleClient(threads);

  const queue   = { invites, index: 0 };
  const workers = [];

  for (let i = 0; i < threads; i++) {
    if (i > 0) await sleep(threadDelay);
    workers.push(worker(queue, proxies, outputFile, blacklistedFile, validGuildIdsFile, blacklistedGuildIdsFile, saveVanity, blacklist, useBlacklist, maxRetries, showOnlyValid, minimumMembers, minimumBoosts, minimumOnline));
  }

  await Promise.all(workers);

  const totalElapsed = (Date.now() - startTime) / 1000;
  const finalCps     = (stats.total / totalElapsed).toFixed(2);

  L.printDone(stats, finalCps);
  L.setDoneTitle(stats, finalCps, totalElapsed);

  await terminateModuleClient();
}

main().catch(L.errorRaw);
