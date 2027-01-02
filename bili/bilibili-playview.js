// Bilibili PlayView merged handler (2027-01-02)
// One response slot for PlayViewUnite / PlayView (UGC) / PlayView (PGC):
//   1. Highest-quality start: keep only highest usable stream(s).
//   2. CDN optimize: rewrite poor mirror / PCDN / MCDN media URLs.
//   3. Audio preservation: raw protobuf wire editing only. Every field we
//      do not explicitly change (dash_audio, dolby, lossless, stream_info,
//      unknown/new server fields) is preserved byte-for-byte.
// Why not upstream bilibili.protobuf.response.js for these endpoints: it
// parses with a partial schema (VodInfo has no quality, Stream has no
// stream_info) and reserializes, dropping unknown fields. That is the
// prime suspect for "video downloaded, audio never requested, long wait,
// re-enter fixes it" on HDR streams. It also occupied the same Loon slot
// as the old max-quality script, so max-quality never ran.
// Any parse problem => original body passes through untouched.

function readVarint(buf, pos) {
  let result = 0, shift = 0, p = pos;
  while (p < buf.length) {
    const b = buf[p++];
    result += (b & 0x7f) * Math.pow(2, shift);
    if (!(b & 0x80)) return [result, p];
    shift += 7;
    if (shift > 63) throw new Error("varint too long");
  }
  throw new Error("truncated varint");
}
function encodeVarint(n) {
  const out = []; let v = n;
  do { let b = v % 128; v = Math.floor(v / 128); if (v > 0) b |= 0x80; out.push(b); } while (v > 0);
  return out;
}
function parseFields(buf) {
  const fields = []; let pos = 0;
  while (pos < buf.length) {
    const start = pos;
    const [tag, afterTag] = readVarint(buf, pos); pos = afterTag;
    const no = Math.floor(tag / 8), wire = tag % 8;
    if (no <= 0) throw new Error("bad field number");
    let value = null, payload = null;
    if (wire === 0) { const [v, p] = readVarint(buf, pos); value = v; pos = p; }
    else if (wire === 2) {
      const [len, p] = readVarint(buf, pos);
      if (p + len > buf.length) throw new Error("truncated length-delimited");
      payload = buf.subarray(p, p + len); pos = p + len;
    } else if (wire === 1) { if (pos + 8 > buf.length) throw new Error("truncated 64-bit"); pos += 8; }
    else if (wire === 5) { if (pos + 4 > buf.length) throw new Error("truncated 32-bit"); pos += 4; }
    else throw new Error("unsupported wire type " + wire);
    fields.push({ no, wire, value, payload, raw: buf.subarray(start, pos) });
  }
  return fields;
}
function concatBytes(parts) {
  let total = 0; for (const p of parts) total += p.length;
  const out = new Uint8Array(total); let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}
function encodeField(no, payload) {
  return concatBytes([new Uint8Array(encodeVarint(no * 8 + 2)), new Uint8Array(encodeVarint(payload.length)), payload]);
}
function encodeVarintField(no, value) {
  return concatBytes([new Uint8Array(encodeVarint(no * 8)), new Uint8Array(encodeVarint(value))]);
}
function bytesToAscii(buf) {
  let s = "";
  for (let i = 0; i < buf.length; i++) s += String.fromCharCode(buf[i]);
  return s;
}
function asciiToBytes(s) {
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0xff;
  return out;
}

