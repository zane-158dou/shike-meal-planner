# SHIKE v2.1 阶段 1：账号基线与认证决策

范围：评审基线 `cc4fe1faa6cc65ddc42f7dd2d0feacf62b7005a5`（main）。这是实施前的决策记录，不提供登录、不改变游客流程，也不执行生产迁移。近期合并：#7 移除 Mealie，#8 引入 Fit，#9 更新双端 UI，#10 接入营养核算与采购同步，#11 新增离线收藏和食谱分享。以这些变更后的代码而非早期说明为准。

## 现状及接入位置

| 范围 | 已有行为 | 后续变更边界 |
|---|---|---|
| 页面和导航 | `app/page.tsx` 渲染 `components/shike-app.tsx`；当前四个 hash 视图为 plan、shopping、map、recipes。Fit 在现有规划流程内，不是第五个路由。页面使用 React 19、Vinext 的 Next 兼容 API。 | 我的食刻沿用 `DESIGN.md` 的 Editorial Kitchen 规范和既有响应式导航；账号弹窗不拦截游客进入计划、采购和地图。 |
| Worker / Sites | `worker/index.ts` 将请求转发给 Vinext 并传递请求级 CONNECTORS。`vite.config.ts` 配置 Cloudflare 插件、`nodejs_compat`、开发用连接器。`app/chatgpt-auth.ts` 读取托管平台身份；`/callback`、`/signin-with-chatgpt`、`/signout-with-chatgpt` 属于平台。 | 食刻认证应在独立的同源 `/api/auth/…` 下工作，不能把平台头、预览模拟身份或客户端 userId 当作食刻登录证明。保持 `.openai/hosting.json` 的 project_id 和 DB 绑定。 |
| 数据库 | `db/index.ts` 用 `env.DB` 初始化 Drizzle；`db/schema.ts` 仅声明 `ai_usage`。`drizzle/0000_ai_usage.sql` 和 `0001_ai_usage_audit.sql` 是已有基线；`npm run db:generate` 是生成而非远端应用。Vite 本地数据库 ID 是占位值。 | 下阶段只追加账号相关迁移，在空库和已应用 0000/0001 的本地库上测试。不要拿占位值部署，不给旧账本行虚构用户。 |
| AI 账本 | `lib/ai-usage-store.ts` 直接对 D1 原子预留 pending 行，然后写结果；UTC+8 全站每日默认 100 次，单计划最多 4 次，requestId 去重。记录范围是服务端托管 DeepSeek 调用，不覆盖本地规划和用户自带密钥。未知成本不等于零。 | 阶段 7 在现有保护之上实施用户额度；planId/requestId 均不是身份。单独维护会员权益与用户可消费额度，不以模型账本总行数代替。 |
| 营养和餐单 | `lib/meal-engine.ts` 的普通规划返回 MealSlot；`lib/fitness.ts` 的 `buildFitnessPlan` 生成 BMR/TDEE 与宏量目标；`/api/plan` 返回 slots，Fit 还返回 fitnessPlan 和按 recipe.id 的 nutritionReports。`/api/fitness` 执行单餐替换/重算。 | 阶段 3 复用计算函数，不复制公式。阶段 4 保存生成当时的输入、最终食材份量和报告快照；恢复历史不重新调用模型或按新档案重算。 |

上表是阶段 1 的历史基线。当前消费者池默认 100 次/日；Developer 池默认关闭，显式启用后默认 50 次/日、每人并发 3，全站硬上限默认 150 次/日。两家托管供应商适用同一账本，见[现行 AI 额度策略](developer-ai-quota.md)。

### 本地数据盘点（阶段 5 的导入边界）

- `shike.workspace.v1`：版本、preferences、slots、checked、extras、customRecipes、startDate、planSource、explanation。仅为当前工作区，不是一系列历史餐单；不要把自定义菜谱和追加采购项漏掉。
- `shike.share.favorites.v1` + `shike.share.checks.v1.*`：离线收藏及各分享清单的勾选 ID。复用 `lib/recipe-archive.ts` 和设置中的 JSON 导出/恢复；导入前校验版本和结构，保留原备份。
- `components/fitness-panel.tsx` 的身体资料和训练输入在组件 state 中，工作区 v1 没有完整 FitnessProfile；云档案不能从餐单倒推出过敏史、身高等。先征得同意再导入；按目标账户去重，失败保留源数据，退出/切换账号不显示上一账号云缓存。

## 认证决策：优先 Supabase Auth 邮箱 OTP，保留 Better Auth 备选

| 维度 | Supabase Auth（托管） | Better Auth（自托管） |
|---|---|---|
| Worker/Vinext 接入 | Worker 用原生 fetch 调用 Auth HTTP API，无需在前端引入 SDK 或数据库驱动。身份与业务数据分开。 | Worker 内部署 auth handler、Email OTP 插件、Drizzle/SQLite adapter；与现有 D1 更贴近，但需验证所选版本、表迁移、事务支持和 Vinext 产物。不能仅凭支持 SQLite 判定已兼容。 |
| 运维及费用 | 多一项外部服务；需核对项目 MAU 配额、认证限流、邮件费用及 SLA。内置邮件服务有收件人/速率限制，不作为面向公众的生产发信服务。 | 无托管认证 MAU 套餐，但 D1、Workers、发信服务、监控和补丁维护不免费。应用团队负责会话及认证库升级。 |
| 大陆可达性/稳定性 | 浏览器仅连食刻同源 API；Worker 到认证服务仍有网络依赖。选项目区域、自定义 SMTP，并实测。 | 可更换区域适配的邮件服务；仍依赖 Sites 和邮件链路，部署在 Worker 上不保证大陆收件率。 |
| 扩展 | 手机验证码需单独 SMS 供应商；支付宝将来通过独立身份提供方接入，不假设原生支持。 | 可替换插件或自定义 provider；同样要做供应商和账户绑定校验。 |

