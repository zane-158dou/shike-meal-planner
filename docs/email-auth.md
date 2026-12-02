# 邮箱验证码与食刻会话（阶段 2）

无需账号即可浏览、使用本地规划和营养计算、采购清单与导航。调用平台共享 DeepSeek 或通义千问密钥前需要有效食刻会话；用户自带密钥不在此限制内。此版本不导入浏览器备份，不提供云端档案、付费订阅或账号注销（数据导出、删除及注销在阶段 5）。Sites 受众限制仍独立生效。

## 开通与迁移

1. 为测试和生产分别创建 Supabase 项目。启用 Email 登录和新用户注册，在 **Magic Link** 邮件模板中显示 `{{ .Token }}`（不是要求用户点击跳转链接），设置验证码长度 6–10 位及有效期。首次成功验码即创建食刻账号。使用已验证发件域的自定义 SMTP，对测试收件箱先试发。内置发信服务有限制，不能代替投递验收。
2. 通过 Sites/Worker 运行时绑定配置 `SUPABASE_URL`（项目 HTTPS 根源，不带 `/auth/v1`）、`SUPABASE_PUBLISHABLE_KEY`（`sb_publishable_…`，非 service_role/secret key）、`AUTH_RATE_SECRET`（每个环境独立的高熵随机秘密，至少 32 字符）。本地可用未提交的 Wrangler `.dev.vars`；不要使用 `NEXT_PUBLIC_`、提交真实值或在日志/工单中粘贴验证码、Cookie、IP、邮箱或令牌。修改限流密钥会重置当前限流桶。
3. 保持 `.openai/hosting.json` 的项目身份和 `DB` 绑定。在测试库先按顺序执行 `drizzle/` 下尚未应用的编号 SQL，再发布 Worker；已有 0000/0001 的库只追加 0002，不重跑旧迁移。生产发布前先备份目标 D1，确认绑定和迁移记录。本阶段没有自动发布或对远端数据库执行 SQL。回退应用时保留新表，不要删除用户或历史账本。

## 接口与信任边界

| 同源接口 | 行为 |
|---|---|
| `POST /api/auth/otp`，`{email}` | 请求一次性邮箱验证码，非登录证明。不按邮箱存在性返回不同文案。 |
| `POST /api/auth/verify`，`{email,code}` | 服务端向 Supabase `/auth/v1/verify` 验证邮箱；按 `(issuer,subject)` 绑定 D1 用户而非按邮箱合并账号，建立新的食刻会话。 |
| `GET /api/auth/session` | 返回 `{user}`；游客返回 `{user:null}`。此接口只能读取当前会话，不接受目标 userId。 |
| `POST /api/auth/logout`，`{}` | 撤销当前设备的 D1 会话并清除 Cookie，不影响其他已登录设备。不是注销账号。 |

写请求使用同源 `Origin` 和 `application/json`；返回禁止缓存。浏览器不接收 Supabase token，食刻会话使用不透明随机凭据和 HttpOnly/Secure/SameSite Cookie；只在 D1 保存会话凭据摘要。服务端返回的用户等级和角色来自 D1，不采纳前端声明。邮箱 OTP 在这里是一次性身份证明：不保留或刷新供应商 token，食刻会话有自己的到期和撤销周期。仅在 Supabase 控制台停用账号不会自动同步撤销已存在的食刻会话，运营停用还须撤销该用户的本地会话。生产代码没有测试登录入口。

当前会话固定有效 7 天，到期需重新验码；同一浏览器重新登录会轮换会话，其他设备会话独立。`auth_accounts` 存用户，`auth_sessions` 存摘要，`auth_rate` 存按用途分别计算的 HMAC 限流桶。每 15 分钟，每邮箱最多发码 3 次、验码 6 次；每来源 IP 最多发码 12 次、验码 30 次。无可信 Cloudflare 来源 IP 时使用共享桶。另受 Supabase 限制。

本地构建后可用 `npx wrangler d1 execute DB --local --config dist/server/wrangler.json --persist-to .wrangler/state --file drizzle/0002_auth_sessions.sql` 对已应用 0000、0001 的开发库追加迁移；空库先以同一命令、同一状态目录执行前两份 SQL。不要把本地构建中的占位数据库 ID 当作生产目标。

## 验收与故障定位

- 安装及回归：Node 24，`npm run install:ci`，再运行 `npm test`、`npm run typecheck`、`npm run lint`、`npm run build`。离线测试替换网络和数据库绑定，不需要有效发信凭据，不证明真实投递。
- 在独立测试环境，用两个浏览器分别给同一邮箱发码登录，比较用户 ID，刷新确认恢复；登出一个设备再请求会话，应只有另一个设备仍然登录。再用另一邮箱登录，应得到不同用户。检查游客共享 AI 调用为 401、未发生模型消费，本地模式仍可用。
- 用授权 QQ/163 等邮箱在大陆移动、宽带网络分别记录发件、收件/垃圾箱和耗时；验证错码、过期和重复使用均不能建立新会话。不要在验收记录中保留邮箱、码或令牌。没有这些测试条件时，只报告本地检查，不宣称生产可用。
- 429：稍后再试，检查本应用和 Supabase 发信上限。503：检查绑定、D1 迁移、Supabase 项目和 SMTP 状态。收不到邮件时检查模板、SMTP 投递日志和发件域，不关闭校验或启用固定验证码。供应商返回针对收件人状态的拒绝时可能仍给出通用发码提示，以免泄露账号是否存在。
