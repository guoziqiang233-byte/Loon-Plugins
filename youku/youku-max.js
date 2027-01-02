// 优酷取流：默认只保留真享4K（无则最高可用档）与真享HiFi音频，删广告字段。
// 响应侧过滤 stream 数组；账号未下发的档位变不出来，此时保留最高可用档。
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

    function labelOf(it) {
      var parts = [];
      ["clarity", "quality", "definition", "stream_type", "hdtype", "hd_type", "name", "title", "desc", "label", "audio_type", "audio_quality", "type"].forEach(function (k) {
        if (it && it[k] != null && typeof it[k] !== "object") parts.push(String(it[k]));
      });
      return parts.join(" ");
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
    function scoreVideo(it) {
      var t = labelOf(it), s = 0;
      if (/真享|帧享/.test(t)) s += 100000;
      if (/4k|2160/i.test(t)) s += 50000;
      if (/hdr|杜比|dolby/i.test(t)) s += 8000;
      if (/蓝光|1080/i.test(t)) s += 4000;
      if (/超清|720/i.test(t)) s += 2000;
      if (/hifi/i.test(t)) s += 3000; // 同流带真享HiFi优先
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
      logs.push(path + " " + arr.length + "->" + keep.length + " kept=" + keep.map(function (it) {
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
    var data = root && root.data && root.data.data;
    if (data && typeof data === "object") {
      ["ad", "ykad"].forEach(function (k) { if (k in data) { delete data[k]; changed = true; } });
    }
    if (enabled) walk(root, "$", 0);
    try { console.log("[youku-max] enabled=" + enabled + " " + (logs.join(" | ") || "no-stream-array")); } catch (e) {}
    if (!changed) return done();
    done({ body: prefix + JSON.stringify(root) + suffix });
  } catch (e) {
    try { console.log("[youku-max] error " + e); } catch (_) {}
    done();
  }
})();
