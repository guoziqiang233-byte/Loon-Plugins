/* 腾讯视频广告协议净化 — Loon Script v2 原生版
 * 上游：ZenmoFeiShi/Qx Txvideoad.js（TG@ZenMoFiShi）
 * Loon 适配：bodyBytes -> body（Uint8Array，binary_body_mode=true）
 *            $done({bodyBytes}) -> $done({body})
 *            gzip/ungzip 优先用 $utils（Build 988+）
 * 必须在 Script 规则里设置 requires_body=true, binary_body_mode=true
 */
(() => {
  const DEBUG = true;
  const TAB_DROP_KEYS = ["smallvideo_entrance", "goods_entrance"];
  const TAB_DROP_TITLES = ["短剧", "好物"];
  const TAB_CUT_WHITELIST = "0;2;4";
  const AD_ANY = ["AdResponseInfo", "InnerAdPromotionEventList", "InnerAdCommonPromotionEventActivityList", "LoadingConfig", "PreloadResourceInfo", "AdFeedInfo"];
  const DROP_MODULES = ["user_center_more_function"];
  const AD_MODULE_IDS = ["outerPaster"];
  const FEED_MODULE_TAGS = ["waterfall_feeds_module_mergeid"];
  const MARKERS = ["AdFeedInfo", "AdResponseInfo", "InnerAd", "LoadingConfig", "PreloadResourceInfo", "GetTabListRsp", "_ad", "teenager_popup_ctrl"].concat(DROP_MODULES);
  const BLOCK_FUNCS = [
    // 开屏两条不在这里 mutate：改由响应阶段返回合法空 tRPC 包，
    // 避免"网络失败 -> 客户端回退缓存素材"。
    "/trpc.business_inside_video.ad_ssp_time_point.push_ad_point/GetPushAd",
    "/trpc.business_inside_video.ad_ssp_time_point.push_ad_point/GetPushAdPoint",
    "/trpc.business_inside_video.ad_ssp_widget.Widget/GetSpeedPanelAd",
    "/trpc.business_feeds.video_ad_ssp_feeds.ServerAdFeedsVideo/GetSlotAdData",
    "/trpc.business_feeds.video_ad_ssp_feeds.ServerAdFeedsVideo/GetSearchAdData",
    "/trpc.business_feeds.video_ad_ssp_feeds.ServerAdFeedsVideo/GetDownloadAdData",
    "/trpc.business_feeds.video_ad_ssp_feeds.Independent/GetAds",
    "/trpc.business_feeds.video_ad_ssp_feeds.Independent/GetUnifiedRefreshAds",
    "/trpc.vipcontent.promotional_slot.PromotionalSlot/InPlayTouchpoints",
    "/trpc.vip_ad_promotion.promotion.PromotionHub/GetPromotionHub",
    "/trpc.video_pay_ffgn.vipcenter.VCUpgradeDialogService/getUpgradeDialogData",
    "/trpc.activity.memberExperience.ActivityTcp/getHomeGrowPopupUrl",
    "/trpc.reward_ad_ssp.reward_judgment.pendant/GetRewardPendant",
    "/trpc.business_feeds.video_ad_ssp_feeds.ServerAdFeedsVideo/GetPersonalCenterAdData"
  ];
  // 需要"以空配置覆盖缓存"的开屏接口：不能只 mutate 请求让它报错，
  // 否则客户端会 fallback 到本地缓存的运营开屏素材（用户实测仍在显示）。
  const SPLASH_FUNCS = [
    "/trpc.business_splash.ad_ssp_splash.splashService/GetSplashPreload",
    "/trpc.business_splash.ad_ssp_splash.splashService/GetSplashRealtimePoll"
  ];
  // 合并版新增（2026-12-11）：iPad 9.04.96 实测真正带广告素材的接口，直接返回「合法空 tRPC 包」，
  // 客户端解析成空消息 → 页面不渲染广告模块（比让请求失败更稳，不会回退本地缓存）
  //   /com.tencent.qqlive.protocol.pb.adService/getAdDetail —— 响应里有广点通素材（pgdt.gtimg.cn）、
  //     ad_vid / ad_plan_id / whole_ad_type / is_auto_play，iPad 的开屏与播放页广告模块都走这里；
  //   其余是悬浮活动、流量池推广、激励广告入口、会员推广、运营弹幕、增长资源预加载。
  const EMPTY_AD_FUNCS = [
    "/com.tencent.qqlive.protocol.pb.adService/getAdDetail",
    "/trpc.promotion.adapter.adapter/GetFloatActivity",
    "/trpc.flow_pool.gateway.FlowPoolActivity/GetPromotionGlobalConfig",
    "/trpc.reward_ad_ssp.reward_judgment.reward_free_mode/GetRewardEntranceInfo",
    "/trpc.reward_ad_ssp.reward_ad_ssp_service.adService/GetFollowHeartRewardAdInfo",
    "/trpc.vip_ad_promotion.promotion.PromotionHub/GetPromotionHub",
    "/trpc.vip_ad_promotion.access_adaptor.CommonAccessService/AccessPromotion",
    "/trpc.video_growth_config.gateway.ResourcePreloadService/GetPreloadResourceList",
    "/trpc.msg_center.barrage_view_access.BarrageViewAccess/GetOperationAccountDM"
  ];
  const SPLASH_RES = utf8("splash");
  const JCE_TEEN_CONFIG = 89738;
  const JCE_PLAY_TIPS = 126577;
  // 播放器贴片广告(前贴/中插)，body tag2 为广告单列表
  const JCE_ROLL_ADS = [129278, 130273];
  // 暂停广告，body tag1.tag1 为包着广告单列表的 simple list
  const JCE_PAUSE_AD = 129196;
  const JCE_SPLASH = 129279;
  // 冷启动第一个 JCE 响应：全局广告配置包（内含明文 JSON 的 splashConfig）
  const JCE_APP_CONFIG = 129513;
  // v9.04.96 新增/变更的 JCE 命令：不再假定命令号语义，
  // 统一走 onJce 的"内容特征"清洗（见 fixByContent）。
  const JCE_CONTENT_SCAN = [126979, 126596, 125942, 125342, 126577, 129513, 90484, 125848, 129278, 129279, 129196];
  // 广告内容特征：出现在 JCE 内层 JCE 里就清空其所在 list
  const AD_MARKERS = ["livemsg", "ad_splash", "SpaServerData", "qzad", "adInfo", "adList", "splashAd", "pauseAd"];
  const DROP = {};

  function utf8(s) {
    const e = encodeURIComponent(s), a = [];
    for (let i = 0; i < e.length; i++) {
      if (e[i] === "%") { a.push(parseInt(e.substr(i + 1, 2), 16)); i += 2; }
      else a.push(e.charCodeAt(i));
    }
    return new Uint8Array(a);
  }
  function text(b, s, e) {
    let r = "";
    for (let i = s; i < e; i++) r += "%" + (b[i] < 16 ? "0" : "") + b[i].toString(16);
    try { return decodeURIComponent(r); } catch (x) { return null; }
  }
  function ascii(b, s, e) {
    let r = "";
    for (let i = s; i < e; i++) { if (b[i] < 32 || b[i] > 126) return null; r += String.fromCharCode(b[i]); }
    return r;
  }
  function concat(parts) {
    let n = 0;
    for (const p of parts) n += p.length;
    const o = new Uint8Array(n);
    let k = 0;
    for (const p of parts) { o.set(p, k); k += p.length; }
    return o;
  }
  function find(h, n, s, e) {
    const f = n[0], m = n.length;
    outer: for (let i = s; i <= e - m; i++) {
      if (h[i] !== f) continue;
      for (let j = 1; j < m; j++) if (h[i + j] !== n[j]) continue outer;
      return i;
    }
    return -1;
  }
  function u32(b, p) { return ((b[p] << 24) >>> 0) + (b[p + 1] << 16) + (b[p + 2] << 8) + b[p + 3]; }
  function put32(b, p, v) { b[p] = (v >>> 24) & 255; b[p + 1] = (v >>> 16) & 255; b[p + 2] = (v >>> 8) & 255; b[p + 3] = v & 255; }
  function toU8(x) {
    if (!x) return null;
    const tag = Object.prototype.toString.call(x);
    if (tag === "[object Uint8Array]") return x;
    if (tag === "[object ArrayBuffer]") return new Uint8Array(x);
    if (ArrayBuffer.isView(x)) return new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
    return null;
  }
  function toBuf(u) { return u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength); }

  const LB = [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
  const LE = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
  const DB = [1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385, 24577];
  const DE = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];
  const CLO = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
  function huff(len, n) {
    const count = new Uint16Array(16), offs = new Uint16Array(16), sym = new Uint16Array(n);
    for (let i = 0; i < n; i++) count[len[i]]++;
    count[0] = 0;
    for (let i = 1; i < 16; i++) offs[i] = offs[i - 1] + count[i - 1];
    for (let i = 0; i < n; i++) if (len[i]) sym[offs[len[i]]++] = i;
    return { count: count, sym: sym };
  }
  function inflate(src, start) {
    let ip = start, bb = 0, bc = 0, op = 0, out = new Uint8Array(src.length * 4 + 4096);
    function room(n) {
      if (op + n <= out.length) return;
      let l = out.length * 2;
      while (l < op + n) l *= 2;
      const o = new Uint8Array(l);
      o.set(out.subarray(0, op));
      out = o;
    }
    function bits(n) {
      while (bc < n) { if (ip >= src.length) throw new Error("inflate eof"); bb |= src[ip++] << bc; bc += 8; }
      const v = bb & ((1 << n) - 1);
      bb >>>= n; bc -= n;
      return v;
    }
    function dec(h) {
      let code = 0, first = 0, index = 0;
      for (let l = 1; l < 16; l++) {
        code |= bits(1);
        const c = h.count[l];
        if (code - c < first) return h.sym[index + (code - first)];
        index += c; first += c; first <<= 1; code <<= 1;
      }
      throw new Error("inflate code");
    }
    let fl = null, fd = null;
    for (;;) {
      const last = bits(1), type = bits(2);
      if (type === 0) {
        bb = 0; bc = 0;
        const n = src[ip] | (src[ip + 1] << 8);
        ip += 4;
        if (ip + n > src.length) throw new Error("inflate stored");
        room(n); out.set(src.subarray(ip, ip + n), op); op += n; ip += n;
      } else if (type === 1 || type === 2) {
        let hl, hd;
        if (type === 1) {
          if (!fl) {
            const l = new Uint8Array(288);
            for (let i = 0; i < 288; i++) l[i] = i < 144 ? 8 : i < 256 ? 9 : i < 280 ? 7 : 8;
            fl = huff(l, 288);
            const d = new Uint8Array(30).fill(5);
            fd = huff(d, 30);
          }
          hl = fl; hd = fd;
        } else {
          const nl = bits(5) + 257, nd = bits(5) + 1, nc = bits(4) + 4;
          const cl = new Uint8Array(19);
          for (let i = 0; i < nc; i++) cl[CLO[i]] = bits(3);
          const ch = huff(cl, 19), ls = new Uint8Array(nl + nd);
          for (let i = 0; i < nl + nd;) {
            const s = dec(ch);
            if (s < 16) ls[i++] = s;
            else {
              let r, v = 0;
              if (s === 16) { if (!i) throw new Error("inflate rep"); v = ls[i - 1]; r = 3 + bits(2); }
              else if (s === 17) r = 3 + bits(3);
              else r = 11 + bits(7);
              if (i + r > nl + nd) throw new Error("inflate rep");
              while (r--) ls[i++] = v;
            }
          }
          hl = huff(ls.subarray(0, nl), nl); hd = huff(ls.subarray(nl), nd);
        }
        for (;;) {
          let s = dec(hl);
          if (s < 256) { room(1); out[op++] = s; }
          else if (s === 256) break;
          else {
            s -= 257;
            if (s >= 29) throw new Error("inflate len");
            const len = LB[s] + bits(LE[s]), ds = dec(hd);
            if (ds >= 30) throw new Error("inflate dist");
            const dist = DB[ds] + bits(DE[ds]);
            if (dist > op) throw new Error("inflate back");
            room(len);
            for (let i = 0; i < len; i++, op++) out[op] = out[op - dist];
          }
        }
      } else throw new Error("inflate type");
      if (last) break;
    }
    return { data: out.subarray(0, op), end: ip };
  }
  function gunzipFallback(b) {
    if (b[0] !== 0x1f || b[1] !== 0x8b || b[2] !== 8) throw new Error("not gzip");
    const f = b[3];
    let p = 10;
    if (f & 4) p += 2 + (b[p] | (b[p + 1] << 8));
    if (f & 8) { while (b[p]) p++; p++; }
    if (f & 16) { while (b[p]) p++; p++; }
    if (f & 2) p += 2;
    const r = inflate(b, p);
    if (r.end + 8 > b.length) throw new Error("gzip trailer");
    const isize = (b[r.end + 4] | (b[r.end + 5] << 8) | (b[r.end + 6] << 16) | (b[r.end + 7] << 24)) >>> 0;
    if (isize !== (r.data.length >>> 0)) throw new Error("gzip size");
    return r.data;
  }
  let CRC = null;
  function crc32(b) {
    if (!CRC) {
      CRC = new Uint32Array(256);
      for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
    }
    let c = 0xffffffff;
    for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function gzipFallback(d) {
    const blocks = Math.max(1, Math.ceil(d.length / 65535));
    const o = new Uint8Array(10 + blocks * 5 + d.length + 8);
    o.set([0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 255]);
    let p = 10;
    for (let i = 0; i < blocks; i++) {
      const s = i * 65535, n = Math.min(65535, d.length - s);
      o[p++] = i === blocks - 1 ? 1 : 0;
      o[p++] = n & 255; o[p++] = n >> 8; o[p++] = ~n & 255; o[p++] = (~n >> 8) & 255;
      o.set(d.subarray(s, s + n), p); p += n;
    }
    const c = crc32(d), z = d.length >>> 0;
    o[p++] = c & 255; o[p++] = (c >>> 8) & 255; o[p++] = (c >>> 16) & 255; o[p++] = c >>> 24;
    o[p++] = z & 255; o[p++] = (z >>> 8) & 255; o[p++] = (z >>> 16) & 255; o[p++] = z >>> 24;
    return o;
  }

  let VP = 0;
  function rv(b, p, e) {
    let x = 0, m = 1, c;
    do {
      if (p >= e || m > 72057594037927936) return -1;
      c = b[p++];
      x += (c & 127) * m;
      m *= 128;
    } while (c & 128);
    VP = p;
    return x;
  }
  function ev(v) {
    const a = [];
    while (v >= 128) { a.push((v % 128) | 128); v = Math.floor(v / 128); }
    a.push(v);
    return new Uint8Array(a);
  }
  function lenField(f, d) { return concat([ev(f * 8 + 2), ev(d.length), d]); }
  function parse(b, s, e) {
    const out = [];
    let p = s;
    while (p < e) {
      const ts = p, k = rv(b, p, e);
      if (k < 8) return null;
      p = VP;
      const f = Math.floor(k / 8), w = k % 8;
      if (w === 0) {
        const v = rv(b, p, e);
        if (v < 0) return null;
        out.push({ f: f, w: w, s: ts, vs: p, e: VP, v: v });
        p = VP;
      } else if (w === 1 || w === 5) {
        const n = w === 1 ? 8 : 4;
        if (p + n > e) return null;
        out.push({ f: f, w: w, s: ts, vs: p, e: p + n });
        p += n;
      } else if (w === 2) {
        const l = rv(b, p, e);
        if (l < 0) return null;
        p = VP;
        if (p + l > e) return null;
        out.push({ f: f, w: w, s: ts, vs: p, e: p + l });
        p += l;
      } else return null;
    }
    return out;
  }
  function rebuild(b, s, e, fields, edits) {
    const parts = [];
    let last = s, changed = false;
    for (const x of fields) {
      if (!edits.has(x)) continue;
      const r = edits.get(x);
      parts.push(b.subarray(last, x.s));
      if (r !== DROP) parts.push(r);
      last = x.e;
      changed = true;
    }
    if (!changed) return null;
    parts.push(b.subarray(last, e));
    return concat(parts);
  }

  const TYPE = utf8("type.googleapis.com/");
  let ANYV = 0;
  function anyName(b, s, e) {
    if (b[s] !== 0x0a) return null;
    const l = rv(b, s + 1, e);
    if (l < 21 || VP + l > e) return null;
    const p = VP;
    if (find(b, TYPE, p, p + TYPE.length) !== p) return null;
    const t = ascii(b, p, p + l);
    if (!t) return null;
    ANYV = p + l;
    return t.slice(Math.max(t.lastIndexOf("."), t.lastIndexOf("/")) + 1);
  }

  let MARK = {}, ALL = [];
  function indexMarkers(b, s, e) {
    MARK = {}; ALL = [];
    for (const m of MARKERS) {
      const nb = utf8(m), arr = [];
      for (let p = s; (p = find(b, nb, p, e)) >= 0; p += nb.length) arr.push(p);
      MARK[m] = arr;
      ALL = ALL.concat(arr);
    }
    ALL.sort((x, y) => x - y);
  }
  function inRange(arr, s, e) {
    let lo = 0, hi = arr.length;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid] < s) lo = mid + 1; else hi = mid; }
    return lo < arr.length && arr[lo] < e;
  }
  function has(m, s, e) { return inRange(m ? MARK[m] || [] : ALL, s, e); }

  function kidsOf(b, recs, f) {
    const r = [];
    for (const x of recs) if (x.f === f && x.w === 2) { const k = parse(b, x.vs, x.e); if (k) r.push(k); }
    return r;
  }
  function blocksAt(b, kids) {
    let level = [kids];
    for (const f of [2, 5, 1]) {
      const next = [];
      for (const k of level) for (const c of kidsOf(b, k, f)) next.push(c);
      level = next;
      if (!level.length) break;
    }
    return level;
  }
  function adBlock(b, k) { return k.some(x => x.f === 4 && x.w === 2 && anyName(b, x.vs, x.e) === "AdFeedInfo"); }
  function adAtPath(b, kids) { return blocksAt(b, kids).some(k => adBlock(b, k)); }
  function adOnlyAtPath(b, kids) {
    const l = blocksAt(b, kids);
    return l.length > 0 && l.every(k => adBlock(b, k));
  }
  function wrapsAny(b, k) {
    if (anyName(b, k.vs, k.e)) return true;
    const w = parse(b, k.vs, k.e);
    return !!w && w.some(z => z.f === 2 && z.w === 2 && anyName(b, z.vs, z.e));
  }
  // 含真实广告素材的 sponsor 卡。实测残留样本里图片是相对路径（形如 "xxx_c_1920x800/0"），
  // 不带 http，也没有 ip_logo_url/big_image_url，所以只认广告专属字段名 + 卡片级长度区间。
  const SPONSOR_IMG = utf8("sponsor_image_url");
  let SPONSOR_PRESENT = false; // 整包预判，避免逐元素重复扫描（大响应性能保护）
  function isSponsorCard(b, x) {
    if (!SPONSOR_PRESENT) return false;
    const len = x.e - x.vs;
    if (len < 30 || len > 8000) return false;
    return find(b, SPONSOR_IMG, x.vs, x.e) >= 0;
  }
  function isAdElement(b, x, kids) {
    if (isSponsorCard(b, x)) return true;
    for (const k of kids) {
      if (k.w !== 2 || (k.f !== 1 && k.f !== 2 && k.f !== 10)) continue;
      if (k.f === 10 && has("AdFeedInfo", k.vs, k.e) && wrapsAny(b, k)) return true;
      const t = anyName(b, k.vs, k.e);
      if (t && AD_ANY.indexOf(t) >= 0) return true;
    }
    const f1 = kids.find(k => k.f === 1 && k.w === 2), f2 = kids.find(k => k.f === 2 && k.w === 2);
    if (f1 && f2 && f2.e - f2.vs > 3 && f2.e - f2.vs < 64) {
      const t = ascii(b, f2.vs, f2.e), id = ascii(b, f1.vs, f1.e);
      if (t && id && DROP_MODULES.indexOf(t) >= 0 && /\.\d+\.\d+$/.test(id)) return true;
      if (t && id !== null && /^[a-z0-9_]+$/.test(t) && /(^ad_|_ad_|_ad$)/.test(t) && (id === "" || /\.\d+\.\d+$/.test(id))) return true;
    }
    if ((!f1 || f1.e === f1.vs || AD_MODULE_IDS.indexOf(ascii(b, f1.vs, f1.e)) >= 0) && has("AdFeedInfo", x.vs, x.e) && adAtPath(b, kids)) return true;
    const f6 = kids.find(k => k.f === 6 && k.w === 2);
    if (f6 && FEED_MODULE_TAGS.indexOf(ascii(b, f6.vs, f6.e)) >= 0 && has("AdFeedInfo", x.vs, x.e) && adOnlyAtPath(b, kids)) return true;
    return false;
  }
  function tabFix(b, x) {
    if (anyName(b, x.vs, x.e) !== "GetTabListRsp") return null;
    const rest = parse(b, ANYV, x.e);
    const v = rest && rest.find(r => r.f === 2 && r.w === 2);
    if (!v) return null;
    const vf = parse(b, v.vs, v.e);
    if (!vf) return null;
    const items = vf.filter(r => r.f === 1 && r.w === 2), drop = new Set();
    for (const it of items) {
      const ik = parse(b, it.vs, it.e);
      if (!ik) return null;
      let key = "", title = "";
      for (const r of ik) {
        if (r.f === 3 && r.w === 2) title = text(b, r.vs, r.e) || "";
        if (r.f === 22 && r.w === 2) {
          const rk = parse(b, r.vs, r.e), k1 = rk && rk.find(z => z.f === 1 && z.w === 2);
          if (k1) key = ascii(b, k1.vs, k1.e) || "";
        }
      }
      if (TAB_DROP_KEYS.indexOf(key) >= 0 || TAB_DROP_TITLES.indexOf(title) >= 0) drop.add(it);
    }
    if (!drop.size) return null;
    const edits = new Map();
    let idx = 0;
    for (const it of items) {
      if (drop.has(it)) { edits.set(it, DROP); continue; }
      const ik = parse(b, it.vs, it.e), parts = [];
      if (idx > 0) parts.push(ev(16), ev(idx));
      for (const r of ik) if (!(r.f === 2 && r.w === 0)) parts.push(b.subarray(r.s, r.e));
      edits.set(it, lenField(1, concat(parts)));
      idx++;
    }
    const nv = rebuild(b, v.vs, v.e, vf, edits);
    return lenField(x.f, concat([b.subarray(x.vs, v.s), lenField(2, nv), b.subarray(v.e, x.e)]));
  }
  function clean(b, s, e, depth) {
    if (depth > 48) return null;
    // 无 marker 时仍允许 sponsor 卡扫描（实测该广告卡不带任何已知 marker）
    if (!has(null, s, e) && find(b, SPONSOR_IMG, s, e) < 0) return null;
    const fs = parse(b, s, e);
    if (!fs) return null;
    const edits = new Map();
    for (const x of fs) {
      if (x.w !== 2 || x.e - x.vs < 2) continue;
      // sponsor 广告卡优先判定（不受 marker 索引是否命中的限制）
      if (isSponsorCard(b, x)) { edits.set(x, DROP); continue; }
      // 子树内无 marker 时通常跳过；但若含 sponsor 卡则仍需递归深入定位
      if (!has(null, x.vs, x.e) && !(SPONSOR_PRESENT && find(b, SPONSOR_IMG, x.vs, x.e) >= 0)) continue;
      const kids = parse(b, x.vs, x.e);
      if (!kids || !kids.length) continue;
      if (isAdElement(b, x, kids)) { edits.set(x, DROP); continue; }
      if (has("GetTabListRsp", x.vs, x.e)) {
        const t = tabFix(b, x);
        if (t) { edits.set(x, t); continue; }
      }
      const r = clean(b, x.vs, x.e, depth + 1);
      if (r) edits.set(x, lenField(x.f, r));
    }
    return rebuild(b, s, e, fs, edits);
  }
  const PC_PAGE = utf8("personal_center_page"), AD_FEED = utf8("pb.AdFeed");
  function transform(b, s, e) {
    const top = parse(b, s, e);
    if (!top) return null;
    if (has("teenager_popup_ctrl", s, e)) {
      const isCtrl = top.some(x => {
        if (x.f !== 7 || x.w !== 2) return false;
        const k = parse(b, x.vs, x.e), v = k && k.find(z => z.f === 2 && z.w === 2);
        return !!v && ascii(b, v.vs, v.e) === "teenager_popup_ctrl";
      });
      if (isCtrl) {
        const edits = new Map();
        for (const x of top) if (x.f === 1) edits.set(x, DROP);
        return rebuild(b, s, e, top, edits);
      }
    }
    if (find(b, PC_PAGE, s, e) >= 0) {
      const f5 = top.find(x => x.f === 5 && x.w === 2 && find(b, PC_PAGE, x.vs, x.e) >= 0);
      if (f5) {
        const edits = new Map();
        for (const x of top) if (x.w === 2 && x !== f5 && find(b, AD_FEED, x.vs, x.e) >= 0) edits.set(x, DROP);
        if (edits.size) return rebuild(b, s, e, top, edits);
      }
    }
    return clean(b, s, e, 0);
  }
  function trpcFrame(u8) {
    if (u8.length < 16 || u8[0] !== 0x09 || u8[1] !== 0x30) return null;
    const total = u32(u8, 4), hl = (u8[8] << 8) | u8[9];
    if (total !== u8.length || 16 + hl > total) return null;
    return { hs: 16, he: 16 + hl };
  }
  function onTrpcResponse(raw) {
    let u8 = raw, gz = false;
    if (u8[0] === 0x1f && u8[1] === 0x8b) { u8 = gunzip(u8); gz = true; }
    const fr = trpcFrame(u8);
    if (!fr) return null;
    indexMarkers(u8, fr.he, u8.length);
    SPONSOR_PRESENT = find(u8, SPONSOR_IMG, fr.he, u8.length) >= 0;
    const body = transform(u8, fr.he, u8.length);
    if (DEBUG) {
      const sk = ["splash", "ad_splash", "SpaServerData", "adSlots", "has_ad", "adList"];
      const hits = sk.filter(k => find(u8, utf8(k), fr.he, u8.length) >= 0);
      console.log("txvideo trpc resp markers=" + ALL.length + " changed=" + !!body + (hits.length ? " ADKEYS=" + hits.join(",") : ""));
    }
    if (!body) return null;
    const out = concat([u8.subarray(0, fr.he), body]);
    put32(out, 4, out.length);
    return gz ? gzip(out) : out;
  }
  // 从 tRPC 请求体里取 func 名（Response Script 里也能拿到 $request.body）
  function reqFunc(raw) {
    let u8 = raw;
    if (!u8 || u8.length < 16) return null;
    if (u8[0] === 0x1f && u8[1] === 0x8b) { u8 = gunzip(u8); }
    const fr = trpcFrame(u8);
    if (!fr) return null;
    const hd = parse(u8, fr.hs, fr.he), fn = hd && hd.find(x => x.f === 7 && x.w === 2);
    return fn ? ascii(u8, fn.vs, fn.e) : null;
  }
  // 保留原响应的 tRPC 头，body 置空：让客户端认为"本次无开屏广告"，
  // 而不是把网络错误当作"拉取失败 -> 用缓存"。
  function emptyTrpcResponse(raw, reqRaw) {
    let u8 = raw, gz = false;
    if (u8 && u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b) { u8 = gunzip(u8); gz = true; }
    let fr = u8 && u8.length >= 16 ? trpcFrame(u8) : null;
    if (!fr && reqRaw && reqRaw.length >= 16) {
      // 服务端若返回非 tRPC（错误页/空体），用请求头的帧头造一个空包兜底
      const rf = trpcFrame(reqRaw);
      if (rf) { u8 = reqRaw.slice(0, rf.he); fr = { hs: 16, he: u8.length }; gz = false; }
    }
    if (!fr) return null;
    const out = u8.slice(0, fr.he);
    put32(out, 4, out.length);
    return gz ? gzip(out) : out;
  }

  function onTrpcRequest(raw) {
    let u8 = raw, gz = false;
    if (u8[0] === 0x1f && u8[1] === 0x8b) { u8 = gunzip(u8); gz = true; }
    const fr = trpcFrame(u8);
    if (!fr) return null;
    const hd = parse(u8, fr.hs, fr.he), fn = hd && hd.find(x => x.f === 7 && x.w === 2);
    const func = fn ? ascii(u8, fn.vs, fn.e) : null;
    if (DEBUG) console.log("txvideo trpc req func=" + func + " block=" + (BLOCK_FUNCS.indexOf(func) >= 0));
    if (func && /\/getNaviPage$/.test(func) && find(u8, utf8("page_id"), fr.he, u8.length) >= 0 && find(u8, utf8("bottom"), fr.he, u8.length) >= 0) {
      const key = utf8("data_identifier"), kp = find(u8, key, fr.he, u8.length);
      if (kp >= 0) {
        const out = u8.slice();
        let p = kp + key.length;
        while (p < out.length && (out[p] < 48 || out[p] > 57)) p++;
        const s = p;
        while (p < out.length && out[p] >= 48 && out[p] <= 57) p++;
        if (p > s) {
          const id = utf8(("0000000000000000000" + Date.now()).slice(-(p - s)));
          if (id.length === p - s) {
            out.set(id, s);
            return gz ? gzip(out) : out;
          }
        }
      }
    }
    if (!func || BLOCK_FUNCS.indexOf(func) < 0) return null;
    if (DEBUG) console.log("txvideo trpc req MUTATE " + func);
    const nb = utf8(func.slice(func.lastIndexOf("/") + 1)), out = u8.slice();
    for (let p = fr.hs; (p = find(out, nb, p, fr.he)) >= 0; p += nb.length) out[p] = out[p] === 0x58 ? 0x59 : 0x58;
    return gz ? gzip(out) : out;
  }

  function jHead(b, p) {
    const c = b[p];
    let tag = c >> 4;
    const t = c & 15;
    p++;
    if (tag === 15) tag = b[p++];
    VP = p;
    return [tag, t];
  }
  function jInt(b, p) {
    const h = jHead(b, p);
    p = VP;
    let v;
    if (h[1] === 12) v = 0;
    else if (h[1] === 0) { v = (b[p] << 24) >> 24; p += 1; }
    else if (h[1] === 1) { v = ((b[p] << 24) >> 16) | b[p + 1]; p += 2; }
    else if (h[1] === 2) { v = u32(b, p) | 0; p += 4; }
    else if (h[1] === 3) { v = u32(b, p) * 4294967296 + u32(b, p + 4); p += 8; }
    else throw new Error("jce int");
    VP = p;
    return v;
  }
  function jSkip(b, p, t, e) {
    let q;
    switch (t) {
      case 0: q = p + 1; break;
      case 1: q = p + 2; break;
      case 2: case 4: q = p + 4; break;
      case 3: case 5: q = p + 8; break;
      case 6: q = p + 1 + b[p]; break;
      case 7: q = p + 4 + u32(b, p); break;
      case 8: case 9: {
        const n = jInt(b, p) * (t === 8 ? 2 : 1);
        q = VP;
        if (n < 0) throw new Error("jce count");
        for (let i = 0; i < n; i++) { const h = jHead(b, q); q = jSkip(b, VP, h[1], e); }
        break;
      }
      case 10: {
        q = p;
        for (;;) {
          const h = jHead(b, q);
          q = VP;
          if (h[1] === 11) break;
          q = jSkip(b, q, h[1], e);
        }
        break;
      }
      case 11: case 12: q = p; break;
      case 13: {
        jHead(b, p);
        const n = jInt(b, VP);
        q = VP + n;
        break;
      }
      default: throw new Error("jce type " + t);
    }
    if (q > e) throw new Error("jce overflow");
    return q;
  }
  function jFields(b, s, e) {
    const out = [];
    let p = s;
    while (p < e) {
      const h = jHead(b, p), vs = VP;
      if (h[1] === 11) throw new Error("jce end");
      const q = jSkip(b, vs, h[1], e);
      out.push({ tag: h[0], t: h[1], s: p, vs: vs, e: q });
      p = q;
    }
    if (p !== e) throw new Error("jce tail");
    return out;
  }
  function jHeadEnc(tag, t) { return tag < 15 ? [(tag << 4) | t] : [0xf0 | t, tag]; }
  function jIntEnc(tag, v) {
    if (v === 0) return new Uint8Array(jHeadEnc(tag, 12));
    if (v >= -128 && v <= 127) return new Uint8Array(jHeadEnc(tag, 0).concat([v & 255]));
    if (v >= -32768 && v <= 32767) return new Uint8Array(jHeadEnc(tag, 1).concat([(v >> 8) & 255, v & 255]));
    return new Uint8Array(jHeadEnc(tag, 2).concat([(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]));
  }
  function jSimpleList(tag, d) { return concat([new Uint8Array(jHeadEnc(tag, 13).concat([0])), jIntEnc(0, d.length), d]); }
  function jStr(b, x) {
    if (x.t === 6) return ascii(b, x.vs + 1, x.e);
    if (x.t === 7) return ascii(b, x.vs + 4, x.e);
    return null;
  }
  function jRebuild(b, s, e, fields, edits) {
    const parts = [];
    let last = s, changed = false;
    for (const x of fields) {
      if (!edits.has(x)) continue;
      parts.push(b.subarray(last, x.s));
      const r = edits.get(x);
      if (r !== DROP) parts.push(r);
      last = x.e;
      changed = true;
    }
    if (!changed) return null;
    parts.push(b.subarray(last, e));
    return concat(parts);
  }
  function fixTeenConfig(b, s, e) {
    const fs = jFields(b, s, e);
    const code = fs.find(x => x.tag === 9);
    const sc = code ? jStr(b, code) : null;
    if (!sc || !/^[0-9A-F]{32,}$/.test(sc)) return null;
    const edits = new Map();
    for (const x of fs) {
      if (x.tag === 4 && x.t !== 12) edits.set(x, jIntEnc(4, 0));
      if ((x.tag === 6 || x.tag === 10) && x.t === 10) edits.set(x, DROP);
    }
    return jRebuild(b, s, e, fs, edits);
  }
  function fixPlayTips(b, s, e) {
    const fs = jFields(b, s, e), m = fs.find(x => x.tag === 1 && x.t === 8);
    if (!m) return null;
    const n = jInt(b, m.vs);
    let q = VP;
    const keep = [];
    let dropped = 0;
    for (let i = 0; i < n; i++) {
      const st = q;
      const hk = jHead(b, q), kvs = VP, ke = jSkip(b, kvs, hk[1], e);
      const key = jStr(b, { t: hk[1], vs: kvs, e: ke });
      const hv = jHead(b, ke), ve = jSkip(b, VP, hv[1], e);
      if (key === "4_operator_info") dropped++;
      else keep.push(b.subarray(st, ve));
      q = ve;
    }
    if (q !== m.e || !dropped) return null;
    const enc = concat([new Uint8Array(jHeadEnc(1, 8)), jIntEnc(0, keep.length)].concat(keep));
    const edits = new Map();
    edits.set(m, enc);
    return jRebuild(b, s, e, fs, edits);
  }
  function fixRollAds(b, s, e) {
    const fs = jFields(b, s, e), l = fs.find(x => x.tag === 2 && x.t === 9);
    if (!l || jInt(b, l.vs) <= 0 || find(b, utf8("livemsg"), l.vs, l.e) < 0) return null;
    const edits = new Map();
    edits.set(l, concat([new Uint8Array(jHeadEnc(2, 9)), jIntEnc(0, 0)]));
    return jRebuild(b, s, e, fs, edits);
  }
  function fixPauseAd(b, s, e) {
    const fs = jFields(b, s, e), w = fs.find(x => x.tag === 1 && x.t === 10);
    if (!w || b[w.e - 1] !== 0x0b) return null;
    const ws = jFields(b, w.vs, w.e - 1), l = ws.find(x => x.tag === 1 && x.t === 13);
    if (!l) return null;
    jHead(b, l.vs);
    const n = jInt(b, VP), ds = VP;
    if (ds + n !== l.e) return null;
    const inner = jFields(b, ds, l.e), list = inner.find(x => x.tag === 0 && x.t === 9);
    if (!list || jInt(b, list.vs) <= 0 || find(b, utf8("livemsg"), list.vs, list.e) < 0) return null;
    const le = new Map();
    le.set(l, jSimpleList(1, concat([new Uint8Array(jHeadEnc(0, 9)), jIntEnc(0, 0)])));
    const nw = concat([b.subarray(w.s, w.vs), jRebuild(b, w.vs, w.e - 1, ws, le), new Uint8Array([0x0b])]);
    const edits = new Map();
    edits.set(w, nw);
    return jRebuild(b, s, e, fs, edits);
  }
  function fixSplash(b, s, e) {
    if (find(b, utf8("ad_splash"), s, e) < 0 && find(b, utf8("SpaServerData"), s, e) < 0) return null;
    const fs = jFields(b, s, e), edits = new Map();
    for (const x of fs) {
      if ((x.tag === 2 || x.tag === 3 || x.tag === 4) && x.t === 9 && jInt(b, x.vs) > 0) edits.set(x, concat([new Uint8Array(jHeadEnc(x.tag, 9)), jIntEnc(0, 0)]));
    }
    return edits.size ? jRebuild(b, s, e, fs, edits) : null;
  }
  // ---------------- jce:129513 全局广告配置包 ----------------
  // 内层有一段 JCE type-7 字符串，内容是明文 JSON：
  //   {"appConfig":{…},"splashConfig":{…},"pendantAdConfig":{…},"templateConfig":{…},"configId":"…",…}
  // 开屏就是照着 splashConfig 这几个开关走的：splashAdClose / enableHotLaunchSplashAd 关掉后，
  // 客户端既不请求开屏素材、也不渲染本地缓存的那一条。
  // 只改开屏与挂件相关字段，其余（enableNewSdk、各 timeout、QUIC 策略等）原样保留；
  // 字符串长度前缀与外层各段长度全部重算，所以改完可以变长。
  const APP_CONFIG_SPLASH = {
    splashAdClose: true,
    enableHotLaunchSplashAd: false,
    enableColdLaunchContinueSelectSpa: false,
    enableHotLaunchContinueSelectSpa: false,
    disableLocalOrderSelection: true,
    enableNoCacheOnlineSelect: false,
    enableLocalSelectionOptimize: false,
    enableParallelSelectLocalCPM: false,
    isLocalOptimizing: false,
    isRealTimeLocalOptimizing: false,
    isRealtimeBestOrderEnable: false,
    enableSplashUseDiffvMindServer: false,
    isSupportMergeLongTermSplashAd: false,
    mergeLongTermSplashAdMaxSize: 0,
    isLandscapeHotStartSplashOpen: false,
    enableSplashFullScreenClick: false,
    splashPreloadRetryTimes: 0,
    splashCpmMaxRetrytimes: 0,
    splashRealtimePollMaxRetryTimes: 0,
    splashShakeFactorX: "0",
    splashShakeFactorY: "0",
    splashShakeFactorZ: "0"
  };
  function fixAppConfig(b, s, e) {
    const js = find(b, utf8('{"appConfig"'), s, e);
    if (js < 0 || js - 4 < s) return null;
    const declared = u32(b, js - 4);
    // 字符串 / 转义感知的括号配对找 JSON 结尾
    let p = js, depth = 0, inStr = false, esc = false, je = -1;
    for (; p < e; p++) {
      const c = b[p];
      if (inStr) {
        if (esc) esc = false;
        else if (c === 0x5c) esc = true;
        else if (c === 0x22) inStr = false;
      } else {
        if (c === 0x22) inStr = true;
        else if (c === 0x7b) depth++;
        else if (c === 0x7d) { depth--; if (depth === 0) { je = p + 1; break; } }
      }
    }
    // 4 字节长度前缀必须正好等于 JSON 长度，否则这不是我们要的字符串字段
    if (je < 0 || je - js !== declared) return null;
    let cfg;
    try { cfg = JSON.parse(new TextDecoder().decode(b.subarray(js, je))); }
    catch (x) { return null; }
    if (!cfg || typeof cfg !== "object" || !cfg.splashConfig || typeof cfg.splashConfig !== "object") return null;

    const before = JSON.stringify(cfg);
    const sc = cfg.splashConfig;
    for (const k in APP_CONFIG_SPLASH) {
      if (Object.prototype.hasOwnProperty.call(sc, k)) sc[k] = APP_CONFIG_SPLASH[k];
    }
    if (cfg.pendantAdConfig && typeof cfg.pendantAdConfig === "object") {
      cfg.pendantAdConfig.openStatus = false;
      cfg.pendantAdConfig.showTimesPerDay = 0;
    }
    if (cfg.templateConfig && typeof cfg.templateConfig === "object") cfg.templateConfig.enableSplashTemplate = false;
    // configId 年份推到 2099：客户端认为本地配置已是最新，不会再用服务端配置覆盖我们改过的开关
    if (typeof cfg.configId === "string" && /^\d{4}-/.test(cfg.configId)) cfg.configId = "2099-" + cfg.configId.slice(5);

    const after = JSON.stringify(cfg);
    if (after === before) return null;
    const nb = utf8(after);
    const out = concat([b.subarray(s, js - 4), new Uint8Array(4), nb, b.subarray(je, e)]);
    put32(out, js - 4 - s, nb.length);
    if (DEBUG) console.log("txvideo appconfig splash fixed json " + (je - js) + "→" + nb.length);
    return out;
  }
  function fixAppConfigOrContent(b, s, e) {
    const r = fixAppConfig(b, s, e);
    if (r) return r;
    // 兜底：JSON 结构变了才走内容扫描；解析失败一律放行，绝不产出错乱字节
    try { return fixByContent(b, s, e); }
    catch (x) { if (DEBUG) console.log("txvideo appconfig fallback skip: " + x); return null; }
  }

  // 通用：按 JCE 内容特征定位广告列表并清空（不依赖命令号语义）
  function fixByContent(b, s, e) {
    let marker = null;
    for (const m of AD_MARKERS) { if (find(b, utf8(m), s, e) >= 0) { marker = m; break; } }
    if (!marker) return null;
    const fs = jFields(b, s, e), edits = new Map();
    // 清空所有"非空 simple list(tag 9) 且内含广告 marker"的字段
    for (const x of fs) {
      if (x.t !== 9 || jInt(b, x.vs) <= 0) continue;
      if (find(b, utf8(marker), x.vs, x.e) < 0) continue;
      edits.set(x, concat([new Uint8Array(jHeadEnc(x.tag, 9)), jIntEnc(0, 0)]));
    }
    if (!edits.size) return null;
    if (DEBUG) console.log("txvideo jce content-strip marker=" + marker + " fields=" + edits.size);
    return jRebuild(b, s, e, fs, edits);
  }

  function onJce(raw) {
    const b = raw, n = b.length;
    if (DEBUG) {
      const cmd0 = (n > 10 ? ((b[8] << 16) | (b[9] << 8) | b[10]) : -1);
      const mk = AD_MARKERS.filter(m => find(b, utf8(m), 0, n) >= 0);
      console.log("txvideo jce resp len=" + n + " cmd=" + cmd0 + " markers=" + mk.join(","));
    }
    if (n < 100 || b[0] !== 0x13 || u32(b, 1) !== n || b[n - 1] !== 0x03) return null;
    const cmd = (b[8] << 16) | (b[9] << 8) | b[10];
    let fix = cmd === JCE_APP_CONFIG ? fixAppConfigOrContent : cmd === JCE_TEEN_CONFIG ? fixTeenConfig : cmd === JCE_PLAY_TIPS ? fixPlayTips : JCE_ROLL_ADS.indexOf(cmd) >= 0 ? fixRollAds : cmd === JCE_PAUSE_AD ? fixPauseAd : cmd === JCE_SPLASH ? fixSplash : null;
    // 未命中已知命令号时，对新命令表做内容特征扫描
    if (!fix && JCE_CONTENT_SCAN.indexOf(cmd) >= 0) fix = fixByContent;
    if (!fix) {
      if (DEBUG && n > 100) {
        const marks = AD_MARKERS.filter(m => find(b, utf8(m), 0, n) >= 0);
        if (marks.length) console.log("txvideo jce UNHANDLED cmd=" + cmd + " markers=" + marks.join(","));
      }
      return null;
    }
    const gz = find(b, new Uint8Array([0x1f, 0x8b, 0x08]), 60, Math.min(n, 140));
    if (gz < 4) return null;
    const inner = gunzip(b.subarray(gz, n - 1));
    const m = inner.length;
    if (u32(b, gz - 4) !== m || m < 18 || inner[0] !== 0x26 || u32(inner, 1) !== m || inner[m - 1] !== 0x28) return null;
    const top = jFields(inner, 16, m - 1), body = top.find(x => x.tag === 1 && x.t === 13);
    if (!body) return null;
    jHead(inner, body.vs);
    const bl = jInt(inner, VP), bs = VP;
    if (bs + bl !== body.e) return null;
    const nb = fix(inner, bs, bs + bl);
    if (!nb) return null;
    const ni = concat([inner.subarray(0, body.s), jSimpleList(1, nb), inner.subarray(body.e, m)]);
    put32(ni, 1, ni.length);
    const head = b.slice(0, gz);
    put32(head, gz - 4, ni.length);
    const out = concat([head, gzip(ni), new Uint8Array([0x03])]);
    put32(out, 1, out.length);
    return out;
  }

  // Loon Build 988+ 提供原生 gzip/ungzip；旧版本回退到内置实现
  function gunzip(b) {
    if (typeof $utils !== "undefined" && typeof $utils.ungzip === "function") return $utils.ungzip(b);
    return gunzipFallback(b);
  }
  function gzip(d) {
    if (typeof $utils !== "undefined" && typeof $utils.gzip === "function") return $utils.gzip(d);
    return gzipFallback(d);
  }

  const SIMPLE_KEY = "simple_mode_config";
  function patchSimpleMode(js) {
    let o;
    try { o = JSON.parse(js); } catch (x) { return null; }
    if (!o || typeof o !== "object" || Array.isArray(o)) return null;
    const fc = o.feature_config && typeof o.feature_config === "object" ? o.feature_config : {};
    if (o.enable === 1 && fc.enable === 1 && fc.tab_bar_cut_enable === 1 && fc.tab_bar_cut_whitelist === TAB_CUT_WHITELIST) return null;
    fc.enable = 1;
    fc.tab_bar_cut_enable = 1;
    fc.tab_bar_cut_whitelist = TAB_CUT_WHITELIST;
    o.enable = 1;
    o.feature_config = fc;
    return JSON.stringify(o);
  }

  function simpleModeJson() {
    return JSON.stringify({ enable: 1, launch_config: { enable: 1, delay_create_tab_enable: 1, delay_create_tab_whitelist: "" }, feature_config: { enable: 1, tab_bar_cut_enable: 1, tab_bar_cut_whitelist: TAB_CUT_WHITELIST } });
  }
  function simpleModeEntry() {
    const v = concat([lenField(1, utf8(simpleModeJson())), ev(16), ev(11276), lenField(4, utf8(SIMPLE_KEY))]);
    return concat([lenField(1, utf8(SIMPLE_KEY)), lenField(2, v)]);
  }
  function patchNoQuic(js) {
    let o;
    try { o = JSON.parse(js); } catch (x) { return null; }
    const q = o && o.quic;
    if (!q || typeof q !== "object" || (q.enabled === false && q.allPbReqEnabled === false && q.allJceReqEnabled === false)) return null;
    q.enabled = false;
    q.allPbReqEnabled = false;
    q.allJceReqEnabled = false;
    return JSON.stringify(o);
  }
  function patchNoPreResolve(js) {
    let o;
    try { o = JSON.parse(js); } catch (x) { return null; }
    if (!o || typeof o !== "object" || Array.isArray(o) || (o.enablePreResolve === false && o.enableNac === false && o.enableHdns === false)) return null;
    o.enablePreResolve = false;
    o.enableNac = false;
    o.enableHdns = false;
    return JSON.stringify(o);
  }
   const AB_PATCH = { simple_mode_config: patchSimpleMode, ios_nx_netframework_compatible: patchNoQuic, ios_nx_netframework_compatible_bbtf: patchNoQuic, network_resolve_config: patchNoPreResolve };
  const AB_NEEDLES = [utf8(SIMPLE_KEY), utf8("ios_nx_netframework_compatible"), utf8("network_resolve_config")];
  function onAbConfig(raw) {
    if (DEBUG) console.log("txvideo ab resp len=" + raw.length);
    let u8 = raw, gz = false;
    if (u8[0] === 0x1f && u8[1] === 0x8b) { u8 = gunzip(u8); gz = true; }
    const top = parse(u8, 0, u8.length);
    if (!top) return null;
    const edits = new Map();
    let found = false;
    for (const x of top) {
      if (x.f !== 3 || x.w !== 2 || !AB_NEEDLES.some(kb => find(u8, kb, x.vs, x.e) >= 0)) continue;
      const ef = parse(u8, x.vs, x.e);
      const k = ef && ef.find(z => z.f === 1 && z.w === 2), v = ef && ef.find(z => z.f === 2 && z.w === 2);
      const key = k && v ? ascii(u8, k.vs, k.e) : null;
      if (!key || !Object.prototype.hasOwnProperty.call(AB_PATCH, key)) continue;
      const vf = parse(u8, v.vs, v.e), j = vf && vf.find(z => z.f === 1 && z.w === 2);
      if (!j) continue;
      if (key === SIMPLE_KEY) found = true;
      const js = text(u8, j.vs, j.e), nj = js ? AB_PATCH[key](js) : null;
      if (!nj) continue;
      const vm = new Map();
      vm.set(j, lenField(1, utf8(nj)));
      const nv = rebuild(u8, v.vs, v.e, vf, vm);
      const em = new Map();
      em.set(v, lenField(2, nv));
      edits.set(x, lenField(3, rebuild(u8, x.vs, x.e, ef, em)));
    }
    if (DEBUG) {
      console.log("txvideo ab found=" + found + " edits=" + edits.size);
      // 诊断：列出配置体里与开屏/广告开关相关的 key，供下一轮精准掐断
      const keys = ["splash", "Splash", "adsplash", "open_screen", "OpenScreen", "launch_show", "preload_pre", "splash_ad", "disable_ad", "ad_enable", "show_ad", "ad_switch"];
      for (const k of keys) {
        const kb = utf8(k); let hit = -1, n = 0;
        while ((hit = find(u8, kb, hit + 1, u8.length)) >= 0 && n < 3) {
          console.log("txvideo ab key[" + k + "] @" + hit + " ctx=" + text(u8, Math.max(0, hit - 12), Math.min(u8.length, hit + kb.length + 60)));
          // dump 命中点周围完整可读配置块（JSON 片段），用于定位开屏/广告开关字段
          const full = text(u8, Math.max(0, hit - 200), Math.min(u8.length, hit + kb.length + 500));
          if (full) console.log("txvideo ab FULL[" + k + "] @" + hit + "=" + full);
          n++;
        }
      }
    }
    let out = rebuild(u8, 0, u8.length, top, edits);
    if (!out && !found && top.some(x => x.f === 1 && x.w === 0 && x.v === 100) && top.some(x => x.f === 3 && x.w === 2)) out = concat([u8, lenField(3, simpleModeEntry())]);
    if (!out) return null;
    return gz ? gzip(out) : out;
  }

  // rdelivery 配置：v1/sdkconfig/get 与 v3/config/pull
  // 内容为文本(JSON/类JSON)，只做精确字段改写，避免误伤。
  function onRdelivery(raw) {
    let u8 = raw, gz = false;
    if (u8 && u8.length >= 2 && u8[0] === 0x1f && u8[1] === 0x8b) {
      try { u8 = gunzip(u8); gz = true; } catch (x) { return null; }
    }
    let txt = "";
    try { txt = new TextDecoder().decode(u8); } catch (x) { return null; }
    if (!txt || txt.length > 200000) return null;
    if (DEBUG) console.log("txvideo rdelivery len=" + txt.length + " gz=" + gz + " head=" + txt.substring(0, 60));
    let out = txt, changed = false;
    // tab_gray 置 false（原 Rewrite 逻辑的脚本版，覆盖 v3 路径）
    if (/"tab_gray"\s*:\s*true/.test(out)) { out = out.replace(/("tab_gray"\s*:\s*)true/g, "$1false"); changed = true; }
    if (!changed) return null;
    const ob = utf8(out);
    return gz ? gzip(ob) : ob;
  }


  // 诊断（无副作用）：对大响应扫描广告关键词并打印命中点上下文，仅 console.log，不改数据、不拦截流程
  const DIAG_AD_KEYS = [
    "ad_", "_ad", "pause_ad", "广告", "adslot", "adSlot", "AdFeedInfo", "AdInfo",
    "splash", "Splash", "ad_ssp", "mini_program", "MiniProgram", "weapp", "wxapp",
    "sponsor", "carousel_focus", "outerPaster", "feed_ad", "reward_ad", "qzad", "gdt"
  ];
  function scanAdKeys(tag, u8) {
    const n = u8.length;
    for (let k = 0; k < DIAG_AD_KEYS.length; k++) {
      const key = DIAG_AD_KEYS[k], kb = utf8(key), m = kb.length;
      let cnt = 0;
      for (let i = 0; i + m <= n && cnt < 4; i++) {
        let ok = true;
        for (let j = 0; j < m; j++) if (u8[i + j] !== kb[j]) { ok = false; break; }
        if (!ok) { i += m - 1; continue; }
        cnt++;
        const s = Math.max(0, i - 16), e = Math.min(n, i + m + 64);
        let tx = "";
        for (let p = s; p < e; p++) tx += (u8[p] >= 32 && u8[p] <= 126) ? String.fromCharCode(u8[p]) : ".";
        console.log("KEYHIT " + tag + " key=" + key + " @" + i + " txt=" + tx);
        i += m - 1;
      }
    }
  }

  function main() {
    const url = $request.url || "", host = (url.split("/")[2] || "").split(":")[0];
    if (DEBUG) console.log("txvideo enter host=" + host + " phase=" + (typeof $response !== "undefined" && $response !== null ? "resp" : "req"));
    const isResp = typeof $response !== "undefined" && $response !== null;
    try {
      if (!isResp) {
        const b = host === "i.video.qq.com" ? toU8($request.body) : null;
        const r = b && b.length ? onTrpcRequest(b) : null;
        $done(r ? { body: r } : {});
        return;
      }
      const b = toU8($response.body);
      let r = null;
      if (host === "i.video.qq.com") {
        const rf = reqFunc(toU8($request.body));
        if (DEBUG) console.log("txvideo resp func=" + rf + " splash=" + (rf && SPLASH_FUNCS.indexOf(rf) >= 0));
        if (rf && EMPTY_AD_FUNCS.indexOf(rf) >= 0) {
          const emptyR = emptyTrpcResponse(b, toU8($request.body));
          console.log("ACTION emptyad:" + rf + " len=" + b.length + " CHANGED=" + (emptyR ? "1" : "0") + " out=" + (emptyR ? emptyR.length : 0));
          $done(emptyR ? { body: emptyR } : {});
          return;
        }
        if (rf && SPLASH_FUNCS.indexOf(rf) >= 0) {
          // 诊断：把真实开屏响应的 protobuf body 打出来，便于构造
          // "has_ad_splash=false + 空广告列表 + 未来版本号" 的精准配置。
          if (DEBUG && b && b.length) {
            let d = b, gz = false;
            if (d[0] === 0x1f && d[1] === 0x8b) { try { d = gunzip(d); gz = true; } catch (x) {} }
            const df = trpcFrame(d);
            if (df) {
              const hx = [];
              for (let i = df.he; i < Math.min(d.length, df.he + 512); i++) hx.push(("0" + d[i].toString(16)).slice(-2));
              console.log("txvideo splash raw gz=" + gz + " hdr=" + df.he + " bodyhex=" + hx.join(""));
            } else console.log("txvideo splash raw NOT_TRPC len=" + b.length);
          }
          const emptyR = emptyTrpcResponse(b, toU8($request.body));
          console.log("ACTION splash:" + rf + " len=" + b.length + " CHANGED=" + (emptyR ? "1" : "0") + " out=" + (emptyR ? emptyR.length : 0));
          if (DEBUG) console.log("txvideo splash EMPTY " + (emptyR ? emptyR.length : "null"));
          $done(emptyR ? { body: emptyR } : {});
          return;
        }
      }
      if (b && b.length) {
        let tag = "none";
        if (host === "i.video.qq.com") {
          tag = "trpc:" + (reqFunc(toU8($request.body)) || "?");
          r = onTrpcResponse(b);
        }
        else if (host === "iacc.qq.com" || host === "iacc.rec.qq.com") {
          tag = "jce:" + (b.length > 10 ? ((b[8] << 16) | (b[9] << 8) | b[10]) : "?");
          r = onJce(b);
          // 诊断（无副作用）：dump JCE 响应里的可读文本，定位开屏/广告命令
          let jt = ""; try { jt = new TextDecoder().decode(b); } catch (x) {}
          if (jt) {
            const clean = jt.replace(/[^\x20-\x7e\u4e00-\u9fa5]/g, " ").replace(/\s+/g, " ").trim();
            if (clean.length > 4) console.log("JCEVIEW " + tag + " len=" + b.length + " txt=" + clean.substring(0, 400));
          }
        }
        else if (host === "config.ab.qq.com" && url.split("?")[0].endsWith("/tab/GetTabRemoteConfig")) {
          tag = "abconfig"; r = onAbConfig(b);
        }
        else if (host === "rdelivery.qq.com" && /\/v[13]\/(?:sdkconfig\/get|config\/pull)/.test(url)) {
          tag = "rdelivery"; r = onRdelivery(b);
        }
        else if (host === "tab.video.qq.com" || host === "appcfg.v.qq.com" || host === "cache.wuji.qq.com") {
          // QUIC 回落（已内置进主插件）后，这些配置域名走 TCP 并解密，这里只记录内容、不改数据
          tag = "cfg:" + host;
          let cb = b, cz = false;
          if (cb.length > 2 && cb[0] === 0x1f && cb[1] === 0x8b) { try { cb = gunzip(cb); cz = true; } catch (x) {} }
          let ct = ""; try { ct = new TextDecoder().decode(cb); } catch (x) {}
          if (ct) {
            const cc = ct.replace(/[^\x20-\x7e\u4e00-\u9fa5]/g, " ").replace(/\s+/g, " ").trim();
            if (cc.length > 8) console.log("HOSTVIEW " + host + " gz=" + (cz ? 1 : 0) + " len=" + b.length + "->" + cb.length + " txt=" + cc.substring(0, 600));
          }
        }
        // 统一结果日志：CHANGED=1 表示脚本真的改写了响应，等于真正执行了去广告
        if (tag !== "none") console.log("ACTION " + tag + " len=" + b.length + " CHANGED=" + (r ? "1" : "0") + " out=" + (r ? r.length : 0));
        // 对大响应做关键词扫描（含已改动的，便于看改后还有哪些广告字段残留）
        if (b.length > 2048 && /MVLPage|getMVLPage|getNaviPage|SecondPage|trpc:/.test(tag)) {
          scanAdKeys(tag, b);
          // 对改后响应再扫一遍：AFTER 仍命中 = 广告没清干净，需要补规则
          if (r && r.length > 2048) scanAdKeys(tag + " AFTER", r);
        }
      }
      if (host === "rdelivery.qq.com" && !r && b && b.length) {
        // 诊断：打印 rdelivery 配置里的广告关键字段上下文
        let txt = "";
        try { txt = new TextDecoder().decode(b); } catch (x) {}
        if (txt) {
          const ks = ["splash", "Splash", "ad_enable", "show_ad", "tab_gray", "pause"];
          for (const k of ks) {
            const at = txt.indexOf(k);
            if (at >= 0) console.log("txvideo rdelivery key[" + k + "]=" + txt.substring(Math.max(0, at - 30), Math.min(txt.length, at + 90)));
          }
        }
      }
      $done(r ? { body: r } : {});
    } catch (e) {
      console.log("txvideo-ad-clean: " + e);
      $done({});
    }
  }
  main();
})();
