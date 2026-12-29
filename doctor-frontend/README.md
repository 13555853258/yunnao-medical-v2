# 云脑医疗医生端

## 启动联合工作台

在 unmanned-hospital 仓库启动联合后端并完成演示数据初始化。医生端在此目录运行以下命令。

```sh
npm ci
VITE_DOCTOR_API_MODE=unified VITE_API_BASE_URL=http://127.0.0.1:8080 npm run dev -- --port 5178
```

打开 http://127.0.0.1:5178/doctor/ ，用演示账号 `doc_zhang` 和密码 `123456` 登录。登录后默认进入工作台。右上角的在线开关只影响在线问诊。Vite 将 /v1 转发至联合网关，生产构建需设置相同的模式变量并配置同源 /v1 反向代理。不设置模式变量时保留原 /api 门诊系统的登录与路由。

在另一个终端启动同一分支的患者端。

```sh
cd ../patient-frontend
npm ci
VITE_PATIENT_API_MODE=unified VITE_API_BASE_URL=http://127.0.0.1:8080 npm run dev:h5
```

打开 http://127.0.0.1:5177/ ，用 `patient_zhang` 和密码 `123456` 登录。

## 验证线下门诊

1. 患者进入「预约挂号」，选择全科/呼吸内科张文远医生当天的号源，预约后在挂号详情报到。若当天没有余号，请核对已发布的排班。
2. 医生打开「门诊接诊」，核对预约编号并点击「接诊」。未报到的预约不可接诊。核对健康档案，填写门诊病历，保存草稿后刷新页面验证。跨日未完成的记录在「未结门诊」中继续。
3. 填写主诉、诊断和医嘱，点击「签署并结束接诊」并确认。签署后医生可从「门诊历史」查阅，不能再编辑。两个窗口同时修改时保留冲突窗口的输入供核对。
4. 患者在原挂号详情查看本次门诊病历，也可从电子病历进入。核对预约编号、签署时间和医嘱。手动挂号无需大模型。AI 挂号提供患者确认的首条主诉。
5. 需要开药时，签署前在「门诊处方」查药并填写用量、频次和疗程。线上问诊、门诊开方和撤方重开均支持药名片段、全拼和首字母查药，例如 `阿莫`、`amoxilin`、`AMXL`。输入后自动查询，也可以按回车或点「查药」。每次最多显示 20 项，核对通用名、规格和库存后手动添加。草稿也保存选药。签署后可刷新查看支付进度，打印处方，或在取药前说明原因并撤方。已付款的先退款，已取药的不能普通撤销。撤方后允许重新签发，原病历正文保持只读。
6. 医生可开检查单。患者缴纳模拟检查费后，由检验科受理并发布。医生从待阅报告进入原就诊并逐项确认。未处理完的申请不能签署。签署时可选择一次七天随访。

## 库存与辅助功能

「库存管理」允许登录医生查询药品。只有后端 INVENTORY_MANAGER_IDS 名单中的医生可以调整库存与上下架。版本冲突时按最新库存重新核对。线上与线下的 AI 助手均需主动确认，建议由医生审核后使用。

## 验证在线接诊

医生点击「开启在线接诊」后，在患者端「在线就诊」指定张文远医生，输入演示主诉。指定医生无需配置模型，自动匹配需要后端的问诊模型。

- 医生选择待回复患者，核对过敏史和病历，发送追问。患者收到回复后可以继续回答。
- 医生建议检查后，患者在当前页面填写报告日期、检查名和结果。提交后该会话重新进入医生队列。患者可从电子病历或就医动态恢复仍有效的会话。
- 仅给医嘱或签发处方会结束本次接诊。签发处方可能触发预存扣款，请用演示账号。患者可在「缴费取药」查看药费、模拟支付、取药或在取药前退款。
- 线上接诊与线下预约队列独立。此页面不处理线下报到。

## 病历助手（住院病案与住院临床）

