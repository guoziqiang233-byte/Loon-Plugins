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
      // 底栏：删「吃什么」AI 入口与中间「叮咚超市/新鲜零食」标签
      // （2026-12-21 Qi 决定：advert/adId 两轮实测均排除后不再逐个测，
      //   直接删中间标签，只留首页/分类/购物车/我的四项；
      //   data.adId 保留不删——已实测与空白无关，勿带回旧版删除）
      // 删法（字段名未知、中间项会动态改名）：
      //   四项都能按 name/title 精确识别时走白名单，只留四项，
      //   中间项改成任何名字都会被删；识别不全时退回黑名单
      //   （type=eatwhat 或 name/title 含叮咚超市/新鲜零食），
      //   避免字段对不上时误删核心项。
      if (data && typeof data === "object") {
        if (Array.isArray(data.bottom_list)) {
          var keepNames = { "首页": 1, "分类": 1, "购物车": 1, "我的": 1 };
          var isKeep = function (item) {
            if (!item || typeof item !== "object") return false;
            return !!(keepNames[item.name] || keepNames[item.title]);
          };
          var keepCount = data.bottom_list.filter(isKeep).length;
          if (keepCount >= 4) {
            data.bottom_list = data.bottom_list.filter(isKeep);
          } else {
            data.bottom_list = data.bottom_list.filter(function (item) {
              if (!item || typeof item !== "object") return true;
              if (isKeep(item)) return true;
              if (item.type === "eatwhat") return false;
              var name = typeof item.name === "string" ? item.name : "";
              var title = typeof item.title === "string" ? item.title : "";
              if (name.indexOf("叮咚超市") !== -1 || name.indexOf("新鲜零食") !== -1) return false;
              if (title.indexOf("叮咚超市") !== -1 || title.indexOf("新鲜零食") !== -1) return false;
              return true;
            });
          }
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