**选择理由：** 当前没有食刻身份表，也没有发信系统。首版只要求邮箱登录；选托管 OTP 可以把 OTP 校验、过期及认证服务维护交给成熟服务，同时让 D1 保持为唯一业务存储。若大陆可达性、数据处理要求、价格或稳定性不达标，重新评审 Better Auth，而不是把测试登录切到生产。参考：[Supabase 邮箱登录](https://supabase.com/docs/guides/auth/auth-email-passwordless)、[生产 SMTP](https://supabase.com/docs/guides/auth/auth-smtp)、[认证限流](https://supabase.com/docs/guides/auth/rate-limits)、[套餐与额度](https://supabase.com/pricing)、[Better Auth Drizzle](https://www.better-auth.com/docs/adapters/drizzle)、[Email OTP](https://www.better-auth.com/docs/plugins/email-otp)。价格随套餐变化，开通前记录选定套餐、月活/发信预估和报价，不把免费层当 SLA。

### 阶段 2 的输入与验收门槛

1. 提供独立测试项目 URL、publishable key、自定义 SMTP 发件域和 DNS 验证，在供应商后台配置 OTP 模板。测试和生产项目、发件配置、回调来源严格分开；不提交密钥，不在浏览器保存 refresh token。常规登录不需要 service_role。若注销需要管理权限，单独存放最小可用服务端凭据。
2. Worker 内实现 provider 边界（发码、验码、解析身份、刷新、撤销）；只接受服务端校验所得的 `(issuer, subject)`，以唯一约束映射至内部 userId。不得凭邮箱自动跨 provider 合并账户。Admin 由服务端授予，与 Plus 分开。会话使用受保护的同源 Cookie，写请求做来源/CSRF 校验；登出撤销本应用会话，不依赖浏览器删 Cookie 来实现失效。
3. 用真实授权收件箱在大陆移动/宽带网络检查发码、QQ/163 等邮箱收件和垃圾箱、延迟、验证码过期/重放、跨设备会话及退出。记录样本数、失败与耗时；凭据、真实投递率、大陆可达性和服务 SLA 均不是本次本地实验能证明的结论。
4. 运行两账号隔离测试，确保服务端拒绝另一账号的资源请求；生产产物不能包含可用测试身份入口。认证服务超时不应影响无需认证的本地规划。阶段 2 不提前实现支付、用户额度或云迁移。

## 回归基线

CI 为 Ubuntu / Node 24：`npm run install:ci` → `npm test` → `npm run typecheck` → `npm run lint` → `npm run build`。原始 main 的[对应 CI](https://github.com/zane-158dou/shike-meal-planner/actions/runs/46985300821)成功。`test:fitness:live` 需要独立授权的计费凭据，非 CI 项目，本阶段不调用生产 AI 服务。本阶段无产品依赖、迁移、部署或界面变更。

本机复验：Windows PowerShell，Node v24.19.0、npm 11.17.0，干净工作树使用 `npm.cmd` 顺序执行上述五条命令，全部退出 0。安装 682 个包（有弃用和安装脚本提示）；64 个测试通过、0 失败、0 跳过；TypeScript 和 ESLint 无诊断；构建生成 `dist/server/wrangler.json`。Vinext 对部分路由的静态分类发出提示，不阻止构建。

## 隔离兼容性实验（不是生产认证）

在基线源码的临时副本添加仅测试的 App Router POST handler，用项目相同 lockfile 的依赖运行 `node scripts/run-framework.mjs build`，再用 Wrangler 4.92.0 的 `dev --local --config dist/server/wrangler.json` 加载构建产物；上游替换为只监听 loopback 的 HTTP fixture。实际请求经过 Vinext 1.0.0-beta.5 和 workerd 1.20260515.1，不是 Node 中直接调用函数。没有给应用添加可部署的模拟登录路由。

- 会话传输对照组：无会话注册结果、无效 bearer、获取身份、刷新及轮换后获取身份、204 登出和 302 拒绝等共 8 次请求断言通过。验证了独立 Set-Cookie 头、HttpOnly/Secure/SameSite=Lax 属性及服务端返回体不含 token；手工回放 Cookie 不等于测过浏览器策略。
- 初试 `redirect: 'error'` 时，当前 workerd 抛出 `TypeError: Invalid redirect value`。使用固定上游、`redirect: 'manual'` 并显式拒绝 3xx，实验中 302 返回 502，未向新地址发第二个请求。不能依赖 fetch 默认跟随重定向来转发凭据。
- 这不是供应商联调，也不是 Better Auth 的运行测试；没有验证真实令牌签发/吊销、跨设备、并发刷新、生产出网或邮件送达。

邮箱 OTP 专项复验（3/3）：临时路由以 `Content-Type: application/json` 和合成的 `apikey` 向回环 fixture POST。对 `/auth/v1/otp` 发送 `{email,create_user:true}` → 200，无会话；对 `/auth/v1/verify` 发送 `{email,token,type:'email'}` → 错码样例 403，无 Cookie；正确码样例 200，分别设置 access/refresh Cookie。三种响应均为 `Cache-Control: no-store`，JSON 不包含 token。这里的状态码由 fixture 产生，仅证明本项目可处理这些契约，不是实测的供应商错误码。
