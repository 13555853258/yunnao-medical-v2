# 原登录页与统一网关 API

登录界面仍是原 pages/auth/index.vue；模板、样式、头像昵称授权和测试账号表单不改。已删除新增的登录页面。默认部署的原表单通过 api/patient.ts 的协议适配调用 Go 网关，而不是旧 /api/patient/*。

- 账号：POST /v1/auth/patient/login，username/password 来自原账号表单。
- 微信：POST /v1/auth/patient/wechat，code 来自 uni.login。
- 原 auth store 统一保存 patient_token，患者ID直接使用服务端 patient_id 字符串，不转数字、不按姓名匹配。
- 资料：GET /v1/records/profile 和 GET /v1/ai-triage/profile；显示名、电话来自服务端。头像使用受鉴权媒体下载，不把内部令牌放进URL。
- 保存昵称/头像：PUT /v1/ai-triage/profile；头像上传 POST /v1/media/images。

显式 VITE_LEGACY_BACKEND_ENABLED=true 时保留原 /api/patient/* 协议，不混用令牌。默认 Go 模式不需要启动旧 Java 业务后端。微信真实登录仍需要后端按原要求配置微信凭证和绑定。

默认网关由 VITE_EXAM_API_BASE_URL 指定，小程序必须设置可访问绝对URL；未设置时使用 VITE_API_BASE_URL 或 localhost:8080。本地测试账号 patient 对应服务端 P10001，以后端实际数据为准。

检查页读取 /v1/ai-triage/journey/view 的 exam_name、room_name、floor、locations 等字段；写入后重新读取展示视图。常规导航也从 navigation/locations 获取地点，使用 navigation/path 获取路线，travel_mode=auto/elevator/stairs。前端不维护项目ID到名字的对照表。既有三维模型仍是渲染资源，建筑几何不是业务名录。

地图持续显示；路线演示结束不登记到达。患者实际到达后扫码核对地点并提交，正式完成由科室回传；患者不能确认完成。队列仅显示后端实际提供的摘要与本人信息。见 patient-flow-delivery.md。

## 统一导航容器

首页两个入口均进入 pages/exam-journey/index：mode=exam 打开检查模式，mode=normal 打开常规模式。顶部按钮仅切换容器模式，不 navigateTo 新页面。地图共用 features/indoor-navigation/IndoorNavigationView.vue 同一个实例，切换时暂停播放并保留两种模式的选点/计划与演示进度。旧 pages/indoor-navigation/index 路径只保留 redirectTo 兼容，避免旧入口失效。
