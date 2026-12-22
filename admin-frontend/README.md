# 云脑诊疗平台管理端

基于 Vue 3、TypeScript、Vite、Element Plus、Vue Router、Pinia 与 Axios 开发的后台管理前端。

## 功能

- 管理员 JWT 登录、退出与路由权限控制
- 数据总览与资源统计
- 科室新增、编辑、删除
- 医生查询、新增、重置密码、删除
- 药品查询、新增、编辑、库存调整、删除
- 管理员个人信息与密码修改
- Axios 请求/响应拦截器、统一错误提示
- Vite 开发代理（`/api`、`/upload` → `http://localhost:8080`）

## 启动

```bash
npm install
npm run dev
```

浏览器访问 `http://localhost:5174`。启动前请确保后端服务运行在 `http://localhost:8080`。

## 联合门诊排班

在 `admin-frontend/.env.local` 中设置以下选项，并重新启动 Vite。

```dotenv
VITE_ADMIN_API_MODE=unified-scheduling
VITE_GATEWAY_URL=http://127.0.0.1:8080
```

管理员使用联合网关配置的排班账号登录。周表默认定位到下一周，可查看全部科室，也可按某天或某位医生核对。选择一个科室与候选医生后，输入规则生成草稿。修改并保存后，点击发布，患者端就能预约对应班次。配置账号和模型、查看演示规则请参阅[后端排班手册](https://github.com/neu-software-practice/unmanned-hospital/blob/ai-triage/docs/modules/weekly-scheduling.md)。

生产部署使用同源反向代理把 `/v1` 转发至联合网关。

## 构建

```bash
npm run build
```

生产文件输出到 `dist` 目录。

## 当前项目联调说明

本目录是从原项目恢复的管理员端前端，使用 `/api/admin/*`、`/api/department/*`、`/api/doctor/*` 和 `/api/medicine/*` 接口。

当前 `D:\yunnao-medical` 的后端源码中已能看到科室、医生和药品接口，但暂未发现管理员专用的 `/api/admin/*` 控制器，现有员工登录接口是 `/api/staff/*`，且角色枚举暂未包含 `admin`。因此管理员页面已经恢复并可独立构建，真正登录和数据操作需要后端小组同步恢复管理员接口与权限角色，或另行确定接口映射。
