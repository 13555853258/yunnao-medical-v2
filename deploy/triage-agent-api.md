# T4-1 AI 导诊

患者端与医生端使用同一主后端和 PostgreSQL 库。导诊会话由 AI 微服务保存，30 分钟未使用会过期，重启 AI 微服务时重新开始导诊。已保存的挂号继续在挂号记录中可查。

## 患者端

接口由主后端提供。使用 `Authorization: Bearer <患者 JWT>`，请求和响应采用 UTF-8 JSON。外层响应包含 `code`、`msg` 和 `data`，`code = 200` 表示成功。

| 方法与路径 | 请求参数 | 用途 |
| --- | --- | --- |
| `POST /api/triage-agent/message` | `{"text":"我咳嗽了几天"}` | 首次发言，创建会话 |
| `POST /api/triage-agent/message` | `{"sessionId":"前一次返回的 UUID","text":"持续四天，请查呼吸内科"}` | 基于同一会话继续追问或查询号源 |
| `POST /api/triage-agent/confirm` | `{"sessionId":"当前会话 UUID","slotId":42}` | 患者在界面确认当前列表里的时段后，发起预约 |
| `GET /api/registration/detail/{id}` | 路径中的预约编号 | 读取本人挂号，关联医生也可读取 |

导诊响应的 `data` 包含 `sessionId`、`text`、`state`、`department`、`slots`、`booking`。

- `ASKING` 表示等待患者补充描述。
- `SELECT_SLOT` 提供数据库返回的可约时段。每项有 `slotId`、`doctorId`、`doctorName`、`title`、`date`、`timeSlot` 和 `remaining`。
- `NO_SLOTS` 表示所查日期没有可约时段。患者可以继续补充日期。
- `BOOKED` 的 `booking` 包含 `id`、`doctorName`、`date`、`timeSlot` 和 `status`。同一会话重复确认相同时段会返回同一个已生成的预约编号。

## 医生排班

从医生端的「个人中心 → 出诊排班」发布或修改自己的可预约时段。现有患者手动挂号和 Agent 都根据这份排班检查预约。续期和停诊均可从医生端调整，已提交的预约仍保存在挂号记录中。

- `GET /api/doctor/my-schedule` 需要医生 JWT，返回本人排班。
- `PUT /api/doctor/my-schedule` 需要医生 JWT。示例请求为 `{"date":"2027-01-15","timeSlot":"上午","capacity":10,"enabled":true}`。可设置当日起 60 天内的日期，时段为「上午」或「下午」，号源为 1 至 100。
- `GET /api/doctor/{id}/schedule` 供手动预约查询出诊日期和余号。

## DeepSeek 工具调用

- `query_available_slots` 接收 `departmentId` 和可选的 `date`，读取真实排班和余号。
- `create_appointment` 接收已确认的 `slotId`。患者身份来自登录 JWT，主后端在事务中锁定号源并复用原有预约业务。模型调用和结果码可以在 AI 服务日志中核对。
- 用户打开医生列表、发出聊天消息或查询号源都不会创建挂号。

模型密钥通过后端的 `DEEPSEEK_API_KEY` 提供。当前 Windows 主机的加密文件位于 `.local/deepseek.dpapi`，启动脚本会在本机读取。主后端首次启动会应用 `src/main/resources/db/triage-agent.sql`，建排班表并给挂号表添加确认标识和唯一索引。已有挂号可以继续查询。

## 演示步骤

医生在个人中心发布两个确实有号的时段。患者用两轮描述完成导诊，选择其中一项并确认。记录页面返回的预约编号，再用发布排班的医生查看同一编号。另用手动挂号占满一个选项，可验证 Agent 收到无号结果时会重新查询。
