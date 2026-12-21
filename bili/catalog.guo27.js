/**
 * catalog.guo27.js — 港澳台目录（guo13 功能全保留）+ 两处响应优化
 *
 * 1.0.19（2026-12-13 10:53 日志定案）：双十二广告真正来源是**开屏**，不是脚本缓存
 *   10:45:24 冷启动 `app.bilibili.com/x/v2/splash/show`（+`brand/list`、`event/list2`）
 *   → 10:45:29.479 直接打开 `www.bilibili.com/blackboard/era/WhKHjXRkMNSrzxYZ.html`，
 *   该页 `<title>大会员双12活动</title>`、正文 39 处 `2026double12`。
 *   同一份日志里脚本是 `build-20261213-0220`（1.0.18 在跑）、追番页整页体复抓全文 0 处「双十二」，
 *   所以既不是脚本缓存也不是整页体缓存：是开屏素材 + 活动推荐位 `pgc/web/recommend/activity`
 *   （追番页打开即拉，日志里一直 DIRECT 放行）在带。两条都在请求阶段回空。
 *
 * guo27 新增（2026-12-11）：
 *   1. 整页体缓存：追番页榜单接口 `ogv/page/v2/bangumi` 的响应体（已经注入好 4 个港澳台 tab 的
 *      最终 JSON）分片存进 $persistentStore，10 分钟内再开追番页**一个网络请求都不发**，
 *      也不用重新 JSON.parse/注入，直接整包交出去（实测原来每次开页都要自取 1.0~1.3s）。
 *      池子重算成功时自动作废缓存；access_key 变了也作废；任何一步读失败都回落到自取。
 *   2. 已知答案清单：把四档池里的 season_id 去重后写成扁平清单 `catalog.guo27.hk`，
 *      给同插件里的漫游脚本当「港澳台独播」已知答案 —— 播放页命中即直接走港线，
 *      不再 CHN/HKG/TWN 三地并行探测（省掉 2s 超时窗口与 3 个请求）。
 *
 * 1.0.6 恢复会员活动预加载拦截（2026-12-12 12:15 日志定案）：
 *   1.0.4 曾把这条钩子删掉、以为「哔哩哔哩增强」会处理横幅 —— 错了，12:15 日志里那条 POST
 *   `x/vip/gsm/activity/preload`（请求体 559 B）在追番页打开的同一毫秒直连发出，
 *   **没有任何 rewrite / script 命中它**（去广告插件里并没有这条规则），于是横幅又回来了。
 *   横幅不在 `ogv/page/v2/bangumi` 的响应里：用同一 access_key 复抓，模块只有 BANNER / FUNCTION_TEXT /
 *   RANK / FOLLOW_C / RANK_CARD / COMMON_PLAYLIST / MIX_TIMELINE，全文 grep「双十二 / 特惠 / 年卡」都是 0。
 *   所以整页体缓存不会把横幅带回来，问题只在这条预加载：请求阶段直接回空
 *   `{"code":0,"message":"OK","ttl":1,"data":{}}`（该接口对空请求本来就返回这个结构）。
 *   App 会缓存横幅素材，装好后要把 B站 从后台划掉重开，否则还会显示上一次的。
 *
 * catalog.guo13.js — 在 guo12 基础上加的一刀：追番页「会员活动条」直接回空（1.0.6 恢复）
 *
 * catalog.guo12.js — 「请求阶段自取响应」：彻底不抢响应槽位（v12）
 *
 * guo11 为什么在 iPad 上一直不生效（2026-12-11 19:14 日志铁证）：
 *   `match http-response script:📺 BiliBili.Catalog.guo11` 命中了 3 次，但响应阶段**从来没出现**
 *   `Trigger http-response(body) script:`，取而代之的是 `match rewrite snapshot … id:110`
 *   —— 另一个插件（去广告类）有一条 **Response Body Rewrite** 命中了
 *   `api.bilibili.com/ogv/page/v2/bangumi`。
 *   Loon 官方文档（Script v2 →「Rewrite and Script」）写死：
 *     「A matching Response Body Rewrite disables the Response Script.」
 *   即：同一请求只要有响应体复写命中，响应脚本就被禁用，**和插件顺序无关**。
 *   同一份日志里 `bilibili.json` / `bilibili.protobuf` 这些没有复写命中的响应脚本全部正常触发，
 *   只有榜单页这条被复写抢走 → 港澳台 tab 整行消失。
 *
 * guo12 的做法：把「页面」「索引页」两条钩子从 http-response 换成 **http-request**。
 *   - Loon 文档：「Request and Response each select at most one entry and do not consume
 *     each other's match position.」请求脚本与响应脚本**互不占位**；
 *   - 请求脚本里用 $httpClient 自己把这一页取回来（DIRECT），注入完再整包
 *     `$done({response:{…}})` 交给 App；
 *   - 别人的 Response Body Rewrite 照常作用在我们交出去的响应上（它的去广告不受影响）；
 *   - 任何一步失败 → `$done({})` 原样放行，绝不影响正常浏览。
 *
 * 三条路径不变：cron 定时刷新（零槽位）、page 页面注入、idx 哨兵索引页。
 *
 * 排序键（实测 order 语义，sort=0 即降序）：2=播放量 / 0=更新时间 / 3=追番人数 / 4=评分。
 * 排序键是全站统计量，不是港澳台本地热度；港澳台侧只决定"可播集合"。
 */

