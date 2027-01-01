/********************************
 * 闲鱼去广告脚本（自有合并版）
 * 出处：zirawell/R-Store Res/Scripts/AntiAd/goofish.js
 *       （其源头为 fmz200/wool_scripts Scripts/xianyu/xianyu_ads.js）
 * 本地改动：全程 try/catch，异常/未知数据形状原样透传，绝不抛错阻断页面；
 *           template 缺失时守卫（上游直接读 section.template.name 会抛错）；
 *           只保留 lpx 已接线的 nextfresh / local.home 两分支，
 *           whale.modulet 交可莉 jq（只留 miniapp 更窄），不带入整段删除。
 * 与可莉 jq 同接口叠加：均为幂等过滤，先后顺序不影响结果。
 ********************************/
(function () {
  var body = $response && $response.body;
  if (!body) { $done({}); return; }
  try {
    var url = ($request && $request.url) || "";
    var obj = JSON.parse(body);
    if (!obj || typeof obj !== "object" || !obj.data || typeof obj.data !== "object") {
      $done({}); return;
    }

    if (url.indexOf("/mtop.taobao.idlehome.home.nextfresh") !== -1) {
      // 首页标签/banner 与信息流广告
      if (obj.data.widgetReturnDO !== undefined) delete obj.data.widgetReturnDO;
      if (obj.data.bannerReturnDO !== undefined) delete obj.data.bannerReturnDO;
      if (Array.isArray(obj.data.sections)) {
        var excludeNames = ["fish_home_yunying_card_d3", "idlefish_seafood_market", "fish_home_chat_room"];
        obj.data.sections = obj.data.sections.filter(function (section) {
          if (!section || typeof section !== "object") return true;
          var biz = section.data && section.data.bizType;
          if (biz === "AD" || biz === "homepage") return false;
          var name = section.template && section.template.name;
          if (typeof name === "string" && excludeNames.indexOf(name) !== -1) return false;
          return true;
        });
      }
    } else if (url.indexOf("/mtop.taobao.idle.local.home") !== -1) {
      // 本地信息流广告
      if (Array.isArray(obj.data.sections)) {
        obj.data.sections = obj.data.sections.filter(function (section) {
          var biz = section && section.data && section.data.bizType;
          return biz !== "AD";
        });
      }
    } else {
      $done({}); return;
    }
    $done({ body: JSON.stringify(obj) });
  } catch (e) {
    $done({});
  }
})();
