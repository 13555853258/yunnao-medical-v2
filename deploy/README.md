# 局域网共享

一台 Windows 电脑运行 Docker Desktop 和云脑医疗的两个后端。队友用同一局域网内的浏览器访问 `http://<主机局域网 IPv4>:18090/`，首页提供患者端、医生端、药房端和检验科端。四端请求经 Nginx 转发到主后端 `18080`。两个后端共用阿里云 PostgreSQL。

## 启动

启动前在同一个 PowerShell 终端设置以下环境变量，再运行两个后端。配置仅保存在本机或部署环境中。

- YUNNAO_DB_URL 填实际 PostgreSQL JDBC 连接地址。
- JWT_SECRET 填至少 32 字节的随机签名密钥，两个后端使用同一个值。
- DEEPSEEK_API_KEY 填自己的 DeepSeek 密钥，也可按启动脚本的约定存入本机加密文件。
- 使用真实微信小程序登录时，配置 WECHAT_APPID 和 WECHAT_SECRET，并在小程序的 manifest.json 中填写相应的 AppID。

如果两个后端还未运行，在项目根目录执行以下命令。脚本优先读取本机 Windows 用户加密保存的 `.local/rds.dpapi`，缺少该文件时会提示输入 RDS 密码。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-rds-backends.ps1
```

在项目根目录设置运行主机当前的局域网 IPv4，再启动网页入口。可在 Windows 的 `ipconfig` 输出里查看已联网网卡的 IPv4。

```powershell
$env:YUNNAO_LAN_IP = '<主机局域网 IPv4>'
docker compose -f deploy/compose.lan.yaml up -d
```

如果主机的局域网 IP 变了，替换上面的地址并重新执行这两行。Docker Desktop 和两个后端需要运行。演示完成后，使用同一个 `YUNNAO_LAN_IP` 运行 `docker compose -f deploy/compose.lan.yaml stop` 即可停止网页入口。

AI 导诊的[接口与演示流程](triage-agent-api.md)说明了如何配置排班、使用 DeepSeek 和验证挂号记录。当前用于覆盖共享服务的独立构建目录为 `.local/build`。更新这组后端时，可以在项目根目录执行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\start-rds-backends.ps1 -BuildDirectory .local\build -Restart
```

## 重新构建前端

前端源码改动后，在各自的项目目录执行下面的命令，更新共享入口使用的静态页面。共享版本通过同一网址调用 `/api`。构建前清除当前终端的 `VITE_API_BASE_URL` 环境变量。首次构建时先在各目录安装依赖。

| 目录 | PowerShell 命令 |
| --- | --- |
| `patient-frontend` | `$env:UNI_H5_BASE = '/patient/'`，再执行 `npm.cmd run build:h5` |
| `doctor-frontend` | `npm.cmd run build -- --base /doctor/` |
| `pharmacy-frontend` | `node.exe node_modules/vite/bin/vite.js build --base /pharmacy/` |
| `lab-frontend` | `node.exe node_modules/vite/bin/vite.js build --base /lab/` |

药房端和检验科端的默认构建命令会先检查 TypeScript，其中现有 SSE 测试存在类型错误。这里用 Vite 生成静态页面。入口通过 HTTP 提供课程演示。
