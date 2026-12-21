// 叮咚买菜广告接口空响应（2026-12-21）
// 背景：原 reject-dict 回 {} 缺 success/code 信封字段，App 当请求失败
// 弹「网络未连接，请稍后重试」。改为 http-request 阶段直接返回完整
// 成功信封（success/code/message/data，code=0 为成功），App 认为
// 请求成功但无广告，正常走完流程，不弹提示、不重试。
try {
  $done({
    response: {
      status: 200,
      headers: { "Content-Type": "application/json; charset=utf-8" },
      body: JSON.stringify({ success: true, code: 0, message: "", data: {} })
    }
  });
} catch (e) {
  $done({});
}
