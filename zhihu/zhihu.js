/********************************
 * 知乎去广告脚本（自有合并版）
 * 出处：fmz200/wool_scripts Scripts/zhihu/zhihu.js（奶思，2026-01-19 版）
 *       zirawell/R-Store Res/Scripts/AntiAd/zhihu.js 交叉核对
 * 本地改动：全程 try/catch，异常/未知数据形状原样透传，绝不抛错阻断页面；
 *           只保留 lpx 已接线的分支；root/tab、answers/articles v2、
 *           topstory/recommend、next-render、m-cloud 配置交可莉 jq/回空，
 *           不双重改写，故相应上游分支不带入。
 ********************************/
(function () {
  var body = $response && $response.body;
  if (!body) { $done({}); return; }
  try {
    var url = ($request && $request.url) || "";
    var obj = JSON.parse(body);
    if (!obj || typeof obj !== "object") { $done({}); return; }

    if (url.indexOf("/commercial_api/app_float_layer") !== -1) {
      // 首页悬浮图标
      if (obj.feed_egg !== undefined) delete obj.feed_egg;
    } else if (url.indexOf("/feed/render/tab/config") !== -1) {
      // 首页二级标签：只留推荐/分区（直播、AI 等推广标签移除）
      if (Array.isArray(obj.selected_sections)) {
        obj.selected_sections = obj.selected_sections.filter(function (i) {
          return i && (i.tab_type === "recommend" || i.tab_type === "section");
        });
      }
    } else if (url.indexOf("/moments_v3") !== -1) {
      // 关注页为您推荐
      if (Array.isArray(obj.data)) {
        obj.data = obj.data.filter(function (i) {
          return !(i && typeof i.title === "string" && i.title.indexOf("为您推荐") !== -1);
        });
      }
    } else if (url.indexOf("/topstory/hot-lists/everyone-seeing") !== -1) {
      // 热榜大家都在看：合作推广
      if (obj.data && Array.isArray(obj.data.data)) {
        obj.data.data = obj.data.data.filter(function (i) {
          var text = i && i.target && i.target.metrics_area && i.target.metrics_area.text;
          return !(typeof text === "string" && text.indexOf("合作推广") !== -1);
        });
      }
    } else if (url.indexOf("/topstory/hot-lists/total") !== -1) {
      // 热榜排行榜：品牌甄选（带 ad 字段）
      if (Array.isArray(obj.data)) {
        obj.data = obj.data.filter(function (i) {
          return !(i && Object.prototype.hasOwnProperty.call(i, "ad"));
        });
      }
    } else if (url.indexOf("/bazaar/vip_tab/header") !== -1) {
      // 会员页推广横幅/弹窗/提示（zirawell 分支，fmz200 接线同接口）
      ["activity_banner", "activity_window", "vip_tip"].forEach(function (k) {
        if (obj[k] !== undefined) delete obj[k];
      });
    } else if (url.indexOf("/next-bff") !== -1) {
      // 回答页下一个回答推广
      if (Array.isArray(obj.data)) {
        obj.data = obj.data.filter(function (i) {
          var od = i && i.origin_data;
          if (!od) return true;
          if (typeof od.type === "string" && od.type.indexOf("ad") !== -1) return false;
          if (typeof od.resource_type === "string" && od.resource_type.indexOf("ad") !== -1) return false;
          var t = od.next_guide && od.next_guide.title;
          if (typeof t === "string" && t.indexOf("推荐") !== -1) return false;
          return true;
        });
      }
    } else if (url.indexOf("/next-data") !== -1) {
      if (obj.data && Array.isArray(obj.data.data)) {
        obj.data.data = obj.data.data.filter(function (i) {
          if (!i) return true;
          if (typeof i.type === "string" && i.type.indexOf("ad") !== -1) return false;
          var at = i.data && i.data.answer_type;
          if (typeof at === "string" && at.indexOf("PAID") !== -1) return false;
          return true;
        });
      }
    } else if (/\/questions\/\d+\/answers/.test(url)) {
      // 问题回答列表：删广告信息与付费回答（feeds 接口交可莉删 ad_info）
      if (obj.ad_info !== undefined) delete obj.ad_info;
      if (obj.query_info !== undefined) delete obj.query_info;
      if (Array.isArray(obj.data)) {
        obj.data = obj.data.filter(function (i) {
          var at = i && i.target && i.target.answer_type;
          return !(typeof at === "string" && at.indexOf("paid") !== -1);
        });
      }
    } else if (/\/api\/v4\/answers\/\d+\/recommendations?/.test(url)) {
      // 网页版回答推荐
      if (obj.data !== undefined) delete obj.data;
      if (obj.paging !== undefined) delete obj.paging;
    } else if (/\/api\/v4\/articles\/\d+\/recommendations?/.test(url)) {
      // 网页版文章推荐
      ["ad_info", "paging", "recommend_info"].forEach(function (k) {
        if (obj[k] !== undefined) delete obj[k];
      });
    } else if (url.indexOf("appcloud2.zhihu.com/v3/config") !== -1) {
      // 服务器推送配置（fmz200 分支原样，逐项守卫）
      if (obj.config && typeof obj.config === "object") {
        var cfg = obj.config;
        if (cfg.hp_channel_tab !== undefined) delete cfg.hp_channel_tab;
        if (cfg.homepage_feed_tab && Array.isArray(cfg.homepage_feed_tab.tab_infos)) {
          cfg.homepage_feed_tab.tab_infos = cfg.homepage_feed_tab.tab_infos.filter(function (i) {
            if (i && i.tab_type === "activity_tab") {
              i.start_time = "3818332800";
              i.end_time = "3818419199";
              return true;
            }
            return false;
          });
        }
        if (cfg.zombie_conf && typeof cfg.zombie_conf === "object") {
          cfg.zombie_conf.zombieEnable = false;
        }
        if (cfg.gray_mode && typeof cfg.gray_mode === "object") {
          cfg.gray_mode.start_time = "3818332800";
          cfg.gray_mode.end_time = "3818419199";
        }
        if (cfg.zhcnh_thread_sync && typeof cfg.zhcnh_thread_sync === "object") {
          cfg.zhcnh_thread_sync.LocalDNSSetHostWhiteList = [];
          cfg.zhcnh_thread_sync.isOpenLocalDNS = "0";
          cfg.zhcnh_thread_sync.ZHBackUpIP_Switch_Open = "0";
          cfg.zhcnh_thread_sync.dns_ip_detector_operation_lock = "1";
          cfg.zhcnh_thread_sync.ZHHTTPSessionManager_setupZHHTTPHeaderField = "1";
        }
        cfg.zvideo_max_number = 1;
        cfg.is_show_followguide_alert = false;
      }
    } else {
      $done({}); return;
    }
    $done({ body: JSON.stringify(obj) });
  } catch (e) {
    $done({});
  }
})();
