/********************************
 * 滴滴去广告脚本（自有合并版）
 * 出处：fmz200/wool_scripts Scripts/didi/didiAds.js（奶思）
 *       zirawell/R-Store Res/Scripts/AntiAd/didi.js
 * 本地改动：全程 try/catch，异常/未知数据形状原样透传，绝不抛错阻断页面；
 *           只保留 lpx 已接线的四个分支（pGetSceneList / yuantu /
 *           usercenter-me / ut owner-index），未接线的 core、common-v5、
 *           pInTripLayout 分支不带入（core 交可莉 jq，避免双重改写）。
 ********************************/
(function () {
  var body = $response && $response.body;
  if (!body) { $done({}); return; }
  try {
    var url = ($request && $request.url) || "";
    var obj = JSON.parse(body);
    if (!obj || typeof obj !== "object") { $done({}); return; }

    if (url.indexOf("/other/pGetSceneList") !== -1) {
      // 优惠商城入口
      if (obj.data && Array.isArray(obj.data.scene_list)) {
        obj.data.scene_list = obj.data.scene_list.filter(function (item) {
          return !item || item.text !== "优惠商城";
        });
      }
      if (obj.data && Array.isArray(obj.data.show_data)) {
        obj.data.show_data.forEach(function (block) {
          if (block && Array.isArray(block.scene_ids)) {
            block.scene_ids = block.scene_ids.filter(function (id) {
              return id !== "scene_coupon_mall";
            });
          }
        });
      }
    } else if (url.indexOf("/ota/na/yuantu/infoList") !== -1) {
      // 首页顶部横幅
      var card = obj.data && obj.data.disorder_cards && obj.data.disorder_cards.top_banner_card;
      if (card && Array.isArray(card.data) && card.data[0] && card.data[0].T === "yuentu_top_banner") {
        card.data.splice(0, 1);
      }
    } else if (url.indexOf("/usercenter/me") !== -1) {
      // 我的页面营销卡片（与可莉 usercenter/layout 接口不同）
      var excludedTitles = ["天天领福利", "金融服务", "更多服务", "企业服务", "安全中心"];
      if (obj.data && Array.isArray(obj.data.cards)) {
        obj.data.cards = obj.data.cards.filter(function (card) {
          return !card || excludedTitles.indexOf(card.title) === -1;
        });
        obj.data.cards.forEach(function (card) {
          if (card && card.tag === "wallet") {
            if (Array.isArray(card.items)) {
              card.items = card.items.filter(function (item) {
                return item && item.title === "优惠券";
              });
            }
            if (card.card_type === 4 && Array.isArray(card.bottom_items)) {
              card.bottom_items = card.bottom_items.filter(function (item) {
                return item && (item.title === "省钱套餐" || item.title === "天天神券");
              });
            }
          }
        });
      }
    } else if (url.indexOf("/ut/kappa/api/owner/index") !== -1) {
      // 车主首页横幅（zirawell 原为 response-body 改名，此处直接删字段）
      if (obj.banner_items !== undefined) delete obj.banner_items;
      if (obj.data && typeof obj.data === "object" && obj.data.banner_items !== undefined) {
        delete obj.data.banner_items;
      }
    } else {
      $done({}); return;
    }
    $done({ body: JSON.stringify(obj) });
  } catch (e) {
    $done({});
  }
})();
