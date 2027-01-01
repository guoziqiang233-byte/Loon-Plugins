# Loon-Plugins

自用 Loon 去广告/精简插件集合（每个子目录一个插件，一个链接对应一个插件）。
均基于社区上游合并去重，并按实机日志适配；带 MitM，请先在 Loon 中信任证书并开启 MitM。

## 插件列表

| 插件 | 说明 | 插件文件 | 安装 |
|---|---|---|---|
| [淘宝去广告 · 合并版](taobao) | 含淘宝本体与饿了么两个插件，共用 taobaopure.js | [`taobao.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/taobao/taobao.lpx)（另有 [taobao-ele.lpx](taobao/taobao-ele.lpx)） | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/taobao/taobao.lpx>) |
| [京东去广告](jd) | Pure v20 基线 + 12.7 适配（上游 v23 冲突未并入） | [`jd.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/jd/jd.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/jd/jd.lpx>) |
| [拼多多去广告](pdd) | 开屏/首页横幅/底栏入口精简 | [`pdd.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/pdd/pdd.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/pdd/pdd.lpx>) |
| [微博去广告](weibo) | 信息流/开屏/签到页等净化，weibopure.js | [`weibo.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/weibo/weibo.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/weibo/weibo.lpx>) |
| [拼多多+微博 · 合并版](pdd-weibo) | 两个插件合并单文件 | [`pdd-weibo.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/pdd-weibo/pdd-weibo.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/pdd-weibo/pdd-weibo.lpx>) |
| [腾讯视频去广告](tencent-video/tv) | 平板/HD 端 | [`txvideo.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/tencent-video/tv/txvideo.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/tencent-video/tv/txvideo.lpx>) |
| [腾讯视频去广告 · 手机端](tencent-video/phone) | 手机端 txvideo-phone | [`txvideo-phone.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/tencent-video/phone/txvideo-phone.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/tencent-video/phone/txvideo-phone.lpx>) |
| [哔哩哔哩 · Global 增强](bili) | Global 版 + catalog/request/keepalive 辅助脚本（guo27） | [`BiliBili.Global.guo27.plugin`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/bili/BiliBili.Global.guo27.plugin) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/bili/BiliBili.Global.guo27.plugin>) |
| [彩云天气 Pro 精简](caiyun) | 本地精简版，无固定上游 | [`ColorfulCloudsPro.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/caiyun/ColorfulCloudsPro.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/caiyun/ColorfulCloudsPro.lpx>) |
| [大麦去广告](damai) | 开屏与首页推广位净化 | [`damai.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/damai/damai.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/damai/damai.lpx>) |
| [红果短剧 · 合并版](hongguo) | 去广告合并版 | [`hongguo-merged.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/hongguo/hongguo-merged.lpx?v=20261229) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/hongguo/hongguo-merged.lpx?v=20261229>) |
| [微信小程序去广告 · 扩充版](wx) | 79 个商户/小程序开关，js/ 下为各商户脚本 | [`wxmini.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/wx/wxmini.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/wx/wxmini.lpx>) |
| [有道词典去广告](youdao) | 去开屏/信息流/AI 工具条 | [`youdao.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/youdao/youdao.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/youdao/youdao.lpx>) |
| [芒果TV去广告](mango) | 开屏推广/信息流/播放页广告净化（原生重写，上游 zirawell 全量对齐） | [`mango.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/mango/mango.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/mango/mango.lpx>) |
| [Grindr 去广告 + 分流](grindr) | 广告/归因域名拦截，主流量走 PROXY 策略组 | [`Grindr_AdBlock.plugin`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/grindr/Grindr_AdBlock.plugin) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/grindr/Grindr_AdBlock.plugin>) |
| [滴滴去广告](didi) | 自托管合并版 | [`didi.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/didi/didi.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/didi/didi.lpx>) |
| [知乎去广告](zhihu) | 自托管合并版 | [`zhihu.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/zhihu/zhihu.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/zhihu/zhihu.lpx>) |
| [闲鱼去广告](xianyu) | 自托管合并版 | [`xianyu.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/xianyu/xianyu.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/xianyu/xianyu.lpx>) |
| [盒马去广告](hema) | 自托管合并版 | [`hema.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/hema/hema.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/hema/hema.lpx>) |
| [小象超市去广告](xiaoxiang) | 自托管合并版 | [`xiaoxiang.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/xiaoxiang/xiaoxiang.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/xiaoxiang/xiaoxiang.lpx>) |
| [YouTube去广告](youtube) | 自托管合并版 | [`youtube.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/youtube/youtube.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/youtube/youtube.lpx>) |
| [优酷视频去广告](youku) | 自托管合并版 | [`youku.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/youku/youku.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/youku/youku.lpx>) |
| [爱奇艺去广告](iqiyi) | 自托管合并版 | [`iqiyi.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/iqiyi/iqiyi.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/iqiyi/iqiyi.lpx>) |
| [12306去广告](12306) | 自托管合并版 | [`12306.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/12306/12306.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/12306/12306.lpx>) |
| [阿里云盘去广告](aliyundrive) | 自托管合并版 | [`aliyundrive.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/aliyundrive/aliyundrive.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/aliyundrive/aliyundrive.lpx>) |
| [微信外链解锁](wechat-link) | 自托管合并版 | [`wechat-link.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/wechat-link/wechat-link.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/wechat-link/wechat-link.lpx>) |
| [Script-Hub资源转换](script-hub) | 自托管合并版 | [`script-hub.lpx`](https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/script-hub/script-hub.lpx) | [导入](<loon://import?plugin=https://raw.githubusercontent.com/guoziqiang233-byte/Loon-Plugins/main/script-hub/script-hub.lpx>) |

## 使用说明
- 点击「导入」链接唤起 Loon 安装；或复制插件文件 raw 链接，在 Loon「插件」中手动添加
- 同类上游插件（可莉 / ZenmoFeiShi / 奶思 / Hey-sayiwanna 等）请先停用，避免同一接口抢槽位
- 更新方式：Loon 插件页下拉更新；脚本带 `?v=` 版本参数，更新插件后建议杀掉对应 App 重开
- `sync/` 未包含在仓库内；本仓库即插件文件的主托管源

## 免责声明
仅供学习与个人使用，请在 24 小时内自行判断继续使用的合理性；相关 App 版权归各自权利人所有。
