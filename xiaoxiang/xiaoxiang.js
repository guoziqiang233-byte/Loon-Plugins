/********************************
 * 小象超市去广告脚本（自托管版）
 * 出处：可莉 hub.kelee.one/js/iMaiCai/iMaiCai_remove_ads.js
 * 本地改动：全程 try/catch，异常/未知数据形状原样透传，绝不抛错阻断页面；
 *           逻辑与上游一致（删 horn 下发广告 feature_src_list.ad）。
 ********************************/
(function () {
  var body = $response && $response.body;
  if (!body) { $done({}); return; }
  try {
    var data = JSON.parse(body);
    if (!data || typeof data !== "object") { $done({}); return; }
    var list = data.aidata_dd_resource_config &&
               data.aidata_dd_resource_config.data &&
               data.aidata_dd_resource_config.data.customer &&
               data.aidata_dd_resource_config.data.customer.feature_src_list;
    if (list && typeof list === "object" && list.ad !== undefined) {
      delete list.ad;
    }
    $done({ body: JSON.stringify(data) });
  } catch (e) {
    $done({});
  }
})();
