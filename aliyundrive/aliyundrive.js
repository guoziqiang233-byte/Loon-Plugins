/********************************
 * 阿里云盘去广告脚本（自托管版，response）
 * 出处：可莉 hub.kelee.one/js/AliYunDrive/AliYunDrive_remove_ads.js（RuCu6 adrive.js）
 *       与 fmz200/wool_scripts Scripts/adrive/adrive.js 交叉核对
 * 本地改动：全程 try/catch，异常/未知数据形状原样透传；
 *           widgets 只删 banners/introduceAlipan/mainBackup/minorBackup
 *           （不采用 fmz200 版删 album/coreFeatures/signIn，属功能入口）；
 *           onboard_list 只过滤广告 anchor，news 只删 productUpdate 条目，
 *           文件/相册/备份等功能数据不碰。
 ********************************/
(function () {
  var body = $response && $response.body;
  if (!body) { $done({}); return; }
  try {
    var url = ($request && $request.url) || "";
    var obj = JSON.parse(body);
    if (!obj || typeof obj !== "object") { $done({}); return; }
    if (url.indexOf("/users/onboard_list") !== -1) {
      if (Array.isArray(obj.result)) {
        var anchors = [
          "backup_list_under_mydevice_banner",
          "backup_top_banner",
          "home_bulletin_board",
          "home_top_banner",
          "resource_top_banner",
          "video_top_banner"
        ];
        obj.result = obj.result.filter(function (i) {
          return anchors.indexOf(i && i.anchor) === -1;
        });
      }
    } else if (/\/users?\/home\/news/.test(url)) {
      if (Array.isArray(obj.result)) {
        obj.result = obj.result.filter(function (i) {
          return !(i && typeof i.code === "string" && i.code.indexOf("productUpdate") !== -1);
        });
      }
    } else if (/\/users?\/home\/widgets/.test(url)) {
      ["banners", "introduceAlipan", "mainBackup", "minorBackup"].forEach(function (k) {
        delete obj[k];
      });
    } else {
      $done({}); return;
    }
    $done({ body: JSON.stringify(obj) });
  } catch (e) {
    $done({});
  }
})();
