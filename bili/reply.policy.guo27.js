// reply.policy.guo27.js — 评论区跟随番剧地区（Loon http-request）
//
// 只做一件事：决定这条评论请求走哪个出口，然后原样放行。
// 地区来源按优先级（全部本地查表，零等待）：
//   1) 请求 URL 自带 season_id / ep_id / oid，且 locCache 里有**权威条目**（a:1，由 PlayView 探针写入）
//      — 命中两个键且指向同一地区时最可信
//   2) lastLocale（主脚本判区写下的地区），超过 LocaleTTL 视为过期 → 回直连
//   3) 都没有 → 不设 policy，按规则走
// guo27 变更：主脚本探测加了 2s 硬超时，且全失败后 90s 内不再重探——这里不需要改。
// guo21 变更：主脚本不再在探测失败时写缓存，因此这里收到的 a:1 条目只可能来自真正探测成功的判区。
// guo20 变更：locCache 条目分级。旧条目（无 a:1，由已下线的 season.json 判区写入）一律不再用于路由——
// 它们对港澳台番剧普遍是假的 CHN（season JSON 只看 code===0），会把评论区直接送进直连而永远空白。
// 权威条目缺失时优先跟随 lastLocale，与 SubjectDescription / MainList 保持同一地区，避免同页内分裂。
// 日志里新增 ids=[...]，用来确认真实请求带的是哪个 id。
// 注：guo16 起版权提示过滤脚本已整条移除，本插件没有 http-response 脚本。
(() => {
  const T0 = Date.now();
  const DEFAULT_TTL_MIN = 45;
  const CACHE_TTL_MS = 7 * 864e5; // locCache 条目自身有效期（与主脚本一致）
  const dec = (x) => { try { return decodeURIComponent(String(x).replace(/\+/g, " ")); } catch (e) { return String(x); } };
  const toPath = (k) => dec(k).replace(/\[([^\[\]]+)\]/g, ".$1").split(".").filter(Boolean);
  const setPath = (obj, path, val) => {
    let cur = obj;
    for (let i = 0; i < path.length - 1; i++) {
      const k = path[i];
      if (typeof cur[k] !== "object" || cur[k] === null) cur[k] = {};
      cur = cur[k];
    }
    cur[path[path.length - 1]] = val;
  };
  function parseArg(raw) {
    const out = {};
    if (!raw) return out;
    if (typeof raw === "object") { for (const k of Object.keys(raw)) setPath(out, toPath(k), raw[k]); return out; }
    const s = String(raw).replace(/^\?/, "");
    if (!s) return out;
    for (const kv of s.split("&").filter(Boolean)) {
      const [k = "", v = ""] = kv.split("=", 2);
      setPath(out, toPath(k), dec(v).replace(/"/g, ""));
    }
    return out;
  }
  const read = (k) => { try { return globalThis.$persistentStore && globalThis.$persistentStore.read(k); } catch (e) { return null; } };
  // 从请求 URL 取番剧 id（gRPC 接口通常没有 query，命中即为空）
  function idsFromUrl(qs) {
    const out = [];
    if (!qs) return out;
    for (const kv of qs.split("&")) {
      const i = kv.indexOf("=");
      if (i < 0) continue;
      const k = dec(kv.slice(0, i));
      const v = dec(kv.slice(i + 1));
      if (/^(season_id|ep_id|epid|oid)$/.test(k) && /^\d+$/.test(v) && v !== "0" && !out.includes(v)) out.push(v);
    }
    return out;
  }
  try {
    const arg = parseArg(globalThis.$argument);
    const proxies = arg.Proxies || {};
    const ttlMin = Math.min(1440, Math.max(1, parseInt(arg.LocaleTTL, 10) || DEFAULT_TTL_MIN));
    const TTL_MS = ttlMin * 60 * 1000;
    const url = String((globalThis.$request && globalThis.$request.url) || "");
    const path = url.replace(/^https?:\/\/[^/]+/, "").split("?")[0];
    const qs = url.indexOf("?") >= 0 ? url.slice(url.indexOf("?") + 1) : "";
    const ids = idsFromUrl(qs);
    const now = Date.now();

    let cache = {};
    try { cache = JSON.parse(read("BiliGlobal.locCache") || "{}") || {}; } catch (e) { cache = {}; }
    const usable = (h) => (h && h.l && now - (+h.t || 0) < CACHE_TTL_MS && proxies[h.l] ? String(h.l) : "");

    // 1) 权威条目
    const trusted = [];
    const legacy = [];
    for (const id of ids) {
      const h = cache[id];
      const l = usable(h);
      if (!l) continue;
      (h.a === 1 ? trusted : legacy).push({ id, l, t: +h.t || 0, p: String(h.p || "") });
    }
    // 反向配对：本键没有条目，但另一条权威条目的 p 指向它
    if (!trusted.length && ids.length) {
      for (const k of Object.keys(cache)) {
        const h = cache[k];
        if (!h || h.a !== 1 || !h.p || !ids.includes(String(h.p))) continue;
        const l = usable(h);
        if (l) { trusted.push({ id: String(h.p), l, t: +h.t || 0, p: k }); break; }
      }
    }

    let locale = "";
    let src = "";
    let idHit = "";
    let ts = 0;
    if (trusted.length) {
      const pair = trusted.find((x) => x.p && trusted.some((y) => y.id === x.p && y.l === x.l));
      const pick = pair || trusted.slice().sort((a, b) => b.t - a.t)[0];
      locale = pick.l; src = pair ? "cache-pair" : "cache"; idHit = pick.id; ts = pick.t;
    }

    // 2) 退回 lastLocale（带时效）
    const lastLoc = read("BiliGlobal.lastLocale") || "";
    const lastTs = parseInt(read("BiliGlobal.lastLocaleTs") || "0", 10) || 0;
    const lastFresh = !!lastLoc && (lastTs === 0 || now - lastTs <= TTL_MS) && !!proxies[lastLoc];
    if (!locale) {
      if (lastFresh) { locale = lastLoc; src = "lastLocale"; ts = lastTs; }
      else if (legacy.length) { const nw = legacy.slice().sort((a, b) => b.t - a.t)[0]; locale = nw.l; src = "legacy"; idHit = nw.id; ts = nw.t; }
    }

    const ageMinOf = (t) => (t ? Math.round((Date.now() - t) / 60000) : -1);
    const ageMin = ageMinOf(ts);
    const expired = src === "lastLocale" && ts > 0 && Date.now() - ts > TTL_MS;
    const tail = `src ${src}${idHit ? ":" + idHit : ""}, age ${ageMin}min, ids=[${ids.join(",")}], ${Date.now() - T0}ms`;

    if (locale && proxies[locale] && !expired) {
      globalThis.$request.policy = proxies[locale];
      console.log(`💬 reply.follow guo27 ← ${path} → locale: ${locale} → policy: ${proxies[locale]} (${tail})`);
      if (legacy.length && src !== "legacy") {
        console.log(`💬 reply.follow guo27 ← ${path} → 忽略旧条目 ${legacy.map((x) => x.id + ":" + x.l).join("/")}`);
      }
    } else if (expired && locale) {
      console.log(`💬 reply.follow guo27 ← ${path} → stale ${locale} (age ${ageMin}min > ${TTL_MS / 60000}min), direct (${tail})`);
    } else {
      console.log(`💬 reply.follow guo27 ← ${path} → skip: locale=${locale} proxiesKeys=[${Object.keys(proxies).join(",")}] (${tail})`);
    }
    globalThis.$done(globalThis.$request);
  } catch (e) {
    console.log(`💬 reply.follow guo27 → error: ${e && e.message}, passthrough (${Date.now() - T0}ms)`);
    globalThis.$done(globalThis.$request);
  }
})();
