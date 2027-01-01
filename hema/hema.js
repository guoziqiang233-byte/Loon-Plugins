/********************************
 * 盒马去广告脚本（自有合并版）
 * 出处：zirawell/R-Store Res/Scripts/AntiAd/freshippo.js
 *       （fmz200/wool_scripts Hema 亦引用同一脚本）
 * 本地改动：全程 try/catch，异常/未知数据形状原样透传，绝不抛错阻断页面；
 *           只保留 lpx 已接线的 tabfeedstream / trade-bag 两分支；
 *           queryindexpage/querymypage 交可莉 jq，避免两套场景白名单
 *           取交集误删我的页功能入口，故上游该两分支不带入。
 ********************************/
(function () {
  var body = $response && $response.body;
  if (!body) { $done({}); return; }
  try {
    var url = ($request && $request.url) || "";
    var obj = JSON.parse(body);
    if (!obj || typeof obj !== "object") { $done({}); return; }

    if (url.indexOf("querytabfeedstream") !== -1) {
      // 推荐信息流：盒马商家页推荐整段清空；首页顶屏场景移除
      if (obj.data && typeof obj.data === "object") {
        if (typeof obj.data.pageName === "string" && obj.data.pageName.indexOf("盒马商家") !== -1) {
          obj.data = {};
        } else if (Array.isArray(obj.data.scenes)) {
          obj.data.scenes = obj.data.scenes.filter(function (item) {
            return !item || item.sceneType !== "100004";
          });
        }
      }
    } else if (url.indexOf("mtop.trade.query.bag") !== -1) {
      // 购物车活动横幅/弹窗：只删广告键，购物车数据保留
      var AD_KEYS = [
        "hemaActivityBanner_HemaActivityBanner",
        "cartShopCouponPopWindow_hm_fresh",
        "extendGeneralOpenPopWindow_hm_fresh",
        "generalOpenPopWindow_hm_fresh"
      ];
      if (obj.data && obj.data.data && typeof obj.data.data === "object") {
        AD_KEYS.forEach(function (k) { delete obj.data.data[k]; });
      }
      if (obj.data && obj.data.hierarchy && obj.data.hierarchy.structure &&
          typeof obj.data.hierarchy.structure === "object") {
        var structure = obj.data.hierarchy.structure;
        AD_KEYS.forEach(function (k) { delete structure[k]; });
        Object.keys(structure).forEach(function (k) {
          if (Array.isArray(structure[k])) {
            structure[k] = structure[k].filter(function (item) {
              return AD_KEYS.indexOf(item) === -1;
            });
          }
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
