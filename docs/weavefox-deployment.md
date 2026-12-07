# WeaveFox Pages 部署与全栈验收

## 构建和发布

- Node.js 24 运行 `npm run install:ci`，再运行 `npm run build:weavefox`。上传目录是 `dist/weavefox`，其中包含根目录 `index.html`、相对路径资源和本地菜谱图片。Codex Sites 继续使用 `npm run build`。同一检出目录要保留两个产物时，先构建 Worker，再构建 WeaveFox，因为 Worker 构建会重建 `dist`。
- GitHub Actions 的 **Deploy to WeaveFox** 在 PR 和 `main` 自动运行单元测试、类型检查、静态构建、5,000,000 字节 ZIP 校验和子路径浏览器测试。构建阶段用测试标记确认 Vite 环境变量没有进入产物。
- 创建另外一个 WeaveFox Pages 项目后，在 GitHub 的 **Settings → Secrets and variables → Actions** 中设置变量 `WEAVEFOX_PREVIEW_PUBLIC_ID`，并配置 Secret `WEAVEFOX_API_KEY`。从默认分支手动选择 `publish_preview=true` 可运行官方 `weavefox/pages@v1`。设置 `WEAVEFOX_AUTO_PREVIEW=true` 可让默认分支推送自动更新这个独立预览。发布凭据仅传给官方 Action。
- `kwrsenfkkh` 是受保护地址，预览上传会拒绝该 ID。静态测试通过也不会覆盖该地址。独立预览可用 WeaveFox 的旧版本回滚，Sites 发布和回滚使用其原有版本管理。

## 能力与 API 归属

WeaveFox 是静态站，不是主站镜像或同源代理。它运行原 Shike React UI 的访客模式：普通本地排餐、菜谱、采购勾选、基础营养目标估算、双语和本地备份。访客数据按站点来源隔离，菜单和采购仅可通过 JSON 备份手动转移。用户主动打开完整版时只传公开页面路径或导航片段，不自动传表单、位置、订单号、Cookie 或密钥。

| API / 路由 | 运行位置与原因 |
| --- | --- |
| `/api/auth/{otp,verify,logout,session}` | 完整版。应用使用 Supabase 邮箱 OTP、同源写入校验和 Worker 签发的 `__Host-shike_session`。WeaveFox 不共享 Cookie，不承接 Sites 平台 `/callback`，不转发平台身份标头。 |
| `/api/{account-data,history,locale,onboarding,onboarding/nutrition,profile,membership,memory,diet-logs,diet-insights,next-cycle,weight-records,weekly-optimization}` | 完整版。由原 D1 绑定验证身份、账户所有权和会员权限；不创建影子数据库。 |
| `/api/{plan,fitness,profile/check-recipes,diet-foods,config}`、`/api/diet-insights/explain` | 完整版。模型（含自带密钥）由 Worker 调用；健身餐生成/复算仍依赖 Worker。静态版不提供模型密钥表单，不请求线上 API。 |
| `/api/{places,google-places}`、`/api/procurement/{catalogue/[resource],premises,snapshot,advanced}` | 完整版。服务端保管高德/Google 密钥，执行配额和价格/门店查询；保留用户主动打开外部地图的功能，不伪造实时门店或价格。 |
| `/api/payments/{orders,webhook}`、`/payments/result` | 保持原路径、签名校验、订单落库与回跳来源。静态站不代发订单、不接收通知，也不改变支付开关。 |

## 大陆真实网络验收

先用实际目标网络（至少一条大陆宽带和一条移动网）验证现有完整版的 DNS、TLS、页面与 `/api/auth/session`，再用测试账号验证 OTP 到达率及云端读写。仅能访问静态首页不表示可访问后端。若能访问原站，继续走完整版链接，不需要新增服务。

如已有合规的 Cloudflare 中国网络/其他经批准的全栈入口，可采用 **独立全栈测试域名，整站同源运行**，而不是从 WeaveFox 浏览器跨域调用 API：

1. 先确认该入口支持 Workers、D1 绑定及所需外部服务的实际出网，且测试域名具备所需备案与访问授权。缺其中一项就不能原样迁移；普通大陆静态 CDN、普通站点托管或直接运行 `wrangler dev` 不是生产等价环境。
2. 在有权限的托管项目按 `npm run build` 生成 Worker，用隔离的 D1 应用 `drizzle/` 迁移，绑定服务端测试配置，配置测试域名的完整 UI 和 `/api/*` 在同一 HTTPS 来源。不要将公开或第三方传入的头当平台认证，也不要把正式 D1 导入预览。
3. 先跑仓库 CI 中的本地 Worker 与账户浏览器测试，随后在大陆测试网络使用测试账号验收 OTP/会话、D1、模型和地图；支付只在已授权沙箱验证，正式回跳、通知 URL 和开关保持原样。通过后再评估修改完整版链接。不移 DNS、不采购服务、也不对尚未验证的大陆可达性做承诺。

继续使用目前 Worker 时无需为 WeaveFox 新增 D1 迁移。没有批准的全栈入口或无法验证其出网时，大陆侧只能确认静态功能，不能承诺联网业务。

### 实测命令和通过标准

```powershell
node scripts/weavefox-release.mjs probe https://kwrsenfkkh.app.weavefox.cn
node scripts/weavefox-release.mjs probe https://meal-shike.website
```

探测只发匿名 HTTPS GET。它检查页面、访客会话、DeepSeek 和高德绑定，以及会员和历史 API 的未登录拒绝。工具报告 HTTP 状态，不跟随跳转，不读取账户数据，也不证明运行网络或供应商可用。应在拟上线来源复测，不能用主站通过替代 Pages 地址通过。

从大陆宽带和移动网分别记录测试地区、运营商、时间和版本。在移动端和桌面完成真实邮箱 OTP、有效会话、本人 Plus 权限、历史保存和另一设备读回，再核对一次足额预算内的 DeepSeek 实报 Token 及高德门店搜索。只使用已授权测试账号和测试数据。每项记录真实状态和耗时。未接通的接口、测试账号或网络标为未验收。生产支付继续按原沙箱方案验收。

### 2026-12-07 验证记录

| 项目 | 结果 |
| --- | --- |
| 本地检查 | 323 项项目测试和 4 项发布控制测试通过，TypeScript 和 ESLint 通过 |
| WeaveFox ZIP | 3,232,947 字节，本地 ZIP 工具生成。390×844 和 1280×800 下的相对资源、双语、本地排餐、采购持久化均通过 |
| WeaveFox 公开地址 | 执行环境探测首页和 `/api/config` 返回 404 |
| Sites 完整版 | 执行环境实测首页、访客会话和配置返回 200，会员及历史 API 返回 401。出口通过 Cloudflare trace 识别为马来西亚 |
| 大陆可达性与真实业务 | 缺少大陆实测点和具备同源 API 的 WeaveFox 测试入口。静态托管不具备 Worker/D1 绑定 |
| WeaveFox 发布 | 检查时仓库未配置 `WEAVEFOX_API_KEY`。本轮未运行上传 |

如果大陆实测表明现有完整版可达，直接沿用该入口即可，成本最低。如果不可达，优先验证可复用现有 Worker 和 D1 的合规同源 HTTPS 全站入口，先开隔离测试域名并在目标网络测通上游。只有代理无法稳定访问 Worker 或外部服务时，才评估在独立全栈托管迁移数据库和认证。WeaveFox 官方 ZIP 插件只负责静态发布。
