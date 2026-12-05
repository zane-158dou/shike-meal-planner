# 标准食材与 PriceCatcher 规格

`procurement/ingredient-aliases.json` 每行四项：中文同义词、英文同义词、马来语同义词、经核对的官方商品名称前缀。同一栏用 `|` 分隔，第一项为显示名称。最后一栏留空是合法状态：有标准食材，不等于有官方规格。前缀按规范化后的完整词边界匹配；不把调味、品牌或菜名中的零碎词当作食材，不把未去皮/带骨商品当作净料，不默认不同代码的净重相同。词典与搜索不访问模型。

## 实测覆盖率（本地读取官方文件，并非新索引已上线）

2026-12-05，114 道常规菜谱 + 5 道健身基础餐，分母为 **117 个不同的菜谱食材名称**（同义词在不同菜谱中按原名计数）。

| 指标 | 数量 | 比例 |
| --- | ---: | ---: |
| 有三语标准词条 | 117/117 | 100% |
| 有至少一个官方候选规格 | 48/117 | 41.0% |
| Sepang, Selangor 最近 14 天至少一个候选规格有采价 | 32/117 | 27.4% |

报价窗口为 2026-11-22 至 2026-12-05（含首尾），并非全国覆盖率或库存承诺。官方 Item Lookup SHA-256 `c93f5b291f7de310da3f1c6f81a4f077b4456fb33f98dca4d3628a2f9ac47b64`，排除 -1 占位行后有 796 个商品。盐为 `1605 · GARAM HALUS BIASA (PELBAGAI JENAMA) · +-350g`，不把含 `salted` 的黄油算作盐。由官方原文件生成 1,011 个 `(item_code, language, alias)` 行；不同快照可能变化。不把结果为空解释为价格零元。

## 复跑 / 发布

1. 下载 [官方 Item Lookup](https://storage.data.gov.my/pricecatcher/lookup_item.csv) 后执行 `python procurement/check-ingredient-coverage.py /path/to/lookup_item.csv`。只含 lookup 时 `localRecent` 为 null，不推测本地报价。
2. 安装锁定的 JS 依赖及 `procurement/requirements.txt`。用 `python procurement/etl.py report --date 2026-12-05 --input-dir /path/to/original-files` 读取两份 lookup 和 2026-11、2026-12 的原始 Parquet。查看 `coverage.recipeIngredients`，保留文件摘要和数据窗口。`report` 不写 D1。
3. 无采购 schema 迁移。授权发布者先运行 main 的 **PriceCatcher procurement update**（亦每日运行）；相同上游文件但词典变更时，会按新的商品/别名数据计算版本，按行差异更新 `items.search_text` 与 `ingredient_mapping`。保留导入校验、写预算及 D1 文件事务。发布后读回 D1 的完整别名行并与导入结果比较。未变更版本亦由已导出的数据库与输入检查一致性。
4. 再部署采购 Worker 与站点。缓存过期后比较 `/api/v1/items?q=食盐`、`q=食鹽`、`q=salt`、`q=garam` 的代码/单位，并通过站点 `/api/procurement/catalogue/items` 再查；对照 `/api/v1/dataset/status` 的版本、`dataset.coverage.recipeIngredients` 与生产 D1 行。只在实际完成后记录部署成功。旧生产基线及复核用例见 [生产核验](p0-production-verification.md)。
5. 回退使用前一版本的代码、词典、原始文件及备份，遵循既有 D1 恢复流程；不要尝试向已存在的 `import_runs` 发布相同旧版本来覆盖现状。
