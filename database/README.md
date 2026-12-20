# 云脑医疗 PostgreSQL 16

患者端、医生端、药房端和检验科端通过主后端访问业务数据。主后端和 AI 微服务使用同一个 PostgreSQL 数据库 `cloud_brain_diagnosis`，表位于 `public`。

## 本地联调

在项目根目录运行以下 PowerShell 命令。首次运行会生成仅供本机使用的数据库密码，并把库绑定在本机的 `15432` 端口。Docker Compose 在新数据卷上依次执行建表和演示数据脚本。

```powershell
if (-not (Test-Path -LiteralPath 'database/.env.postgresql.local')) {
    $passwordBytes = New-Object byte[] 32
    [System.Security.Cryptography.RandomNumberGenerator]::Fill($passwordBytes)
    $localPassword = [Convert]::ToHexString($passwordBytes)
    Set-Content -LiteralPath 'database/.env.postgresql.local' -Value "YUNNAO_DB_PASSWORD=$localPassword" -Encoding utf8NoBOM
}
$env:YUNNAO_DB_PASSWORD = (Get-Content -LiteralPath 'database/.env.postgresql.local' -Raw).Trim().Split('=', 2)[1]
docker compose --env-file database/.env.postgresql.local -f database/compose.postgresql.yaml up -d --wait
```

使用 Java 17，在两个终端分别运行以下命令。每个终端先执行上一段中的密码读取命令。数据库地址和账号默认是 `jdbc:postgresql://127.0.0.1:15432/cloud_brain_diagnosis` 和 `yunnao`。

启动后端前，还需在两个后端进程中设置 `JWT_SECRET`，并保持主后端与 AI 微服务使用相同值。主后端的微信登录需要设置 `WECHAT_SECRET`。如需调用大模型，还需按所选 AI 提供方设置对应 API Key 环境变量。密钥不放入仓库或本地配置文件，请从安全渠道获取后设置到运行环境。

主后端，从项目根目录运行。

```powershell
mvn spring-boot:run
```

AI 微服务，从项目根目录运行。

```powershell
mvn -f brain-ai-svc/pom.xml spring-boot:run
```

主后端默认端口 `8080`，AI 微服务默认端口 `8081`。如果本机已有应用占用这些端口，可以为后端进程设置 `SERVER_PORT`。同时更新相关服务地址（`AI_SERVICE_URL`、`MAIN_SERVICE_URL`）和各前端的 API 地址或 Vite 代理。

四端演示账号依次为 `patient01`、`doctor01`、`pharmacy01`、`lab01`，初始密码都是 `123456`。挂号联调时，先用患者账号预约医生，再用该医生账号查看同一个挂号编号。

## 接入阿里云 RDS

1. 创建 RDS PostgreSQL 16 实例和业务数据库 `cloud_brain_diagnosis`。在新库执行 [建表脚本](postgresql_schema.sql)。演示数据脚本仅供空的演示库使用。
2. 为两个后端进程设置同样的 `YUNNAO_DB_URL`、`YUNNAO_DB_USER` 和 `YUNNAO_DB_PASSWORD`。JDBC URL 格式为 `jdbc:postgresql://<RDS 域名>:5432/cloud_brain_diagnosis`，按实例配置附加 TLS 参数。两个后端启动时通过 Hibernate 检查表结构。
3. 将四个前端的 API 地址指向团队共享的主后端。只需让部署后端的环境访问 RDS。
4. 如需保留金仓中的存量业务记录，从金仓另行导出并转换导入。导入后校验记录数量、主键引用和下一个自增 ID，再切换应用连接。

旧金仓演示脚本保留在 `kingbase_demo_seed.sql`，供旧环境参考。
