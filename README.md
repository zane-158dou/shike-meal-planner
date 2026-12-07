[README.md](https://github.com/user-attachments/files/35988373/README.md)
<div align="center">
  <img src="public/favicon.svg" width="88" height="88" alt="食刻 SHIKE Logo" />
  <h1>食刻 · SHIKE</h1>
  <p><strong>从今天吃什么，到如何吃得更健康、买得更合理。</strong></p>
  <p>AI-Powered Meal Planning · Fitness Nutrition · Smart Grocery Procurement</p>
  <p>
    <a href="https://beta.meal-shike.website/">ECS Beta 体验站</a> ·
    <a href="https://meal-shike.website/">原正式站</a> ·
    <a href="https://github.com/zane-158dou/shike-meal-planner/issues">反馈与建议</a>
  </p>
  <p>
    <img src="https://img.shields.io/badge/React-19-149ECA" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.9-3178C6" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Cloudflare-Workers%20%2B%20D1-F38020" alt="Cloudflare Workers and D1" />
    <img src="https://img.shields.io/badge/Alibaba%20Cloud-ECS-FF6A00" alt="Alibaba Cloud ECS" />
    <img src="https://img.shields.io/badge/AI-DeepSeek%20%2F%20Qwen-496C99" alt="AI providers" />
    <img src="https://img.shields.io/badge/Language-中文%20%7C%20English-548575" alt="Languages" />
  </p>
</div>

> 本 README 对应 2026 年 12 月 7 日的 `main` 代码基线（`a6435deaf2e6`）。文中「已实现」表示代码已进入主分支，不等同于两个线上环境均已部署、第三方服务均已开通或真实交易已通过验收。详见[当前发布状态](#当前发布状态与路线图)。

## 01 · 项目介绍

**食刻 SHIKE 是一款面向日常家庭用餐、个人健康管理和健身饮食的 AI 智能饮食规划 Web 应用。** 以手机端为主要使用场景，同时适配桌面端，将自然语言需求、个性化营养目标、菜谱、食材采购和实际饮食记录连接起来。

传统菜谱应用解决「怎么做」，外卖和电商应用解决「怎么买」。食刻希望解决从饮食决策到采购执行，再到复盘调整的整个过程：不仅推荐吃什么，还回答吃多少、需要买什么、到哪里买，以及实际吃得怎么样。

| 用户场景 | 食刻提供的能力 |
| --- | --- |
| 学生、上班族与独居人群 | 根据时间、预算、忌口和人数安排日常餐食，减少重复决策 |
| 家庭与多人用餐 | 多日排餐、份量换算、合并采购清单与食材复用 |
| 健身及健康管理人群 | 训练日营养目标、实际份量复算、七天优化与饮食洞察 |
| 中国及海外用户 | 根据采购地点选择高德或 Google Maps，马来西亚地区提供本地采购数据支持 |

## 02 · 产品使用流程

```mermaid
flowchart LR
    A[饮食需求与个人偏好] --> B[本地排餐或 AI 定制]
    B --> C[菜谱与营养核算]
    C --> D[按天确认菜单]
    D --> E[食材合并与采购清单]
    E --> F[门店查询与采购导航]
    F --> G[实际饮食打卡]
    G --> H[饮食洞察]
    H --> I[下一周期建议]
    I --> B
```

用户可以不登录直接使用基础功能；登录后可保存本人档案、历史记录和收藏。高级优化与分析能力通过服务端会员权益控制。

### 五大功能入口

| 导航 | 英文 | 功能定位 |
| --- | --- | --- |
| 今日 | Today | 查看当天或最近计划日的菜单、换餐及采购进度 |
| 规划 | Plan | 日常排餐、AI 定制、Fit 健身饮食、七天联合优化、菜谱库 |
| 采购 | Shop | 食材清单、标准食材检索、附近门店、区域报价及采购方案 |
| 记录 | Log | 实际饮食打卡、营养统计、饮食洞察与后续规划 |
| 我的 | Me | 邮箱登录、个人档案、历史与收藏、会员、语言及其他设置 |

上表英文为功能语义说明，实际导航文案以当前语言资源及界面为准。

## 03 · 核心功能

### 日常智能排餐与菜谱库

- 支持 1–8 人、1–7 天的日常用餐规划，按需选择早餐、午餐和晚餐。
- 结合预算、备餐时间、人数、饮食模式及明确排除食材，使用本地规则生成计划或按自然语言调用 AI。
- 内置 114 道常规家常菜谱及 5 道健身基础餐，共 119 道；双语映射覆盖 375 条烹饪步骤和 117 种菜谱食材名称（2026-12-05/06 仓库记录口径）。
- 支持按菜名、食材和分类检索，查看原料、用量及烹饪步骤，手动加入菜单、替换单餐、收藏和分享菜谱。
- 调整人数或换餐后重新计算采购需求；不影响其他餐次，保留仍有效的已购状态，对用量不足的项目提示重新确认。
- 本地排餐不依赖模型服务；AI 失败时保留原计划并反馈错误，不将本地结果冒充 AI 生成。

### AI 生成与约束验证

默认托管模型为 DeepSeek（配置见服务端）；同时支持通义千问及可选自带密钥模式。

| 层级 | 职责 |
| --- | --- |
| 需求理解 | 将自然语言、人数、餐次、偏好、时间等转化为结构化排餐需求 |
| 菜谱生成 | 本地检索优先；在支持的流程中使用 AI 补充结构化菜谱 |
| 服务端校验 | 检查餐次数量、格式、单位、份数、备餐时间及明确排除项 |
| 营养与采购 | 由确定性程序复算，而不是直接采用模型声称的营养和价格 |
| 用量管理 | 记录供应商实际报告的 Token、产品次数、并发与预算边界；未知用量不填零 |

### SHIKE Fit 2.0 · 健身营养规划

面向一般健康成年人，支持维护个人身体档案、目标（减脂、维持、增肌）、运动类型、训练频率、时长和强度、饮食偏好及可选经期照顾偏好。长期档案保存需用户主动授权。

营养规划的核心并非让 LLM 随意给出热量数字，而是结合能量估算、食品成分数据库及确定性份量调整：

1. 根据身体数据估算静息能量消耗及非训练活动消耗。
2. 根据具体训练日估算净活动热量，或者采用用户提供的设备活动热量；两种方式互为替代，不重复相加。
3. 按目标和餐次分配热量、蛋白质、碳水化合物与脂肪目标。
4. 优先匹配本地菜谱，必要时生成结构化菜谱；通过 USDA FoodData Central 可食部数据核算，调整实际份量并报告营养覆盖率、差异及缺失项。
5. 使用最终确认餐单的食材数量生成采购清单；换餐后重新核算。

自动运动热量采用 2024 Adult Compendium 的 MET 参考活动：

```text
净活动热量 (kcal) = (MET − 1) × 3.5 × 体重 (kg) × 时长 (min) / 200
```

训练模板支持逐日编辑、批量设置、复制、保存和复用。部分餐次的目标按该餐占比计算，不把一顿晚餐当作全天营养需求。缺失匹配或未称重食材不视为零热量。

相关文档：[Fit API](docs/fitness-api.md) · [食品成分数据来源](nutrition-data/source.json) · [营养覆盖质量](nutrition-data/quality.json) · [训练模板](docs/training-templates.md)

### SHIKE Fit Plus · 七天联合优化

不同于逐餐独立生成，七天优化从整个周期出发，结合硬约束与可调整的软目标，使用有界搜索及局部改进比较候选菜单。

| 优化维度 | 目标 |
| --- | --- |
| 营养匹配 | 降低餐次与周期营养目标偏差 |
| 采购预算 | 利用已确认地区、币种、规格和时效的报价估算成本 |
| 菜谱多样性 | 降低不必要的重复，改善周期搭配 |
| 食材复用 | 合理合并需求，减少不必要的重复采购 |
| 烹饪效率 | 平衡备餐时间和烹饪负担 |

用户可调整权重、比较基础方案与高级方案，并在确认前预览结果；只有确认成功后才替换当前菜单、保存历史并刷新采购清单。过敏、明确忌口、饮食模式等硬限制不可因优化而放宽。

七天优化本身使用本地食品成分数据及确定性算法，不调用 LLM、不扣产品 AI 次数；拥有独立计算限流。价格增强模式可查询采购数据，硬预算无完整可靠计价或无可行解时拒绝输出虚假的预算达标结果。算法是有界优化，不保证数学意义上的全局最优。

相关文档：[七天优化](docs/weekly-optimization.md) · [周预算优化](docs/weekly-cost-optimization.md) · [计算额度](docs/weekly-compute-config.md)

### 智能采购与食材清单

- 根据最终菜谱、用餐人数及份量自动汇总食材；统一常见别名和兼容单位，保留菜谱来源。
- 清单按食材类别组织，支持已买、家中已有、自定义食材、隐藏已购、复制及文本/打印等分享导出流程。
- 历史菜单支持复用，也支持仅将历史食材导入当前采购清单，不必恢复整个旧菜单。
- 支持中文、英文、马来语的标准食材检索；标准食材、商品规格和实际报价是不同数据层。即使无官方规格或当地报价，仍可把食材加入采购清单。
- Plus 支持地区报价快照、参考价、已知小计、覆盖率、库存抵扣、包装向上取整、损耗、有限范围的食材替换和单店/多店采购方案比较。

预算与实际价格严格区分。中国等缺少官方报价覆盖的地区可使用有依据的用户参考价；无价格数据、过期数据或不同币种不自动填零、不混算，也不将部分小计宣传为全篮最低价。

### 全球双地图与马来西亚采购数据

| 服务 | 使用场景 | 主要能力 |
| --- | --- | --- |
| 高德地图 AMap | 中国大陆采购 | 地址解析、周边搜索、门店展示、地图跳转与导航 |
| Google Maps | 海外采购 | Geocoding、Nearby/Text Search、门店卡片、外部地图与路线入口 |
| PriceCatcher | 马来西亚 | 官方门店名录、商品规格、采集价格、地区查询、同规格历史报价比较 |

地图 Auto 模式根据实际采购地点选择服务，亦支持手动切换；境内外按对应坐标系处理。浏览器定位需用户授权，位置不发送给 AI。地图服务不可用时保留外部地图导航入口，不生成虚构的门店、库存或路线。

马来西亚采购使用独立的 `shike-procurement-api` Worker 和 `shike-procurement-db` D1 数据库。通过 Python ETL 获取官方 PriceCatcher lookup 和价格记录，并进行版本审计、增量更新和读取校验；GitHub Actions 支持定期更新。缺失或失效时，门店目录可使用既有可信快照兜底，价格查询不得伪造结果。

**数据口径示例（2026-12-05，非全国覆盖率）：** 117/117 个菜谱食材名称具备三语词条，48/117 至少有一个官方候选规格，32/117 在 Selangor/Sepang 的 2026-11-22 至 2026-12-05 窗口有近期采价。实际可用覆盖率随地区、日期及数据版本变化。

相关文档：[双地图](docs/google-maps-integration.md) · [PriceCatcher 导入](docs/pricecatcher-import.md) · [自有采购服务](docs/owned-procurement.md) · [食材目录](docs/ingredient-catalogue.md) · [高级采购](docs/advanced-procurement.md)

### 饮食打卡、洞察与自适应规划

食刻区分**计划吃什么**与**实际吃了什么**。免费打卡可记录实际份量、外食、自定义食物、多条加餐和跳过餐次；营养统计优先采用食品成分库或用户确认的标签，未知项保持未知。

SHIKE Insights 的分析能力包括 7/30 天及高级 90 天/自定义周期趋势、实际营养摄入、历史目标对比、记录完整度、训练日与休息日观察、体重记录、七日移动平均及选择性脱敏导出。历史目标使用对应日期的确认快照，而非用当前目标倒推过去。

Plus 自适应规划从本人已保存的 7/30 天真实打卡中提取满足样本和覆盖要求的观察，生成可接受或拒绝的下一周期软参数建议。接受建议仅修改新一轮规划草稿，不自动修改身体档案、长期偏好或当前菜单。高级 AI 周报需要独立开关和用户明确同意，采用受控的聚合观察输入，不用于诊断。

相关文档：[饮食打卡](docs/diet-log.md) · [饮食洞察](docs/diet-insights-foundation.md) · [下一周期规划](docs/next-cycle-planning.md) · [洞察数据政策](docs/diet-insights-data-policy.md)

### 个人中心、双语与新手引导

| 模块 | 功能 |
| --- | --- |
| 食刻账号 | 独立 Supabase Email OTP 登录，服务端会话管理；不依赖 GitHub 或 Sites 账号 |
| 云端资料 | 经授权保存个人偏好、健身档案、营养快照、历史餐单、收藏与采购进度，按账号隔离 |
| 饮食记忆 | 用户主动管理及确认的饮食偏好；支持历史复用，不自动推断敏感属性 |
| 游客模式 | 使用本地存储保存计划与采购清单，可导出/恢复备份；可明确授权迁移至账号 |
| 国际化 | 简体中文 / English 即时切换，集中词条、双语内置菜谱、食材展示和英文标题排版；历史原文不被自动覆盖 |
| 新手引导 | 双语欢迎页、目标选择、实际组件 Spotlight、任务卡、帮助重播；访客本地保存、账号进度 D1 同步 |

手机优先的界面包含任务导向底部导航、今日餐卡、全屏菜谱详情、固定主操作及便于触屏的采购清单；桌面提供相同业务功能和更宽视口的布局。新增引导与部分高级能力可通过功能开关控制。

[用户档案](docs/personal-profile.md) · [历史同步与记忆](docs/history-sync-memory.md) · [邮箱认证](docs/email-auth.md) · [国际化规范](docs/i18n-style-guide.md) · [新手引导](docs/onboarding-system.md) · [设计规范](DESIGN.md)

### 界面展示

<table>
  <tr>
    <td align="center" width="55%"><b>桌面端 · 中文欢迎引导</b></td>
    <td align="center" width="45%"><b>移动端 · English Spotlight</b></td>
  </tr>
  <tr>
    <td align="center"><img src="docs/evidence/onboarding/desktop-welcome-zh-CN.png" alt="桌面端中文欢迎引导" width="100%" /></td>
    <td align="center"><img src="docs/evidence/onboarding/mobile-planner-spotlight-en.png" alt="移动端英文 Spotlight 引导" width="65%" /></td>
  </tr>
</table>

以上为仓库中保留的本地验收截图，并非两个线上站点的实时截图。

## 04 · 商业模式与支付宝接入

### Free / Plus 权益

| 功能 | Free | Plus |
| --- | :---: | :---: |
| 本地日常排餐、菜谱、清单及地图导航 | ✓ | ✓ |
| 基础 Fit、单餐份量优化、训练记录 | ✓ | ✓ |
| 账号档案、历史、收藏、饮食打卡及原始数据导出 | ✓ | ✓ |
| 托管 AI 成功生成次数 / 日 | 3 | 20 |
| 托管 AI 成功生成次数 / 月 | 10 | 100 |
| 消费者 AI 并发数 | 1 | 3 |
| 七天联合优化及高级权重 | — | ✓ |
| 营养与采购成本联合优化 | — | ✓ |
| 高级采购模拟与方案比较 | — | ✓ |
| 高级饮食洞察及下一周期建议 | — | ✓ |
| 拟销售会员商品 | 免费 | ¥7.99 / 30 天 |

额度以 `lib/entitlements.ts` 及部署配置为准。日/月配额以 UTC+8 计算；平台全站预算、并发、模型和独立计算池可能先触发限制。本地算法与 BYOK 不消耗托管 AI 产品次数。高级分析与原始数据访问权分离。实际支付入口、试用活动及功能开关以目标环境显示和服务端权益为准；本文不承诺未核验的免费试用期限。

Developer 是内部独立、可撤销的测试授权，不是面向消费者的第三种付费套餐。启用独立请求池后可豁免个人产品次数，但仍受独立池、全站、Token、并发及成本约束，不因开发身份自动获得管理权限。

### Alipay Vibe Pay · AI 应用收款

项目已接入支付宝 AI 付网页应用收款适配器，用于销售 30 天 Plus 权益。用户主动下单，到期后可手动续购，不自动续费。

```mermaid
sequenceDiagram
    participant U as 用户浏览器
    participant S as SHIKE 服务端
    participant D as 订单与权益数据库
    participant A as 支付宝
    U->>S: 选择 Plus 并提交购买请求
    S->>D: 校验身份与 SKU，创建或复用订单
    S->>A: 服务端签名的网页收款请求
    A-->>U: 支付宝收银台
    A-->>S: 异步支付通知
    S->>A: 必要时主动签名查单
    S->>D: 验签、金额/商户/订单核验及幂等处理
    S-->>U: 查询订单结果与会员权益
```

- 电脑端正式支付使用 `alipay.trade.page.pay`；移动浏览器正式支付使用 `alipay.trade.wap.pay`。
- 固定服务端商品、金额和币种；订单、事件和有效订阅通过 D1 管理。前端回跳不能作为支付成功或会员发放依据。
- 支持已签名的交易查询、异步通知及退款后的权益核对；重复通知不重复授予权益。
- 当前 ECS 代码已支持 `disabled` 或 `production`，正式模式必须绑定精确批准的 ECS 域名及独立生产凭据；公开 ECS 不接受 `sandbox`，官方沙箱仅保留本地隔离验收。切换前须处理历史沙箱订单并按部署流程备份。
- **正式收款可用性尚未在本次 README 核验中确认。** 需商户签约、对应网页支付产品授权、生产密钥和域名配置，并完成真实支付、查单、通知、Plus 生效和退款核对。不得把已合入的支付代码视为已收款成功。

[支付接入文档](docs/alipay-web-pay.md) · [最新 ECS 正式支付约束提交](https://github.com/zane-158dou/shike-meal-planner/commit/69acbc9cca0c) · [会员和成本控制](docs/membership.md)

部分旧文档仍描述历史的支付关闭/公开沙箱阶段；有关 ECS 允许模式、支付端点与上线边界，应以当前主分支的 `deployment/ecs/edge.mjs`、`lib/payment-service.ts` 和 `lib/alipay-web.ts` 为准。

## 05 · 技术架构

食刻以共享业务逻辑为核心，将 UI、确定性规划引擎、API、数据持久化和外部服务解耦。当前支持原 Cloudflare Worker/Sites 全栈运行方式、香港 ECS 独立全栈运行方式以及有限能力的静态构建。

```mermaid
flowchart TB
    UI[React / TypeScript 响应式 Web] --> API[Next.js 风格 API / Vinext Worker]
    UI --> LOCAL[浏览器本地工作区]
    API --> MEAL[本地菜谱与排餐]
    API --> FIT[Fit 营养核算与份量优化]
    API --> WEEK[七天联合与采购优化]
    API --> AUTH[账号 / 会话 / 会员]
    API --> LOG[饮食记录与洞察]
    MEAL --> RECIPE[内置菜谱]
    FIT --> NUT[USDA 食品成分数据]
    WEEK --> NUT
    AUTH --> DB[(业务 D1 / ECS SQLite)]
    LOG --> DB
    API --> LLM[DeepSeek / 通义千问]
    API --> MAP[高德 / Google Maps]
    API --> SUPA[Supabase Email OTP]
    API --> PAY[支付宝 Vibe Pay]
    API --> PROC[独立采购 Worker]
    WEEK --> PROC
    PROC --> PDB[(采购 D1)]
    ETL[PriceCatcher ETL] --> PDB
```

### 技术栈

| 层级 | 技术与用途 |
| --- | --- |
| 前端 | React 19、TypeScript 5.9、Next.js 风格 App Router、Tailwind CSS 4、Lucide、Recharts |
| 构建 | Vinext、Vite、Node.js（最低 22.13，CI 使用 Node 24） |
| API | Worker 运行时、结构化 TypeScript 路由及 Zod 等数据校验 |
| 业务数据库 | Cloudflare D1、Drizzle ORM、SQL 增量迁移；ECS 中由 Miniflare 提供 D1 兼容的持久 SQLite |
| 身份认证 | Supabase Email OTP、食刻服务端会话及账号级数据隔离 |
| 模型服务 | DeepSeek、通义千问；服务端配置、请求限流与 Token 审计 |
| 算法与数据 | 规则排餐、营养复算、份量优化、有界周优化、USDA FoodData Central、MET 参考表 |
| 采购数据 | 马来西亚 PriceCatcher、Python ETL、独立 Cloudflare Worker/D1 |
| 地图与支付 | AMap、Google Maps、Alipay Vibe Pay |
| 部署与交付 | 原 Sites/Cloudflare Worker；Alibaba Cloud ECS、Docker、Caddy、systemd；GitHub Actions；可选 WeaveFox 静态预览 |
| 测试 | Node 原生测试、TypeScript、ESLint、SQL 迁移回归、Playwright 浏览器测试、容器 smoke test |

### 数据与权限边界

- 业务 D1 保存账号会话、经授权的档案、历史餐单、饮食记录、营养快照、会员与订单、用量及引导进度；采购 D1 保存公共门店、商品、价格和导入审计。两库分工明确。
- ECS 与原 Sites 使用各自的业务数据库及服务端配置；不能假设跨域 Cookie、账号应用数据、历史订单或会员权益自动同步。若需要迁移，须另行设计经授权的数据迁移与身份映射流程。
- 付费权益由服务端会话及有效订阅/授权决定，不信任浏览器声明。请求采用并发保护、版本核验与原子预留，避免重复扣量和跨账号结果写入。
- 模型、地图服务端和支付私密凭据仅运行时读取。仅允许将明确受域名/API 限制的公开 Embed Key 提供给浏览器。
- AI 使用必要的派生营养目标和偏好，不应向模型传送原始身体档案、支付秘密或定位信息；自由文本中的用户主动输入需自行注意隐私。
- 数据导出、删除和饮食记录的访问不被会员付费墙阻挡。原始数据及新手进度按本人账号隔离。

[账号数据政策](docs/account-data-policy.md) · [AI 用量](docs/ai-usage.md) · [开发者权限](docs/developer-permissions.md) · [地图成本](docs/map-api-usage.md)

## 06 · 多环境部署

| 环境 | 地址 / 入口 | 角色及边界 |
| --- | --- | --- |
| 香港 ECS Beta | [beta.meal-shike.website](https://beta.meal-shike.website/) | 独立全栈环境，支持完整业务架构及正式支付接入配置；主要用于部署迁移、国内网络及业务验收 |
| 原正式站 | [meal-shike.website](https://meal-shike.website/) | 原 Sites/Cloudflare 全栈入口；版本与 ECS 独立，不能假设实时同步 |
| WeaveFox Pages | 独立可选静态预览 | 本地排餐、菜谱、清单、基础营养目标和备份；不替代全栈登录、联网 AI、云数据、实时门店或支付 |
| 本地开发 | `npm run dev` / `npm start` | 本地构建、开发和可丢弃数据库测试 |

### ECS Beta 独立发布链路

```mermaid
flowchart TD
    A[GitHub main] --> B[GitHub Actions 验证]
    B --> C[类型检查 / 容器构建 / 迁移与 Smoke Test]
    C -->|验证通过| D[shike-ecs-beta-release]
    D --> E[ECS systemd timer 拉取目标 SHA]
    E --> F[本机构建 / 兼容性检查 / 数据备份]
    F --> G[Docker + Miniflare Worker]
    G --> H[健康检查]
    H -->|成功| I[Caddy HTTPS 公网入口]
    H -->|失败| J[恢复上一版及升级前快照]
    G --> K[(独立持久 SQLite)]
```

ECS 由 Caddy 提供 TLS，Docker 承载 Worker，Miniflare 使用持久化本地 D1/SQLite。宿主机挂载业务数据库与证书，容器重建不等于删除用户数据。GitHub Actions 验证后更新发布分支；实际服务器版本由 systemd 轮询、构建、迁移和健康检查决定。ECS 保留当前与上一版镜像及最近三次离线升级快照；回退需考虑数据库迁移兼容性。

开发者修改 UI 或业务代码时，建议使用功能分支提交 PR，CI 审核通过后合入 `main`，由现有工作流进入 ECS 发布链路。不要直接修改服务器运行容器内的源码，也不要通过 README 改动发布配置、DNS 或生产密钥。

### 中国大陆访问状态

香港 ECS 的独立部署是为了减少原 Sites 公网入口在中国大陆的访问障碍，并承载完整同源服务。PR #46 记录的大陆探针曾对原站及 Sites 入口返回 403，而马来西亚对照探针能够访问相关 API。不能因此断言所有网络均失败或新 ECS 已在全国可用。

**大陆可访问性需在目标移动、联通、电信及真实手机浏览器中复测**，包括首页、登录验证码、AI、历史、采购地图、支付页面及服务端供应商连通性。ECS 容器/CI 验证成功不等于真实移动网络和正式支付全部通过。

[独立 ECS 部署及回滚](docs/ecs-beta-deployment.md) · [ECS 发布工作流](.github/workflows/deploy-ecs-beta.yml) · [独立静态发布及大陆探测记录](docs/weavefox-deployment.md) · [GitHub Actions](https://github.com/zane-158dou/shike-meal-planner/actions)

## 07 · 仓库结构

```text
shike-meal-planner/
├── app/                   # 页面、App Router、服务端 API、支付结果页
│   └── api/               # 排餐、健身、账号、采购、洞察、会员、支付等
├── components/            # 业务界面、移动导航、表单、图表、引导和通用组件
├── lib/                   # 排餐、营养、优化、认证、权限、支付等核心逻辑
├── hooks/                 # 前端共享 Hooks
├── locales/               # 中文和英文集中语言资源
├── data/                  # 项目数据资源
├── nutrition-data/        # 食品成分数据、来源与覆盖质量
├── db/                    # 数据库相关定义
├── drizzle/               # 业务数据库迁移（0000–0020）
├── procurement/           # 独立采购 Worker、D1、ETL 和食材映射
├── worker/                # 原 Worker 全栈运行入口
├── weavefox/              # 独立静态预览构建入口
├── deployment/ecs/        # ECS 容器、Caddy、systemd、发布和 smoke test
├── payment-sandbox/       # 隔离支付测试资源
├── public/                # Logo、图像与静态资源
├── scripts/               # 构建、导入与运维脚本
├── tests/                 # 单元、集成、浏览器、部署回归测试
├── docs/                  # 架构、API、数据、验收和部署文档
├── .github/workflows/     # CI、ECS、WeaveFox 及采购数据更新
├── .openai/               # 原 Sites 部署身份与配置
├── .env.example           # 环境变量配置参考
├── PRODUCT.md             # 产品定位与设计约束
├── DESIGN.md              # UI / UX 设计规范
└── package.json           # 依赖、构建和测试命令
```

### 关键算法与服务模块

| 文件 / 目录 | 职责 |
| --- | --- |
| [`lib/meal-engine.ts`](lib/meal-engine.ts) | 本地菜谱检索、约束排餐、换菜及食材合并 |
| [`lib/fitness.ts`](lib/fitness.ts)、[`lib/exercise-energy.ts`](lib/exercise-energy.ts) | 健身目标、训练日及净活动能量估算 |
| [`lib/fitness-planning.ts`](lib/fitness-planning.ts) | 健身餐单生成、替换和服务端校验 |
| [`lib/nutrition-engine.ts`](lib/nutrition-engine.ts)、[`lib/nutrition-optimizer.ts`](lib/nutrition-optimizer.ts) | 食物营养匹配、确定性复算及份量调整 |
| [`lib/weekly-optimizer.ts`](lib/weekly-optimizer.ts)、[`lib/weekly-cost.ts`](lib/weekly-cost.ts) | 七天菜单、多目标搜索和采购成本模型 |
| [`lib/diet-insights.ts`](lib/diet-insights.ts)、[`lib/diet-insights-store.ts`](lib/diet-insights-store.ts) | 实际饮食统计、历史目标证据与洞察 |
| [`lib/entitlements.ts`](lib/entitlements.ts)、[`lib/weekly-usage.ts`](lib/weekly-usage.ts) | 套餐、独立计算与开发者权限/限额 |
| [`lib/alipay-web.ts`](lib/alipay-web.ts)、[`lib/payments.ts`](lib/payments.ts)、[`lib/payment-service.ts`](lib/payment-service.ts) | 支付请求、验签、订单与权益处理 |
| [`procurement/worker.mjs`](procurement/worker.mjs)、[`procurement/etl.py`](procurement/etl.py) | 公共采购 API 与官方数据同步 |
| [`deployment/ecs/`](deployment/ecs/) | 独立 ECS 运行环境及自动发布 |

### 主要 API

| 路径 | 业务能力 |
| --- | --- |
| `/api/config` | 当前环境能力和公开配置状态 |
| `/api/plan`、`/api/fitness` | 本地/AI 排餐、健身规划、换餐及营养复算 |
| `/api/weekly-optimization` | 高级周期优化预览 |
| `/api/places`、`/api/google-places` | 双地图地址和门店查询 |
| `/api/procurement/catalogue/[resource]`、`/api/procurement/premises` | 食材、商品、价格和门店目录 |
| `/api/procurement/snapshot`、`/api/procurement/advanced` | 采购报价快照及高级采购方案 |
| `/api/auth/otp`、`/api/auth/verify`、`/api/auth/session`、`/api/auth/logout` | 邮箱认证及会话 |
| `/api/profile`、`/api/history`、`/api/memory` | 档案、历史、饮食记忆 |
| `/api/diet-logs`、`/api/diet-foods`、`/api/weight-records` | 实际摄入和体重记录 |
| `/api/diet-insights`、`/api/diet-insights/explain`、`/api/next-cycle` | 洞察、可选 AI 解读与下一周期建议 |
| `/api/membership` | 会员权益及产品额度 |
| `/api/payments/orders`、`/api/payments/webhook` | 支付订单和异步通知 |
| `/api/locale`、`/api/onboarding`、`/api/onboarding/nutrition` | 语言偏好与引导进度 |
| `/api/account-data` | 本人账号数据管理 |
| `/healthz` | ECS 运行层健康探测（并非通用业务 API） |

具体 HTTP 方法、鉴权、请求字段及限流规则以路由实现和 `docs/` 为准。

## 08 · 本地开发与配置

### 快速开始

需要 Node.js **22.13+**（建议使用与 CI 一致的 Node 24）、npm 和 Git。

```bash
git clone https://github.com/zane-158dou/shike-meal-planner.git
cd shike-meal-planner
npm install
npm run dev
```

打开终端输出的本地地址；便携开发模式默认使用 5173 端口。基础本地排餐无需模型或地图密钥。完整账号、云历史、真实模型、增强地图与支付需分别配置后端服务和独立测试数据库。

```bash
npm run build       # 构建完整 Worker 与客户端资源
npm start           # 本地预览构建后的 Worker，不执行线上发布
npm run build:weavefox  # 可选静态构建，输出 dist/weavefox
```

### 环境变量

使用 `.env.example` 与各部署文档作为配置入口。以下仅列功能相关变量名，不提供实际密钥或生产配置值。

| 类别 | 主要变量 |
| --- | --- |
| 邮箱认证 | `SUPABASE_URL`、`SUPABASE_PUBLISHABLE_KEY`、`SUPABASE_SECRET_KEY`、`AUTH_RATE_SECRET` |
| AI | `DEEPSEEK_API_KEY`、`DASHSCOPE_API_KEY` |
| 地图 | `AMAP_WEB_KEY`、`GOOGLE_MAPS_SERVER_KEY`、`GOOGLE_MAPS_EMBED_KEY` |
| 地图额度 | `GOOGLE_NEARBY_DAILY_LIMIT`、`GOOGLE_TEXT_SEARCH_DAILY_LIMIT`、`GOOGLE_GEOCODING_DAILY_LIMIT`、`GOOGLE_MAPS_RATE_LIMIT_PER_MINUTE` |
| 自有采购 | `SHIKE_PROCUREMENT_API_ORIGIN` |
| AI 保护 | `AI_DAILY_REQUEST_LIMIT`、`AI_DAILY_BUDGET_CNY_E8`、`AI_MAX_CNY_E8_PER_TOKEN` 等服务端策略变量 |
| 可选 AI 洞察 | `INSIGHTS_AI_ENABLED` |
| 支付 | `SHIKE_PAYMENT_MODE`、`AIPAY_SITE_ORIGIN`、`AIPAY_APP_ID`、`AIPAY_SELLER_ID`、`AIPAY_PRIVATE_KEY`、`AIPAY_ALIPAY_PUBLIC_KEY` |

ECS 使用受权限保护的 `/opt/shike-beta/runtime.env`；Sites 使用对应环境的运行时 Secrets。不同部署环境应分离凭据和数据库。**禁止提交私钥、服务端 API Key、SMTP 密码、数据库快照、生产用户数据及 `.env` 实际配置。** 沙箱与正式密钥不得混用；ECS 配置仅允许 `disabled` 或符合生产安全约束的 `production`。

所有数据库迁移应在隔离环境先验证，生产执行前备份。最新业务迁移为 `drizzle/0020_account_onboarding.sql`；采购数据库采用独立迁移。不要删除迁移文件或直接用另一环境数据库覆盖现有数据库。

### 回归测试

```bash
npm test
npm run typecheck
npm run lint
npm run build
```

浏览器测试使用 Python 3.11+ 和 Playwright，先启动隔离本地 Worker，再运行项目对应的测试脚本：

```bash
python -m pip install playwright
python -m playwright install chromium
python tests/shike-e2e.py
```

真实模型及真实地图验证独立执行，可能产生外部服务费用；须配置获授权的测试凭据。

```bash
npm run test:fitness:live
npm run test:maps:live
```

仓库已有 `ci.yml`、`deploy-ecs-beta.yml`、`deploy-weavefox.yml` 与 `pricecatcher-update.yml` 工作流，分别覆盖综合回归、ECS 独立发布、静态构建/受控发布及采购数据更新。CI 和本地受控测试不代替真实供应商与生产环境验收。

## 09 · 当前发布状态与路线图

截至本 README 的代码基线，已合入主要功能及独立 ECS 发布代码。最近的变更集中在移动端操作、商业化、全局双语、新手引导、独立全栈部署和支付。

| 领域 | 当前代码状态 | 外部 / 发布验收 |
| --- | --- | --- |
| 基础规划、菜谱及采购清单 | 已合入 | 逐环境验证核心业务 |
| Fit 2.0、MET、份量优化及打卡 | 已合入 | 实际 AI 生成与用户资料同步复测 |
| 周期联合优化、成本和高级采购 | 已合入 | 真实区域报价覆盖、异常处理、权益复测 |
| 个人档案、历史、会员及洞察 | 已合入 | 真实 OTP、跨设备和账号隔离验收 |
| AMap / Google Maps / PriceCatcher | 已合入 | 各环境密钥、实时服务及地区可用性验收 |
| 中英文、移动端及新手引导 | 已合入 | 手机真机与登录态完整验收 |
| ECS 独立全栈与发布自动化 | 已合入；容器验证工作流通过 | 确认线上 SHA、健康状态、目标网络可达性 |
| Alipay 正式 PC / WAP 接入 | 已合入，含正式 ECS origin 与沙箱隔离约束 | 商户授权及真实支付闭环仍需确认 |
| WeaveFox 静态构建 | 已合入，支持独立验包 | 不作为完整后端替代；不承诺已经对外发布 |

最近关键变更与证据：[#41 支付接入](https://github.com/zane-158dou/shike-meal-planner/pull/41)、[#44 双语完整化](https://github.com/zane-158dou/shike-meal-planner/pull/44)、[#45 新手引导](https://github.com/zane-158dou/shike-meal-planner/pull/45)、[#46 独立静态构建与访问探测](https://github.com/zane-158dou/shike-meal-planner/pull/46)、[#47 ECS 独立部署](https://github.com/zane-158dou/shike-meal-planner/pull/47)、[#48 ECS 发布合并](https://github.com/zane-158dou/shike-meal-planner/pull/48)。PR #47 记录本地 323 项基线测试、类型检查和部署回归通过；最新主分支的 ECS 验证/发布工作流见 [Actions #47848975275](https://github.com/zane-158dou/shike-meal-planner/actions/runs/47848975275)。具体综合 CI 结果以 Actions 实时状态为准。

后续优先级：

- [ ] 完成香港 ECS 在中国大陆真实手机和宽带网络的访问验收，确认登录、AI、地图、历史等全栈功能。
- [ ] 完成支付宝正式商户产品权限核验及实际支付、通知、查单、权益与退款闭环验收。
- [ ] 完善 ECS / 原 Sites 的发布策略、运行监控、故障告警及经授权的数据迁移方案。
- [ ] 继续提升手机端操作体验、iOS/Android 真机兼容性及双语长尾文案。
- [ ] 扩展采购食材和价格数据覆盖，并完善新手引导、用户反馈与会员转化流程。

以上为项目演进建议与验收待办，不是已上线功能公告。当前不宣称已接入真实商品下单、自动扣款、全国实时库存、全国最低价或具有临床用途的营养处方。

## 10 · 数据来源、使用边界与贡献

食刻使用 [USDA FoodData Central](https://fdc.nal.usda.gov/)、[2024 Adult Compendium](https://pacompendium.com/)、[Malaysia PriceCatcher](https://data.gov.my/)、[高德开放平台](https://developer.amap.com/)、[Google Maps Platform](https://developers.google.com/maps)、[DeepSeek API](https://api-docs.deepseek.com/)、[阿里云百炼](https://help.aliyun.com/zh/model-studio/) 和 [支付宝 AI 付](https://aipay.alipay.com/) 等第三方数据或服务。数据覆盖、许可及版本详见各模块文档与第三方原始条款；旧导入的个人菜谱可能保留 Mealie 来源信息。

食刻提供饮食规划、营养估算和采购辅助，不替代医生、营养师或其他专业医疗服务。食材过滤不能证明加工配料、交叉污染、清真认证或过敏安全；门店采价不是实时库存、成交价格或购物承诺。

欢迎通过 [Issues](https://github.com/zane-158dou/shike-meal-planner/issues) 提交问题和功能建议，或通过 [Pull Requests](https://github.com/zane-158dou/shike-meal-planner/pulls) 贡献。提交前请运行对应测试，新增服务端功能应包含账号隔离、错误处理、迁移、权限及必要的移动端回归；涉及付费服务、真实数据或生产部署需明确授权。不应在贡献中包含个人数据或密钥。

<div align="center">
  <strong>食刻 SHIKE</strong><br />
  Plan Better. Eat Better. Shop Smarter.<br />
  <a href="https://beta.meal-shike.website/">体验 ECS Beta</a> · <a href="https://meal-shike.website/">访问原正式站</a>
</div>
