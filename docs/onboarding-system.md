# 食刻新手引导

## 仓库审计与集成边界

基线：`57d6084`，功能分支 `feature/onboarding-system`。主站是 Next App Router / React，使用 Vinext、Vite 和 Cloudflare Worker 构建；`/` 由 `ShikeApp` 渲染，桌面和移动共享 hash 导航。没有独立营养分析页面：真实结果位于 `#plan`，目标预览位于 `#fit`。`#mine` 为个人页，档案编辑保留原账户对话框。WeaveFox 是独立静态产物，不挂载账户引导。

全局语言真源为 `I18nProvider` 和 `locales/{zh-CN,en}.json`，复用原生 `ShikeDialog`、现有颜色/字号 token 和品牌图片。已有基础组件无法直接处理数据驱动的跨视图遮罩；Driver.js 简洁，但会引入额外依赖，Shepherd.js 的许可需额外核对，React Joyride 则需额外验证 React 19 与原生对话框协调。此处复用浏览器原生焦点约束，以小型定位器配合 `ResizeObserver`、`MutationObserver` 和有界目标等待；不新增第三方引导依赖或遥测。

Supabase 提供邮箱 OTP 身份验证；主站自己的认证会话、账户与业务数据由 Cloudflare `DB` D1 存储。采购目录另有独立部署，不用于保存引导。Free、付费 Plus、试用、开发和测试权限以服务端现有产品权益为准，不由引导判断或授予后端权限。

## 用户路径与展示逻辑

- 欢迎页：品牌、健身、规划、采购，可跳过、刷新继续、即时切换语言。产品预览来自本地运行的真实工作台，未包含账户资料；不会为欢迎页执行 AI、附近搜索或申请定位。
- 健身：健身档案 → 营养目标 → AI 规划 → 营养分析 → 饮食打卡。
- 健康：饮食偏好 → AI 规划 → 营养分析 → 饮食打卡。
- 预算：普通规划预算 → AI 规划 → 采购清单 → 附近门店。
- 日常：AI 规划 → 当前食谱 → 采购清单 → 附近门店。探索模式不主动弹功能导览。
- 场景步骤通过 `tours`、`journeys`、`taskTour` 配置。首次进入合格场景可主动提示；推荐路径也可通过「继续个性化引导」逐段进入，不自动连跳或执行目标控件。缺少目标时提示前置条件。帮助中心支持重播、重开清单、修改目标和查看会员详情。
- 一日 AI 规划成功后，回到普通规划可看到七天规划的 Plus 行内提示。它复用当前会员响应；仅开放购买、无有效 Plus 权益的普通 Free 用户适用，不带价格、次数或试用承诺。同浏览器标签页会话最多一条；已展示冷却 1 天，关闭或打开详情冷却 30 天。暂无其他推荐触发场景。

## 状态模型与 API

`lib/onboarding.ts` 定义状态、命令白名单、访问路径和任务进度。游客使用 `shike.onboarding.v1`；账户用 `account_onboarding`，以 `auth_accounts.id` 作主键并级联擦除。后台按命令重放 CAS 防止覆盖并发写入，真实任务首次完成只增不减。旧账户由迁移按当时已有的业务记录判定；重播只清除可重播的展示状态，保留已验证任务和原业务数据。

| 方法 | 说明 |
| --- | --- |
| `GET /api/onboarding` | 读取当前账户的 `{state, returning}`；无状态时进行新账户初始化。 |
| `POST /api/onboarding` | 接收白名单命令，包括欢迎翻页、目标选择、游标、跳过、显示设置和匿名合并。最大 4 KiB；不接收客户端 `completedTasks`。 |
| `POST /api/onboarding/nutrition` | 提交当前账户的 `{planId, version}`，验证持久化版本具备真实核算数据后记录浏览里程碑。 |

