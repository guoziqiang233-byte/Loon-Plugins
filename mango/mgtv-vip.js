/********************************
 * 芒果TV 请求脚本：改写 ticket 与画质档位
 * 上游：ZenmoFeiShi/Qx mgtv_vip.js（2026-05-14，ticket）
 *   https://github.com/ZenmoFeiShi/Qx/blob/main/mgtv_vip.js
 * 作用：仅对 mobile-stream.api.mgtv.com/v1/video/source：
 *       1) 加入/替换 ticket 参数；
 *       2) 把 localDefinition / local_definition 改为 4（蓝光 1080P）。
 *       其他请求不处理，异常时原样放行。
 ********************************/
(function () {
  var TICKET = "6AF89DA4E2103AE383549D6BB890ABE5";
  var DEFINITION = "4"; // 3=超清720P, 4=蓝光1080P
  try {
    var url = ($request && $request.url) || "";
    url = url.replace(/([?&](?:localDefinition|local_definition)=)[^&]*/gi, "$1" + DEFINITION);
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