医生工作站中的住院模块，不改动上述线下门诊、库存管理与在线接诊流程。住院模块收口为单一入口 `/inpatient`（住院管理首页）与患者页 `/inpatient/:encounterNo`、文书页 `/inpatient/:encounterNo/documents/:documentId`、住院 AI 助手页 `/inpatient/agent-tasks`；旧 `/case-assistant/*` 入口统一重定向到 `/inpatient`（旧 `/case-assistant/encounters/:encounterNo[/documents/:documentId]` 保留参数重定向到患者页/文书页）。`unified` 联合工作台模式下住院模块嵌入统一工作台（顶栏一级导航「住院管理」，沿用统一顶栏与登录态，嵌入时不再渲染病历助手独立顶栏）；默认 `/api` 门诊模式保留独立布局与登录页，两种模式共用同一组页面与接口。

- **住院导航与记录口径**：层级关系为患者住院病案（病案号）→ 预入院（预入院号）→ 确认入院生成住院号并进入住院工作台；预入院列表可直接看到已生成的住院号，病案号/预入院号/住院号在列表与详情间可互相跳转。患者页与文书页的返回入口统一回到住院管理（`InpatientHome`），不再依赖来源参数；统一术语为「病案号 / 预入院号 / 住院号」「主治医生工号」。医生通知（顶部铃铛）、住院 AI 助手、归档检索、住院统计与住院临床各页签的主要展示均已中文化，原始编号/JSON/哈希等技术信息收进默认折叠的「技术信息（仅供核对）」。

