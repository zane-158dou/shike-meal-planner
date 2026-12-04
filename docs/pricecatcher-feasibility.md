# PriceCatcher 采购数据可行性 · 2026-12-05

已通过 Wrangler OAuth 核实自有 D1 `shike-procurement-db`（`fc1f82ff-f123-4fcc-84db-dd9b6ee6466b`）属于 Cloudflare 账户 `3cbe65a5cc2a2dc7803ae3136ed633c8`。`SELECT 1` 成功。调查时目标库为 0 张表、12,288 B。Sites 使用独立托管绑定 `DB`。最新 GitHub `main` 为 `d0d963a`，包含 [PR #21 的名录](https://github.com/zane-158dou/shike-meal-planner/pull/21) 和 [PR #23 的静态回退](https://github.com/zane-158dou/shike-meal-planner/pull/23)。

## 官方输入与质量

马来西亚国内贸易部门 KPDN 和马来西亚统计局 DOSM 发布，依据 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 整理。校验了下载长度、CSV 与 Parquet 字段、完整读取、上游单段对象 ETag 和 SHA-256。报价日期为实际采集日期。

| 官方文件 | 字节 | 记录数 | SHA-256 |
| --- | ---: | ---: | --- |
| [门店 CSV](https://storage.data.gov.my/pricecatcher/lookup_premise.csv) | 486,619 | 3,932 | `28fdc9e7143aa55a41eacaeea391b7e985e718df3bc07ce52f0f77374c9f1c84` |
| [商品 CSV](https://storage.data.gov.my/pricecatcher/lookup_item.csv) | 56,042 | 797 | `c93f5b291f7de310da3f1c6f81a4f077b4456fb33f98dca4d3628a2f9ac47b64` |
| [2026-11 Parquet](https://storage.data.gov.my/pricecatcher/pricecatcher_2026-11.parquet) | 2,505,446 | 1,912,731 | `3d6612c9515582c62f2b9a508a8bc1e9ceaf22d27fab6ad4aea4bf096108bbb7` |
| [2026-12 Parquet](https://storage.data.gov.my/pricecatcher/pricecatcher_2026-12.parquet) | 113,074 | 78,341 | `b524ec489af02a725fa890706b25cadde68dd57afb228e7eaad9372bb5d4511a` |

- 3,931 个有效门店覆盖 16 个州属和联邦直辖区，796 项官方商品保留原始名称和单位。两个字典各排除一个 `-1` 未知占位。
- 全国 1,991,072 条采价流水中，32,992 条的商品代码在当前官方字典缺失。四地零售样本 465,870 条可关联记录中没有重复或同日冲突。过滤 56 条超出同商品中位价 0.2–5 倍的报价，再保留每店每商品最近有效报价。实际日期 2026-11-01 至 2026-12-04，官方文件 12 月仅含 1 日和 4 日的试点零售记录。[官方价格目录](https://data.gov.my/data-catalogue/pricecatcher)
- 数据长期代表性受 KPDN/DOSM 采样限制。门店记录可包含历史名录；报价与地图导航分别核对。

## 区域覆盖

近 7 日以数据最后采价日 2026-12-04 为基准，含 11 月 28 日。分母为官方零售名录，包含超级市场、大卖场、小型超市、杂货店、湿货市场、批发及便利店。

| 地区 | 零售门店 | 近 7 日有价门店 | 商品规格数（两月） | 最新报价数 | 近 7 日报价数 |
| --- | ---: | ---: | ---: | ---: | ---: |
| Selangor | 183 | 134（73.2%） | 299 | 17,022 | 13,770 |
| Kuala Lumpur | 260 | 179（68.8%） | 300 | 23,281 | 19,501 |
| Putrajaya | 41 | 28（68.3%） | 283 | 3,886 | 3,003 |
| Negeri Sembilan | 111 | 64（57.7%） | 286 | 8,074 | 6,582 |
| Kota Warisan | 1 | 1（100%） | 205 | 205 | 161 |
| Sepang | 15 | 12（80%） | 260 | 1,344 | 1,061 |
| Cyberjaya | 8 | 6（75%） | 261 | 815 | 670 |
| Nilai | 9 | 3（33.3%） | 233 | 446 | 372 |

Sepang 按官方行政区识别，其余地点按官方门店名称或地址中的地名词界识别。地点有重叠。Cyberjaya 有 7 家门店的州属字段标为 W.P. Putrajaya，另有 1 家标为 Selangor。按地名查询支持两个官方归属，保留这些原始字段。Kota Warisan 近 7 日只有 ECONSAVE KIPMALL 可供查价，区内无法跨店比价，可由用户切换至 Sepang。Nilai 近 7 日有 3 家门店报价，缺少指定规格时保留空结果和地图导航。已从源记录确认 `item_code=1`（AYAM BERSIH - STANDARD，1kg）在 Sepang 有跨店报价，例如 12 月 4 日 ECONSAVE KIPMALL RM 8.49，PASARAYA MEGAH DENGKIL RM 8.69。

## D1 容量与方案

- 全部试点共有 52,263 条最新报价、8,942 条州属及行政区统计。原型 SQLite（含门店州属和品牌索引、报价和统计复合主键）为 3,280,896 B。首导预计约 74,000 次写入，含二级索引和字典，实测 D1 数值以交付结果为准。报价表按商品与门店的复合主键组织，商品查询扫描其报价范围，排序在该范围内完成。
- 按已下载数据回放逐日变更，最大一天为 2026-11-23，44,788 次报价变更和 8,627 次区域统计变更，共 53,415 次，未计入罕见的字典与索引更新。日常更新只发送变更，按实际差异和索引预估限制写入。超过预算整批留待审查，保留已发布版本。
- D1 Free 的账户级额度为每天 100,000 行写入和 5,000,000 行读取，单库上限 500 MB。为同账户用量预留空间。独立 Worker 只提供公开只读接口，Sites 通过服务端读取；Sites 现有采购目录和地图保留为回退。[Cloudflare D1 价格](https://developers.cloudflare.com/d1/platform/pricing/)，[Cloudflare D1 限额](https://developers.cloudflare.com/d1/platform/limits/)

## 远程导入实测

首次导入 Cloudflare 计量返回 239,402 行读取和 74,801 行写入。首次导入后数据库大小为 3,432,448 B。远程增量复测只修正两条官方门店地址的换行，计量为 119,202 行读取和 9 行写入，报价变更数为 0；随后同源重跑无写入。地址修复同步于 2026-12-05 00:28:27（UTC+8），最新采价日为 2026-12-04。

补录 Cyberjaya 的两个官方州属标签后，仅写入新的审计版本。Cloudflare 返回 119,200 行读取和 3 行写入，报价本身无差异。同步于 2026-12-05 00:36:22（UTC+8）。
