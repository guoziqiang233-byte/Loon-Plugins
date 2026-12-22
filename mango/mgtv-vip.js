/********************************
 * 芒果TV 会员解锁（请求脚本：改写 ticket）
 * 上游：ZenmoFeiShi/Qx mgtv_vip.js（2026-05-14）
 *   https://github.com/ZenmoFeiShi/Qx/blob/main/mgtv_vip.js
 * 作用：仅对 mobile-stream.api.mgtv.com/v1/video/source 加入/替换 ticket 参数；
 *       其他请求不处理，异常时原样放行。
 ********************************/
(function () {
  var TICKET = "6AF89DA4E2103AE383549D6BB890ABE5";
  try {
    var url = ($request && $request.url) || "";
    if (/[?&]ticket=/.test(url)) {
      url = url.replace(/([?&]ticket=)[^&]*/i, "$1" + TICKET);
    } else {
      url += (url.indexOf("?") >= 0 ? "&" : "?") + "ticket=" + TICKET;
    }
    $done({ url: url });
  } catch (e) {
    $done({});
  }
})();