(function () {
  var BUILD = 'catalog build-20261213-1055';
  var SENTINEL = '999999';
  // 存储键**沿用 guo12**：升级后不用重建池，进页面照样零请求
  var META_KEY = 'catalog.guo12.meta';
  var CHUNK_PREFIX = 'catalog.guo12.o';
  var CHUNK_SIZE = 20;
  var POOL_MAX = 240;
  var ORDERS = [2, 0, 3, 4];
  var SUFFIX = { 2: '·播放', 0: '·更新', 3: '·追番', 4: '·评分' };

  var COLD_BUDGET = 12000;   // 页面路径上"真的没池"才允许阻塞这么久（首次安装）
  var CRON_BUDGET = 30000;   // 定时刷新给足预算（cron 默认超时 200s，不着急）
  var PAGE_FETCH_TIMEOUT = 8000; // 自取榜单页的 $httpClient 超时
  var GRACE = 180000;        // 3 分钟宽限：cron 每 10 分钟才醒一次，差一点也算到期

  // guo27：给漫游脚本当「已知答案」的港澳台独播 season_id 清单（逗号分隔）
  var HK_KEY = 'catalog.guo27.hk';
  // guo27：榜单页整页体缓存（分片存最终响应体）
  var PG_META = 'catalog.guo27.pgmeta2';
  var PG_PREFIX = 'catalog.guo27.pg2';
  var PG_CHUNK = 40000;      // 单键 4 万字符，远小于池分片实测可用的量级
  var PG_TTL = 600000;       // 10 分钟
  var PG_MAX = 1200000;      // 超过 120 万字符就不缓存（安全阀）
  var OLD_KEYS = ['catalog.guo7.meta', 'catalog.guo8.meta', 'catalog.guo9.meta', 'catalog.guo10.meta', 'catalog.guo11.meta'];
  var finished = false;

  function L(m) {
    try { console.log('🌏 ' + BUILD + ' ' + m); } catch (e) {}
  }
  // 放行：请求脚本 → $done({}) 原样放行；cron → $done({})
  function pass(why) {
    if (finished) return;
    finished = true;
    if (why) L(why);
    try { $done({}); } catch (e) {}
  }
  // 整包交出响应（仅请求阶段用）
  function reply(obj) {
    if (finished) return;
    finished = true;
    var body;
    try { body = JSON.stringify(obj); } catch (e) { try { $done({}); } catch (e2) {} return; }
    try {
      $done({
        response: {
          status: 200,
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store'
          },
          body: body
        }
      });
    } catch (e) { try { $done({}); } catch (e2) {} }
  }
  // 直接交出一段写死的响应体（会员活动预加载用）
  function replyRaw(body, why) {
    if (finished) return;
    finished = true;
    if (why) L(why);
    try {
      $done({
        response: {
          status: 200,
          headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
          body: body
        }
      });
    } catch (e) { try { $done({}); } catch (e2) {} }
  }
  // guo27：序列化 → 写整页体缓存 → 整包交出（写失败也照常交出，只是下次还要自取）
  function replyAndCache(obj) {
    if (finished) return;
    var body;
    try { body = JSON.stringify(obj); } catch (e) { return pass('序列化失败 → 放行'); }
    var t0 = Date.now();
    var okc = pgWrite(body, url);
    L('页面体缓存' + (okc ? '已写入 ' : '写入失败 ') + body.length + ' 字符 ' + (Date.now() - t0) + 'ms');
    return replyRaw(body, null);
  }
  function cnt(o) {
    var n = 0;
    for (var k in o) { if (Object.prototype.hasOwnProperty.call(o, k)) n++; }
    return n;
  }
  function rd(k) {
    try { var v = $persistentStore.read(k); return (v === undefined || v === null) ? null : v; } catch (e) { return null; }
  }
  function wr(k, v) {
    try { $persistentStore.write(String(v), k); return true; } catch (e) { return false; }
  }
  function ageMin(ts) { return Math.round((Date.now() - ts) / 60000); }

  // ---------------- 参数 ----------------
  // Loon 3.5.1(983)+ 的插件对象参数：$argument 就是 {Nodes:…, Interval:…, Cards:…, TabTitle:…}
  // 旧写法可能给 JSON 字符串；再兜一层 k=v&k2=v2。解析不了就用默认值，绝不抛错。
  var args = {};
  try {
    if (typeof $argument !== 'undefined' && $argument) {
      if (typeof $argument === 'string') {
        var raw = $argument.trim();
        try { args = JSON.parse(raw); }
        catch (e1) {
          args = {};
          raw.split('&').forEach(function (kv) {
            var i = kv.indexOf('=');
            if (i <= 0) return;
            var v = kv.slice(i + 1);
            try { v = decodeURIComponent(v); } catch (e2) {}
            args[kv.slice(0, i).trim()] = v;
          });
        }
      } else if (typeof $argument === 'object') {
        args = $argument;
      }
    }
  } catch (e) { args = {}; }
  if (!args || typeof args !== 'object') args = {};

  var NODE = String(args.Nodes || '香港手动策略');
  var BASE_TITLE = String(args.TabTitle || '港澳台榜').replace(/[,]/g, '');
  var AREA = String(args.Area || '2');
  var CARDS = parseInt(args.Cards || '60', 10);
  if (!CARDS || CARDS < 8) CARDS = 60;
  if (CARDS > 200) CARDS = 200;
  // 刷新间隔：参数是中文标签（select 直接把值展示给人看），这里翻译成分钟
  var INTERVAL_MIN = (function () {
    var s = String(args.Interval === undefined || args.Interval === null ? '1小时' : args.Interval).trim();
    var table = {
      '10分钟': 10, '30分钟': 30, '1小时': 60, '2小时': 120,
      '3小时': 180, '6小时': 360, '12小时': 720, '24小时': 1440
    };
    if (table[s]) return table[s];
    var n = parseInt(s, 10);
    if (!n || n <= 0) return 60;
    if (s.indexOf('分') >= 0) return Math.max(10, n);
    if (s.indexOf('时') >= 0 || s.indexOf('h') >= 0) return Math.max(10, n * 60);
    return Math.max(10, n);   // 纯数字按分钟理解
  })();
  var INTERVAL = INTERVAL_MIN * 60000;

  function due(meta) {
    if (!meta || !meta.ts) return true;
    if (!cnt(meta.o)) return true;
    return (Date.now() - meta.ts) + GRACE >= INTERVAL;
  }

  // 定时任务（cron）里根本没有 $request 这个变量：必须用 typeof 判断，
  // 直接写 ($request && …) 会抛 ReferenceError，整段定时刷新当场退出。
  var REQ = (typeof $request !== 'undefined') ? $request : null;
  var url = (REQ && REQ.url) || '';

  // 4 个 tab 一个格式：前缀 + 后缀（结束的「榜」去掉，统一成「港澳台·播放」这种）
  function stem() {
    var s = BASE_TITLE.replace(/榜$/, '');
    return s || BASE_TITLE;
  }
  function tabTitle(o) { return stem() + (SUFFIX[o] || ''); }

  // ---------------- 池的落盘 / 读取（分片，避免单值被截断） ----------------
  function pack(it) {
    var fe = it.first_ep || {};
    return {
      i: it.season_id,
      t: it.title || '',
      s: it.subTitle || '',
      x: it.index_show || '',
      c: it.cover || fe.cover || '',
      e: fe.ep_id || 0,
      b: it.badge || '',
      k: it.score === undefined || it.score === null ? '' : String(it.score),
      f: it.is_finish || 0
    };
  }
  function unpack(o) {
    return {
      season_id: o.i, season_type: 1, title: o.t || '', subTitle: o.s || '',
      index_show: o.x || '', cover: o.c || '', score: o.k || '', badge: o.b || '',
      badge_info: null, is_finish: o.f || 0, season_status: 0, media_id: 0,
      link: '', order: '', order_type: '2', title_icon: '',
      first_ep: { ep_id: o.e || 0, cover: o.c || '' }
    };
  }
  function chunkKey(o, i) { return CHUNK_PREFIX + o + '.c' + i; }

  function savePools(pools) {
    var meta = { ts: Date.now(), o: {} };
    var ok = true;
    ORDERS.forEach(function (o) {
      var list = pools[o];
      if (!list || !list.length) return;
      var items = list.slice(0, POOL_MAX).map(pack);
      var chunks = Math.ceil(items.length / CHUNK_SIZE);
      for (var i = 0; i < chunks; i++) {
        ok = wr(chunkKey(o, i), JSON.stringify(items.slice(i * CHUNK_SIZE, (i + 1) * CHUNK_SIZE))) && ok;
      }
      ok = wr(chunkKey(o, chunks), '') && ok;
      meta.o[o] = items.length;
    });
    OLD_KEYS.forEach(function (k) { wr(k, ''); });
    for (var j = 0; j < 40; j++) { wr('catalog.guo7.c' + j, ''); wr('catalog.guo9.o2.c' + j, ''); }
    ok = wr(META_KEY, JSON.stringify(meta)) && ok;
    // guo27：池子变了 → 页面体缓存必须作废（里面的 tab 是按旧池注入的）
    wr(PG_META, '');
    syncHK(pools);
    return ok;
  }

  function readMeta() {
    var m = rd(META_KEY);
    if (!m) return null;
    var meta;
    try { meta = JSON.parse(String(m)); } catch (e) { return null; }
    if (!meta || !meta.ts || !meta.o) return null;
    return meta;
  }

  function readPool(o, meta) {
    if (!meta) meta = readMeta();
    if (!meta) return null;
    var n = meta.o && meta.o[o];
    if (!n) return null;
    var chunks = Math.ceil(n / CHUNK_SIZE);
    var items = [];
    for (var i = 0; i < chunks; i++) {
      var raw = rd(chunkKey(o, i));
      if (!raw) return null;
      var arr;
      try { arr = JSON.parse(String(raw)); } catch (e) { return null; }
      if (!Array.isArray(arr) || !arr.length) return null;
      items = items.concat(arr);
    }
    if (items.length < n) return null;
    return items.slice(0, n).map(unpack);
  }

  function readAllPools() {
    var meta = readMeta();
    var out = {};
    if (!meta) return out;
    ORDERS.forEach(function (o) {
      var p = readPool(o, meta);
      if (p && p.length) out[o] = p;
    });
    return out;
  }

  // ---------------- 卡片构造 ----------------
  function toIndexItem(it) {
    return {
      season_id: it.season_id, season_type: 1, title: it.title || '',
      subTitle: it.subTitle || '', index_show: it.index_show || '',
      cover: it.cover || '', score: it.score || '', badge: it.badge || '',
      badge_info: null, is_finish: it.is_finish || 0, season_status: 0, media_id: 0,
      link: '', order: '', order_type: '2', title_icon: '', first_ep: it.first_ep || { ep_id: 0, cover: '' }
    };
  }

  function toRankCard(it, i, tplSub) {
    var sid = it.season_id;
    var ep = (it.first_ep || {}).ep_id || 0;
    var out = {
      oid: sid, type: 'PGC', season_id: sid, season_type: 1,
      title: it.title || '', cover: it.cover || '',
      url: (ep ? ('https://www.bilibili.com/bangumi/play/ep' + ep)
               : ('https://www.bilibili.com/bangumi/play/ss' + sid))
           + '?from_spmid=pgc.bangumi-tab.hot-ranklist.' + i,
      sub_title: it.index_show || it.subTitle || '',
      new_ep: it.index_show ? { index_show: it.index_show } : {}
      // 注意：**不能**带 mask_img —— 它是「名次大字水印」图（第 1 名是个大「1」）
    };
    if (tplSub && tplSub.report) {
      out.report = JSON.parse(JSON.stringify(tplSub.report));
      out.report.index = String(i + 1);
      out.report.oid = String(sid);
      out.report.season_id = String(sid);
      out.report.rank_id = '0';
    }
    return out;
  }

  function addRankTabs(modules, pools) {
    var rank = null;
    for (var i = 0; i < modules.length; i++) {
      if (modules[i] && modules[i].type === 'RANK') { rank = modules[i]; break; }
    }
    if (!rank || !rank.module_data) return { n: 0, why: '无 RANK 模块', added: [] };
    var items = rank.module_data.items;
    if (!Array.isArray(items) || !items.length) return { n: 0, why: 'RANK 无 tab', added: [] };

    // 官方自带的「资讯榜」整条摘掉（用户要求），其余官方 tab 原样保留
    var dropped = 0;
    items = items.filter(function (it) {
      if (it && it.title === '资讯榜') { dropped++; return false; }
      return true;
    });
    rank.module_data.items = items;
    if (dropped) L('摘掉官方 tab：资讯榜');
    if (!items.length) return { n: 0, why: '摘掉资讯榜后无 tab', added: [] };

    var tplTab = items[0];
    var tplSub = ((tplTab.sub_items || [])[0]) || null;
    var out = [];

    ORDERS.forEach(function (o) {
      var list = pools && pools[o];
      if (!list || !list.length) return;
      var title = tabTitle(o);
      var exists = false;
      for (var j = 0; j < items.length; j++) {
        if (items[j] && items[j].title === title) { exists = true; break; }
      }
      if (exists) return;
      var tab = JSON.parse(JSON.stringify(tplTab));
      tab.title = title;
      tab.url = 'bilibili://pgc/bangumi/index?style_id=' + SENTINEL + '&order=' + o
        + '&from_spmid=pgc.bangumi-tab.hot-ranklist.' + items.length;
      tab.sub_items = list.slice(0, CARDS).map(function (it, k) { return toRankCard(it, k, tplSub); });
      if (tab.report) {
        tab.report.index = String(items.length + 1);
        tab.report.rank_id = '0';
        tab.report.oid = '';
        tab.report.season_id = '';
      }
      items.push(tab);
      out.push({ o: o, title: title, n: tab.sub_items.length });
    });

    return { n: out.length ? out[0].n : 0, why: out.length ? 'ok' : '一个都没加', added: out };
  }

  // ---------------- 请求阶段：自己把这一页取回来 ----------------
  // 为什么不直接改 $response.body：那个槽位被别人的 Response Body Rewrite 抢走了（见文件头）。
  // 这里用 $httpClient 取明文 JSON（去掉 accept-encoding / 条件头，避免 gzip 与 304），
  // 注入完再整包交出去；别人的响应体复写照常作用在我们交出去的响应上。
  function fetchPage(u, cb) {
    var hs = {};
    try {
      var rh = (REQ && REQ.headers) || {};
      for (var k in rh) {
        if (!Object.prototype.hasOwnProperty.call(rh, k)) continue;
        var lk = String(k).toLowerCase();
        if (lk === 'accept-encoding' || lk === 'if-none-match' || lk === 'if-modified-since'
          || lk === 'range' || lk === 'host' || lk === 'content-length' || lk === 'connection') continue;
        hs[k] = rh[k];
      }
    } catch (e) { hs = {}; }
    var ts = Date.now();
    $httpClient.get({ url: u, headers: hs, node: 'DIRECT', timeout: PAGE_FETCH_TIMEOUT },
      function (err, resp, text) {
        if (err) { L('自取榜单页失败 ' + err + ' ' + (Date.now() - ts) + 'ms'); return cb(null); }
        if (!text) { L('自取榜单页空响应 status=' + (resp && resp.status)); return cb(null); }
        var obj;
        try { obj = JSON.parse(text); } catch (e) { L('自取榜单页非 JSON len=' + String(text).length); return cb(null); }
        if (!obj || obj.code !== 0) { L('自取榜单页 code=' + (obj && obj.code)); return cb(null); }
        L('自取榜单页 ok len=' + String(text).length + ' ' + (Date.now() - ts) + 'ms');
        cb(obj);
      });
  }

  // ---------------- guo27：已知答案清单 ----------------
  // 四档池的 season_id 去重后写成一个扁平清单，给漫游脚本判区当「已知答案」。
  // 池 = 港澳台全量 − 大陆全量（差集），也就是「港澳台独播」，在港线一定能播。
  function syncHK(pools) {
    try {
      var seen = {}, out = [];
      ORDERS.forEach(function (o) {
        (pools[o] || []).forEach(function (it) {
          var k = it && it.season_id ? String(it.season_id) : '';
          if (k && k !== '0' && !seen[k]) { seen[k] = 1; out.push(k); }
        });
      });
      if (!out.length) return false;
      return wr(HK_KEY, out.join(','));
    } catch (e) { return false; }
  }
  // 升级后第一次醒（池还在、清单还没写）→ 用本地池直接补出来，不发任何网络请求
  function ensureHK() {
    try {
      if (rd(HK_KEY)) return;
      var pools = readAllPools();
      if (cnt(pools)) syncHK(pools);
    } catch (e) {}
  }

  // ---------------- guo27：榜单页整页体缓存 ----------------
  function akOf(u) {
    var m = /[?&]access_key=([^&]{6,})/.exec(String(u || ''));
    return m ? m[1].slice(0, 12) : '';
  }
  function pgRead(u) {
    try {
      var m = rd(PG_META);
      if (!m) return null;
      var meta;
      try { meta = JSON.parse(String(m)); } catch (e) { return null; }
      if (!meta || !meta.ts || !meta.n || !meta.len) return null;
      if (Date.now() - meta.ts > PG_TTL) return null;
      if (meta.len > PG_MAX) return null;
      if (String(meta.ak || '') !== akOf(u)) return null;   // 换账号了 → 不用旧缓存
      var parts = [];
      for (var i = 0; i < meta.n; i++) {
        var c = rd(PG_PREFIX + i);
        if (c === null || c === undefined) return null;
        parts.push(String(c));
      }
      var body = parts.join('');
      if (body.length !== meta.len) return null;             // 分片不全 → 当没有
      return { body: body, ts: meta.ts };
    } catch (e) { return null; }
  }
  function pgWrite(body, u) {
    try {
      if (!body || body.length > PG_MAX) return false;
      var n = Math.ceil(body.length / PG_CHUNK);
      for (var i = 0; i < n; i++) {
        if (!wr(PG_PREFIX + i, body.substr(i * PG_CHUNK, PG_CHUNK))) return false;
      }
      // 上一轮分片更多的话，把多出来的清掉
      for (var j = n; j < n + 12; j++) {
        if (rd(PG_PREFIX + j) === null) break;
        wr(PG_PREFIX + j, '');
      }
      return wr(PG_META, JSON.stringify({ ts: Date.now(), n: n, len: body.length, ak: akOf(u) }));
    } catch (e) { return false; }
  }

  // ---------------- 索引页：哨兵劫持（按 order 分页作答，纯本地合成） ----------------
  function serveIndex(u) {
    var q = u.split('?')[1] || '';
    var p = {};
    q.split('&').forEach(function (kv) {
      var i = kv.indexOf('=');
      if (i <= 0) return;
      var k = kv.slice(0, i), v = kv.slice(i + 1);
      try { v = decodeURIComponent(v); } catch (e) {}
      p[k] = v;
    });
    var hit = String(p.style_id || '') === SENTINEL;
    L('IDX 请求 page=' + (p.page || 1) + ' size=' + (p.pagesize || '-') + ' order=' + p.order + ' 哨兵=' + (hit ? 'Y' : 'N'));
    if (!hit) return pass('IDX 非本插件请求 → 放行');

    var o = parseInt(p.order, 10);
    if (ORDERS.indexOf(o) < 0) o = 2;
    var pool = readPool(o, null);
    if (!pool) return pass('IDX 排序' + o + ' 池还没建 → 放行');

    var page = parseInt(p.page || '1', 10) || 1;
    var size = parseInt(p.pagesize || '20', 10) || 20;
    if (size > 50) size = 50;
    var start = (page - 1) * size;
    var list = pool.slice(start, start + size).map(toIndexItem);
    L('IDX 排序' + o + ' 出第' + page + '页 ' + list.length + ' 条 / 共' + pool.length);
    return reply({
      code: 0, message: '0',
      data: { has_next: (start + size < pool.length) ? 1 : 0, list: list, num: page, size: size, total: pool.length }
    });
  }

  // ---------------- 重算核心（页面 / 定时 共用） ----------------
  function build(budget, cb) {
    var t0 = Date.now();
    var stop = false, guard = null;

    function finish(pools) {
      if (stop) return;
      stop = true;
      if (guard) { try { clearTimeout(guard); } catch (e) {} }
      cb(pools || null);
    }
    function arm(ms) {
      if (guard) { try { clearTimeout(guard); } catch (e) {} }
      guard = setTimeout(function () {
        L('预算用完 ' + (Date.now() - t0) + 'ms（档齐' + hkDone + '/' + ORDERS.length + '）→ 放弃这次重算');
        finish(null);
      }, ms);
    }

    var ua = '';
    try {
      var hs = (REQ && REQ.headers) || {};
      ua = hs['User-Agent'] || hs['user-agent'] || '';
    } catch (e) { ua = ''; }

    function idxUrl(p, ps, o) {
      return 'https://api.bilibili.com/pgc/season/index/result?st=1&order=' + o + '&season_version=-1'
        + '&spoken_language_type=-1&area=' + AREA + '&is_finish=-1&copyright=-1&season_status=-1'
        + '&season_month=-1&year=-1&style_id=-1&sort=0&page=' + p
        + '&season_type=1&pagesize=' + ps + '&type=1';
    }

    var CAND = [];
    (function () {
      [NODE, '香港手动策略', '台湾手动策略', '全球手动策略'].forEach(function (x) {
        x = String(x === undefined || x === null ? '' : x).trim();
        if (!x || x.toUpperCase() === 'DIRECT') return;
        if (CAND.indexOf(x) < 0) CAND.push(x);
      });
    })();
    var candIdx = 0;

    function newState() { return { ids: {}, list: [], total: -1, ok: 0, fail: 0, pages: 0 }; }
    var hkS = {}, cnS = newState();
    var hkDone = 0, cnReady = false;
    var PS = 1000;

    function crawl(tag, node, timeout, maxPages, st, o, cb2) {
      var p = 1;
      function step() {
        if (stop) return;
        if (p > maxPages) { st.pages = p - 1; return cb2(); }
        var opt = { url: idxUrl(p, PS, o), headers: ua ? { 'User-Agent': ua } : {}, timeout: timeout };
        if (node) opt.node = node;
        var ts = Date.now();
        $httpClient.get(opt, function (err, resp, text) {
          if (stop) return;
          st.pages = p;
          if (err) { st.fail++; L(tag + 'p' + p + ' 失败 ' + err + ' ' + (Date.now() - ts) + 'ms'); return cb2(); }
          if (!text) { st.fail++; L(tag + 'p' + p + ' 空响应 status=' + (resp && resp.status)); return cb2(); }
          var obj;
          try { obj = JSON.parse(text); } catch (e) { st.fail++; L(tag + 'p' + p + ' 非JSON len=' + String(text).length); return cb2(); }
          if (!obj || obj.code !== 0) { st.fail++; L(tag + 'p' + p + ' code=' + (obj && obj.code)); return cb2(); }
          var d = obj.data || {};
          if (typeof d.total === 'number' && d.total > st.total) st.total = d.total;
          var list = d.list || [];
          var fresh = 0;
          list.forEach(function (it) {
            if (!it || !it.season_id) return;
            var k = String(it.season_id);
            if (st.ids[k]) return;
            st.ids[k] = 1;
            st.list.push(it);
            fresh++;
          });
          st.ok++;
          L(tag + 'p' + p + ' ok +' + fresh + ' 累计' + cnt(st.ids) + '/' + st.total + ' ' + (Date.now() - ts) + 'ms');
          if (!list.length) { st.pages = p; return cb2(); }
          if (st.total > 0 && cnt(st.ids) >= st.total) { st.pages = p; return cb2(); }
          if (fresh === 0) { L(tag + 'p' + p + ' 没有新条目 → 视为到底'); st.pages = p; return cb2(); }
          p++;
          step();
        });
      }
      step();
    }

    function startHK() {
      hkS = {}; hkDone = 0;
      ORDERS.forEach(function (o) {
        hkS[o] = newState();
        crawl('港' + o, CAND[candIdx], 6000, 2, hkS[o], o, function () {
          hkDone++;
          judge();
        });
      });
    }

    function judge() {
      if (stop || !cnReady || hkDone < ORDERS.length) return;

      var cnn = cnt(cnS.ids);
      L('陆 ' + cnn + '/' + cnS.total + ' 策略=' + CAND[candIdx] + ' 用时' + (Date.now() - t0) + 'ms');

      // 陆侧必须取全，否则差集必然混入「大陆有但没拉到」的假独播
      if (cnS.ok === 0 || cnS.total <= 0 || cnn < cnS.total * 0.99) {
        L('大陆全量不全（' + cnn + '/' + cnS.total + '）→ 差集不可信，这次不算');
        return finish(null);
      }

      var pools = {}, okOrders = [];
      ORDERS.forEach(function (o) {
        var st = hkS[o] || newState();
        var hn = cnt(st.ids);
        var good = st.ok > 0 && st.total > 0 && hn >= st.total * 0.9;
        var pool = [];
        if (good) {
          st.list.forEach(function (it) {
            if (cnS.ids[String(it.season_id)]) return;
            if (!it.title) return;
            if (!it.cover && !(it.first_ep && it.first_ep.cover)) return;
            pool.push(it);
          });
        }
        L('排序' + o + '(' + tabTitle(o) + ') 港 ' + hn + '/' + st.total
          + ' 差集=' + pool.length + (good ? '' : ' ← 这一档没取全，跳过'));
        if (good && pool.length >= 4) { pools[o] = pool; okOrders.push(o); }
      });

      // 一档都没成 → 换候选；预算不够就算了
      var elapsed = Date.now() - t0;
      var canRetry = candIdx + 1 < CAND.length && elapsed < 8000 && (budget - elapsed) > 2500;

      if (!okOrders.length) {
        if (canRetry) {
          L('4 档全部取不到库存 → 自动换候选「' + CAND[candIdx + 1] + '」重取');
          candIdx++;
          arm(Math.max(2500, budget - (Date.now() - t0)));
          startHK();
          return;
        }
        L('4 档全部取不到库存（已试：' + CAND.slice(0, candIdx + 1).join('、') + '）→ 不算');
        return finish(null);
      }

      if (okOrders.length < ORDERS.length && canRetry) {
        L('有 ' + (ORDERS.length - okOrders.length) + ' 档没取全 → 换候选「' + CAND[candIdx + 1] + '」补一次');
        candIdx++;
        arm(Math.max(2500, budget - (Date.now() - t0)));
        startHK();
        return;
      }

      var saved = savePools(pools);
      L('落盘 ok=' + saved + ' → ' + okOrders.map(function (o) {
        return tabTitle(o) + '×' + Math.min(pools[o].length, POOL_MAX) + '条';
      }).join(' '));
      finish(pools);
    }

    arm(budget);
    L('重算开始 预算=' + budget + 'ms 策略=' + CAND[0] + ' 候选=' + CAND.join('/')
      + ' area=' + AREA + ' 档=' + ORDERS.join('/'));
    startHK();
    crawl('陆', 'DIRECT', 4500, 6, cnS, 2, function () { cnReady = true; judge(); });
  }

  // ---------------- 入口分流 ----------------
  var mode = 'other';
  if (!url) mode = 'cron';                                   // 定时任务里没有 $request
  else if (url.indexOf('/pgc/season/index/result') >= 0) mode = 'idx';
  else if (url.indexOf('/ogv/page/v2/bangumi') >= 0) mode = 'page';
  else if (url.indexOf('/x/vip/gsm/activity/preload') >= 0) mode = 'vip';
  else if (url.indexOf('/x/v2/splash/') >= 0) mode = 'splash';
  else if (url.indexOf('/pgc/web/recommend/activity') >= 0) mode = 'act';

  if (mode === 'other') return pass();
  // 会员活动预加载：直接回空（该接口对空请求本来就返回这个结构，App 能正常处理）
  if (mode === 'vip') return replyRaw('{"code":0,"message":"OK","ttl":1,"data":{}}', '会员活动预加载 → 回空');
  // 开屏广告（双十二 大会员活动等）：冷启动第一条请求，回空即无开屏
  if (mode === 'splash') {
    if (url.indexOf('/splash/event/list2') >= 0)
      return replyRaw('{"code":0,"message":"OK","ttl":1,"data":{"event_list":[],"account":{}}}', '开屏活动列表 → 回空');
    if (url.indexOf('/splash/show') >= 0)
      return replyRaw('{"code":0,"message":"OK","ttl":1,"data":{}}', '开屏展示 → 回空');
    return replyRaw('{"code":0,"message":"0","ttl":1,"data":{"list":[],"show":[]}}', '开屏素材 → 回空');
  }
  // 追番页活动推荐位（活动 banner 数据源）：回空列表，页面不再出活动条
  if (mode === 'act') return replyRaw('{"code":0,"message":"0","ttl":1,"data":{"list":[],"total":0}}', '活动推荐 → 回空');
  if (mode === 'idx') return serveIndex(url);

  // 定时刷新：cron 每 10 分钟醒一次，只看「够不够到期」，不够就立刻退出（零网络）
  if (mode === 'cron') {
    var cm = readMeta();
    if (!due(cm)) {
      var left = Math.max(0, Math.round((INTERVAL - (Date.now() - cm.ts)) / 60000));
      L('定时 跳过：还差约' + left + '分（间隔' + INTERVAL_MIN + '分，龄' + ageMin(cm.ts) + '分）');
      ensureHK();
      return pass();
    }
    L('定时 开始：间隔' + INTERVAL_MIN + '分，'
      + (cm ? '缓存龄' + ageMin(cm.ts) + '分' : '还没有缓存') + ' 预算' + CRON_BUDGET + 'ms');
    build(CRON_BUDGET, function (pools) {
      if (!pools) { L('定时 失败 → 保留旧池，下个周期再试'); return pass(); }
      L('定时 完成 → ' + cnt(pools) + ' 档已落盘，下次进追番页零请求');
      pass();
    });
    return;
  }

  // 页面模式（请求阶段）
  if (/[?&]cursor=/.test(url)) return pass('分页请求（带 cursor）→ 放行');

  // guo27：整页体缓存命中 → 连 JSON.parse 都省掉，直接把上次注入好的响应体整包交出去
  var pgHit = pgRead(url);
  if (pgHit) {
    L('页面体缓存命中 龄' + ageMin(pgHit.ts) + '分 len=' + pgHit.body.length + ' → 零请求');
    return replyRaw(pgHit.body, null);
  }
  ensureHK();

  var meta = readMeta();
  var pools = readAllPools();
  var got = cnt(pools);

  function inject(poolsNow) {
    if (!cnt(poolsNow)) return pass('没有任何池 → 放行');
    fetchPage(url, function (page) {
      if (!page) return pass('自取失败 → 放行');
      var modules = page && page.data && page.data.modules;
      if (!Array.isArray(modules) || !modules.length) return pass('无 modules，放行');
      var r = addRankTabs(modules, poolsNow);
      if (!r.added.length) return pass('未加 tab（' + r.why + '）→ 放行');
      L('出 tab：' + r.added.map(function (x) { return x.title + '×' + x.n; }).join(' '));
      return replyAndCache(page);
    });
  }

  // 1) 有任何一档池 → 立即铺，**一个网络请求都不发**（不管新不新，绝不让你等）
  if (got > 0) {
    L('缓存龄' + ageMin(meta.ts) + '分（间隔' + INTERVAL_MIN + '分）→ 直接出 ' + got + ' 档，零请求');
    return inject(pools);
  }

  // 2) 一条池都没有 → 阻塞重算一次（首次安装；之后就靠定时任务了）
  L('没有任何池 → 阻塞重算一次（首次安装；之后每' + INTERVAL_MIN + '分钟由定时任务自动刷）');
  build(COLD_BUDGET, function (pools2) {
    if (!pools2) return pass('重算失败且无旧池 → 放行');
    inject(pools2);
  });
})();
