# 云脑医疗管理员端

管理员端当前使用无人医院统一网关的排班 API。未设置额外模式变量时，首页直接进入门诊周排班，不调用旧的 `/api/admin/*` 接口。

## 启动

先启动 `D:\yunnao-medical-current\backend` 中当前分支的统一网关和 `ai-triage`。本机网关默认地址为 `http://127.0.0.1:8080`。若网关使用其他端口，在 `admin-frontend/.env.local` 中设置：

```dotenv
VITE_GATEWAY_URL=http://127.0.0.1:18808
```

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

## 住院授权与受控运维

管理端顶栏新增「住院授权」页面（`/inpatient-admin`），用于住院病历模块常见的受控运维操作：

- 管理令牌 `AdminToken` 仅在页面内存中输入和使用，不写入 `localStorage`、`sessionStorage` 或其他前端存储；刷新页面即清除。
- 「医生-病区授权」调用 `POST /admin/medical-record-assistant/doctor-ward-assignments`，支持 ATTENDING/COVERING/CONSULTANT 角色、启停、生效/失效时间与原因。
- 「医生-患者授权」调用 `POST /admin/medical-record-assistant/doctor-patient-grants`，支持启停、失效时间与原因。
- 「重建归档检索索引」调用 `POST /admin/medical-record-assistant/archive-search-index/rebuild`。
- 写请求强制携带 `X-Request-ID`，网络失败自动用同一编号重试一次；失败保留请求编号，页面再次提交会复用同一编号。
- 开发/预览 Vite 已增加 `/admin` 代理到 `VITE_GATEWAY_URL`（默认 `http://127.0.0.1:8080`）；生产部署需为管理端配置 `/admin` 与 `/v1` 同源反向代理。管理令牌由部署环境提供，不得进入患者端或医生端构建产物。

## 住院主数据与人员资质

管理端顶栏新增「住院主数据」页面（`/inpatient-master-admin`，排班模式与 legacy 模式均可访问），用于在受控管理令牌下维护住院基础主数据与人员资质：

- 页面内同样提供仅存内存的 `AdminToken` 输入（不写入浏览器存储），调用受控管理接口 `/v1/inpatient/admin/*`（由 Vite `/v1` 代理至 `VITE_GATEWAY_URL`；生产环境需确保管理端 `/v1` 指向支持住院管理路由的受控管理网关）。
- 「院区与科室」：查询/创建院区（`POST /v1/inpatient/admin/campuses`）、按院区查询/创建科室（`POST /v1/inpatient/admin/departments`）以及带最新版本号的科室启用/停用（`PATCH /v1/inpatient/admin/departments/{department_id}/status`）。
- 「护士站与床位归属」：按病区查询/创建护士站（`GET/POST /v1/inpatient/admin/nurse-stations`），填写床位最新版本号将床位归属到护士站（`PATCH /v1/inpatient/admin/beds/{bed_id}/nurse-station`）。
- 「人员资质与授权校验」：按人员维护人员类别、岗位、职称/能级、在岗状态、权限标识、有效期与原因（`PUT /v1/inpatient/admin/staff-credentials/{staff_id}`）；按人员、病区、操作标识与指定时间校验授权结果并展示服务端原因（`GET /v1/inpatient/admin/staff-credentials/{staff_id}/authorization`）。
- 「临时覆盖授权」：查询/创建/按版本取消临时覆盖授权（`GET/POST /v1/inpatient/admin/coverage-assignments`、`POST .../{coverage_id}/cancel`）。
- 所有写请求携带 `X-Request-ID`，网络失败自动用同一编号重试；失败保留请求编号供再次提交复用；版本冲突 40901 提示刷新并重新核对。

## 住院运营与合规审计

管理端顶栏新增「住院运营」页面（`/inpatient-operations-admin`，排班模式与 legacy 模式均可访问）：

- 「病区标准与迁移」：创建标准草稿（`POST /v1/inpatient/admin/ward-standards`）、查询、影响预览（`GET .../{standard_id}/impact`）、按版本发布（`POST .../{standard_id}/publish`）以及按住院周期最新版本迁移（`POST /v1/inpatient/admin/encounters/{encounter_no}/ward-standard-migration`）。
- 「病房排班」：查询/创建排班草稿（`GET/POST /v1/inpatient/admin/ward-shifts`）并按版本发布或撤回（`POST .../{shift_id}/publish`）。
- 「患者合并」：查询/登记合并申请（`GET/POST /v1/inpatient/admin/patient-merge-candidates`）并填写独立第二审批人完成双人审批（`POST .../{candidate_id}/decision`）；第二审批人须先在人员资质中配置 `PATIENT_MERGE_APPROVE` 权限。
- 「审计与病案修订」：按时间区间/动作/资源查询住院审计（`GET /v1/inpatient/admin/audit`）与病案修订历史（`GET /v1/inpatient/admin/cases/{case_no}/revisions`）。
- 已知边界：住院价格发布（`POST /v1/inpatient/admin/prices`）依赖通过业务网关工作人员通道生成的双人审批 `approval_id`，当前管理端无法代为生成审批单，因此暂未提供价格发布表单。
