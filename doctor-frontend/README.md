# 云脑医疗医生端

Vue 3 + Vite 医生工作站。本分支保留原有门诊医生端（旧 `/api` 逻辑不变），并新增独立的「病历助手」模块（住院病案，统一网关 `/v1`）。

## 启动

先在 `unmanned-hospital` 仓库启动包含病例助手（`caseassistant`）与 `record` 医生登录的统一网关。本机默认网关为 `http://127.0.0.1:8080`；若使用其他端口，在 `doctor-frontend/.env.local` 中配置：

```dotenv
VITE_API_BASE_URL=http://127.0.0.1:8080
```

然后在本目录运行：

```bash
npm ci
npm run dev
```

Vite 已将 `/v1`（统一网关）与 `/api`（旧门诊后端）代理到 `VITE_API_BASE_URL`。生产部署需将同源 `/v1` 反向代理到统一网关。

## 病历助手（住院病案）

入口：`http://localhost:5173/doctor/case-assistant`，也可从旧医生门户顶栏的「病历助手」进入。

- 使用**统一网关医生账号**登录（演示账号 `doc_zhang` / `123456`，其余 `doc_li`、`doc_zhao`、`doc_wang`）。
- 医生令牌保存在 `sessionStorage['yunnao_online_doctor']`（与 PR #2 一致，注意拼写为 `yunnao`），与旧门诊登录态（`localStorage['token']`）相互独立、互不通用。
- 病历助手使用独立布局 `CaseAssistantLayout`，不依赖旧 `LayoutView`，也不改动旧门诊看诊逻辑。
- 联调前置：病例助手按医生-病区授权与医生-患者授权控制访问范围。后端 `seed-caseassistant` 以 `DEMO_SYSTEM` 创建演示病区/病案，不会自动授权给 `doc_zhang`（`DOC_001`）。联调前请按后端运维文档，用统一网关的 `Authorization: Bearer <AdminToken>` 调用 `POST /admin/case-assistant/doctor-ward-assignments`、`POST /admin/case-assistant/doctor-patient-grants` 为演示医生授权（例如 `target_doctor_id=DOC_001`、`ward_id=WARD_DEMO_01`、`patient_id=P_DEMO_CASE_01` 或 `P10001`），否则病案列表为空且新建病案会提示未找到/无权限。前端不提供这些管理员接口。

已实现能力：

- **住院病案**：列表与分页筛选、新建/打开病案、资料维护（字段状态区分「明确为无 / 来源未提供 / 读取失败 / 未记录 / 存在差异」）、健康档案导入候选、字段差异对比、接受所选字段、放弃候选。
- **病区与床位**：病区/床位查询与创建、空闲床位状态变更（清洁、停用、维修、恢复）、病区与床位管理对话框。
- **住院周期**：办理入院（服务端原子占床）、住院摘要、编辑住院信息、转床、办理出院、事件时间线。
- **医疗文书**：7 类文书草稿、章节编辑与叙述正文、不可变版本历史、保存新草稿版本、提交、签署、发起修订、服务器权威文书时限。
- **AI 文书生成**：异步生成任务轮询（`PENDING` / `PROCESSING` / `READY` / `FAILED`），失败不视为通过、不创建版本；`READY` 后由医生审核并重新质控。
- **质控**：住院级质控运行、文书当前版本质控运行、AI 质控状态轮询、缺陷列表、整改证据、医生裁决（仅 AI 缺陷可裁决，`WAIVE` 必须填写未来到期时间）。
- **病案首页与编码**：首页查看、字段修订、从已确认住院数据刷新、主要诊断/诊断列表确认、ICD-10 编码建议与医生确认、术语建议、标准包版本查看。
- **护理任务**：护理执行来源创建/编辑/启停、护理任务派发与确认完成。
- **归档与导出**：受控归档及归档清单、归档全文检索、PDF/打印/标准数据包/导出清单任务轮询、导出内容 Base64 下载与 SHA-256 校验、统计查询与 CSV 导出（`REAL` 与 `DEMO` 分开展示）。

实现约定：

- 网关地址固定为同源 `/v1`；登录调用 `POST /v1/auth/doctor/login`，其余请求携带 `Authorization: Bearer <doctor_token>`。
- 所有写请求自动生成符合 `^[A-Za-z0-9_.:-]{1,128}$` 的 `X-Request-ID`；网络失败自动使用同一 ID 重试一次。带 `expected_version` 的修改遇到 `40901` 时只提示刷新并由医生重新确认，不自动覆盖重试。
- 异步任务只按接口返回状态展示，不把 `FAILED` 或处理中显示为通过；演示数据（`demo=true`）始终显式标注。
- 按边界约定不实现技术管理员接口（`AdminToken`：模板发布/回滚、标准包导入、医生授权、索引重建等），也不实现患者端只读归档入口。
- 与待合并的统一医生工作台 PR 的兼容约定：共用 `sessionStorage['yunnao_online_doctor']` 医生令牌与 `/v1/auth/doctor/login`；`/case-assistant/login` 已标记 `requiresAuth: false`。PR 合并后，需要在统一布局中为 `/case-assistant` 增加入口，将 `/case-assistant` 加入登录后的 `next` 跳转白名单，并让统一路由守卫放行 `/case-assistant/*`（或保留本模块的独立守卫分支）。
- 已知限制（接口契约限制）：列表无 `total`；`GET /quality-runs` 列表接口不存在，自动质控不可追踪运行编号；页面刷新后 AI 生成/质控/导出任务卡片与未决导入候选不保留（无对应列表接口）；部分列表固定最多读取前 100 条；部分页面业务错误以中文映射展示，未收录消息会在中文兜底后附带原始信息。

## 验证

```bash
npm test
npm run build
```
