# P0：生产只读基线与发布核验

## 实测基线（2026-12-05，合并前）

- 从 [KPDN/DOSM 官方 PriceCatcher](https://data.gov.my/data-catalogue/pricecatcher) 下载完整 [Item Lookup CSV](https://storage.data.gov.my/pricecatcher/lookup_item.csv)，797 条记录；SHA-256 `c93f5b291f7de310da3f1c6f81a4f077b4456fb33f98dca4d3628a2f9ac47b64`。其中 `1605` 是 `GARAM HALUS BIASA (PELBAGAI JENAMA)`，官方原始规格 `+-350g`。这是一个商品规格，不等于所有食用盐。
- 公开只读请求：`GET https://shike-procurement-api.shike-zane.workers.dev/api/v1/items?q=...`。`garam` 返回 1605；`salt` 仅返回 1609 和 1615（咸黄油）；`盐` 与 `食盐` 返回空。Sites 的 `/api/procurement/catalogue/items?q=食盐` 也返回空。该生产快照版本 `932f55568a99a6af995e416dc64729e202d9af9fbea4bc7dcf9658e1ad9f3445`，最新采价日 2026-12-04。此检查是生产**旧索引**行为，而非新代码上线证明。
- `GET /api/v1/compare?item_code=1605&state=Selangor&district=Sepang&max_age_days=14` 返回过 `premise_code=18471`、`collected_on=2026-11-30`、`price_sen=70`。已在官方门店 CSV 和 2026-11 原始价格 Parquet 逐字段核对：恰有 1 条记录，MYR 0.70。历史采价不是当前库存、承诺售价或全地区价格。可用 `python procurement/verify_reference_quote.py --help` 复跑。原始数据按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 使用。

## 发布顺序与人工验收

1. 核对 Sites Worker、主站 D1、采购 Worker 和专用采购 D1 分别绑定到预期环境。先备份。数据库变更只按已评审的迁移顺序应用；不要为清索引重建生产库，更不要删除历史食谱、订阅或打卡。
2. 合入后由授权发布者部署代码，运行或等待 `PriceCatcher procurement update` 的 `main` 工作流。确认 `import_runs` 已发布新版本，日期、上游文件指纹、数据质量、增量写预算均正常。PR 测试不会触发这项生产写入。
3. 用 `食盐/盐/食鹽/salt/garam` 分别检索。检查标准食材与官方规格区分，官方接口对盐包含 1605，规格、货币、日期与来源保留；再查有官方规格但本地区没有近期报价的情形。先确认没有自动扩大筛选，再由用户手动扩大。对无报价食材测试加入采购单、查附近商超。若 ETL 尚未完成，记录旧版本，不要把浏览器词典命中算作 D1 索引成功。
4. 用专用测试账号查看两个历史版本；分别复用菜单与仅导入采购清单，核对原版、当前营养目标和过去打卡没有被意外改写。手机 320/375/390/430px 截图与桌面核对。不要拿真实用户身体或饮食数据作为截图证据。
5. 两个设备分别登录同一测试账号，以及另一隔离账号。验证首次主动授权、跨设备恢复、两端并发版本冲突、单独生理期授权、取消授权或删除和游客迁移选择。使用无 AI 配额的账号重复：仅应访问账户档案，不派发模型请求。
6. 若出现问题，保留日志中的错误类别、时间、快照版本，不包含身体参数。回退 Worker 或暂停对应工作流，保留可审计数据、已执行迁移和旧版本历史。生产是否部署、D1 是否更新、与手机真机验收，分别记录，不以本地或 CI 结果代替。
