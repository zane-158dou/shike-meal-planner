# 食刻 · SHIKE

**把用餐计划变成食材清单，再用高德地图找到附近的采购地点。**

食刻是面向家庭日常采购的独立 Web 应用，也是「阿里黑客 song」项目的高德地图首版。它提供可直接使用的本地菜谱规划、食材汇总与采购勾选，并可选连接 AI 模型和高德 Web 服务。

- **已部署 Site：** <https://shike-amap-zane.my-team-3593.chatgpt.site>（访问权限由 Sites 管理）
- **GitHub 源码：** <https://github.com/zane-158dou/shike-meal-planner>
- **界面：** Editorial Kitchen v2.0。查看 [产品说明](PRODUCT.md)、[设计规范](DESIGN.md) 与 [截图和验收记录](docs/ui-v2/README.md)。

## 食刻 Fit 2.0

健身模式为一般健康成年人提供单人餐食估算。服务器按训练日计算目标，优先检索本地食谱，再按 USDA FoodData Central 的可食部数据核算和调整份量。只安排晚餐时，晚餐目标不是全天目标；未称重的食材和未匹配的食品不能视为零热量。采购汇总使用最终餐单，而非模型最初建议的用量。

- 数据与复算：[来源与版本](nutrition-data/source.json)、[覆盖及缺失项](nutrition-data/quality.json)、[导入脚本](scripts/import-nutrition-data.py)。食品数据库在服务端使用，不需在用餐时访问 USDA。
- 接口与运营：[规划、换餐和重算 API](docs/fitness-api.md)、[用量账本、费率边界与真实模型验收](docs/ai-usage.md)。上线新 Worker 前，先向目标 D1 应用新增的 `drizzle/0001_ai_usage_audit.sql` 迁移。
- 回归：`npm test`、`npm run typecheck`、`npm run lint`、`npm run build`。真实模型验收单独执行 `npm run test:fitness:live`，需要有额度的本地服务端凭据。

## 先用起来

1. 在「计划」输入用餐需求，或打开「用餐偏好」调整人数、餐次、日数、时间、预算和排除食材。
2. 选择「AI 定制计划」或「本地菜谱规划」。在按日期分组的菜单中查看做法，也可换一道。
3. 在「清单」查看合并后的食材用量，勾选已买到或家中已有的食材。换菜后，清单会保留用量仍足够的已购项，并提示哪些食材需要重新确认。
4. 在「采购」设置位置和搜索关键词。有高德 Web 服务时可查看门店及搜索距离、选择方式并导航，也可直接在高德搜索。

基础流程不要求配置 AI 或高德开发者 Key。首次进入时地图使用**明确标记的示例城区**；请先切换为自己的位置，再做出采购决定。

## 已实现的功能

| 模块 | 当前能力 | 数据与适用边界 |
| --- | --- | --- |
| 用餐计划 | 1–8 人、1–7 天，支持早餐、午餐、晚餐；按备餐时间、偏好和排除食材筛选 | 默认使用本地菜谱规则，不会展示为 AI 调用结果 |
| 菜谱库 | 114 份内置菜谱（新增 90 份中式家常备餐方案）；菜名、食材搜索；分类筛选；详细做法 | 内置菜谱为本项目编写的家常做法，时间与备料量为参考 |
| 换菜与自选 | 替换单个餐次，从菜谱详情中手动加入计划 | 手动选择需核对整体搭配与备餐条件 |
| 食材汇总 | 按实际用餐人数缩放，合并重复食材与兼容单位，保留菜谱来源 | 西红柿/番茄等别名统一；kg/g、L/ml、斤可换算；水不进入采购单 |
| 采购清单 | 按类别查看、勾选、隐藏已购、追加与删除自定义食材、复制或下载文本 | 勾选表示用户自己的采购进度，不代表商家已确认库存 |
| 计划保存 | 在当前浏览器保存计划、个人菜谱与采购进度，支持导出和恢复食刻备份 | 使用 `localStorage`，没有跨设备云同步 |
| 高德采购地图 | 官方嵌入式周边搜索，设置关键词与半径，打开高德地图 | 直接展示高德结果；不编造商家、库存、价格或到达时间 |
| 定位 | 用户点击后申请浏览器定位；选择示例城区；手动输入高德坐标 | 浏览器 GPS 坐标在境内做近似 WGS84→GCJ-02 转换；也可直接使用高德坐标 |
| 高德增强查询 | 配置 Web 服务 Key 后，查询结构化门店列表、解析地址、生成步行/驾车/公交路线链接 | 门店距离是周边搜索返回距离，不能当作实际步行距离 |
| 可选 AI 定制 | 连接 DeepSeek 或通义千问，按自然语言说明生成结构化餐次和菜谱 | 只在用户点击 AI 按钮时调用；模型失败会报错，不用本地规则冒充成功 |

