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
- 医生建议检查时，检查项目会从院内目录弹出候选，也可直接输入自定义名称并用逗号分隔多项。发送建议后，患者在当前页面填写报告日期、检查名和结果。提交后该会话重新进入医生队列。患者可从电子病历或就医动态恢复仍有效的会话。
- 仅给医嘱或签发处方会结束本次接诊。签发处方可能触发预存扣款，请用演示账号。患者可在「缴费取药」查看药费、模拟支付、取药或在取药前退款。
- 线上接诊与线下预约队列独立。此页面不处理线下报到。

## 病历助手（住院病案与住院临床）

医生工作站中的住院模块，不改动上述线下门诊、库存管理与在线接诊流程。住院模块收口为单一入口 `/inpatient`（住院管理首页）与患者页 `/inpatient/:encounterNo`、文书页 `/inpatient/:encounterNo/documents/:documentId`、住院 AI 助手页 `/inpatient/agent-tasks`；旧 `/case-assistant/*` 入口统一重定向到 `/inpatient`（旧 `/case-assistant/encounters/:encounterNo[/documents/:documentId]` 保留参数重定向到患者页/文书页）。`unified` 联合工作台模式下住院模块嵌入统一工作台（顶栏一级导航「住院管理」，沿用统一顶栏与登录态，嵌入时不再渲染病历助手独立顶栏）；默认 `/api` 门诊模式保留独立布局与登录页，两种模式共用同一组页面与接口。

- **住院导航与记录口径**：层级关系为患者住院病案（病案号）→ 预入院（预入院号）→ 确认入院生成住院号并进入住院工作台；预入院列表可直接看到已生成的住院号，病案号/预入院号/住院号在列表与详情间可互相跳转。患者页返回住院管理（`InpatientHome`），文书页返回患者页「病历文书」页签（`CaseAssistantEncounter`，`tab=documents`，保留来源参数 `from`）；统一术语为「病案号 / 预入院号 / 住院号」「主治医生工号」。患者页页签上方给出通俗分工说明：「病历文书」是入院记录、病程记录、出院小结等需要提交和签署的正式文书；「医嘱与记录」是日常医嘱、临床记录、生命体征和检查检验结果；「首页与归档」是病案首页、出院归档与导出。文书列表以文书类型中文名为主标题，自定义标题仅在不为空且不等于类型名时作为副标题，文书编号弱化为小字“编号 DOC_xxx”；列表列名为「文书 / 状态 / 当前版本 / 来源 / 记录时间 / 最近保存 / 操作」，来源不再突出模型名（模型信息弱化到提示与技术信息）。病历文书相关界面统一使用「文书检查 / AI 检查 / 基础规则检查 / 问题 / 必须先改 / 修改说明 / 医生确认」等临床可读术语，原始编号/错误码/英文/JSON/哈希等技术信息收进默认折叠的「技术信息（仅供核对）」。医生通知（顶部铃铛）、住院 AI 助手、归档检索、住院统计与住院临床各页签的主要展示均已中文化。