- **入口与登录**：联合工作台顶栏「住院管理」进入 `/inpatient`（旧 `/case-assistant`、`/case-assistant/agent-tasks` 等路径重定向到 `/inpatient`）；未登录时跳转当前模式的登录页（`unified` 为 `/login`，默认 `/api` 模式为独立 `/case-assistant/login`）。使用统一网关医生账号（演示 `doc_zhang` / `123456`）；令牌与统一工作台共用 `sessionStorage['yunnao_online_doctor']`，与旧门诊登录态 `localStorage['token']` 相互独立。
- **联调前置（授权与人员资质）**：病历助手按医生-病区授权与医生-患者授权控制访问范围。后端演示数据不会自动授权给 `doc_zhang`（`DOC_001`）。现在可在管理端「住院授权」页面（`admin-frontend`，路由 `/inpatient-admin`）临时输入管理令牌后调用 `POST /admin/medical-record-assistant/doctor-ward-assignments`、`POST /admin/medical-record-assistant/doctor-patient-grants` 为医生授权（例如 `target_doctor_id=DOC_001`、`ward_id=WARD_DEMO_01`、`patient_id=P10001`）；也可直接按后端文档用 AdminToken 调接口。未被授权时病案列表为空且新建病案会提示未找到/无权限。当前后端 `doctorMayPerformClinicalAction` 未覆盖 `PATIENT_CONFIRMATION`、`FOLLOW_UP`、`OBSERVATION`、护理计划/患者宣教、约束管路等，这类操作默认走 staff credential 校验：需要该医生具备 ACTIVE 的 DOCTOR 人员资质（并具备对应病区范围）且包含实际需要的权限字符串：`INPATIENT_RECORD_CREATE`、`INPATIENT_RECORD_VIEW`、`INPATIENT_RECORD_TRANSITION`、`OBSERVATION_RECORD`、`OBSERVATION_VIEW`、`CARE_DEVICE_MANAGE`、`CARE_DEVICE_VIEW`、`CARE_PLAN_MANAGE`、`CARE_PLAN_VIEW`、`PATIENT_EDUCATION_MANAGE`、`PATIENT_EDUCATION_VIEW`、`INPATIENT_TERMINATION`（药物安全拦截豁免另需 `MEDICATION_SAFETY_OVERRIDE`）；可在管理端「住院主数据-人员资质」录入/读取回填。
- **接口前缀**：病历助手全部迁移到 OpenAPI 的 `/v1/medical-record-assistant/*`（不再使用 `/v1/case-assistant` 兼容别名）；住院临床、护理任务、观察、结果、护理等级、交接与终末离院使用 `/v1/inpatient/doctor/*`。
- **预入院与正式入院**：住院病案详情的「办理入院」跳转到「预入院与床位」。新增预入院时可指定空闲床位（同事务预留）或不指定床位进入等待队列；支持按版本预留/取消床位、等待队列、床位清洁任务完成（恢复可用）、床位占用历史查询；只有已预留床位的预入院才能确认正式入院，确认后生成正式住院周期、权威文书时限并进入住院工作台。旧的 `POST /encounters` 直接入院已从 API 层移除。
- **正式出院**：住院工作台的「办理出院」改为创建 `DISCHARGE_APPLICATION`（`/v1/inpatient/doctor/records`），支持取消申请与双人确认（`action=CONFIRM`、`expected_version`、独立 `secondary_actor_id`）；确认前提示服务端全部门禁（出院小结已签署、病案首页已确认、无阻断缺陷、无未完成临床流程/安全事件、费用结清、护理设备处置确认），冲突 40901 保留输入并刷新。终末状态（死亡/转院/自动离院）与归档均视为关闭，只读；`DISCHARGED`（已出院待归档）期间仍可发起住院级质控、整改/裁决缺陷并编辑/确认/刷新病案首页，直至归档。
- **住院临床工作台**：工作台新增「住院临床」页签，内含：
  - 临床记录与医嘱：创建/查询医嘱、药品医嘱、通用临床申请（仅检验 `LAB` / 影像检查 `IMAGING`）、知情同意、患者确认项、随访计划，以及危急值、安全事件、隔离、不良事件与职业暴露登记；会诊、手术、输血等专科申请由专科面板专用接口维护，不在通用面板显示通用“状态转换”，也不能从通用新建弹窗创建；出院申请仅通过专用出院弹窗维护；优先级下拉仅提供 `NORMAL` / `URGENT` / `EMERGENT` / `RESCUE`；按服务端安全处置状态机执行确认、通知、升级、解决与关闭（关闭危急值/隔离/不良事件/职业暴露必须填写 `disposition` 处置结果与独立第二执行者）；住院周期处于关闭状态时临床记录只读，禁用新建与行内状态转换；
  - 观察与生命体征：记录/查询生命体征、护理评估、入量/出量与观察；服务端按指标数值阈值自动判定异常/风险等级，医生端仅提交中性值（`abnormal=false`、`risk_level=NONE`），界面不提供风险等级选择或人工标记异常控件；指标代码建议按当前分类过滤，无建议项时允许手动输入代码，选择代码不会反向改写已选分类；关闭住院周期后只读；
  - 风险量表评估：支持 BRADEN、MORSE、ADL、VTE、PAIN、NUTRITION、CONSCIOUSNESS 量表条目录入（非负整数评分、条目键去重），调用 `/v1/inpatient/doctor/risk-scales` 由服务端计算总分与风险等级并展示自动生成的复评/预防护理任务；后端无评估说明字段，界面已移除“评估说明”输入，`answers_json` 仅包含非负整数条目键值；默认使用内置规则版本 `DEMO_CASE_V1`，已发布自定义规则时可填写对应版本号；下方展示历史 SCREEN 类量表评估结果；
  - 出入量与早期预警：按北京时间自然日汇总出入量，计算早期预警评分并展示自动升级护理任务；
  - 临床结果：只读查看检验/影像等结果版本与危急值；
  - 约束与管路：登记、每日复核、移除设备；
  - 护理计划与宣教：创建/结束护理计划，记录健康教育；
  - 护理等级 / 交接 / 终末：版本化切换护理等级、发起/确认主治医生交接、办理死亡/转院/自动离院终末流程；
  - 专科流程与便捷医嘱（`ClinicalSpecialtyPanel`）：
    - 院内会诊：发起、指派受邀医生、接受/拒绝、开始、提交会诊意见、退回/关闭/取消；已拒绝或已退回的会诊可执行退回重新发起，已复核的会诊可关闭；列表“受邀医生”优先展示后端保存的 `assigned_doctor_id`；
    - 多学科讨论（MDT）：创建至少两名成员、成员提交独立意见、至少两名独立作者后汇总共同意见并关闭；
    - 手术：创建申请、排期/加台/紧急加台、术前准备/延期、开始手术（需独立第二执行者）、转入恢复室、术后返回病房、关闭流程；同页登记并完成独立双人手术安全核查（绑定已确认的手术知情同意；仅存在 1 份已确认同意时自动选中，多份时需医生核对术式与 `procedure_code` 后显式选择）；
    - 输血：创建申请、配血、发血（血袋号/发血量/有效期）、开始输注（需独立第二执行者与已完成的独立双人输血核对且血袋号一致）、记录输注过程观察、上报输血反应、废弃/退回血袋（需独立第二执行者）、完成输血；同页登记并完成独立双人输血核对（仅已发血 `ISSUED` 且已填写 `blood_bag_no` 的申请可登记/完成核对，核对血袋编号锁定为绑定申请发血记录中的血袋编号，不一致或无血袋号时阻止提交）；
    - 抢救：启动抢救、按时间补录抢救经过（参与医生与内容）、结束抢救并复核（转归、总结、至少一名复核医生）；
    - 便捷医嘱（口头医嘱 / 用药重整 / 医嘱套餐）：录入并确认口头/代录药品医嘱（仅下达医生本人可确认，非下达医生仅显示提示）；创建含多条药品核对项的用药重整草稿并确认；发布医嘱套餐模板并在当前住院周期单事务展开，展示服务端返回的父/子记录与冲突提示。医嘱套餐当前仅支持 `ORDER` / `MEDICATION_ORDER` 条目：后端 `ApplyInpatientOrderSet` 会把所有子记录初始化为 `SUBMITTED`，而 `CLINICAL_REQUEST` 没有 `SUBMITTED` 出口且会阻断出院，前端已移除该条目类型并拦截含临床申请（`CLINICAL_REQUEST`）的旧模板（请改用临床记录页签单独创建检验/影像申请）；专科列表按服务端分页完整加载（短页继续探测下一页，按记录编号去重，上限 100 页 / 10000 条）。
    - 说明：受后端当前状态机限制，手术 `IN_PROGRESS → COMPLETED` 转换尚未在服务端放行（后端 `nextRecordStatus` 缺少该映射），前端暂不开放「完成手术记录」入口（进行中状态无可用状态转换、不显示可提交动作），待后端补齐映射后恢复。
