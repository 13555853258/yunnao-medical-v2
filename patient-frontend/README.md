# 云脑医疗患者端

`patient-frontend` 是 uni-app 工程，支持微信小程序和 H5。运行和构建时，`../frontend-theme` 与本工程位于同一级目录。页面和导航配置见 [`src/pages.json`](src/pages.json)。

## 本机启动

1. 启动后端仓库 `ai-triage` 分支的联合环境。默认网关为 `http://127.0.0.1:8080`。 [后端启动与演示](https://github.com/neu-software-practice/unmanned-hospital/blob/ai-triage/docs/modules/ai-triage.md)
2. 在本目录执行 `npm ci`，在 `.env.local` 中配置联合网关。微信开发者工具、真机或跨电脑联调时，将地址换成相应设备可以访问的网关地址。

   ```dotenv
   VITE_PATIENT_API_MODE=unified
   VITE_API_BASE_URL=http://127.0.0.1:8080
   ```

3. H5 执行 `npm run dev:h5`，打开终端显示的地址，开发服务器代理 `/v1`。微信端执行 `npm run dev:mp-weixin`，在微信开发者工具中导入 `dist/dev/mp-weixin`。修改环境变量后重启编译。部署 H5 时可使用同源反向代理 `/v1`，或配置允许跨域访问的网关。
4. 使用联合演示账号 `patient_zhang`（密码 `123456`）进入。该账号的患者编号为 `P10001`，用于查看同一份演示病历、报告、处方与随访记录。

旧系统模式为默认设置。使用旧 Spring Boot 后端时，去掉 `VITE_PATIENT_API_MODE=unified`，将 `VITE_API_BASE_URL` 指向旧 `/api` 服务。两种模式各自保存登录令牌。

## 联合模式演示

- **预约挂号**从科室或医生主页查看号源，选择时段后确认预约。挂号记录可查看详情、取消未报到预约，或为当天的预约报到。在线就诊从首页另开问诊会话。
- **门诊病历和就医记录**进入个人中心查看电子病历、检查报告、处方和随访。检查报告可打开已提供的解读，已发药处方可打开用药说明和打印预览。首页的危急值提醒可以回到对应报告。
- **AI 导诊与健康咨询**在后端配置模型服务后，验证导诊追问、推荐时段、确认挂号及健康咨询历史和评价。预约、报到、就医记录、随访和资料编辑可以独立演示。
- **个人资料和微信**账号登录后可编辑姓名、联系电话、头像及基础健康档案。使用微信登录时，先由后端配置小程序 AppID 和密钥，然后在同一小程序内用账号登录、进入资料编辑绑定微信，再试微信登录。

演示资料由联合后端为同一个患者账号提供。检查解读和用药说明展示随记录提供的内容。历史数据导入和生产数据接入需与病历、检验、药房等数据所有方另外对齐。接口字段和状态以[联合后端 OpenAPI](https://github.com/neu-software-practice/unmanned-hospital/blob/ai-triage/docs/api/openapi.yaml)为准。
