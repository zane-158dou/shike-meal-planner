# 国际采购地图：验收、发布和回滚

开发分支的本地或 CI 通过，不等于真实 Google、实体设备或生产验收。每次发布分别记录提交号、Mock、Live 和部署状态；不要记录或截图凭据、私人地址、原始响应及 Cookie。

**本分支本地结果（不计费）：** 131/131 项 Node 测试、19/19 项 Chrome 应用回归、食谱分享/离线导出套件和 15 项双账号本地 D1 检查通过；TypeScript、ESLint、Worker 构建、Drizzle 元数据通过。最终构建 136 个客户端文件均不含 Server Key 测试标记。参见[桌面截图](map-release/desktop.png)、[手机截图](map-release/mobile.png)（门店数据为 Mock）。真实 Google、白名单域名、实体设备和线上账单均待授权验收。

## 1. 本地与 CI（不计费）

使用 Node 24：`npm run install:ci` → `npm test` → `npm run typecheck` → `npm run lint` → `npm run build`。GitHub Actions 沿用这些命令，不注入真实 Key。`npx --no-install drizzle-kit check` 检查迁移元数据。

启动构建出的本地 Worker：`npm start`。另开终端运行 `python tests/shike-e2e.py -v`（Python 3.11+、`pip install playwright`、`python -m playwright install chromium`）。可用 `SHIKE_E2E_URL` 指向测试回环地址、`SHIKE_BROWSER_CHANNEL` 选择已安装的 Chrome/Edge。浏览器用例用 Mock 提供地图结果；不要使用已配置真实 Key 的环境跑常规回归。

- 大陆采购选高德；吉隆坡走 Google；品牌词走文本查询。换地图不丢清单或食谱，只有显式请求才查门店，切换后过期结果不显示。
- 验证多地址候选、拒绝定位、无结果、缺密钥、403/429、额度耗尽和 D1 失联；仍能使用免费外链或原清单。未配置 Embed 时不得创建无效 iframe。
- 320、375、390、430、768、1280、1440 px 核对溢出、键盘、长名称、导航和折叠。不要把模拟视口当作实体机测试。

## 2. 真实验收（单独授权，未运行就标为待验证）

1. 在独立测试 Cloud 项目启用 Billing、Places API (New)、Geocoding API；如测试嵌入，再启用 Maps Embed API。轮换开发凭据并按[密钥说明](google-maps-integration.md)限制 API、来源和域名。配置到本地/预发布 Worker 运行时，不放进源码或浏览器表单。用已迁移测试 D1 和 `AUTH_RATE_SECRET`，保证预算尚有 3 次调用，先查[审计 SQL](map-api-usage.md)。
2. 在**回环测试 Worker** 启动后，在 PowerShell 单独执行：

   ```powershell
   $env:SHIKE_LOCAL_PORT='8787'
   $env:SHIKE_MAP_LIVE_CONFIRM='YES'
   npm run test:maps:live
   Remove-Item Env:SHIKE_MAP_LIVE_CONFIRM
   ```

   只提交吉隆坡公共参考地点，每次每种接口最多 1 次、无重试，无自动分页或 Details。无授权/服务端 Key 则不发付费请求。空结果不当成通过；保留计数，停止并核查，不自动重试。
3. 在已列入白名单的预发布域名手工确认：主动搜索一家门店，打开导航并核对真实目的地；展开 Google iframe、切换门店、全屏/返回，检查来源标注。每类额外付费调用不要超过 1 次；使用已有结果验证导航/Embed，不刷新重复查询。在 Android/iOS 已装和未装地图 App 的设备各验证系统链接；地区不支持的交通模式不要承诺可用。逐项记录结果。不能用脚本的 URL 检查代替设备或 Embed 域名验收。
4. 与 D1 上调用次数和 SKU 对账；实际费用以 Cloud Billing 为准，不以估算宣布免费。未提供测试凭据时保留免费外链，上线付费流量前补齐此步。

## 3. 迁移与 Sites 发布（运营审批后）

1. 核对 PR 的目标为 main，检查 CI、审阅差异和截图；记录当前 Sites/Worker 版本、D1 数据库身份、已应用迁移及恢复点。不可将本地生成配置中的占位 DB ID 当成远端。不要通过 `db push` 重建已有库。
2. 独立测试库先演练。全新库按 `drizzle/0000…0008` 顺序执行。若已有 `0006`，只追加 `0007_map_api_usage.sql` 与 `0008_profile_map_mode.sql` 各一次；若已到 `0008`，本轮不重复迁移。用项目既有的迁移记录或经授权的 D1 控制台逐文件执行。针对本地 Wrangler 实例可运行（仓库根，先构建，`--local` 不可省略）：

   ```text
   npx --no-install wrangler d1 execute DB --config dist/server/wrangler.json --local --persist-to .wrangler/state --file drizzle/0007_map_api_usage.sql
   npx --no-install wrangler d1 execute DB --config dist/server/wrangler.json --local --persist-to .wrangler/state --file drizzle/0008_profile_map_mode.sql
   ```

   比对升级前后的账户数及原有数据，检查 `PRAGMA foreign_key_check` 无结果、`account_profiles.map_mode` 可空、`map_api_usage` 可读。**先迁移后发 Worker**。正式库需单独获批并确认备份，本 PR 不执行生产命令。
3. 保持 `.openai/hosting.json` 的 `project_id`、`DB` 及原有高德/认证/支付配置不变。通过既有 Sites 发布流程选择审核后的版本，配置[运行时密钥和额度](map-api-usage.md)，先将分钟上限置 `0` 验证免费路径；在预发布完成 Live 后由运营方逐步放开预算。不要发布纯静态 `dist/client` 代替 Worker。
4. 无登录和有账号各验：本地规划、清单、档案偏好、历史与会员页面、高德导航、Google 降级与查询。检查错误率、分钟/日余量、P95、预估敞口，单列线上验收结果。

## 4. 排障与回滚

| 现象 | 排查与处置 |
|---|---|
| 查询不可用或 403 | 检查计费、API 是否启用、Server Key API/来源限制、两 Key 是否误复用。不要把上游信息直接显示或放宽为无限制 Key。 |
| iframe 不显示或拒绝 | 检查 Embed 专用 Key、Maps Embed API、域名白名单和 iframe referrer policy。第三方页面无法由本站可靠诊断，始终保留外链。 |
| 本站或上游 429 | 区分全局、用户及上游配额；等待窗口重置，使用免费外链，不循环重试。 |
| 503、预留结果未知 | 核对 D1 绑定、迁移、限额值、`AUTH_RATE_SECRET`；不要绕过账本。 |
| 有外链无门店 / 定位不准 | 核对坐标系与地区、地址候选及指定半径，必要时重新定位。无结果不代表没有商家，外链不是严格半径查询。 |

紧急停止付费请求：将所有实例的 `GOOGLE_MAPS_RATE_LIMIT_PER_MINUTE` 设为 `0`，必要时撤销 Server Key；免费链接和清单保留。回滚 Worker 到已记录的上一版本，保持原有高德与账号配置，**保留新增列、迁移记录和审计表**，不删除库，不将未知请求退款。重新开放前先在预发布重跑上述验收。