- **医生通知**：住院管理首页与患者页顶部通知铃铛（`InpatientNotificationsBell`）按病区与状态查询当前医生接收的危急值/高风险提醒（来源类型含病情观察、会诊等中文标签），展开查看来源数据，并对 OPEN 通知填写确认说明；确认提交最新 `expected_version`，40901 冲突刷新后重试；分页采用兼容模式（短页仍可尝试下一页直至空页）。旧 `/case-assistant/notifications` 重定向到 `/inpatient`。
- **真实护理任务**：原旧版 `care-sources` / `care-tasks` 模拟护理来源与任务 UI 已替换为 `/v1/inpatient/doctor/nursing-tasks` 真实任务，可创建（指定护士站 ID、任务类型、计划/期限、负责人、双人核对）、按状态查询和改派；仅 `ADMITTED` / `IN_HOSPITAL` 状态可新建与改派，`DISCHARGE_PENDING` 等状态只读并提示；执行完成由院内工作人员 STAFF 端记录，医生端不提供“代为完成”。
- **住院 AI 助手（智能体任务）**：页面位于 `/inpatient/agent-tasks`（路由名 `InpatientAgentTasks`，复用 `CaseAssistantLayout` 嵌入能力，`meta.title` 为「住院 AI 助手」），入口为住院管理首页顶部「AI 助手」按钮（`/inpatient/agent-tasks`）与患者页顶部「AI 助手」按钮（携带 `encounter_no` / `patient_id` / `from=encounter` 查询参数）。助手页支持 `initialEncounterNo` / `initialPatientId` props：展示患者上下文提示，打开通用创建弹窗时自动预填患者编号与住院号且可编辑；顶部提供「返回住院管理」链接。读取 `/v1/medical-record-assistant/capabilities` 能力目录，当前仅 `doctor.inpatient_clinical.read` 标注「可创建任务」，其余治理目录能力标注「业务内能力/暂不开放独立创建」；仅当对应能力 `enabled=true` 时允许创建任务。通用创建弹窗只保留 `DOCTOR_INPATIENT_SUMMARY`（住院临床资料汇总）与 `DOCTOR_DOCUMENT_DRAFT`（生成未确认文书草稿）；`DOCTOR_DOCUMENT_DRAFT_SAVE` 需要结构化字段（`encounter_no` / `expected_version` / `doc_type` / `title` / `sections` / `narrative` / `citations_json` / `reason`），与通用 JSON 表单不匹配、创建会失败，已从通用创建弹窗移除。可查看任务列表、详情（`result_json` / `steps_json` / `plan_hash` / `error_code`，并在 `result_json.citations` 存在时展示 type/id/field 来源列表）、存在 `CREATED/RUNNING` 任务时每 5 秒轻量刷新列表（任务全部进入终态或组件卸载时清理定时器，创建成功后避免在途旧列表响应覆盖新任务），并对非终态任务执行停止（`STOP`）或人工接管（`TAKE_OVER`）。`AUTHORITATIVE_SOURCE` 结果文案为中性说明「已基于授权资料生成（待医生核对）」，不宣称已写入正式记录；任务结果只作为候选内容展示，不代表已签署或权威完成；L3 医生确认接口 `confirmAgentL3` 已在 API 层封装，当前两类通用任务不产生固定 L3 方案。后端 `medicalrecordagent` 未配置 LLM key 时仍可以确定性模板/规则模式完成 `DOCTOR_INPATIENT_SUMMARY`、`DOCTOR_DOCUMENT_DRAFT` 等任务，页面能力状态卡片亦提示「住院智能体助手可用（未配置模型时为模板/规则模式）」。
- **AI 就绪状态与模型未配置兜底**：住院管理首页顶部展示简洁「AI 能力状态」卡片，读取新接口 `GET /v1/medical-record-assistant/ai-status`（Doctor 鉴权，标准信封 `data`，包含 `document_generation` 与 `quality_ai` 的 `enabled` / `ready` / `reason` / `provider` / `model`，`reason` ∈ `READY` / `MODEL_ENABLED_FALSE` / `MODEL_CONFIG_INCOMPLETE`），分别展示文书生成与 AI 质控是否就绪及中文原因；接口失败或后端尚未部署时静默降级、不显示卡片、不阻塞住院列表。`EncounterDocuments.vue` 与 `DocumentWorkspace.vue` 加载时同样调用 `getAssistantAiStatus()`（失败静默、状态未知不改变行为）；仅当明确拿到 `document_generation.ready === false` 时，在 AI 生成按钮附近展示提示条（模型未配置/配置不完整、AI 生成不可用、仍可新建人工文书草稿并手工编辑保存）并禁用「AI 生成文书草稿 / AI 生成草稿」按钮（`DocumentActionsCard` 接收 `aiGenerationDisabled` / `aiGenerationNotice` props），同时提示 AI 质控未就绪；接口失败或字段缺失时按钮保持可点。后端 `medicalrecordassistant` 无 key 时文书生成返回 `FAILED/MODEL_DISABLED`、AI 质控 `ai_status=FAILED`，前端通过 `src/utils/documentLabels.js` 的 `DOCUMENT_AI_ERROR_LABELS` / `isAiModelDisabled` / `documentAiErrorText` / `qualityAiErrorText` / 就绪说明辅助统一展示中文引导：生成任务失败说明「本次未生成内容、未创建新版本；仍可人工新建/编辑文书；请联系管理员配置模型后重试」；AI 质控失败优先消费 `QualityRunDTO` 新增的 `ai_error_code` / `ai_error_message`（`MODEL_DISABLED` 显示「AI 质控模型未配置或已停用」，说明确定性规则仍有效、人工文书可继续、AI 来源文书需 AI 质控 READY 并完成质控后才能提交、请联系管理员配置后再试；无错误码时使用改良兜底说明）；原始英文 `error_message` / `error_code` 仅保留在折叠技术信息中；AI 生成创建/轮询错误 toast 使用翻译 helper，不暴露原始英文。`src/utils/caseAssistant.js` 同步补齐模型相关英文消息、`forbidden` 与网关 `40301` 权限错误的中文映射。
- **原有病案与文书能力**：住院病案与资料维护、健康档案导入候选、病区与床位管理、转床与事件时间线、7 类医疗文书草稿/版本/提交/签署/修订、AI 文书生成任务、质控缺陷整改与医生裁决、病案首页与 ICD 编码确认、受控归档、归档检索、导出下载（SHA-256 校验）、住院统计与 CSV 导出（常规统计直接展示，仅演示数据单独注明）；`DISCHARGED`（已出院待归档）期间仍可发起住院级质控、整改/裁决缺陷并编辑/确认/刷新病案首页，直至归档；终末状态（`DECEASED` / `TRANSFERRED` / `LEFT_AGAINST_ADVICE`）与 `ARCHIVED` 下病案首页编辑/确认/刷新、住院级质控发起与缺陷整改/裁决只读；`DISCHARGED` 及关闭状态的临床记录状态转换、转床与编辑住院信息仍只读并禁用写入口。
- **刷新恢复与分页**：质控运行与导出任务的最小状态元数据（编号/类型/状态/数量/哈希等，不含正文或导出内容）按当前医生和住院周期保存在 localStorage，刷新后恢复展示并继续轮询未完成任务；质控缺陷改为服务端分页（每页 20/50/100），不再只读前 100 条。
- **启动配置与已知限制**：Vite 通过 `loadEnv` 读取 `.env.local` 中的 `VITE_API_BASE_URL`，同时用于 `/v1` 与 `/api` 代理。后端列表接口不返回 `total`，分页采用试翻下一页直至空页；没有 `GET /quality-runs` 历史列表，刷新后只恢复本机发起过的运行；医生端无护士站枚举接口，新建护理任务需填写护士站编号（本机按当前医生 ID 分键记住上次输入，登出清理旧键与分键）；后端暂无医嘱套餐模板列表接口，模板仅在本会话内记住刚创建的记录，也可手工输入已有模板记录编号展开（请勿使用含 `CLINICAL_REQUEST` 的旧模板）；未决导入候选在刷新后仍不保留。关闭住院周期（含 `DISCHARGED`）后前端已禁用并拦截主治医生交接确认入口；后端 `AcceptAttendingDoctorChange` / `applyAttendingDoctorChangeTx` 尚未校验住院周期关闭状态，待后端补门禁。编辑住院信息时护理级别仅只读展示，前端仍回传当前 `nursing_level`，避免后端 `UpdateEncounter` 将空值写入并清空护理级别。生产部署需配置同源 `/v1`、`/admin` 反向代理。
- **验证**：在本目录运行 `npm test` 与 `npm run build`。

