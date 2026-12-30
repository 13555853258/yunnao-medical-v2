# 云脑医疗管理员端

管理员端当前使用无人医院统一网关的排班 API。未设置额外模式变量时，首页进入智慧医院运营驾驶舱，门诊周排班保留在顶部导航，不调用旧的 `/api/admin/*` 接口。

## 启动

先启动 `D:\yunnao-medical-current\backend` 中当前分支的统一网关和 `ai-triage`。管理端使用双网关：业务网关默认地址为 `http://127.0.0.1:8080`，管理网关默认地址为 `http://127.0.0.1:8090`。若网关使用其他端口，在 `admin-frontend/.env.local` 中设置：

```dotenv
VITE_GATEWAY_URL=http://127.0.0.1:8080
VITE_ADMIN_GATEWAY_URL=http://127.0.0.1:8090
```

路径拆分：

- 业务网关（`VITE_GATEWAY_URL`，默认 8080）：`/api/*`、`/upload/*`（旧后端代理）、`/v1/*`（排班、知识库等，但不含 `/v1/inpatient/admin/*`）、`/admin/*`（排班、知识库，以及 `/admin/medical-record-assistant/doctor-ward-assignments`、`doctor-patient-grants`、`archive-search-index/rebuild`）。
- 管理网关（`VITE_ADMIN_GATEWAY_URL`，默认 8090）：`/v1/inpatient/admin/*`（住院组织、院区科室、护士站、人员资质、临时覆盖、病区标准、排班、患者合并、审计等），以及 `/admin/medical-record-assistant/` 下的 agent 管理接口（`continuous-authorizations`、`tasks`、`authorized-actions`、`emergency-stops`、`pilot-audit-exports`、`shadow-comparisons`、`capabilities`，当前前端暂未调用，代理已预留）。

然后在本目录运行：

```bash
npm ci
npm run dev
```

访问 `http://127.0.0.1:5174/schedules`。管理员账号由后端环境变量 `SCHEDULE_ADMIN_USERNAME` 和 `SCHEDULE_ADMIN_PASSWORD_HASH` 配置，前端不保存密码或后端密钥。

## 页面功能

- 选择周和科室，查看周总表、某日或某位医生的班次。
- 对单个科室输入自然语言规则，生成、编辑或单独发布草稿。
- 开启全院统一排班后，用一条总规则为所有科室生成班表。管理员可整批发布，也可拆分为科室草稿后逐个调整和发布。
- 联合规划时可锁定已确认的班次，并设置轮休和工作量偏好。
- 检查冲突和历史版本，确认后发布给患者端查询。

API 契约和环境配置见当前后端分支的 [OpenAPI](../../backend/docs/api/openapi.yaml) 和[门诊周排班手册](../../backend/docs/modules/weekly-scheduling.md)。

管理端「医院知识库」位于 /hospital-knowledge。管理员可保存草稿，核对内容、适用范围和来源后直接发布。新版发布前，患者仍能在「就医帮助」看到上一版已发布内容。管理员也可查看各版本的患者反馈。使用与门诊排班相同的联合网关业务管理员账号。

管理端「问答质量」位于 /qa-quality。科室推荐情况包含患者就诊后反馈数和合适率。

管理端「药品知识库」位于 /medicine-knowledge。管理员可单条录入或导入 UTF-8 CSV，核对资料后直接发布到患者端，不依赖医生端审核。患者端拍照识别可使用后端本地 OCR 或视觉模型。识别服务未配置时，患者可直接搜索药名。

## 住院管理（医生授权）

管理端顶栏提供唯一的「住院管理」入口（`/inpatient-admin`），用于住院病历模块的医生授权：