### 预算、偏好与实际商品的区别

预算是**选材参考**。本地规划在预算较低时优先选择带「实惠」标签的菜谱，并不计算门店实际售价，也不承诺最终采购金额。AI 生成同样不会提供编造的库存、实时价格或最低价。

排除食材按明确名称和常见别名检查。「素食」偏好允许蛋奶，内置的素食菜谱以纯植物搭配为主。菜谱标签、估计备餐时间和用户提供的食材说明都不是商家或营养机构的测量数据。

没有合适的本地菜谱时，系统会提示调整备餐时间或饮食偏好，并继续遵循排除食材条件。

## 为什么没有 Key 也能使用高德

高德官方 URI API 提供**无需申请 Key 的嵌入地图**。本项目使用以下官方搜索页嵌入地图：

```text
https://www.amap.com/ssr/embed/search
```

搜索参数包括 `keyword`、`lng`、`lat`、`radius`、`city`、`name`、`platform=pc` 与 `src`。高德地图自己负责展示 POI、门店详情和路线入口，应用不会跨域读取 iframe 内的数据。

需要独立展示可排序的门店数据时，才通过服务端可选调用高德 Web 服务 API：

| 用途 | 官方接口 |
| --- | --- |
| 地址转坐标 | `GET https://restapi.amap.com/v3/geocode/geo` |
| 周边门店搜索 | `GET https://restapi.amap.com/v3/place/around` |
| 官方 GPS 坐标转换 | `GET https://restapi.amap.com/v3/assistant/coordinate/convert` |

浏览器界面的无 Key 定位使用本地近似转换。导航链接使用高德经纬度；预设位置和手动输入位置均按 GCJ-02 处理。高德地图主要服务中国境内采购场景，境外地点的 POI 与导航覆盖需以高德实际结果为准。

地图页始终保留「在高德打开」入口，便于嵌入页因网络或浏览器限制无法加载时继续使用。高德 PC 网页搜索与移动端对 `center` 参数的支持不同，因此电脑外链按城市检索；精确周边范围以嵌入地图或 Web 服务返回为准。

官方参考：