## 门诊病历补全

在接诊中的「门诊病历单」开启「AI 补全」。默认关闭，核对本次接诊授权后才请求。切换接诊或离开页面后须重新开启。模型会收到脱敏后的主诉、现病史、既往史、体格检查、诊断、医嘱、导诊摘要、过敏史、慢性病和本次已阅报告摘要。启用前应移除可识别身份的信息。

- 聚焦输入框并将光标放到末尾，按 Tab 采纳灰字，Esc 忽略，Ctrl + Space 重新生成。没有灰字时 Tab 保持正常焦点切换。可在同一字段用 Ctrl + Z 撤销刚采纳的候选。
- 展开「依据」查看原文。替换已有文字时，先对照删除线和新增内容，再点「替换本项」。批量采纳仅对主诉、现病史、既往史中的空白项生效。已填写的体格检查和诊断可整理标点。输入诊断后可生成患者教育和观察要点，医嘱需单独采纳。处方不参与自动补全。
- 输入停顿 600 毫秒后更新，已有灰字匹配输入前缀时直接复用。中文选字期间不请求。页面内单次接诊最多请求 30 次。确认报告阅毕后会刷新候选。
- 核对来源、否定词和时长后再采纳。来源原文可查不代表改写准确。候选不参与保存或签署，采纳后仍需手动保存。补全不可用时可继续手动编辑。