- 管理令牌 `AdminToken` 在页面顶部输入一次，由「医生-病区授权」「医生-患者授权」两个表单共用；仅在页面内存中输入和使用，不写入 `localStorage`、`sessionStorage` 或其他前端存储；刷新页面即清除。
- 「医生-病区授权」调用 `POST /admin/medical-record-assistant/doctor-ward-assignments`，支持 ATTENDING/COVERING/CONSULTANT 角色、启停、生效/失效时间与原因。
- 「医生-患者授权」调用 `POST /admin/medical-record-assistant/doctor-patient-grants`，支持启停、失效时间与原因。
- 新后端已删除归档全文检索/索引重建能力，页面不再提供「重建归档检索索引」入口。
- 原「住院主数据」（`/inpatient-master-admin`）与「住院运营」（`/inpatient-operations-admin`）不再出现在顶栏菜单，旧路由在排班模式与 legacy 模式下均重定向到 `/inpatient-admin`；对应页面组件与测试暂保留但不再挂载路由，`/v1/inpatient/admin/*` 接口封装与网关代理不变。
- 写请求强制携带 `X-Request-ID`，网络失败自动用同一编号重试一次；请求编号与提交载荷（及当前令牌）绑定：相同载荷失败重试复用同一编号，修改表单/切换或清空令牌会生成新编号，成功后重置。
- 开发/预览 Vite 已增加双网关代理：`/v1/inpatient/admin*` 与 `/admin/medical-record-assistant` 下 8090 专属子路径代理到 `VITE_ADMIN_GATEWAY_URL`（默认 `http://127.0.0.1:8090`），其余 `/v1`、`/admin` 代理到 `VITE_GATEWAY_URL`（默认 `http://127.0.0.1:8080`）。生产部署需在 Nginx 按 `nginx-admin.conf` 配置相同的路径拆分与 `X-Request-ID` 透传。管理令牌由部署环境提供，不得进入患者端或医生端构建产物。

## 住院主数据与人员资质（已从主菜单隐藏）

原「住院主数据」页面（`/inpatient-master-admin`）已从顶栏菜单移除，访问该路径会重定向到 `/inpatient-admin`；以下页面组件与测试暂保留、当前界面不再暴露，接口与代理保持不变：

- 页面内同样提供仅存内存的 `AdminToken` 输入（不写入浏览器存储），调用受控管理接口 `/v1/inpatient/admin/*`（由管理网关 `VITE_ADMIN_GATEWAY_URL`，默认 `http://127.0.0.1:8090` 提供；Vite `/v1/inpatient/admin` 与 Nginx `/v1/inpatient/admin/` 均代理到 8090）。
- 输入/清空/切换令牌时自动重置当前页签的列表、结果、错误、选中目标与幂等请求编号；令牌非空且变化时自动加载当前页签列表。
- 「院区与科室」：查询/创建院区（`POST /v1/inpatient/admin/campuses`）、按院区查询/创建科室（`POST /v1/inpatient/admin/departments`）以及带最新版本号的科室启用/停用（`PATCH /v1/inpatient/admin/departments/{department_id}/status`）。
- 「护士站与床位归属」：按病区查询/创建护士站（`GET/POST /v1/inpatient/admin/nurse-stations`），填写床位最新版本号将床位归属到护士站（`PATCH /v1/inpatient/admin/beds/{bed_id}/nurse-station`）。
- 「人员资质与授权校验」：按人员维护人员类别、岗位、职称/能级、在岗状态、权限标识、有效期与原因（`PUT /v1/inpatient/admin/staff-credentials/{staff_id}`）。保存为整体替换，修改现有人员前应先点击「读取现有资质」通过授权校验接口回填现有资质全部字段；失效时间必须晚于当前时间且晚于生效时间。按人员、病区、操作标识与指定时间校验授权结果并展示中文映射后的服务端原因（`credential_missing`、`credential_found`、`staff_kind_mismatch`、`credential_not_active`、`credential_outside_validity`、`action_not_permitted`、`doctor_ward_assignment`、`temporary_coverage`、`ward_scope_missing` 等）。
- 「临时覆盖授权」：查询/创建/按版本取消临时覆盖授权（`GET/POST /v1/inpatient/admin/coverage-assignments`、`POST .../{coverage_id}/cancel`）。
- 列表分页统一按 `limit+1` 探测下一页并只展示前 `limit` 条，避免满页时翻到空页；筛选条件使用点击“查询”后的已应用快照，修改输入但未查询时翻页仍沿用上次查询条件。
- 所有写请求携带 `X-Request-ID`，网络失败自动用同一编号重试；请求编号与提交载荷绑定：相同载荷重试复用同一编号，修改表单或切换/清空令牌后生成新编号，成功后重置；版本冲突 40901 提示刷新并重新核对。

