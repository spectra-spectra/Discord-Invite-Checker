"use strict";

if (process.platform === "win32") process.stdout.write("\x1b[0m");

const C = {
  reset:  "\x1b[0m",
  gray:   "\x1b[90m",
  dgray:  "\x1b[38;5;245m",
  green:  "\x1b[32m",
  bgreen: "\x1b[1;32m",
  red:    "\x1b[31m",
  bred:   "\x1b[1;31m",
  orange: "\x1b[38;5;208m",
  borange:"\x1b[1;38;5;208m",
  yellow: "\x1b[93m",
  byellow:"\x1b[1;93m",
  cyan:   "\x1b[36m",
  bcyan:  "\x1b[1;36m",
};

function ts()          { return new Date().toTimeString().slice(0, 8); }
function sep(c = "•") { return `${C.gray}${c}${C.reset}`; }
function pipe()        { return `${C.gray}|${C.reset}`; }
function arrow()       { return `${C.gray}->${C.reset}`; }
function dim(t)        { return `${C.dgray}${t}${C.reset}`; }
function val(t, color) { return `[${color}${t}${C.reset}]`; }

function center(str, width) {
  const visible = str.replace(/\x1b\[[0-9;]*m/g, "").length;
  const pad = Math.max(0, Math.floor((width - visible) / 2));
  return " ".repeat(pad) + str;
}

function printBanner() {
  console.clear();
  const w = process.stdout.columns || 100;
  const color = C.cyan;
  const lines = [
    `${color}██╗███╗   ██╗██╗   ██╗██╗████████╗███████╗${C.reset}`,
    `${color}██║████╗  ██║██║   ██║██║╚══██╔══╝██╔════╝${C.reset}`,
    `${color}██║██╔██╗ ██║╚██╗ ██╔╝██║   ██║   █████╗  ${C.reset}`,
    `${color}██║██║╚██╗██║ ╚████╔╝ ██║   ██║   ██╔══╝  ${C.reset}`,
    `${color}██║██║ ╚████║  ╚██╔╝  ██║   ██║   ███████╗${C.reset}`,
    `${color}╚═╝╚═╝  ╚═══╝   ╚═╝   ╚═╝   ╚═╝   ╚══════╝${C.reset}`,
    "",
    `${color} ██████╗██╗  ██╗███████╗ ██████╗██╗  ██╗███████╗██████╗ ${C.reset}`,
    `${color}██╔════╝██║  ██║██╔════╝██╔════╝██║ ██╔╝██╔════╝██╔══██╗${C.reset}`,
    `${color}██║     ███████║█████╗  ██║     █████╔╝ █████╗  ██████╔╝${C.reset}`,
    `${color}██║     ██╔══██║██╔══╝  ██║     ██╔═██╗ ██╔══╝  ██╔══██╗${C.reset}`,
    `${color}╚██████╗██║  ██║███████╗╚██████╗██║  ██╗███████╗██║  ██║${C.reset}`,
    `${color} ╚═════╝╚═╝  ╚═╝╚══════╝ ╚═════╝╚═╝  ╚═╝╚══════╝╚═╝  ╚═╝${C.reset}`,
  ];
  console.log();
  lines.forEach((l) => console.log(center(l, w)));
  console.log("\n");
}

function log(label, labelColor, desc, fields) {
  const parts = [
    `${C.gray}${ts()}${C.reset}`, sep("»"),
    `${labelColor}${label}${C.reset}`, sep("•"),
    dim(desc), arrow(),
  ];
  fields.forEach((f, i) => {
    const v   = String(f.value);
    const pad = f.pad ? " ".repeat(Math.max(0, f.pad - v.length)) : "";
    parts.push(`${dim(f.key)} [${f.color}${v}${C.reset}]${pad}`);
    if (i < fields.length - 1) parts.push(pipe());
  });
  console.log(parts.join(" "));
}

function formatElapsed(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(h)}:${pad(m)}:${pad(sec)}`;
}

function updateTitle(stats, startTime) {
  const pct     = stats.total === 0 ? "0.00" : ((stats.checked / stats.total) * 100).toFixed(2);
  const elapsed = startTime ? (Date.now() - startTime) / 1000 : 0;
  const cps     = elapsed > 0 ? (stats.checked / elapsed).toFixed(2) : "0.00";
  const cpm     = elapsed > 0 ? (stats.checked / elapsed * 60).toFixed(0) : "0";
  process.title =
    `Discord Invite Checker  |  Invites: ${stats.total}  |  ` +
    `Valid: ${stats.valid}  |  Invalid: ${stats.invalid}  |  ` +
    `Blacklisted: ${stats.blacklisted}  |  DupGuild: ${stats.dupGuild ?? 0}  |  ` +
    `Rate Limit: ${stats.rateLimit}  |  Errors: ${stats.errors}  |  ` +
    `Checked: ${stats.checked}/${stats.total} (${pct}%)  |  Speed: ${cps}/s  |  CPM: ${cpm}  |  ` +
    `Time: ${formatElapsed(elapsed)}`;
}

function setDoneTitle(stats, finalCps, elapsedSeconds) {
  const finalCpm = elapsedSeconds > 0 ? (stats.total / elapsedSeconds * 60).toFixed(0) : "0";
  process.title =
    `Discord Invite Checker  |  DONE  |  Invites: ${stats.total}  |  ` +
    `Valid: ${stats.valid}  |  Invalid: ${stats.invalid}  |  ` +
    `DupGuild: ${stats.dupGuild ?? 0}  |  Rate Limit: ${stats.rateLimit}  |  ` +
    `Errors: ${stats.errors}  |  ` +
    `Checked: ${stats.total}/${stats.total} (100.00%)  |  Avg Speed: ${finalCps}/s  |  Avg CPM: ${finalCpm}  |  ` +
    `Time: ${formatElapsed(elapsedSeconds)}`;
}

function fatalError(msg) {
  console.error(msg);
  process.exit(1);
}

function info(msg) {
  console.log(msg);
}

function clearScreen() {
  console.clear();
}

function errorRaw(err) {
  console.error(err);
}

function printLoaded(invitesCount, proxiesCount, threads, duplicates) {
  console.log(
    `${C.gray}${ts()}${C.reset} ${sep("»")} ${C.bcyan}CHECKER${C.reset} ${sep("•")} ${dim("loaded")} ${arrow()} ` +
    `${dim("invites")} ${val(invitesCount, C.cyan)} ${pipe()} ` +
    `${dim("proxies")} ${val(proxiesCount, C.cyan)} ${pipe()} ` +
    `${dim("threads")} ${val(threads, C.cyan)} ${pipe()} ` +
    `${dim("duplicates")} ${val(duplicates, duplicates > 0 ? C.orange : C.cyan)}\n`
  );
}

function printDedup(removed, before, after) {
  log("DEDUP", C.byellow, "duplicates removed", [
    { key: "removed", value: removed, color: C.orange },
    { key: "before",  value: before,  color: C.orange },
    { key: "after",   value: after,   color: C.green  },
  ]);
}

function printRateLimit(code, waitMs, attempt, maxRetries) {
  log("RATE LIMIT", C.borange, "rate limited, retrying", [
    { key: "code",    value: code,                             color: C.orange, pad: 10 },
    { key: "wait",    value: `${(waitMs / 1000).toFixed(1)}s`, color: C.orange, pad: 4  },
    { key: "attempt", value: `${attempt + 1}/${maxRetries}`,   color: C.orange, pad: 3  },
  ]);
}

function printBlacklist(code, guildId) {
  log("BLACKLIST", C.bred, "Guild is blacklisted", [
    { key: "code",    value: code,    color: C.red, pad: 10 },
    { key: "guildId", value: guildId, color: C.red, pad: 19 },
  ]);
}

function printDuplicateGuild(code, guildId) {
  log("DUP GUILD", C.byellow, "same guild already saved", [
    { key: "code",    value: code,    color: C.yellow, pad: 10 },
    { key: "guildId", value: guildId, color: C.yellow, pad: 19 },
  ]);
}

function printFiltered(code, members, online, boosts, reasons) {
  log("FILTERED", C.byellow, `below minimum ${reasons}`, [
    { key: "code",    value: code,    color: C.yellow, pad: 10 },
    { key: "members", value: members, color: C.yellow, pad: 5  },
    { key: "online",  value: online,  color: C.yellow, pad: 4  },
    { key: "boosts",  value: boosts,  color: C.yellow, pad: 2  },
    { key: "reason",  value: reasons, color: C.yellow          },
  ]);
}

function printSuccess(code, vanityStr, members, online, boosts) {
  log("SUCCESS", C.bgreen, "Valid Invite", [
    { key: "code",    value: code,      color: C.green, pad: 10 },
    { key: "vanity",  value: vanityStr, color: C.green, pad: 7  },
    { key: "members", value: members,   color: C.green, pad: 5  },
    { key: "online",  value: online,    color: C.green, pad: 4  },
    { key: "boosts",  value: boosts,    color: C.green, pad: 2  },
  ]);
}

function printInvalid(code, reason) {
  const r = reason.length > 30 ? reason.slice(0, 27) + "..." : reason;
  log("INVALID", C.bred, "Expired or not found", [
    { key: "code",   value: code, color: C.red, pad: 10 },
    { key: "reason", value: r,    color: C.red, pad: 30 },
  ]);
}

function printErrorEntry(code, errMsg) {
  const msg = String(errMsg ?? "unknown error");
  const reason = msg.length > 60 ? msg.slice(0, 57) + "..." : msg;
  log("ERROR", C.bred, "request failed", [
    { key: "code",   value: code,   color: C.red, pad: 10 },
    { key: "reason", value: reason, color: C.red          },
  ]);
}

function printDone(stats, finalCps) {
  console.log(
    `\n${C.gray}${ts()}${C.reset} ${sep("»")} ${C.bgreen}DONE${C.reset} ${sep("•")} ${dim("finished")} ${arrow()} ` +
    `${dim("valid")} ${val(stats.valid, C.green)} ${pipe()} ` +
    `${dim("invalid")} ${val(stats.invalid, C.red)} ${pipe()} ` +
    `${dim("dup guild")} ${val(stats.dupGuild ?? 0, C.yellow)} ${pipe()} ` +
    `${dim("rate limit")} ${val(stats.rateLimit, C.orange)} ${pipe()} ` +
    `${dim("errors")} ${val(stats.errors, C.red)} ${pipe()} ` +
    `${dim("checked")} ${val(`${stats.total}/${stats.total} (100.00%)`, C.cyan)} ${pipe()} ` +
    `${dim("avg speed")} ${val(`${finalCps}/s`, C.cyan)}`
  );
}

module.exports = {
  printBanner,
  printLoaded,
  printDedup,
  printRateLimit,
  printBlacklist,
  printDuplicateGuild,
  printFiltered,
  printSuccess,
  printInvalid,
  printErrorEntry,
  printDone,
  updateTitle,
  setDoneTitle,
  fatalError,
  info,
  clearScreen,
  errorRaw,
};
