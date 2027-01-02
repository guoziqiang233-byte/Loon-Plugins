// 优酷取流：默认只保留真享4K（无则最高可用档）与真享HiFi音频，删广告字段。
// v2: 真机证明只删 stream 时 App 仍显示/切回「智能」档——默认/选中清晰度字段
// 与清晰度菜单在 stream 之外。v2 一并把默认档位字段改到保留档、菜单只留保留档，
// 并记录结构摘要（只记字段名与档位代码，不记 URL/token）供下轮定位。
(function () {
  var done = function (o) { $done(o || {}); };
  try {
    var arg = {};
    try { arg = typeof $argument === "object" && $argument ? $argument : {}; } catch (e) {}
    var enabled = arg.forceZhenxiang !== false && arg.forceZhenxiang !== "false";
    var body = $response && $response.body;
    if (!body || typeof body !== "string") return done();
    var prefix = "", suffix = "", text = body.trim();
    var m = text.match(/^([A-Za-z_$][\w$]*\()([\s\S]*)(\);?)$/);
    if (m && text[0] !== "{") { prefix = m[1]; text = m[2]; suffix = m[3]; }
    var root = JSON.parse(text);
    var changed = false;
    var logs = [];
    var keptCodes = {};
    var removedCodes = {};
    var keptVideoCode = null;

    function labelOf(it) {
      var parts = [];
      ["clarity", "quality", "definition", "stream_type", "hdtype", "hd_type", "name", "title", "desc", "label", "audio_type", "audio_quality", "type"].forEach(function (k) {
        if (it && it[k] != null && typeof it[k] !== "object") parts.push(String(it[k]));
      });
      return parts.join(" ");
    }
    function codesOf(it) {
      var out = [];
      ["clarity", "quality", "definition", "stream_type", "hdtype", "hd_type", "name", "title", "label", "audio_type", "audio_quality", "type", "id", "code", "value"].forEach(function (k) {
        if (it && it[k] != null && typeof it[k] !== "object") out.push(String(it[k]));
      });
      return out;
    }
    function num(it, keys) {
      for (var i = 0; i < keys.length; i++) {
        var v = parseFloat(it && it[keys[i]]);
        if (isFinite(v) && v > 0) return v;
      }
      return 0;
    }
    function isAudio(it) {
      var t = labelOf(it).toLowerCase();
      return /audio|hifi|aac|opus/.test(t) && !num(it, ["height", "video_height"]);
    }
    function isSmart(it) { return /智能|smart|auto/i.test(labelOf(it)); }
    function scoreVideo(it) {
      var t = labelOf(it), s = 0;
      if (isSmart(it)) s -= 1000000;
      if (/真享|帧享/.test(t)) s += 100000;
      if (/cmfv5hd4|4k|2160/i.test(t)) s += 50000;
      if (/hdr|杜比|dolby/i.test(t)) s += 8000;
      if (/蓝光|1080/i.test(t)) s += 4000;
      if (/超清|720/i.test(t)) s += 2000;
      if (/hifi/i.test(t)) s += 3000;
      s += num(it, ["height", "video_height"]) * 10;
      s += Math.min(num(it, ["bitrate", "video_bitrate", "br"]) / 1000, 5000);
      s += Math.min(num(it, ["size"]) / 1e8, 100);
      return s;
    }
    function scoreAudio(it) {
      var t = labelOf(it), s = 0;
      if (/真享|帧享/.test(t)) s += 100000;
      if (/hifi/i.test(t)) s += 50000;
      if (/无损|lossless|flac/i.test(t)) s += 20000;
      s += Math.min(num(it, ["bitrate", "audio_bitrate", "br"]) / 100, 5000);
      return s;
    }
    function looksStream(it) {
      return it && typeof it === "object" && (it.m3u8_url || it.url || it.cdn_url || it.segs || num(it, ["height", "width"]));
    }
    function filterArray(arr, path) {
      var items = arr.filter(looksStream);
      if (items.length < 2 || items.length !== arr.length) return arr;
      var videos = items.filter(function (it) { return !isAudio(it); });
      var audios = items.filter(isAudio);
      var keep = [];
      if (videos.length) keep.push(videos.slice().sort(function (a, b) { return scoreVideo(b) - scoreVideo(a); })[0]);
      if (audios.length) keep.push(audios.slice().sort(function (a, b) { return scoreAudio(b) - scoreAudio(a); })[0]);
      if (!keep.length || keep.length === arr.length) return arr;
      items.forEach(function (it) {
        var bag = keep.indexOf(it) >= 0 ? keptCodes : removedCodes;
        codesOf(it).forEach(function (c) { bag[c] = true; });
      });
      if (videos.length) {
        var kv = keep[0];
        keptVideoCode = kv.stream_type || kv.clarity || kv.definition || kv.quality || kv.hdtype || kv.name || null;
        if (keptVideoCode != null) keptVideoCode = String(keptVideoCode);
      }
      logs.push(path + " " + arr.length + "->" + keep.length +
        " all=[" + items.map(function (it) { return (labelOf(it) || "?") + "/" + (num(it, ["height"]) || "-"); }).join(",") + "]" +
        " kept=" + keep.map(function (it) {
          return (labelOf(it) || "?") + "/" + (num(it, ["height"]) || "-") + "p";
        }).join(","));
      changed = true;
      return keep;
    }
    function walk(node, path, depth) {
      if (!node || typeof node !== "object" || depth > 8) return;
      if (Array.isArray(node)) { node.forEach(function (v, i) { walk(v, path + "[" + i + "]", depth + 1); }); return; }
      Object.keys(node).forEach(function (k) {
        var v = node[k];
        if (Array.isArray(v) && /stream|clarity|quality|definition|audio/i.test(k)) {
          node[k] = filterArray(v, path + "." + k);
        }
        walk(node[k], path + "." + k, depth + 1);
      });
    }
    function fixDefaults(node, path, depth) {
      if (!node || typeof node !== "object" || depth > 8 || !keptVideoCode) return;
      if (Array.isArray(node)) { node.forEach(function (v, i) { fixDefaults(v, path + "[" + i + "]", depth + 1); }); return; }
      Object.keys(node).forEach(function (k) {
        var v = node[k];
        if (Array.isArray(v) && /clarit|definition|quality|stream_?types?|hdtypes?/i.test(k) && v.length > 1) {
          var filtered = v.filter(function (it) {
            if (it == null) return false;
            if (typeof it !== "object") {
              var s = String(it);
              return keptCodes[s] || (!removedCodes[s] && !/智能|smart|auto/i.test(s));
            }
            if (looksStream(it)) return true;
            var cs = codesOf(it);
            if (cs.some(function (c) { return keptCodes[c]; })) return true;
            if (cs.some(function (c) { return removedCodes[c]; }) || isSmart(it)) return false;
            return true;
          });
          if (filtered.length && filtered.length !== v.length) {
            logs.push("menu " + path + "." + k + " " + v.length + "->" + filtered.length);
            node[k] = filtered; changed = true;
          }
        } else if (typeof v === "string" &&
            /clarit|definition|prefer|default|selected|current|stream_?type|hdtype|quality/i.test(k) &&
            v !== keptVideoCode &&
            (removedCodes[v] || /智能|smart|auto/i.test(v))) {
          logs.push("default " + path + "." + k + "=" + v + "->" + keptVideoCode);
          node[k] = keptVideoCode; changed = true;
        }
        fixDefaults(node[k], path + "." + k, depth + 1);
      });
    }
    function structureSummary() {
      try {
        var d = root && root.data && root.data.data;
        if (!d || typeof d !== "object") return "no-data.data keys=" + Object.keys(root || {}).join(",");
        var parts = ["keys=" + Object.keys(d).join(",")];
        Object.keys(d).forEach(function (k) {
          var v = d[k];
          if (Array.isArray(v)) {
            var first = v[0];
            parts.push(k + "[" + v.length + "]" + (first && typeof first === "object" ? "{" + Object.keys(first).join(",") + "}" : ""));
          } else if (v && typeof v === "object") {
            parts.push(k + "{" + Object.keys(v).slice(0, 20).join(",") + "}");
          } else if (/clarit|definition|prefer|default|selected|stream|quality|smart/i.test(k)) {
            parts.push(k + "=" + String(v).slice(0, 60));
          }
        });
        return parts.join(" ");
      } catch (e) { return "summary-error"; }
    }
    var data = root && root.data && root.data.data;
    if (data && typeof data === "object") {
      ["ad", "ykad"].forEach(function (k) { if (k in data) { delete data[k]; changed = true; } });
    }
    if (enabled) { walk(root, "$", 0); fixDefaults(root, "$", 0); }
    try { console.log("[youku-max] v2 enabled=" + enabled + " " + (logs.join(" | ") || "no-stream-array") + " || " + structureSummary()); } catch (e) {}
    if (!changed) return done();
    done({ body: prefix + JSON.stringify(root) + suffix });
  } catch (e) {
    try { console.log("[youku-max] error " + e); } catch (_) {}
    done();
  }
})();