- [高德嵌入地图概述](https://developer.amap.com/api/uri-api/guide/embedded-map/summarize)
- [嵌入搜索结果及参数](https://developer.amap.com/api/uri-api/guide/embedded-map/search-result)
- [URI API 文档](https://developer.amap.com/api/uri-api/summary)
- [Web 服务地点搜索](https://developer.amap.com/api/webservice/guide/api/search)
- [高德坐标拾取器](https://lbs.amap.com/tools/picker)

## AI 是可选能力

不配置模型 Key 时，点击「生成用餐计划」仍然可用，来源明确显示为本地菜谱规划。自由文本只有在「AI 定制计划」中才交给大模型理解，本地规则不会假装完成语义分析。

可选方式：

- **单次浏览会话：** 在「高级设置 → AI 规划」选择模型服务。该服务未由服务端配置时可填写自己的 Key。Key 保留在当前页面内存，刷新后需要重新填写。
- **部署者配置：** 将模型 Key 设置为服务端运行时秘密，页面只读取是否已配置，不获取具体 Key。

目前支持：

| 服务商 | 默认模型 | 服务端调用地址 |
| --- | --- | --- |
| DeepSeek | `deepseek-flash` | `https://api.deepseek.com/chat/completions` |
| 通义千问 | `qwen-plus` | `https://dashscope.aliyuncs.com/compatible-mode/v1/chat/completions` |

高级设置可以切换服务商。模型调用可能产生对应服务商的费用，结果受账号权限、模型可用性和配额影响。服务商返回的本次 Token 用量在菜单下方折叠展示。

服务端检查返回 JSON、餐次数量、食材格式、份数、备餐时间和明确排除项。失败、超时或返回结构不完整时会显示错误，并保留原来的计划。AI 接口不会查询门店库存或购买商品。

官方参考：[DeepSeek Chat Completions](https://api-docs.deepseek.com/api/create-chat-completion/)、[阿里云百炼 OpenAI 兼容接口](https://help.aliyun.com/zh/model-studio/compatibility-of-openai-with-dashscope)。

## 已有食谱与计划备份

此前保存的个人菜谱仍可在「食谱 → 个人菜谱」查看并用于用餐计划。食刻继续读取 `shike.workspace.v1` 和 `version: 1` 的食刻计划备份，保留菜谱内容、原始来源信息和采购进度。可在「高级设置 → 计划备份」导出或恢复 `shike-meal-plan.json`，恢复文件需在 16 MiB 以内。

## 本地开发

需要 Node.js **22.13 或更新版本**、npm 和 Git。Windows、macOS 与 Linux 均可使用便携执行配置。

```bash
npm install
npm run dev
```

使用终端打印的本地地址打开网站。便携配置默认从 5173 端口启动，需要指定端口时：

```bash
npm run dev -- --port 5174
```

生产构建与本地预览：

```bash
npm run build
npm start
```

`npm run build` 通过保留的 Sites/Vinext 构建集成输出 Cloudflare Worker 和客户端资源；`npm start` 使用 Wrangler 在本机预览已构建 Worker，不会执行发布。

### 环境变量

基础功能无需任何环境变量。使用服务端集成时，可在本地开发环境中设置下列变量；发布到 Sites 时应通过 Sites 的运行时环境变量管理配置秘密。

| 变量 | 用途 |
| --- | --- |
| `DEEPSEEK_API_KEY` | DeepSeek 模型服务 Key |
| `DASHSCOPE_API_KEY` | 阿里云百炼 / 通义千问服务 Key |
| `AMAP_WEB_KEY` | 高德「Web 服务」类型 Key |

Key 不应写入源码、`NEXT_PUBLIC_*`、GitHub 或 `.openai/hosting.json`。本地 `.env*` / `.dev.vars*` 已列入 Git 忽略规则。配置的存在不等于凭据已验证，需要实际发起对应操作才能确认服务可用。

### 测试

```bash
npm test
```

测试覆盖规划约束、份数缩放、食材与单位合并、高德链接与坐标，以及 AI 和高德服务端接口。可同时检查类型和生产构建。

```bash
npm run typecheck
npm run build
```

测试文件通过 Node 直接执行 TypeScript，因此项目的 `noEmit` 类型检查需允许 `.ts` 扩展名导入，即 `allowImportingTsExtensions: true`。

浏览器端到端测试需要 Python 3.11+ 和 Playwright。运行 `npm start` 后，在另一终端执行以下命令。默认测试 `http://127.0.0.1:8787`，可通过 `SHIKE_E2E_URL` 指定本地测试地址。AI 和高德增强结果由测试提供，可在未配置服务密钥的环境运行。

```bash
python -m pip install playwright
python -m playwright install chromium
python tests/shike-e2e.py
```

## 代码结构

| 路径 | 作用 |
| --- | --- |
| `components/shike-app.tsx` | 计划、清单、地图、食谱库和设置界面 |
| `components/food-art.tsx` | 缺少对应照片时使用的原创菜谱本插画 |
| `components/shike-dialog.tsx` | 支持触屏、Escape 和关闭后焦点恢复的对话框 |
| `app/globals.css` | 响应式视觉样式 |
| `lib/meal-engine.ts` | 内置菜谱、本地筛选、换菜与食材合并 |
| `lib/amap.ts` | 高德链接、示例位置、采购类别建议与坐标转换 |
| `app/api/config/route.ts` | 仅返回服务是否配置，不返回 Key |
| `app/api/plan/route.ts` | 可选模型规划请求和返回数据验证 |
| `app/api/places/route.ts` | 可选高德地址解析、周边查询与坐标转换 |
| `lib/server-helpers.ts` | 请求大小、超时、同源检查、错误与秘密读取边界 |
| `worker/index.ts` | Cloudflare Worker 入口 |
| `tests/` | 核心逻辑、API 与浏览器端到端测试 |
| `.openai/hosting.json` | 当前 Site 的部署身份与配置 |
| `scripts/` | Vinext/Sites 的安装、执行配置和构建支持 |

## 部署与执行配置

项目保留 Sites 提供的 Vinext 构建集成。需要服务端 API，因此部署产物不是只有 `index.html` 的静态站点。

- 执行环境分为 `portable` 与 `managed-linux`；后者只在 `SITES_MANAGED_LINUX_CONTAINER=1` 时选择。
- `.sites-runtime/`、`.wrangler/`、`.vinext/`、`dist/` 与依赖目录是本机生成状态，不进入源码仓库。
- `.openai/hosting.json` 的 `project_id` 对应当前 Site，更新同一站点应保留它。新建另一个 Site 时应由部署流程登记新身份，不复用别人的站点 ID。
- Sites 受众设置只决定能否访问站点，不等于食刻账号。食刻使用独立邮箱验证码登录；本地规划、基础营养计算、采购与导航不要求登录。配置、D1 迁移和验收见[邮箱认证](docs/email-auth.md)。
- [我的食刻](docs/personal-profile.md)将用户主动保存的饮食偏好、健身档案和营养快照存入账号专属 D1 记录。登录用户可恢复云端餐单版本、采购进度和收藏；游客仍可在本机规划。见[历史、迁移与饮食记忆](docs/history-sync-memory.md)。
- [会员与共享 AI 额度](docs/membership.md)：Free/Plus 的每日、每月和并发额度统一在模型调用前检查；失败不扣产品次数，已产生的 Token 仍记录。支付未开放，不能在线购买或自动续费。[v2.1 验收与发布](docs/account-release.md)。

在受管理的开发环境里，浏览器预览应通过平台 `sites-preview` 工作流启动。普通本机开发使用上面的 npm 命令即可。不要将 `.sites-runtime` 中的机器执行配置或凭据上传到仓库。

## 数据处理说明

- 默认计划与采购勾选保留在当前浏览器；清理浏览器数据会删除本机保存内容，可先导出备份。
- AI 提示与偏好仅在点击 AI 定制时发往所选模型；模型 Key 通过本站服务端转发到固定服务商地址。
- 定位需要用户主动点击并授权；加载高德地图或发起高德查询时，搜索位置会传给高德。
- 会话中填写的 API Key 和位置不进入计划导出文件，也不写入本地计划存储。
- 应用没有实现盒马/淘宝闪购下单、Agent Pay、自动扣款、库存跟踪或真实商品比价。

## 第三方与内容来源

- 界面、原创菜谱和 SVG 插画为食刻项目编写。
- 旧版个人菜谱可能包含 Mealie 来源信息。Mealie 的协议与版权信息见 [Mealie 官方仓库](https://github.com/mealie-recipes/mealie)。
- 地图、POI、路线及高德品牌属于相应权利方，实际使用遵守[高德开放平台文档和条款](https://developer.amap.com/)。
- UI 图标使用 [Lucide](https://lucide.dev/)，运行时主要依赖 React、[Vinext](https://github.com/cloudflare/vinext) 和 Cloudflare Workers；各依赖遵循其各自许可。
- 仓库保留 `vendor/` 与 `scripts/vite/` 中第三方附带的许可说明。本文不替项目所有者新增源码授权协议。

## 中式食谱目录扩充（开发分支）

新增 `lib/chinese-recipes.ts` 中 90 份原创家常备餐参考，保留原 24 份。包含早餐、盖饭、面食、汤粥、蒸菜、焖饭等。每份包含独立 ID、两人份用量、单位、类别、标签、预计时间和操作步骤；部分方案使用已熟食材或预先浸泡，时间为参考，不是实测或营养认证。AI 规划发送经现有显式条件筛选的候选摘要，优先选择目录 ID，由服务端解析原始菜谱并缩放食材；保留自由生成方案作为补充。未接入第三方菜谱数据库或商品、支付接口。
