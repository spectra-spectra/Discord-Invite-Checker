"use strict";

const zlib = require("zlib");

function getHeader(headers, name) {
  if (!headers) return null;
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) {
      const v = headers[key];
      return Array.isArray(v) ? v[0] : v;
    }
  }
  return null;
}

function toBuffer(body) {
  if (Buffer.isBuffer(body)) return body;
  if (typeof body === "string") return Buffer.from(body, "binary");
  return Buffer.from(String(body), "binary");
}

function decompressBody(body, headers) {
  const encoding = (getHeader(headers, "content-encoding") || "").toLowerCase().trim();
  if (!encoding || encoding === "identity") {
    return typeof body === "string" ? body : toBuffer(body).toString("utf8");
  }

  const buf = toBuffer(body);

  try {
    if (encoding === "gzip")    return zlib.gunzipSync(buf).toString("utf8");
    if (encoding === "deflate") {
      try { return zlib.inflateSync(buf).toString("utf8"); }
      catch { return zlib.inflateRawSync(buf).toString("utf8"); }
    }
    if (encoding === "br")      return zlib.brotliDecompressSync(buf).toString("utf8");
    if (encoding === "zstd" && typeof zlib.zstdDecompressSync === "function") {
      return zlib.zstdDecompressSync(buf).toString("utf8");
    }
  } catch (e) {
    if (typeof body === "string") return body;
    return buf.toString("utf8");
  }

  return typeof body === "string" ? body : buf.toString("utf8");
}

module.exports = { decompressBody };
