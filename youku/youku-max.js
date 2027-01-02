// 优酷取流：默认只保留真享4K（无则最高可用档）与真享HiFi音频，删广告字段。
// v2 真机(19:12)证明: stream 只剩真享4K(cm fv5hd4/1608)界面仍智能, 且 v2 的
// default/menu 改动一条没命中。结构摘要暴露真实字段: controller.startClarity、
// controller.stream_config、ppStreamConfig.default、video.stream_types/st_sorted、
// vip.frane_4k/super_defi/*Experience(试用/权益)。v3 只动这些已暴露字段:
// 默认字段改到保留档、菜单数组删智能与被删档, 并记录这些字段的实际值
// (只记档位/试用状态, 不记 URL/token/账号)判断试用是否过期。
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
    function safeVal(v) {
      try {
        var t = JSON.stringify(v);
        if (t == null) return String(v);
        return t.replace(/https?:[^"\s]+/g, "<url>").slice(0, 500);
      } catch (e) { return "?"; }
    }
    function setDefaultField(obj, key, path) {
      if (!obj || typeof obj !== "object" || !(key in obj) || !keptVideoCode) return;
      var v = obj[key];
      if (typeof v === "string" && v !== keptVideoCode) {
        logs.push(path + "=" + v + "->" + keptVideoCode);
        obj[key] = keptVideoCode; changed = true;
      } else if (v && typeof v === "object" && !Array.isArray(v)) {
        ["clarity", "stream_type", "type", "default", "value", "code", "name"].forEach(function (k) {
          if (typeof v[k] === "string" && v[k] !== keptVideoCode &&
              (removedCodes[v[k]] || /智能|smart|auto/i.test(v[k]))) {
            logs.push(path + "." + k + "=" + v[k] + "->" + keptVideoCode);
            v[k] = keptVideoCode; changed = true;
          }
        });
      }
    }
    function filterCodeArray(obj, key, path) {
      if (!obj || !Array.isArray(obj[key]) || obj[key].length < 2) return;
      var before = obj[key];
      var after = before.filter(function (it) {
        var t = typeof it === "object" ? JSON.stringify(it) : String(it);
        if (keptVideoCode && t.indexOf(keptVideoCode) >= 0) return true;
        if (/"auto"|智能|smart/i.test(t)) return false;
        for (var c in removedCodes) { if (t.indexOf(c) >= 0) return false; }
        return true;
      });
      if (after.length && after.length !== before.length) {
        logs.push(path + " " + before.length + "->" + after.length);
        obj[key] = after; changed = true;
      }
    }
    function targetedFixAndTrialLog() {
      var d = root && root.data && root.data.data;
      if (!d || typeof d !== "object") return "";
      var parts = [];
      var ctl = d.controller || {}, pp = d.ppStreamConfig, vid = d.video || {}, vip = d.vip || {};
      parts.push("startClarity=" + safeVal(ctl.startClarity));
      parts.push("stream_config=" + safeVal(ctl.stream_config));
      parts.push("hbr4k_open=" + safeVal(ctl.hbr4k_open));
      parts.push("ppStreamConfig=" + safeVal(pp));
      parts.push("video.stream_types=" + safeVal(vid.stream_types));
      parts.push("video.st_sorted=" + safeVal(vid.st_sorted));
      parts.push("video.audio_types=" + safeVal(vid.audio_types));
      ["frane_4k", "super_defi", "hdr_super_defi", "super_defi_ordinary",
       "clarity1080Experience", "contentExperience", "adExperience",
       "hd3", "shda", "audioEffect", "svipAudioEffect"].forEach(function (k) {
        if (k in vip) parts.push("vip." + k + "=" + safeVal(vip[k]));
      });
      if (enabled && keptVideoCode) {
        setDefaultField(ctl, "startClarity", "controller.startClarity");
        if (pp && typeof pp === "object") setDefaultField(pp, "default", "ppStreamConfig.default");
        else if (typeof pp === "string" && pp !== keptVideoCode) {
          logs.push("ppStreamConfig=" + pp + "->" + keptVideoCode);
          d.ppStreamConfig = keptVideoCode; changed = true;
        }
        filterCodeArray(vid, "stream_types", "video.stream_types");
        filterCodeArray(vid, "st_sorted", "video.st_sorted");
        if (ctl.stream_config && typeof ctl.stream_config === "object") {
          filterCodeArray(ctl.stream_config, "stream_types", "controller.stream_config.stream_types");
          setDefaultField(ctl.stream_config, "default", "controller.stream_config.default");
          setDefaultField(ctl.stream_config, "startClarity", "controller.stream_config.startClarity");
        }
      }
      return parts.join(" ");
    }
    if (enabled) { walk(root, "$", 0); fixDefaults(root, "$", 0); }
    var trialLog = "";
    try { trialLog = targetedFixAndTrialLog(); } catch (e) { trialLog = "targeted-error " + e; }
    try { console.log("[youku-max] v3 enabled=" + enabled + " " + (logs.join(" | ") || "no-stream-array") + " || " + trialLog); } catch (e) {}
    if (!changed) return done();
    done({ body: prefix + JSON.stringify(root) + suffix });
  } catch (e) {
    try { console.log("[youku-max] error " + e); } catch (_) {}
    done();
  }
})();
