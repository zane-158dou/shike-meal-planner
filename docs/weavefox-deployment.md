# WeaveFox Pages 部署与全栈边界

## 构建和发布

- Node.js 24：`npm run install:ci`，然后 `npm run build:weavefox`。产物是 `dist/weavefox/index.html`、相对路径的静态资源和本地菜谱图片。没有 Worker、D1、运行时配置、源映射或凭据。不要上传整个 `dist`。正常 Codex Sites 构建仍为 `npm run build`，它会清理并重新生成 `dist`；同一目录需要两种产物时，先运行 Sites 构建，再运行 WeaveFox 构建，勿并行。
- GitHub Actions 的 **Deploy to WeaveFox**：PR 自动做无密钥验证；也可在 Actions 选择分支手动运行，默认 `publish=false`。验证会将 `dist/weavefox` 按官方方式压成 ZIP，限制为 5,000,000 字节，并以本地 URL 子路径测试浏览器流程。
- 如要发布到项目 `kwrsenfkkh`，合并后从默认分支手动选择 `publish=true`，并在仓库 Actions Secrets 配置 `WEAVEFOX_API_KEY`。它只传给官方发布步骤，不能用于构建，也不要放进 `.env` 或 `VITE_*`。发布后先检查公开页和版本；回滚使用 WeaveFox 的上一版静态产物，不影响正式后端。

## 能力与 API 归属

WeaveFox 是静态站，不是主站镜像或同源代理。它运行原 Shike React UI 的访客模式：普通本地排餐、菜谱、采购勾选、基础营养目标估算、双语和本地备份。访客数据按站点来源隔离，菜单和采购仅可通过 JSON 备份手动转移。用户主动打开完整版时只传公开页面路径或导航片段，不自动传表单、位置、订单号、Cookie 或密钥。

| API / 路由 | 运行位置与原因 |
| --- | --- |
| `/api/auth/{otp,verify,logout,session}` | 完整版。应用使用 Supabase 邮箱 OTP、同源写入校验和 Worker 签发的 `__Host-shike_session`。WeaveFox 不共享 Cookie，不承接 Sites 平台 `/callback`，不转发平台身份标头。 |
| `/api/{account-data,history,locale,profile,membership,memory,diet-logs,diet-insights,next-cycle,weight-records,weekly-optimization}` | 完整版。由原 D1 绑定验证身份、账户所有权和会员权限；不创建影子数据库。 |
| `/api/{plan,fitness,profile/check-recipes,diet-foods,config}`、`/api/diet-insights/explain` | 完整版。模型（含自带密钥）由 Worker 调用；健身餐生成/复算仍依赖 Worker。静态版不提供模型密钥表单，不请求线上 API。 |
| `/api/{places,google-places}`、`/api/procurement/{catalogue/[resource],premises,snapshot,advanced}` | 完整版。服务端保管高德/Google 密钥，执行配额和价格/门店查询；保留用户主动打开外部地图的功能，不伪造实时门店或价格。 |
| `/api/payments/{orders,webhook}`、`/payments/result` | 保持原路径、签名校验、订单落库与回跳来源。静态站不代发订单、不接收通知，也不改变支付开关。 |

## 如大陆网络无法访问完整版

先用实际目标网络（至少一条大陆宽带和一条移动网）验证现有完整版的 DNS、TLS、页面与 `/api/auth/session`，再用测试账号验证 OTP 到达率及云端读写。仅能访问静态首页不表示可访问后端。若能访问原站，继续走完整版链接，不需要新增服务。

如已有合规的 Cloudflare 中国网络/其他经批准的全栈入口，可采用 **独立全栈测试域名，整站同源运行**，而不是从 WeaveFox 浏览器跨域调用 API：

1. 先确认该入口支持 Workers、D1 绑定及所需外部服务的实际出网，且测试域名具备所需备案与访问授权。缺其中一项就不能原样迁移；普通大陆静态 CDN、普通站点托管或直接运行 `wrangler dev` 不是生产等价环境。
2. 在有权限的托管项目按 `npm run build` 生成 Worker，用隔离的 D1 应用 `drizzle/` 迁移，绑定服务端测试配置，配置测试域名的完整 UI 和 `/api/*` 在同一 HTTPS 来源。不要将公开或第三方传入的头当平台认证，也不要把正式 D1 导入预览。
3. 先跑仓库 CI 中的本地 Worker 与账户浏览器测试，随后在大陆测试网络使用测试账号验收 OTP/会话、D1、模型和地图；支付只在已授权沙箱验证，正式回跳、通知 URL 和开关保持原样。通过后再评估修改完整版链接。不移 DNS、不采购服务、也不对尚未验证的大陆可达性做承诺。

继续使用目前 Worker 时无需为 WeaveFox 新增 D1 迁移。没有批准的全栈入口或无法验证其出网时，大陆侧只能确认静态功能，不能承诺联网业务。
