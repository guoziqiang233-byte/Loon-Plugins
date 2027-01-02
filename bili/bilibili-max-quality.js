// Bilibili max-quality start (experimental, local candidate — not published)
// Keeps only the highest usable quality streams in PlayViewUnite / PlayView
// responses so the player cannot start on a lower ABR rung.
// Raw protobuf wire editing: every other field (audio, unknown fields,
// play_arc_conf, view_info, ...) is preserved byte-for-byte.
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
  const out = [];
  let v = n;
  do {
    let b = v % 128;
    v = Math.floor(v / 128);
    if (v > 0) b |= 0x80;
    out.push(b);
  } while (v > 0);
  return out;
}

// Parse one protobuf message into fields with raw byte ranges.
function parseFields(buf) {
  const fields = [];
  let pos = 0;
  while (pos < buf.length) {
    const start = pos;
    const [tag, afterTag] = readVarint(buf, pos);
    pos = afterTag;
    const no = Math.floor(tag / 8), wire = tag % 8;
    if (no <= 0) throw new Error("bad field number");
    let value = null, payload = null;
    if (wire === 0) {
      const [v, p] = readVarint(buf, pos);
      value = v; pos = p;
    } else if (wire === 2) {
      const [len, p] = readVarint(buf, pos);
      if (p + len > buf.length) throw new Error("truncated length-delimited");
      payload = buf.subarray(p, p + len);
      pos = p + len;
    } else if (wire === 1) {
      if (pos + 8 > buf.length) throw new Error("truncated 64-bit");
      pos += 8;
    } else if (wire === 5) {
      if (pos + 4 > buf.length) throw new Error("truncated 32-bit");
      pos += 4;
    } else {
      throw new Error("unsupported wire type " + wire);
    }
    fields.push({ no, wire, value, payload, raw: buf.subarray(start, pos) });
  }
  return fields;
}

