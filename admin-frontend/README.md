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
