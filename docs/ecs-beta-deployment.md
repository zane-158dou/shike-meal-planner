# 食刻 ECS beta 的发布与回滚

应用在香港 ECS 的 Docker 容器中运行。Caddy 负责 `beta.meal-shike.website` 的 TLS。Miniflare 启动构建后的 Worker，由其本地 D1 实现把数据写到 `/opt/shike-beta/state` 中的 SQLite。数据库和 Caddy 证书分别挂载在宿主机，容器更新沿用原挂载。

## 发布与回滚

- GitHub Actions 构建容器并应用一套全新的迁移，再验证页面资源、访客会话、历史和会员接口的登录限制、跨域写入和会话 Cookie。通过后发布目标提交到 `shike-ecs-beta-release` 分支。ECS 的 systemd timer 读取这个分支并执行部署。工作流进入 `main` 之前可从 `codex/shike-ecs-beta` 触发。
- ECS 构建新版本后暂停 beta 入站、保存独立数据库快照并应用迁移。新版本通过主页和健康探测后恢复入站。候选启动失败时恢复升级前快照和上一版应用。Docker 负责进程退出后的重启，systemd 负责健康检查连续失败后的重启。ECS 保留当前及上一版镜像标签，并保留最近三次离线升级快照。
- 从默认分支手动运行 **Verify and deploy Shike ECS beta**，填写此前通过该工作流的完整版本 SHA，可回滚应用版本。主动回滚沿用现有 beta 数据，跨有破坏性迁移的版本回滚需先核对兼容性。通过 Workbench 执行 `/opt/shike-beta/release.sh rollback` 可紧急切回上一版，并暂停重新应用当时的 GitHub 目标版本。新发布会解除暂停。
- 使用 Workbench 登录后，可通过 `cat /opt/shike-beta/current /opt/shike-beta/previous` 查看版本。使用 `systemctl status shike-beta-release.timer` 和 `journalctl -u shike-beta-release.service` 检查发布过程。

## 服务端配置

以 root 权限在 ECS 编辑 `/opt/shike-beta/runtime.env`，文件权限为 `0600`。服务端通过 Compose 原样读取变量，密钥只在运行时绑定。更改后，用当前 SHA 启动并重新创建 app 容器以加载新环境。

| 功能 | 配置 |
| --- | --- |
| 邮箱 OTP | `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`、首次启动生成的 `AUTH_RATE_SECRET`。独立项目启用邮箱验证码模板并配置邮件投递。测试账号删除需要该项目的 `SUPABASE_SECRET_KEY`。 |
| DeepSeek | `DEEPSEEK_API_KEY`。按测试用量设定 AI 请求额度。 |
| 高德地图 | `AMAP_WEB_KEY` 为 Web 服务密钥。设有来源 IP 白名单时使用 ECS 的出网地址。 |
| Google Maps | `GOOGLE_MAPS_SERVER_KEY` 用于 Places/Geocoding。启用地图嵌入时使用对应的 `GOOGLE_MAPS_EMBED_KEY`，并允许 beta 来源。 |
| 支付宝沙箱 | `SHIKE_PAYMENT_MODE=sandbox` 配合独立的 `AIPAY_APP_ID`、`AIPAY_SELLER_ID`、`AIPAY_PRIVATE_KEY`、`AIPAY_ALIPAY_PUBLIC_KEY`。回跳和异步通知使用 beta 独立域名。容器配置只接受 `disabled` 或 `sandbox`。 |

容器启动后，`/healthz` 检查数据库表和 Worker 会话路由。DNS 和证书有效后，在目标大陆宽带及蜂窝网分别执行 `node deployment/ecs/smoke.mjs`，并用测试邮箱在桌面和手机浏览器验证 OTP、饮食规划、历史读写、DeepSeek、高德、Google Maps、支付宝沙箱退款前后的 Plus 权益。服务端出网和客户端的真实连通性需要分别记录。