- **入口与登录**：联合工作台顶栏「住院管理」进入 `/inpatient`（旧 `/case-assistant`、`/case-assistant/agent-tasks` 等路径重定向到 `/inpatient`）；未登录时跳转当前模式的登录页（`unified` 为 `/login`，默认 `/api` 模式为独立 `/case-assistant/login`）。使用统一网关医生账号（演示 `doc_zhang` / `123456`）；令牌与统一工作台共用 `sessionStorage['yunnao_online_doctor']`，与旧门诊登录态 `localStorage['token']` 相互独立。
- **联调前置（授权与人员资质）**：病历助手按医生-病区授权与医生-患者授权控制访问范围。后端演示数据不会自动授权给 `doc_zhang`（`DOC_001`）。现在可在管理端「住院授权」页面（`admin-frontend`，路由 `/inpatient-admin`）临时输入管理令牌后调用 `POST /admin/medical-record-assistant/doctor-ward-assignments`、`POST /admin/medical-record-assistant/doctor-patient-grants` 为医生授权（例如 `target_doctor_id=DOC_001`、`ward_id=WARD_DEMO_01`、`patient_id=P10001`）；也可直接按后端文档用 AdminToken 调接口。未被授权时病案列表为空且新建病案会提示未找到/无权限。当前后端 `doctorMayPerformClinicalAction` 未覆盖 `PATIENT_CONFIRMATION`、`FOLLOW_UP`、`OBSERVATION`、护理计划/患者宣教、约束管路等，这类操作默认走 staff credential 校验：需要该医生具备 ACTIVE 的 DOCTOR 人员资质（并具备对应病区范围）且包含实际需要的权限字符串：`INPATIENT_RECORD_CREATE`、`INPATIENT_RECORD_VIEW`、`INPATIENT_RECORD_TRANSITION`、`OBSERVATION_RECORD`、`OBSERVATION_VIEW`、`CARE_DEVICE_MANAGE`、`CARE_DEVICE_VIEW`、`CARE_PLAN_MANAGE`、`CARE_PLAN_VIEW`、`PATIENT_EDUCATION_MANAGE`、`PATIENT_EDUCATION_VIEW`、`INPATIENT_TERMINATION`（药物安全拦截豁免另需 `MEDICATION_SAFETY_OVERRIDE`）；可在管理端「住院主数据-人员资质」录入/读取回填。
- **接口前缀**：病历助手全部迁移到 OpenAPI 的 `/v1/medical-record-assistant/*`（不再使用 `/v1/case-assistant` 兼容别名）；住院临床、护理任务、观察、结果、护理等级、交接与终末离院使用 `/v1/inpatient/doctor/*`。
- **预入院与正式入院**：住院病案详情的「办理入院」跳转到「预入院与床位」。新增预入院时可指定空闲床位（同事务预留）或不指定床位进入等待队列；支持按版本预留/取消床位、等待队列、床位清洁任务完成（恢复可用）、床位占用历史查询；只有已预留床位的预入院才能确认正式入院，确认后生成正式住院周期、权威文书时限并进入住院工作台。旧的 `POST /encounters` 直接入院已从 API 层移除。
- **正式出院**：住院工作台的「办理出院」改为创建 `DISCHARGE_APPLICATION`（`/v1/inpatient/doctor/records`），支持取消申请与双人确认（`action=CONFIRM`、`expected_version`、独立 `secondary_actor_id`）；确认前提示服务端全部门禁（出院小结已签署、病案首页已确认、没有“必须先改”的检查问题、无未完成临床流程/安全事件、费用结清、护理设备处置确认），冲突 40901 保留输入并刷新。终末状态（死亡/转院/自动离院）与归档均视为关闭，只读；`DISCHARGED`（已出院待归档）期间仍可开始住院级检查、提交修改说明/医生确认并编辑/确认/刷新病案首页，直至归档。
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
- **住院 AI 助手（AI 病历助手）**：页面位于 `/inpatient/agent-tasks`（路由名 `InpatientAgentTasks`，复用 `CaseAssistantLayout` 嵌入能力，`meta.title` 为「住院 AI 助手」，页面标题为「AI 病历助手」），入口为住院管理首页顶部「AI 助手」按钮（`/inpatient/agent-tasks`）与患者页顶部「AI 助手」按钮（携带 `encounter_no` / `patient_id` / `from=encounter` / `from_tab=<当前页签>` 查询参数；归档页签下取具体子页签 `homepage`/`archive`）。路由 `InpatientAgentTasks` 的 props 包含 `initialFrom` / `initialFromTab`（分别取自 `from` / `from_tab`）。顶部返回入口按来源区分：`initialFrom === 'encounter'` 且有 `initialEncounterNo` 时返回患者页（`CaseAssistantEncounter`，`query.tab = initialFromTab || 'documents'`），文案「← 返回患者页」；否则返回住院管理（`InpatientHome`），文案「← 返回住院管理」。页面按功能分组以紧凑多列卡片展示「点击使用 AI 能力」能力区（`utils/assistantCapabilities.js` + `components/AssistantCapabilityFlow.vue`）：了解病情（汇总住院资料 `DOCTOR_INPATIENT_SUMMARY` 只读不改病历、整理诊疗记录）→ 病历文书（AI 写文书初稿、AI 检查文书、AI 修订已签署文书）→ 归档（检查并办理归档）；桌面端 3 列网格、窄屏 2 列/1 列，不再使用步骤引导或人工说明节点，签署和提交始终由医生本人完成。能力可用性由 `GET /v1/medical-record-assistant/capabilities` 与 `GET /v1/medical-record-assistant/ai-status` 共同决定：能力目录按 `capability_id` 取最高版本，汇总需 `doctor.inpatient_clinical.read`，整理诊疗记录需 `doctor.treatment_context.read` + `doctor.treatment_record.generate`，归档需 `doctor.treatment_context.read` + `doctor.inpatient.archive`，缺失或禁用时卡片置灰并显示中文原因；`ai-status` 返回 `document_generation` / `quality_ai`，`document_generation.ready === false` 时写稿与修订卡片置灰并显示中文原因，`quality_ai.ready === false` 时检查卡片仍可点击、仅提示 AI 检查模型未就绪且基础规则仍可用；接口失败或字段缺失时静默降级、不阻塞能力入口。原始能力目录与平台字段（`capability_id` / 版本 / `enabled` / `risk_level` / `unavailable_reason` 等）仍收进卡片底部默认折叠的「技术信息（能力目录，仅供核对）」，位于主区域之外，主区域不展示 capability_id、版本、风险等级 L0/L1 或治理字段。创建弹窗 `AssistantTaskCreateDialog` 在 `initialTaskKind=DOCTOR_TREATMENT_RECORD_WORKFLOW` 时进入「诊疗记录整理」模式（固定处理事项 + 「要做什么（必填）」5 条规则，覆盖日常病程记录 / 出院小结草稿的生成及尝试归档，以及仅检查并办理归档；归档类规则受 `doctor.inpatient.archive` 门控），其它 `initialTaskKind` 回退为汇总模式（固定处理事项「汇总住院资料（只读）」，补充要求默认「汇总本次住院的临床资料，供医生快速了解病情」，高级设置含补充参数 JSON 模板与有效期）；弹窗支持 `initialEncounterNo` / `initialPatientId` 预填患者编号与住院号，补充要求最多 2000 字、清空后仍使用默认值作为非空 `goal`，同一表单重试复用同一 `requestId`。文书类能力（AI 写文书初稿 / AI 检查文书 / AI 修订已签署文书）由 `AssistantDocumentActionDialog` 提供（generate / quality / revise 模式，支持读取患者文书、提交任务并轮询、展示检查问题，以及「打开这份文书」跳转 `CaseAssistantDocument`）。任务列表列名为「处理事项」「你的要求」「处理状态」「患者 / 住院号」「操作」，住院号链接跳转患者页「医嘱与记录」页签（`tab=records&from=agent-tasks`），任务编号/版本移入详情技术信息。详情弹窗标题为「AI 处理详情」，字段含处理事项、你的要求、处理进度、结果、患者编号、住院号、发起人、发起人编号、发起时间、更新时间；结果摘要保留，诊疗记录整理任务会解析 `result_json.output` 展示草稿标题/状态/版本、基础检查是否通过、待改问题数与「打开这份草稿」按钮，归档受阻或 `HUMAN_ACTION_REQUIRED` 时提示「归档要求还没满足，已停下来等你处理」；`result_json.citations` 显示为「内容依据（N）」并把类型（encounter→住院资料、document→病历文书）与字段（`documentSectionLabel`）转中文，原始类型/编号/字段与原始结果放入折叠技术信息。非终态任务可「停止处理」（`STOP`）或「转为我手动处理」（`TAKE_OVER`），均需填写原因。存在 `CREATED/RUNNING` 任务时每 5 秒轻量刷新列表（任务全部进入终态或组件卸载时清理定时器，详情/控制更新会作废旧在途列表响应并按 version 合并，避免旧列表回退新状态）；详情弹窗针对活动任务每 2 秒刷新、最多 60 次。历史 `DOCTOR_DOCUMENT_DRAFT` 任务保留兼容，展示为「试写文字（不保存）」，详情提示仅生成参考文字、没有保存到任何正式文书；状态文案为「已提交，等待处理 / AI 正在处理 / 等待审核 / 等待医生确认 / 已完成 / 处理失败 / 已取消 / 已转为手动处理」，`AUTHORITATIVE_SOURCE` 结果文案为「已根据住院资料生成（待你核对）」，`CANDIDATE` 为「初稿待你确认」。L3 医生确认接口 `confirmAgentL3` 已在 API 层封装，当前通用任务不产生固定 L3 方案。
- **对话式 AI 助手**：住院 AI 助手页新增 `AssistantChatPanel` 与 `AssistantChatProposalCard`，与能力区左右两栏排布在 `.assistant-workbench`（宽屏左对话、右能力区，`1100px` 以下自动改为上下；任务列表仍在下方通栏）。医生填写患者编号（选填）/住院号（必填）后可直接提问，普通问题由 AI 直接回答，对话请求走 `POST /v1/medical-record-assistant/assistant/chat`（`api/assistantChat.js`，请求体 `{ encounter_no, patient_id?, message, history }`，历史取最近 8 条消息，写请求沿用 `X-Request-ID`）；响应新增 `suggestions` 下一步建议（`normalizeSuggestions` 过滤去重最多 4 条），对话开始后在输入区上方以「下一步可以试试：」按钮展示，点击即作为用户消息发送，未返回时不显示。卡片头部提供「重置对话」按钮（无内容/错误/草稿时禁用），重置会清空消息、提案、建议、错误与草稿并作废进行中请求，保留患者编号/住院号输入。页面加载时不自动发起对话。当 AI 需要调用已有能力（汇总住院资料、整理诊疗记录、检查并办理归档、AI 写文书初稿、AI 检查文书、AI 修订已签署文书）时，会展示通俗能力名称、说明与中文参数（患者编号、住院号、要做的事/文书类型、针对文书、你的要求、补充要求等），医生点「允许」后才调用既有接口执行，点「拒绝」不执行；任务类提交后不自动弹出处理详情，而是同步刷新下方处理记录并在卡片内每 2 秒轮询任务进度（最多 60 次）直接展示中文结果（`summarizeAgentTaskResult`：生成草稿、基础检查、归档受阻/已完成归档或摘要与内容依据），无论进行中/完成/失败/等待都保留「查看处理详情」按钮，医生点击才打开详情弹窗；文书生成/检查类同样在卡片内按 2 秒轮询（最多 60 次）展示结果，完成后可打开文书；失败或模型未配置时给出中文提示，不阻塞页面其它能力。修改住院号/患者编号会清空当前对话，AI 仅读取当前医生有权限查看的住院资料，回答与草稿仅供核对。
- **AI 就绪状态与模型未配置兜底**：住院管理首页页头标题区下方以行内小字展示低干扰的「AI 助手状态」（不再使用独立大卡片），读取新接口 `GET /v1/medical-record-assistant/ai-status`（Doctor 鉴权，标准信封 `data`，包含 `document_generation` 与 `quality_ai` 的 `enabled` / `ready` / `reason` / `provider` / `model`，`reason` ∈ `READY` / `MODEL_ENABLED_FALSE` / `MODEL_CONFIG_INCOMPLETE`），分别展示「AI 生成文书」与「AI 检查文书」是否就绪；固定模板/规则说明与就绪提示收进行内 `?` 提示，状态标签保持可见；接口失败或后端尚未部署时静默降级、不显示状态行、不阻塞住院列表。`EncounterDocuments.vue` 与 `DocumentWorkspace.vue` 加载时同样调用 `getAssistantAiStatus()`（失败静默、状态未知不改变行为）；仅当明确拿到 `document_generation.ready === false` 时，在 AI 生成按钮附近展示提示条（模型未配置/配置不完整、AI 生成不可用、仍可新建文书草稿并手工编辑保存）并禁用「AI 生成文书初稿 / AI 生成初稿」按钮（`DocumentActionsCard` 接收 `aiGenerationDisabled` / `aiGenerationNotice` props），同时提示 AI 检查未就绪；接口失败或字段缺失时按钮保持可点。后端 `medicalrecordassistant` 无 key 时文书生成返回 `FAILED/MODEL_DISABLED`、AI 检查 `ai_status=FAILED`，前端通过 `src/utils/documentLabels.js` 的 `DOCUMENT_AI_ERROR_LABELS` / `isAiModelDisabled` / `documentAiErrorText` / `qualityAiErrorText` / 就绪说明辅助统一展示中文引导：生成失败说明「本次未生成内容、未创建新版本；仍可人工新建/编辑文书；请联系管理员配置模型后重试」；AI 检查失败优先消费 `QualityRunDTO` 新增的 `ai_error_code` / `ai_error_message`（`MODEL_DISABLED` 显示「AI 检查未配置或已停用」，说明基础规则检查结果仍然有效、人工文书可继续、AI 生成的文书需 AI 检查就绪并完成后才能提交、请联系管理员配置后再试；无错误码时使用改良兜底说明）；原始英文 `error_message` / `error_code` 仅保留在折叠技术信息中；AI 生成创建/轮询错误 toast 使用翻译 helper，不暴露原始英文。`src/utils/caseAssistant.js` 同步补齐模型相关英文消息、`forbidden` 与网关 `40301` 权限错误的中文映射。
- **原有病案与文书能力**：住院病案与资料维护、健康档案导入候选、病区与床位管理、转床与事件时间线、7 类医疗文书草稿/版本/提交/签署/修订、AI 生成文书初稿、已签署文书「AI 生成修订稿」（调用 `createDocumentGenerationTask({ encounter_no, document_id, doc_type, clinician_notes })` 直接生成下一版本 `v(N+1)`、`revision_of_version=N`，无中间版本；AI 未就绪或归档时禁用并提示，生成任务进行中禁用「发起修订」，任务卡片/弹窗文案区分初稿与修订稿）、「提交并签署」一键两阶段流程（保留单步提交与医生签署；提交成功后使用返回的 `current_version` 继续签署；签署失败停留在 `SIGN_PENDING` 可「重试签署」且不重复提交；提交/签署 40901 版本冲突关闭弹窗并刷新；弹窗 busy 时禁用操作）、删除文书草稿（`deleteDocumentDraft` → `POST /medical-record-assistant/documents/{id}/delete-draft`，列表行与详情危险操作区入口 + `DeleteDocumentDraftDialog` 二次确认，必填删除原因并提示不可恢复，仅未提交未签署草稿可删且归档/病案首页/生成中不可删，失败中文提示，409 刷新并关闭弹窗；详情删除成功后返回患者页文书页签）、病案首页与 ICD 编码确认、受控归档、归档检索、导出下载（SHA-256 校验）、住院统计与 CSV 导出（常规统计直接展示，仅演示数据单独注明）；`DISCHARGED`（已出院待归档）期间仍可开始住院级检查、处理阻断问题并编辑/确认/刷新病案首页，直至归档；终末状态（`DECEASED` / `TRANSFERRED` / `LEFT_AGAINST_ADVICE`）与 `ARCHIVED` 下病案首页编辑/确认/刷新、住院级检查发起与问题处理只读；`DISCHARGED` 及关闭状态的临床记录状态转换、转床与编辑住院信息仍只读并禁用写入口。文书详情页统一使用「文书检查（当前版本）」「检查当前版本」「刷新问题列表」「必须先改」等文案；保存说明为「每保存一次都会生成一个新版本，旧版本和已签署内容都会被保留、不会被覆盖。保存后系统会自动检查这一版；旧版本“已通过”的结果不会沿用到新版本，需要重新检查。」。问题处理规则：**基础规则问题**不提供“提交修改说明/医生确认”按钮，只提示修改文书正文并保存新版本，系统会重新检查并自动关闭；**AI 非阻断建议与 AI 阻断问题**均提供「AI 误报，忽略此条」（调用 `adjudicateDefect` 的 `DISMISS`）与「已修改，确认解决」（先 `submitDefectRemediation` 再 `adjudicateDefect` 的 `RESOLVE`，第二步失败时保留弹窗与错误提示、可重试）；两处弹窗中的忽略理由、修改说明 / 依据与处理理由均为选填，留空可直接提交，非阻断建议标注「AI 建议（不影响提交）」；医生确认处理后，该问题自动从当前列表移入折叠的「已处理的问题」（不是 AI 自动关闭）；归档后问题只读，「检查当前版本」按钮禁用并阻止调用 `createQualityRun`。文书检查卡片可收起/展开并在切换版本时自动展开；只突出当前版本的检查运行与缺陷，旧检查运行与旧版本缺陷收进默认折叠的历史只读区（`QualityDefectList` 的 `historical` 模式不展示操作按钮并阻止忽略/确认操作）。文书检查通过 `GET /documents/{id}/quality-runs` 自动加载当前版本最新检查记录，保存新版本或 AI 生成完成后自动刷新；更早的检查记录默认折叠展示，已处理（忽略/解决）的缺陷移入默认折叠的「已处理的问题」，摘要计数只统计未关闭缺陷。AI 生成初稿默认新建独立文书（不选已有文书时携带 `create_new_document: true`，不修改已有文书），只有选择已有草稿/AI 初稿才在该文书上追加下一版并明确提示。版本历史中非当前版本可点「恢复此版本」：把该版内容通过 `PUT /documents/{id}/versions` 保存为新版本（旧版本全部保留，`reason` 为 `恢复第 N 版内容`），需二次确认；仅草稿 / AI 初稿 / 待修改 / 检查通过且未归档、非病案首页投影、无进行中 AI 生成任务时可恢复，有未保存修改、编辑区陈旧或版本冲突时禁用并提示原因，40901 冲突刷新最新内容并提示重新确认后再恢复。
- **顶部操作区与帮助提示**：`.ca-page-actions` 与 `.ca-action-group` 统一 8px 间距并抵消 Element Plus 相邻按钮 12px 左边距；患者页顶部按钮按“通知 + AI 助手 / 刷新 + 病案资料 + 导入门诊资料 / 编辑住院信息 + 转床 + 办理出院”分为三组，标题区与操作区支持换行避免孤立按钮。页面静态长说明统一收进 `CaHelpTip` 紧凑 `?` 图标（支持悬浮、聚焦、点击、Enter/Space 切换与 Esc 关闭，样式类 `.ca-help` / `.ca-help-btn` / `.ca-help-tooltip`），同时保留 `.ca-sr-only` 文本供读屏与测试读取；动态告警（AI 未就绪、归档只读、版本更新、未保存修改、任务状态等）仍直接可见。
- **刷新恢复与分页**：检查记录与导出任务的最小状态元数据（编号/类型/状态/数量/哈希等，不含正文或导出内容）按当前医生和住院周期保存在 localStorage，刷新后恢复展示并继续轮询未完成任务；检查问题改为服务端分页（每页 20/50/100），不再只读前 100 条。
- **启动配置与已知限制**：Vite 通过 `loadEnv` 读取 `.env.local` 中的 `VITE_API_BASE_URL`，同时用于 `/v1` 与 `/api` 代理。后端列表接口不返回 `total`，分页采用试翻下一页直至空页；`GET /documents/{id}/quality-runs` 可按文书列出检查记录并在进入工作区、保存新版本或 AI 生成后自动加载当前版本最新检查（更早记录折叠展示）；旧住院级 `GET /quality-runs` 历史列表不存在，刷新后只恢复本机发起过的运行元数据；医生端无护士站枚举接口，新建护理任务需填写护士站编号（本机按当前医生 ID 分键记住上次输入，登出清理旧键与分键）；后端暂无医嘱套餐模板列表接口，模板仅在本会话内记住刚创建的记录，也可手工输入已有模板记录编号展开（请勿使用含 `CLINICAL_REQUEST` 的旧模板）；未决导入候选在刷新后仍不保留。关闭住院周期（含 `DISCHARGED`）后前端已禁用并拦截主治医生交接确认入口；后端 `AcceptAttendingDoctorChange` / `applyAttendingDoctorChangeTx` 尚未校验住院周期关闭状态，待后端补门禁。编辑住院信息时护理级别仅只读展示，前端仍回传当前 `nursing_level`，避免后端 `UpdateEncounter` 将空值写入并清空护理级别。生产部署需配置同源 `/v1`、`/admin` 反向代理。
- **验证**：在本目录运行 `npm test` 与 `npm run build`。

