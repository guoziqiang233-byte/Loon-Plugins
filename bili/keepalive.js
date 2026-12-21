// keepalive.js — 港/台线连接保活（Loon http-request）
//
// 为什么需要：点播放（PlayURL）必须走港/台线，而 App 的 h2 连接空闲约 30–55 秒就被回收，
// 所以每次点播放都要重新握手。实测（2026-12-11 23:53 日志）：
//   冷连接点播放 889–966ms = 脚本 57–79ms + 节点 TCP 75–104ms + VMess/TLS 304–321ms + 请求响应 433–508ms
//   热连接点播放 400–574ms = 只剩脚本 + 请求响应（握手全省掉）
// 脚本自己的 $httpClient 与 App 隧道是两套连接池，无法替 App 预热（已实测），
// 只能让 App 自己持续有请求走这条线：
//   1) View/ViewProgress（播放进度上报，几十字节，播放期间每 10–20 秒一次）
//      → 当前播的是港澳台番剧（lastLocale = HKG/TWN 且 6 小时内）时跟着走同一条线，
//        连接整集播放期间都活着，「下一集」/重播直接复用，省掉约 0.5 秒握手。
//   2) im/GetTotalUnread（未读数，纯账号数据，App 启动时发）
//      → 走港线把连接提前建好；打开 App 后约 30–55 秒内点播放能省掉握手。
// 大陆番剧（lastLocale = CHN）与任何异常都原样放行，不碰。
(() => {
  const T0 = Date.now();
  const WINDOW_MS = 6 * 3600 * 1000; // 保活判定窗口：6 小时（覆盖长时间连播）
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
  try {
    const arg = parseArg(globalThis.$argument);
    const proxies = arg.Proxies || {};
    const req = globalThis.$request;
    const url = String((req && req.url) || "");
    const path = url.replace(/^https?:\/\/[^/]+/, "").split("?")[0];
    const now = Date.now();

    if (/GetTotalUnread$/.test(path)) {
      // 启动预热：未读数是纯账号数据，走哪条线结果都一样
      const p = proxies.HKG || "";
      if (p && p !== "DIRECT") {
        req.policy = p;
        console.log(`🔌 keepalive 启动预热 ← ${path} → policy: ${p} (${Date.now() - T0}ms)`);
      } else {
        console.log(`🔌 keepalive 启动预热 ← ${path} → skip: Proxies.HKG=${p || "未设"}`);
      }
    } else if (/ViewProgress$/.test(path)) {
      // 播放期间保活：只有当前播的是港澳台番剧才跟线
      const lastLoc = read("BiliGlobal.lastLocale") || "";
      const lastTs = parseInt(read("BiliGlobal.lastLocaleTs") || "0", 10) || 0;
      const ageMin = lastTs ? Math.round((now - lastTs) / 60000) : -1;
      const fresh = !!lastLoc && (lastTs === 0 || now - lastTs <= WINDOW_MS);
      const p = fresh && lastLoc !== "CHN" ? (proxies[lastLoc] || "") : "";
      if (p && p !== "DIRECT") {
        req.policy = p;
        console.log(`🔌 keepalive 保活 ← ${path} → locale: ${lastLoc} → policy: ${p} (age ${ageMin}min, ${Date.now() - T0}ms)`);
      } else {
        console.log(`🔌 keepalive 保活 ← ${path} → skip: lastLocale=${lastLoc || "无"} age=${ageMin}min`);
      }
    } else {
      console.log(`🔌 keepalive ← ${path} → skip: 未识别的路径`);
    }
    globalThis.$done(req);
  } catch (e) {
    console.log(`🔌 keepalive → error: ${e && e.message}, passthrough (${Date.now() - T0}ms)`);
    try { globalThis.$done(globalThis.$request); } catch (e2) { globalThis.$done(); }
  }
})();
