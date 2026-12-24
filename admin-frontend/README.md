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

管理端「医院知识库」位于 /hospital-knowledge，可录入和送审条目，发布医生已审核的版本，查看患者反馈。使用与门诊排班相同的联合网关业务管理员账号。

管理端「药品知识库」位于 /medicine-knowledge。管理员可单条录入或导入 UTF-8 CSV，核对资料后直接发布到患者端，不依赖医生端审核。课程 demo profile 下未配置视觉模型时，患者拍照入口返回已发布目录候选用于演示。
