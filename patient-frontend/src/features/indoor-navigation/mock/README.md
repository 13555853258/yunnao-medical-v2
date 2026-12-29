# 静态模型与历史 Mock

- `routing.ts`：历史本地寻路、成本权重和名称搜索，仅供旧场景测试使用。正式页面禁止导入，也不作为接口失败时的兜底。
- `places.ts`、`room-anchors.json`、`room-connections.json`：当前静态建筑模型的标注、房间轮廓和演示连接数据。`room-connections.json` 与后端发布的 `navigation/model-connections.json` 同步，由 `layout.ts` 为地图入口和历史演示寻路装配；正式可选地点及显示名称来自后端 API。
- 正式路径统一使用上一级 `api.ts`，类型定义位于 `types.ts`。人物插值与坐标投影属于前端呈现，不执行业务寻路。

历史寻路测试从 `navigation-graph.json` 加载已发布节点、启用边和地点入口映射，先注册节点再装配边，不依赖连接文件的房间顺序。模型房间标注与可通行入口是不同坐标；演示地点的路线终点使用发布的入口，不向房间中心虚构直线。更新后端路网后，在前端仓库根目录同步测试快照：

```powershell
node scripts/sync-navigation-mock.mjs C:/D/projects/unmanned-hospital/service/exam-scheduling/src/main/resources/db/handoff/navigation-demo-data.sql
```

该快照仅由 `mock/routing.ts` 与测试使用，不导入正式导航页面。

模型布局变化仍需更新渲染资源；修改已有地点名称无需维护前端业务字典。这里的静态模型不代表真实医院位置或真实检查医嘱。
