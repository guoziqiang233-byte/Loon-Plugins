// toptabs.js — B 站首页顶栏布局（Loon http-response）
//
// 移植自「哔哩哔哩增强」的 bilibili.tab.jq 结构：
//   data.tab    只保留 推荐 / 热门 / 追番 / 影视（直播按设置后移或删除）
//   data.top    只保留 消息
//   data.bottom 只保留 首页 / 关注 / 我的
// 不使用固定旧 id，而是沿用当前响应里的 id、uri，避免新版本 App 因无效 id 反复刷新。
// TopTabs=关 时完全不改，交给原插件；解析失败、结构不符也原样放行。
(() => {
  const T0 = Date.now();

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
  const isOn = (v) => v === true || v === 1 || v === "1" || v === "true" || v === "on";

  function toText(body) {
    if (typeof body === "string") return body;
    if (!body || typeof body.length !== "number") return "";
    let s = "";
    for (let i = 0; i < body.length; i++) s += String.fromCharCode(body[i]);
    try { return decodeURIComponent(escape(s)); } catch (_) { return s; }
  }

  const name = (t) => String((t && t.name) || "");
  const tabId = (t) => String((t && t.tab_id) || "");
  const uri = (t) => String((t && t.uri) || "");
  const isRecommend = (t) => name(t) === "推荐" || tabId(t) === "推荐tab" || /^bilibili:\/\/pegasus\/promo(?:[/?]|$)/.test(uri(t));
  const isLive = (t) => name(t) === "直播" || tabId(t) === "直播tab" || /^bilibili:\/\/live\/home(?:[/?]|$)/.test(uri(t));
  const isHot = (t) => name(t) === "热门" || tabId(t) === "hottopic" || /^bilibili:\/\/pegasus\/hottopic(?:[/?]|$)/.test(uri(t));
  const isBangumi = (t) => name(t) === "追番" || name(t) === "动画" || tabId(t) === "bangumi" || /^bilibili:\/\/pgc\/(?:home|bangumi)/.test(uri(t));
  const isFilm = (t) => name(t) === "影视" || tabId(t) === "film" || /^bilibili:\/\/pgc\/cinema/.test(uri(t));

  function reindex(arr) {
    arr.forEach((t, i) => { if (t && typeof t === "object" && typeof t.pos === "number") t.pos = i + 1; });
    return arr;
  }
  function setDefault(t) {
    for (const x of t) {
      if (x && typeof x === "object" && Object.prototype.hasOwnProperty.call(x, "default_selected")) delete x.default_selected;
    }
    if (t[0] && typeof t[0] === "object") t[0].default_selected = 1;
  }

  function apply(body, arg) {
    const text = toText(body);
    if (!text) return null;
    let obj;
    try { obj = JSON.parse(text); } catch (_) { return null; }
    if (!obj || typeof obj !== "object" || !obj.data || typeof obj.data !== "object") return null;

    const enabled = isOn(arg.TopTabs);
    if (!enabled) return { obj, changed: false, reason: "off" };

    const modeRaw = String(arg.LiveTab || "移到最后");
    const liveMode = /删/.test(modeRaw) ? "remove" : /保持/.test(modeRaw) ? "keep" : "last";
    const tabs = Array.isArray(obj.data.tab) ? obj.data.tab : [];
    if (!tabs.length) return { obj, changed: false, reason: "no-tabs" };
    const before = JSON.stringify({ tab: obj.data.tab, top: obj.data.top, bottom: obj.data.bottom });
    let changed = false;

    const rec = tabs.find(isRecommend);
    const live = tabs.find(isLive);
    if (rec) {
      // 对齐 bilibili.tab.jq：只保留常用五项，去掉「新征程」等临时入口。
      const next = [rec];
      const hot = tabs.find(isHot);
      const bg = tabs.find(isBangumi);
      const film = tabs.find(isFilm);
      if (liveMode === "keep" && live) next.push(live);
      if (hot) next.push(hot);
      if (bg) next.push(bg);
      if (film) next.push(film);
      if (liveMode === "last" && live) next.push(live);
      if (next.length >= 3) {
        reindex(next);
        setDefault(next);
        obj.data.tab = next;
        changed = true;
      }
    } else if (live) {
      // 没有推荐时不做整体替换，只处理直播，避免凭空删掉其它入口。
      if (liveMode === "remove") {
        obj.data.tab = tabs.filter(t => !isLive(t));
        changed = true;
      } else if (liveMode === "last") {
        const next = tabs.filter(t => !isLive(t));
        next.push(live);
        reindex(next);
        obj.data.tab = next;
        changed = true;
      }
    }

    // 与 bilibili.tab.jq 同步精简顶栏右侧和底栏，避免两套插件返回的结构来回跳。
    if (Array.isArray(obj.data.top)) {
      const msg = obj.data.top.filter(t => name(t) === "消息" || tabId(t) === "消息top");
      if (msg.length) { obj.data.top = reindex(msg); changed = true; }
    }
    if (Array.isArray(obj.data.bottom)) {
      const keep = obj.data.bottom.filter(t => name(t) === "首页" || name(t) === "关注" || name(t) === "我的" ||
        tabId(t) === "home" || tabId(t) === "dynamic" || tabId(t) === "我的bottom");
      if (keep.length >= 3) { obj.data.bottom = reindex(keep); changed = true; }
    }

    if (!changed || JSON.stringify({ tab: obj.data.tab, top: obj.data.top, bottom: obj.data.bottom }) === before) {
      return { obj, changed: false, reason: liveMode };
    }
    return { obj, changed: true, reason: liveMode };
  }

  try {
    const arg = parseArg(globalThis.$argument);
    const res = globalThis.$response || {};
    const out = apply(res.body, arg);
    if (out && out.changed) {
      console.log(`🧭 toptabs → 推荐置顶；直播 ${out.reason} (${Date.now() - T0}ms)`);
      globalThis.$done({ body: JSON.stringify(out.obj) });
    } else {
      console.log(`🧭 toptabs → 未改动 (${Date.now() - T0}ms)`);
      globalThis.$done({});
    }
  } catch (e) {
    console.log(`🧭 toptabs → error: ${e && e.message}, passthrough (${Date.now() - T0}ms)`);
    try { globalThis.$done({}); } catch (e2) { globalThis.$done(); }
  }
})();
