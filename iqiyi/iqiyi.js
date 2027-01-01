/********************************
 * 爱奇艺去广告脚本（自托管版，response，补充层）
 * 出处：fmz200/wool_scripts Scripts/cnftp.js 爱奇艺 common_switch 分支
 *       与 zirawell/R-Store iqiyi 交叉核对；主体净化仍由 lpx 内可莉 jq 完成。
 * 本地改动：只接 common_switch 一个接口，只删明确广告资源键
 *           （cast_device_ad 已由可莉 Rewrite 删，此处幂等兜底；
 *            ppc_feed_insert/speed_ad/second_floor_guide 为广告/二楼推广）；
 *           不删 member/vr/activities 等可能含功能项的键（fmz200 原版删）；
 *           全程 try/catch，异常/未知形状原样透传。
 ********************************/
(function () {
  var body = $response && $response.body;
  if (!body) { $done({}); return; }
  try {
    var url = ($request && $request.url) || "";
    if (url.indexOf("/fusion/3.0/common_switch") === -1) { $done({}); return; }
    var obj = JSON.parse(body);
    if (!obj || typeof obj !== "object") { $done({}); return; }
    var resource = obj.content && obj.content.resource;
    if (resource && typeof resource === "object") {
      ["cast_device_ad", "ppc_feed_insert", "speed_ad", "second_floor_guide"].forEach(function (k) {
        delete resource[k];
      });
    }
    $done({ body: JSON.stringify(obj) });
  } catch (e) {
    $done({});
  }
})();