function concatBytes(parts) {
  let total = 0;
  for (const p of parts) total += p.length;
  const out = new Uint8Array(total);
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

function encodeField(no, payload) {
  return concatBytes([
    new Uint8Array(encodeVarint(no * 8 + 2)),
    new Uint8Array(encodeVarint(payload.length)),
    payload,
  ]);
}

function encodeVarintField(no, value) {
  return concatBytes([
    new Uint8Array(encodeVarint(no * 8)),
    new Uint8Array(encodeVarint(value)),
  ]);
}

// StreamInfo: quality=1, err_code=4, limit=5 (message), need_vip=6,
// need_login=7, intact=8. A stream is usable when it has a quality, no
// error code, no limit block, and actual media content (dash_video=2 /
// segment_video=3 / any other content field) carrying a URL string.
// need_vip / need_login alone do not disqualify: entitled accounts get
// real URLs with those flags set; non-entitled ones get limit / no URL.
function streamQuality(streamPayload) {
  const fields = parseFields(streamPayload);
  let info = null, hasContent = false;
  for (const f of fields) {
    if (f.no === 1 && f.wire === 2) info = f.payload;
    else if (f.wire === 2 && f.payload.length > 0) {
      // content must contain at least one http(s) URL somewhere inside
      const text = String.fromCharCode.apply(null, Array.from(f.payload.subarray(0, Math.min(f.payload.length, 8192))));
      if (text.indexOf("http") !== -1) hasContent = true;
    }
  }
  if (!info || !hasContent) return null;
  let quality = 0;
  for (const f of parseFields(info)) {
    if (f.no === 1 && f.wire === 0) quality = f.value;
    else if (f.no === 4 && f.wire === 0 && f.value !== 0) return null; // err_code
    else if (f.no === 5 && f.wire === 2 && f.payload.length > 0) return null; // limit
  }
  return quality > 0 ? quality : null;
}

// Quality IDs are mostly ordered, with two traps: HDR Vivid (129) sits
// below 8K (127) in the player ladder, and the MP4-only IDs 208 (1080P)
// / 192 (720P) must not outrank real higher tiers. Explicit ladder:
// 8K > HDR Vivid > Dolby Vision > HDR > 4K > 1080P60 > 1080P+ >
// smart-repair (100) > 1080P > 720P60 > 720P > 480P > 360P > 240P.
const QUALITY_RANK = {
  127: 1300, 129: 1290, 126: 1280, 125: 1270, 120: 1260,
  116: 1250, 112: 1240, 100: 1230, 80: 1220, 208: 1210,
  74: 1200, 64: 1190, 192: 1180, 32: 1170, 16: 1160, 6: 1150, 5: 1140,
};
function qualityRank(q) {
  if (QUALITY_RANK[q] !== undefined) return QUALITY_RANK[q];
  if (q > 129) return 2000 + q; // future tier above today's ladder
  return q * 10; // unknown in-range ID keeps numeric position
}

// VodInfo / VideoInfo: quality=1, stream_list=5 (repeated Stream).
function filterVodInfo(payload) {
  const fields = parseFields(payload);
  const streams = fields.filter(f => f.no === 5 && f.wire === 2);
  if (streams.length < 2) return null;
  const rated = streams.map(f => ({ field: f, quality: streamQuality(f.payload) }));
  const usable = rated.filter(r => r.quality !== null);
  if (!usable.length) return null;
  const maxRank = Math.max.apply(null, usable.map(r => qualityRank(r.quality)));
  const winners = usable.filter(r => qualityRank(r.quality) === maxRank);
  const maxQuality = winners[0].quality;
  const keep = new Set(winners.map(r => r.field));
  if (keep.size === streams.length) return null; // already only max
  const parts = [];
  let qualityWritten = false;
  for (const f of fields) {
    if (f.no === 5 && f.wire === 2) {
      if (keep.has(f)) parts.push(f.raw);
    } else if (f.no === 1 && f.wire === 0) {
      if (!qualityWritten) { parts.push(encodeVarintField(1, maxQuality)); qualityWritten = true; }
    } else {
      parts.push(f.raw);
    }
  }
  if (!qualityWritten) parts.unshift(encodeVarintField(1, maxQuality));
  return { body: concatBytes(parts), maxQuality, kept: keep.size, dropped: streams.length - keep.size };
}

// Reply: field 1 = vod_info / video_info for PlayViewUnite and both
// PlayView variants (UGC playurl.v1, PGC pgc.gateway.player.v2).
function filterReply(payload) {
  const fields = parseFields(payload);
  let changed = null;
  const parts = fields.map(f => {
    if (f.no === 1 && f.wire === 2 && !changed) {
      const r = filterVodInfo(f.payload);
      if (r) { changed = r; return encodeField(1, r.body); }
    }
    return f.raw;
  });
  if (!changed) return null;
  return { body: concatBytes(parts), maxQuality: changed.maxQuality, kept: changed.kept, dropped: changed.dropped };
}

function processGrpcBody(body) {
  if (!body || body.length < 5) return null;
  const compressed = body[0];
  const declared = body[1] * 16777216 + body[2] * 65536 + body[3] * 256 + body[4];
  let payload = body.subarray(5, 5 + declared);
  if (payload.length !== declared) return null;
  if (compressed) {
    if (typeof $utils === "undefined" || !$utils.ungzip) return null;
    payload = $utils.ungzip(payload);
  }
  const r = filterReply(payload);
  if (!r) return null;
  const out = new Uint8Array(5 + r.body.length);
  out[0] = 0;
  out[1] = (r.body.length >>> 24) & 255;
  out[2] = (r.body.length >>> 16) & 255;
  out[3] = (r.body.length >>> 8) & 255;
  out[4] = r.body.length & 255;
  out.set(r.body, 5);
  return { body: out, maxQuality: r.maxQuality, kept: r.kept, dropped: r.dropped };
}

if (typeof $response !== "undefined" && typeof $done !== "undefined") {
  try {
    const r = processGrpcBody($response.body);
    if (r) {
      console.log("[bili-max-quality] kept quality=" + r.maxQuality + " streams=" + r.kept + " dropped=" + r.dropped);
      $done({ body: r.body });
    } else {
      $done({});
    }
  } catch (e) {
    console.log("[bili-max-quality] passthrough: " + e);
    $done({});
  }
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { parseFields, filterReply, filterVodInfo, processGrpcBody, encodeField, encodeVarintField, concatBytes };
}