## 住院运营与合规审计（已从主菜单隐藏）

原「住院运营」页面（`/inpatient-operations-admin`）已从顶栏菜单移除，访问该路径会重定向到 `/inpatient-admin`；以下页面组件与测试暂保留、当前界面不再暴露，接口与代理保持不变：

- 「病区标准与迁移」：创建标准草稿（`POST /v1/inpatient/admin/ward-standards`）、查询、影响预览（`GET .../{standard_id}/impact`）、按版本发布（`POST .../{standard_id}/publish`）以及按住院周期最新版本迁移（`POST /v1/inpatient/admin/encounters/{encounter_no}/ward-standard-migration`）。
- 「病房排班」：查询/创建排班草稿（`GET/POST /v1/inpatient/admin/ward-shifts`）并按版本发布或撤回（`POST .../{shift_id}/publish`）。
- 「患者合并」：查询/登记合并申请（`GET/POST /v1/inpatient/admin/patient-merge-candidates`）并填写独立第二审批人完成双人审批（`POST .../{candidate_id}/decision`）；第二审批人须先在「住院主数据」页面的「人员资质与授权校验」页签中配置 `PATIENT_MERGE_APPROVE` 权限。
- 「审计与病案修订」：按时间区间/动作/资源查询住院审计（`GET /v1/inpatient/admin/audit`）与病案修订历史（`GET /v1/inpatient/admin/cases/{case_no}/revisions`）。前端始终显式传 `from_ms` 与 `to_ms`：不填写时间区间时传 `from_ms=0`、`to_ms=当前时间`（查询截至当前的全部历史审计事件）；只填开始时间时默认查询至当前时间；只填结束时间时 `from_ms=0`、`to_ms=结束时间`。点击查询时冻结默认截止时间，翻页沿用同一快照；结束时间不晚于开始时间（含只填未来开始时间）会清空旧结果并提示“结束时间必须晚于开始时间（未填写结束时间时默认查询至当前时间）”，不保留过期数据展示。
- 列表分页与筛选快照规则同上：`limit+1` 探测下一页；修改筛选输入未点查询时翻页沿用上次已应用筛选。
- 已知边界：住院价格发布（`POST /v1/inpatient/admin/prices`）依赖通过业务网关工作人员通道生成的双人审批 `approval_id`，当前管理端无法代为生成审批单，因此暂未提供价格发布表单。

## 管理接口请求超时

`adminRequest` 默认 15 秒超时（可通过调用参数 `timeoutMs` 覆盖），超时计时覆盖整个请求过程（包括 fetch 与响应体 `response.json()` 读取）；超时会中止底层 fetch 并统一抛出 `AdminRequestError`（`code: 50401`、`status: 504`，中文提示“请求超时，请稍后重试”）；超时不会自动重试，页面 `busy` 会在请求结束后恢复。普通网络失败仍对写请求以同一 `X-Request-ID` 自动重试一次。非 JSON 响应或业务码缺失时按 HTTP 状态映射错误码（401→40101、404→40401、409→40901、429→42901、502/503→50301、504→50401，其余→50001），业务结果含数字 `code` 时优先使用业务码；常见管理接口英文错误文案会映射为中文提示。