## 门诊病历补全

在接诊中的「门诊病历单」开启「AI 补全」。默认关闭，核对本次接诊授权后才请求。切换接诊或离开页面后须重新开启。模型会收到脱敏后的主诉、现病史、既往史、体格检查、诊断、医嘱、导诊摘要、过敏史、慢性病和本次已阅报告摘要。启用前应移除可识别身份的信息。

- 聚焦输入框并将光标放到末尾，按 Tab 采纳灰字，Esc 忽略，Ctrl + Space 重新生成。没有灰字时 Tab 保持正常焦点切换。可在同一字段用 Ctrl + Z 撤销刚采纳的候选。
- 展开「依据」查看原文。替换已有文字时，先对照删除线和新增内容，再点「替换本项」。批量采纳仅对主诉、现病史、既往史中的空白项生效。已填写的体格检查和诊断可整理标点。输入诊断后可生成患者教育和观察要点，医嘱需单独采纳。处方不参与自动补全。
- 输入停顿 600 毫秒后更新，已有灰字匹配输入前缀时直接复用。中文选字期间不请求。页面内单次接诊最多请求 30 次。确认报告阅毕后会刷新候选。
- 核对来源、否定词和时长后再采纳。来源原文可查不代表改写准确。候选不参与保存或签署，采纳后仍需手动保存。补全不可用时可继续手动编辑。
