# 自有 PriceCatcher 采购服务

Cloudflare Worker `shike-procurement-api` 和 D1 `shike-procurement-db` 的唯一 Wrangler 配置位于 [procurement/wrangler.jsonc](../procurement/wrangler.jsonc)。采购迁移独立于 Sites 的 Drizzle 迁移。站点运行时 `SHIKE_PROCUREMENT_API_ORIGIN` 应设为 [采购 Worker](https://shike-procurement-api.shike-zane.workers.dev)。仅在服务端发起 GET，请求只携带公共采购查询参数。无绑定或上游失败时，门店目录按原逻辑读取 Sites D1／官方静态快照。报价与比价显示真实空结果或服务错误，并保留地图入口。

## 本地迁移与手动发布

安装仓库锁定的 Node 依赖和 `python -m pip install -r procurement/requirements.txt`，使用支持 Python 3.12+ 和 Node 24 的环境。

```sh
npx --no-install wrangler d1 migrations apply shike-procurement-db --local --config procurement/wrangler.jsonc --persist-to procurement/.wrangler/state
python procurement/etl.py report
python procurement/etl.py sync
npx --no-install wrangler dev --local --config procurement/wrangler.jsonc --persist-to procurement/.wrangler/state
```

对已核实的自有 D1，首次上线操作如下。远程更新使用操作者 Wrangler OAuth 或受限 Cloudflare API Token。常规日更只执行最后一条。

```sh
npx --no-install wrangler whoami
npx --no-install wrangler d1 list
npx --no-install wrangler d1 migrations apply shike-procurement-db --remote --config procurement/wrangler.jsonc
python procurement/etl.py sync --remote
```

`--input-dir` 接受可信的官方四文件归档，`--date YYYY-MM-DD` 选定文件月份。留存原文件和报告中的 SHA-256。全新月份文件尚未发布时保留已有数据，次日再获取。官方价格单位 RM 精确转为整数 sen，字典单位和名称保持原文。别名表覆盖常用食材，其他商品可按马来语官方名称或商品规格检索。搜索词命中多个商品时须先选一个官方编码。区域统计按州和行政区计算绝对价格。

D1 文件导入以一个事务提交删除、变更和审计行。写入前按表和索引预算，提交前断言上一发布版本、各表总数及最新采价日。已有版本的内容完全一致时不写。错误写入审计或 Actions 日志，发布查询只读取最近成功记录。站点门店目录继续可查。常规同步短暂导出此专用库做差量对账，Cloudflare 可能在导出期间阻塞同库请求。额度采用最近 24 小时指标加本次预估，最高 85,000 行，遇配额或数据门槛保留有效版本。每天额度适用于同一 Cloudflare 账户。首导与异常重跑请查看 [D1 用量](https://developers.cloudflare.com/d1/platform/pricing/)。

## 启用每日更新

1. 在 Cloudflare 控制台创建自定义 API Token。权限选择 **Account → D1 → Edit** 和 **Account → Account Analytics → Read**，账户资源限制为数据库所属的 Cloudflare 账户。Wrangler 用 Analytics 读取近 24 小时的用量。Cloudflare D1 权限以账户为粒度，更新工具额外核对数据库 UUID。仅执行数据同步的凭证无需 Workers Scripts 或 R2 访问。
2. 打开 GitHub 仓库 Settings → Secrets and variables → Actions → New repository secret。名称设为 `SHIKE_PROCUREMENT_D1_TOKEN`，值粘贴令牌。部署 Worker 若日后单独自动化，使用另一枚仅含 **Account → Workers Scripts → Edit** 的令牌，并按 Wrangler 所需的账户发现权限配置；本工作流无需部署令牌。
3. 审核并合并 PR 后，可先在 Actions 手动运行 **PriceCatcher procurement update**。之后按马来西亚时间每日 13:23（05:23 UTC）尝试同步。检查 Actions 运行结果和 `/api/v1/dataset/status` 的最后同步及实际采价时间。

## 只读 API

| 路径 | 支持的查询参数 |
| --- | --- |
| `/api/v1/health` | D1 可用性 |
| `/api/v1/premises` | `q`、`state`、`district`、试点 `area`、`brand`、`category`、分页 |
| `/api/v1/items` | `q`、`available=1`、分页 |
| `/api/v1/prices` | 必填 `item_code`；`state`、`district`、`area`、`brand`、`max_age_days`、`sort`、分页 |
| `/api/v1/compare` | 同报价查询，并返回相同编码的门店数及是否能比价 |
| `/api/v1/dataset/status` | 发布版本、审计、覆盖率、文件校验和、同步及采价时间 |

分页参数为 `page` 和 `limit`（最多 50）。后续页带上响应的 `version`，若收到 409 则从第一页查起。时效以马来西亚当天计算。排序值为 `price_asc`、`price_desc` 或 `recent`。Cloudflare Rate Limiting 按节点近似执行，公开查询会短时缓存。同一 `item_code` 才参与比较；近 14 天是默认时效，无实际报价返回空列表。来源与许可详见[可行性报告](pricecatcher-feasibility.md)。
