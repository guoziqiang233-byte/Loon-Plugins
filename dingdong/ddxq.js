/********************************
 * 叮咚买菜去广告脚本（自有合并版）
 * 出处：基于 zirawell/R-Store Res/Scripts/AntiAd/ddxq.js（DDXQ Remove Ads v1.0）
 *       https://github.com/zirawell/R-Store
 * 本地改动：全程 try/catch，异常数据形状原样透传，绝不抛错阻断页面；
 *           逻辑与上游一致（bottomNavi / homeFlowDetail / getConfig / queryMyPage）。
 ********************************/

(function () {
  var body = $response && $response.body;
  if (!body) { $done({}); return; }
  try {
    var url = ($request && $request.url) || "";
    var obj = JSON.parse(body);
    if (!obj || typeof obj !== "object") { $done({}); return; }
    var data = obj.data;

    if (url.indexOf("/homeApi/bottomNavi") !== -1) {
      // 底栏：删「吃什么」AI 入口。2026-12-21 第二步测试：不再删
      // data.adId，验证中间页「叮咚超市/新鲜零食」空白是否由此导致
      if (data && typeof data === "object") {
        // if (data.adId) delete data.adId; // 测试中保留，勿删
        if (Array.isArray(data.bottom_list)) {
          data.bottom_list = data.bottom_list.filter(function (item) {
            return !item || item.type !== "eatwhat";
          });
        }
      }
    } else if (url.indexOf("/homeApi/homeFlowDetail") !== -1) {
      // 首页推荐流：删广告条目（多广告列表 / ddfs-public 素材 / ads 字段）
      if (data && Array.isArray(data.list)) {
        data.list = data.list.filter(function (item) {
          if (!item || typeof item !== "object") return true;
          if (Array.isArray(item.multi_advertise_data_list) && item.multi_advertise_data_list.length > 0) return false;
          if (typeof item.small_image === "string" && item.small_image.indexOf("ddfs-public.ddimg.mobi") !== -1) return false;
          if (Array.isArray(item.ads) && item.ads.length > 0) return false;
          return true;
        });
      }
    } else if (url.indexOf("/tool/getConfig") !== -1) {
      // 右下角 AI 入口
      if (data && typeof data === "object" && data.ai_enter_config) {
        delete data.ai_enter_config;
      }
    } else if (url.indexOf("/user/queryMyPage") !== -1) {
      // 我的页净化（保留页面本身，只过滤营销栏与工具栏）
      if (data && typeof data === "object") {
        if (Array.isArray(data.advertList)) {
          data.advertList = data.advertList.filter(function (e) {
            return e && typeof e.title === "string" &&
              /福利中心|叮咚榜单|查添加剂|好货百科/.test(e.title);
          });
        }
        if (Array.isArray(data.links) && data.links.length > 10) {
          data.links = data.links.slice(0, 10);
        }
      }
    } else {
      $done({});
      return;
    }
    $done({ body: JSON.stringify(obj) });
  } catch (e) {
    // 异常形状透传，不阻断
    $done({});
  }
})();
