/********************************
 * 12306去广告脚本（自托管版，request）
 * 出处：可莉 hub.kelee.one/js/12306/12306_remove_ads.js（RuCu6 header.js）
 * 本地改动：只保留 12306 分支（删农行/搜狗等无关分支，避免扩大解密面）；
 *           header 名大小写不敏感；命中广告 operation-type 时本地回空 JSON
 *           （Loon request 脚本 {response:{...}}，替代上游 $done() 的歧义写法）；
 *           其余请求（含购票/登录/支付相关 operation）一律原样透传；
 *           全程 try/catch，异常透传，绝不阻断购票流程。
 ********************************/
(function () {
  try {
    var url = ($request && $request.url) || "";
    if (url.indexOf("mobile.12306.cn/otsmobile/app/mgs/") === -1) { $done({}); return; }
    var headers = ($request && $request.headers) || {};
    var op = "";
    for (var k in headers) {
      if (String(k).toLowerCase() === "operation-type") { op = String(headers[k]); break; }
    }
    var blocked = [
      "com.cars.otsmobile.integration.activityBanner",
      "com.cars.otsmobile.memberInfo.getMemberQa",
      "com.cars.otsmobile.newHomePage.initData",
      "com.cars.otsmobile.newHomePageBussData",
      "com.cars.otsmobile.paySuccBuss.bussEntryShow"
    ];
    if (blocked.indexOf(op) !== -1) {
      $done({ response: { status: 200, headers: { "Content-Type": "application/json" }, body: "{}" } });
      return;
    }
    $done({});
  } catch (e) {
    $done({});
  }
})();