读取与更新均用可信认证会话定位数据；`X-Shike-Expected-Account` 用于防止换号后的迟到请求，不是身份凭据。写操作要求同源 JSON，响应 `no-store`。账户上线后先读服务器，再合并匿名展示偏好；成功后删除已迁移的匿名状态。跨设备恢复以服务器状态为准；窗口聚焦、恢复网络或真实业务回调会刷新账户状态。失败期间核心界面可继续使用；未同步的账户命令只在当页内存保留，不将账户偏好写入游客存储。

### 里程碑依据

| 任务 | 完成依据 |
| --- | --- |
| 档案 | 服务端保存了有效的饮食/健身档案，而不是昵称、地图偏好或未经同意的草稿。 |
| AI 计划 | 服务端校验的真实 AI 结果；本地方案、生成失败和系统自带菜单不计。 |
| 营养 | 有有效报告的营养标题进入当前视口；登录用户由服务端再检查本人历史版本。浏览器实际阅读行为无法由服务端独立证明。 |
| 采购 | 游客在真实工作区保存了由实操创建的非空清单；账户由原生餐单历史保存事务提供清单证据。仅打开清单或复制、导入旧清单不计。 |
| 找店 | 真实附近搜索返回至少一条正规化门店；请求失败、空结果、地理编码或外链导航不计。 |
| 打卡 | 服务端成功保存 `consumed` 记录；删除和跳过不计。 |

状态区分未开始、进行中、已完成、跳过及不适用。进度排除不适用项，不把跳过算作真实完成。引导状态不会存入档案、餐单内容、地址、定位、密钥、凭证或支付数据。

## 扩展与验证

1. 在 `lib/onboarding.ts` 增加稳定的 tour ID、目标视图、锚点与步骤。用 `data-tour` 绑定实际组件，而不是构造演示元素。
2. 两个 locale JSON 增加完全一致的 key 和插值参数。英文标题用 Title Case，描述用 Sentence Case。
3. 如果该步骤需要里程碑，先定位真实成功回执或经过验证的业务事务。不要让客户端命令写入已完成事实。
4. 本地运行 `npm run typecheck`、`npm run lint`、`npm test`、`npx --no-install drizzle-kit check`、`npm run build`。低资源环境可改用 `node --experimental-strip-types --test --test-concurrency=3 "tests/*.test.ts"`。
5. 预览本地 Worker（使用临时 D1，先应用全部迁移，再用构建产物启动 Wrangler），设置 `SHIKE_E2E_URL` 后运行 `python tests/onboarding-browser.py`。`SHIKE_ONBOARDING_EVIDENCE=1` 保存截图；`--capture-assets` 重新采集预览。不要使用生产 AI、地图密钥或支付账户。CI 先运行默认开启的导览用例，再以五项开关全关的构建运行原有业务用例。

## 部署与回滚

- 构建期开关：`NEXT_PUBLIC_SHIKE_ONBOARDING_WELCOME`、`NEXT_PUBLIC_SHIKE_ONBOARDING_TOURS`、`NEXT_PUBLIC_SHIKE_ONBOARDING_CHECKLIST`、`NEXT_PUBLIC_SHIKE_ONBOARDING_HELP`、`NEXT_PUBLIC_SHIKE_ONBOARDING_PLUS`；设为 `0` 关闭，默认开启。
- 审批后，用项目既有 D1 迁移流程对目标环境应用 `drizzle/0020_account_onboarding.sql`。先在非生产环境验证从 `0019` 升级、级联删除和认证接口，再发布 Worker；不创建新绑定或改变现有密钥。确认主站和选中的 D1 环境一致。
- 回滚首选关闭开关重新构建，或回退至前一 Worker；保留新增表和迁移记录，不回滚账户业务数据，不手动删表。关 UI 不阻止已部署 Worker 记录经验证的里程碑。
- 已知边界：旧数据不能证明用户看过某个页面或曾得到过非空地图结果，不补填此类历史里程碑。匿名业务完成不迁移为账户事实；无主账户的游客业务仍在设备上。Chromium 视口回归不等同于真机 iOS Safari、Android Chrome 或生产外部 API 验收。
