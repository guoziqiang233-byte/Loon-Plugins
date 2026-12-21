// ColorfulCloudsPro.js — 彩云天气 Pro 精简 干净版 v1.5.0
// Loon [Argument] 开关：底栏天气助手 / SVIP 引导卡 / 运营弹窗 / 地图广告卡片。
// 不拦截 biz 域名（证书固定会导致握手断开并影响刷新）。
(() => {
  const url = (typeof $request !== "undefined" && $request && $request.url) || "";
  if (typeof $response === "undefined" || !$response) return $done({});
  const raw = typeof $response.body === "string" ? $response.body : "";
  if (!raw) return $done({});

  const A = {
    remove_weather_assistant: 1,
    remove_svip_cards: 1,
    remove_popups: 1,
    remove_map_ads: 1
  };
  const ALIAS = {
    "移除底栏天气助手": "remove_weather_assistant",
    "移除SVIP引导与邀请卡": "remove_svip_cards",
    "移除运营弹窗": "remove_popups",
    "移除地图广告卡片": "remove_map_ads"
  };
  const setArg = (k, v) => {
    const key = A.hasOwnProperty(k) ? k : ALIAS[k];
    if (!key) return;
    if (typeof v === "boolean") { A[key] = v ? 1 : 0; return; }
    const s = String(v).trim().toLowerCase();
    if (!s || s.startsWith("{{{")) return;
    A[key] = (s === "true" || s === "1" || s === "on" || s === "yes") ? 1 : 0;
  };
  if (typeof $argument === "object" && $argument !== null) {
    Object.keys($argument).forEach((k) => setArg(k, $argument[k]));
  } else if (typeof $argument === "string" && $argument.trim()) {
    const t = $argument.trim();
    if (t.startsWith("{")) {
      try {
        const o = JSON.parse(t);
        if (o && typeof o === "object") Object.keys(o).forEach((k) => setArg(k, o[k]));
      } catch (_) {}
    } else {
      t.split("&").forEach((p) => {
        const i = p.indexOf("=");
        if (i > 0) setArg(p.slice(0, i).trim(), p.slice(i + 1).trim());
      });
    }
  }

  const isObj = (v) => v && typeof v === "object" && !Array.isArray(v);
  const parse = () => {
    try { const o = JSON.parse(raw); return isObj(o) || Array.isArray(o) ? o : null; } catch (_) { return null; }
  };
  const doneJson = (obj) => $done({ body: JSON.stringify(obj) });

  // ---------- 1. wrapper activity：A03 底栏天气助手 / C01 SVIP 引导卡 ----------
  if (/^https?:\/\/wrapper\.cyapi\.cn\/v1\/activity/i.test(url)) {
    const o = parse();
    if (!isObj(o) || !Array.isArray(o.activities)) return $done({});
    let changed = false;
    if (A.remove_weather_assistant && /[?&]type_id=A03(?:&|$)/i.test(url)) {
      o.activities.forEach((it) => {
        if (isObj(it) && it.name === "aichat" && it.type === "tabbar" && it.feature !== false) {
          it.feature = false; changed = true;
        }
      });
    }
    if (A.remove_svip_cards && /[?&]type_id=C01(?:&|$)/i.test(url)) {
      const before = o.activities.length;
      o.activities = o.activities.filter((it) => !(isObj(it) && (it.name === "guide_svip" || it.name === "invite_svip")));
      if (o.activities.length !== before) changed = true;
    }
    if (!changed) return $done({});
    return doneJson(o);
  }

  // ---------- 2. starplucker cypage 弹窗 ----------
  if (/^https?:\/\/starplucker\.cyapi\.cn\/v[0-9]+\/config\/cypage\//i.test(url)) {
    if (!A.remove_popups) return $done({});
    return $done({ body: '{"popups":[],"actions":[],"results":[]}' });
  }

  // ---------- 3. starplucker /v3/config：过滤地图/图片页广告卡片 ----------
  if (/^https?:\/\/starplucker\.cyapi\.cn\/v[0-9]+\/config(?:\?|$)/i.test(url)) {
    if (!A.remove_map_ads) return $done({});
    const o = parse();
    if (!isObj(o)) return $done({});
    let changed = false;
    const isAd = (it) => {
      if (typeof it === "string") return /^ad/i.test(it);
      if (isObj(it)) {
        const s = String(it.id || it.name || it.type || it.card_id || it.code || "");
        return /^ad/i.test(s) || /(^|_)ad\d*/i.test(s);
      }
      return false;
    };
    ["pic_page_card_orders", "map_page_card_orders"].forEach((key) => {
      if (Array.isArray(o[key])) {
        const before = o[key].length;
        o[key] = o[key].filter((it) => !isAd(it));
        if (o[key].length !== before) changed = true;
      }
    });
    if (!changed) return $done({});
    return doneJson(o);
  }

  return $done({});
})();