// ---- CDN rewrite (mirrors upstream optimizeMediaResource classification) ----
function rewriteMediaUrl(url, host) {
  if (!host) return url;
  const m = url.match(/^(https?):\/\/([^\/:?#]+)(?::\d+)?(\/[^?#]*)(\?[^#]*)?(#.*)?$/);
  if (!m) return url;
  const hostname = m[2], path = m[3] || "/", query = m[4] || "";
  const osMatch = query.match(/[?&]os=([^&]*)/);
  const os = osMatch ? osMatch[1] : "";
  const isMcdn = /\.mcdn\.bilivideo\.(cn|com|net)$/.test(hostname) && /^\/v\d\/resource/.test(path);
  if (isMcdn) return "http://proxy-tf-all-ws.bilivideo.com/?url=" + encodeURIComponent(url);
  if (path.indexOf("/upgcxcode/") === 0) {
    const pcdn = hostname === "upos-sz-mirror14b.bilivideo.com" ||
      os === "mcdn" || os === "302ppio" || os === "bcache" ||
      !/^upos-\w+-(?!302)[^.]+\.(bilivideo|akamaized)\.(com|net)$/.test(hostname) &&
      !/^(upos|proxy)-tf-[^.]+\.(bilivideo|akamaized)\.(com|net)$/.test(hostname);
    const poorMirror = /^upos-\w+-mirror(?!cos|ali)/.test(hostname);
    if (pcdn || poorMirror) return "http://" + host + path + query + (m[5] || "");
  }
  return url;
}
// Recursively rewrite http(s) URL strings inside a message payload.
// Only descends into payloads that parse cleanly as protobuf; a payload
// with no URL descendant is returned byte-identical.
function rewriteUrlsInMessage(payload, host, stats, depth) {
  if (depth > 6) return payload;
  let fields;
  try { fields = parseFields(payload); } catch (e) { return payload; }
  let changed = false;
  const parts = fields.map(f => {
    if (f.wire !== 2 || f.payload.length === 0) return f.raw;
    const text = bytesToAscii(f.payload);
    if (/^https?:\/\/[\x21-\x7e]+$/.test(text)) {
      const next = rewriteMediaUrl(text, host);
      if (next !== text) { changed = true; stats.cdnRewrites++; return encodeField(f.no, asciiToBytes(next)); }
      return f.raw;
    }
    const inner = rewriteUrlsInMessage(f.payload, host, stats, depth + 1);
    if (inner !== f.payload) { changed = true; return encodeField(f.no, inner); }
    return f.raw;
  });
  return changed ? concatBytes(parts) : payload;
}

// ---- stream quality ----
function streamQuality(streamPayload) {
  const fields = parseFields(streamPayload);
  let info = null, hasContent = false;
  for (const f of fields) {
    if (f.no === 1 && f.wire === 2) info = f.payload;
    else if (f.wire === 2 && f.payload.length > 0) {
      const text = bytesToAscii(f.payload.subarray(0, Math.min(f.payload.length, 8192)));
      if (text.indexOf("http") !== -1) hasContent = true;
    }
  }
  if (!info || !hasContent) return null;
  let quality = 0;
  for (const f of parseFields(info)) {
    if (f.no === 1 && f.wire === 0) quality = f.value;
    else if (f.no === 4 && f.wire === 0 && f.value !== 0) return null;
    else if (f.no === 5 && f.wire === 2 && f.payload.length > 0) return null;
  }
  return quality > 0 ? quality : null;
}
const QUALITY_RANK = {
  127: 1300, 129: 1290, 126: 1280, 125: 1270, 120: 1260,
  116: 1250, 112: 1240, 100: 1230, 80: 1220, 208: 1210,
  74: 1200, 64: 1190, 192: 1180, 32: 1170, 16: 1160, 6: 1150, 5: 1140,
};
function qualityRank(q) {
  if (QUALITY_RANK[q] !== undefined) return QUALITY_RANK[q];
  if (q > 129) return 2000 + q;
  return q * 10;
}

// VodInfo/VideoInfo: quality=1, stream_list=5, dash_audio=6, dolby=7,
// loss_less_item=9, solution=14. Audio fields are never dropped; only
// their URLs may be CDN-rewritten.
function processVodInfo(payload, opts, stats) {
  const fields = parseFields(payload);
  const streams = fields.filter(f => f.no === 5 && f.wire === 2);
  stats.audio = fields.filter(f => f.no === 6 && f.wire === 2).length;
  let keep = null, maxQuality = null;
  if (opts.forceMaxQuality && streams.length >= 2) {
    const rated = streams.map(f => ({ field: f, quality: streamQuality(f.payload) }));
    const usable = rated.filter(r => r.quality !== null);
    if (usable.length) {
      const maxRank = Math.max.apply(null, usable.map(r => qualityRank(r.quality)));
      const winners = usable.filter(r => qualityRank(r.quality) === maxRank);
      maxQuality = winners[0].quality;
      keep = new Set(winners.map(r => r.field));
      if (keep.size === streams.length) keep = null;
    }
  }
  stats.maxQuality = maxQuality;
  stats.kept = keep ? keep.size : streams.length;
  stats.dropped = keep ? streams.length - keep.size : 0;
  let changed = !!keep, qualityWritten = false;
  const parts = [];
  for (const f of fields) {
    if (f.no === 5 && f.wire === 2) {
      if (keep && !keep.has(f)) continue;
      if (opts.optimizeCdn) {
        const inner = rewriteUrlsInMessage(f.payload, opts.cdnHost, stats, 0);
        if (inner !== f.payload) { changed = true; parts.push(encodeField(5, inner)); continue; }
      }
      parts.push(f.raw);
    } else if (f.no === 1 && f.wire === 0 && maxQuality !== null) {
      if (!qualityWritten) {
        if (f.value !== maxQuality) changed = true;
        parts.push(encodeVarintField(1, maxQuality)); qualityWritten = true;
      }
    } else if ((f.no === 6 || f.no === 7 || f.no === 9 || f.no === 14) && f.wire === 2 && opts.optimizeCdn) {
      const inner = rewriteUrlsInMessage(f.payload, opts.cdnHost, stats, 0);
      if (inner !== f.payload) { changed = true; parts.push(encodeField(f.no, inner)); }
      else parts.push(f.raw);
    } else {
      parts.push(f.raw);
    }
  }
  if (maxQuality !== null && !qualityWritten) { parts.unshift(encodeVarintField(1, maxQuality)); changed = true; }
  return changed ? concatBytes(parts) : null;
}

// ArcConf unlock (background play / cast): is_support=1 true, disabled=2
// false, drop extra_content=3 / unsupport_scene=4. Other fields preserved.
function unlockArcConf(payload) {
  const fields = parseFields(payload);
  const parts = [encodeVarintField(1, 1), encodeVarintField(2, 0)];
  for (const f of fields) {
    if (f.no === 1 || f.no === 2 || f.no === 3 || f.no === 4) continue;
    parts.push(f.raw);
  }
  return concatBytes(parts);
}

function processReply(payload, opts, stats, url) {
  const fields = parseFields(payload);
  let changed = false;
  const isPgc = /pgc\.gateway\.player/.test(url || "");
  const isUgc = /playurl\.v1\.PlayURL/.test(url || "");
  const parts = fields.map(f => {
    if (f.no === 1 && f.wire === 2) {
      const body = processVodInfo(f.payload, opts, stats);
      if (body) { changed = true; return encodeField(1, body); }
      return f.raw;
    }
    if (isPgc && f.no === 5 && f.wire === 2) { // view_info: drop try_watch_prompt_bar=8
      const inner = parseFields(f.payload).filter(x => x.no !== 8);
      if (inner.length !== parseFields(f.payload).length) {
        changed = true; return encodeField(5, concatBytes(inner.map(x => x.raw)));
      }
      return f.raw;
    }
    if (isPgc && f.no === 6 && f.wire === 2) { // play_ext_conf: drop cast_tips=3
      const all = parseFields(f.payload);
      const inner = all.filter(x => x.no !== 3);
      if (inner.length !== all.length) { changed = true; return encodeField(6, concatBytes(inner.map(x => x.raw))); }
      return f.raw;
    }
    if (isUgc && f.no === 5 && f.wire === 2) { // play_arc: unlock background=1/cast=3
      const inner = parseFields(f.payload).map(x =>
        (x.no === 1 || x.no === 3) && x.wire === 2 ? encodeField(x.no, unlockArcConf(x.payload)) : x.raw);
      changed = true; return encodeField(5, concatBytes(inner));
    }
    return f.raw;
  });
  return changed ? concatBytes(parts) : null;
}

function processGrpcBody(body, opts, url) {
  const stats = { audio: 0, maxQuality: null, kept: 0, dropped: 0, cdnRewrites: 0 };
  if (!body || body.length < 5) return { body: null, stats };
  const compressed = body[0];
  const declared = body[1] * 16777216 + body[2] * 65536 + body[3] * 256 + body[4];
  let payload = body.subarray(5, 5 + declared);
  if (payload.length !== declared) return { body: null, stats };
  if (compressed) {
    if (typeof $utils === "undefined" || !$utils.ungzip) return { body: null, stats };
    payload = $utils.ungzip(payload);
  }
  const next = processReply(payload, opts, stats, url);
  if (!next) return { body: null, stats };
  const out = new Uint8Array(5 + next.length);
  out[0] = 0;
  out[1] = (next.length >>> 24) & 255; out[2] = (next.length >>> 16) & 255;
  out[3] = (next.length >>> 8) & 255; out[4] = next.length & 255;
  out.set(next, 5);
  return { body: out, stats };
}

function parseArgument() {
  const opts = { forceMaxQuality: true, optimizeCdn: false, cdnHost: "upos-sz-mirrorali.bilivideo.com" };
  let arg = typeof $argument !== "undefined" ? $argument : null;
  if (typeof arg === "string") {
    try { arg = JSON.parse(arg); } catch (e) {
      const obj = {};
      arg.split(/[&;]/).forEach(pair => {
        const i = pair.indexOf("=");
        if (i > 0) obj[pair.slice(0, i).trim()] = pair.slice(i + 1).trim();
      });
      arg = obj;
    }
  }
  if (arg && typeof arg === "object") {
    const truthy = v => v === true || v === 1 || v === "true" || v === "1";
    const falsy = v => v === false || v === 0 || v === "false" || v === "0";
    if (truthy(arg.forceMaxQuality)) opts.forceMaxQuality = true;
    if (falsy(arg.forceMaxQuality)) opts.forceMaxQuality = false;
    if (truthy(arg.optimizeCdn)) opts.optimizeCdn = true;
    if (falsy(arg.optimizeCdn)) opts.optimizeCdn = false;
    if (typeof arg.cdnHost === "string" && arg.cdnHost) opts.cdnHost = arg.cdnHost;
  }
  return opts;
}

if (typeof $response !== "undefined" && typeof $done !== "undefined") {
  try {
    const opts = parseArgument();
    const url = typeof $request !== "undefined" && $request ? $request.url : "";
    const r = processGrpcBody($response.body, opts, url);
    console.log("[bili-playview] max=" + (opts.forceMaxQuality ? "on" : "off") +
      " cdn=" + (opts.optimizeCdn ? opts.cdnHost : "off") +
      " quality=" + r.stats.maxQuality + " kept=" + r.stats.kept +
      " dropped=" + r.stats.dropped + " audio=" + r.stats.audio +
      " cdnRewrites=" + r.stats.cdnRewrites + " changed=" + !!r.body);
    $done(r.body ? { body: r.body } : {});
  } catch (e) {
    console.log("[bili-playview] passthrough: " + e);
    $done({});
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { parseFields, processReply, processVodInfo, processGrpcBody, rewriteMediaUrl, encodeField, encodeVarintField, concatBytes };
}
