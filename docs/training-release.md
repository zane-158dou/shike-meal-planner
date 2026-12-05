# 食刻训练安排与 Developer 资源策略：发布清单

## 行为变化

- 已授权的 Developer 可测试 Plus 功能；托管模型开关与七天计算池分开。前者记录真实模型尝试、Token 与成本，后者只记录确定性优化尝试与收据。任何客户端字段都不能授予权益。
- 训练日不再必填 kcal。自动模式使用 2024 Adult Compendium 的逐项活动代码，计算 `(MET − 1) × 3.5 × kg × 分钟 / 200` 并四舍五入；手动模式只使用经验证的设备活动热量，两者不相加。历史手动数据、统一热量和计划快照不重算。高于成人数据集年龄范围时显示适用性提示。见 [运动热量 API 与来源](fitness-api.md)。
- 训练草稿和估算不自动持久化。模板是 Free 功能，用户主动保存到当前浏览器；不上传年龄、体重或训练模板，不承诺跨浏览器、跨设备同步。清理浏览器站点数据会丢失本机模板。模板与用户既有主动保存的账户健身档案是不同数据。

## 部署前（本 PR 不执行生产操作）

1. 由 Sites 所有者核对实际 Worker、生产 D1 `DB` 绑定、备份恢复点和现有迁移。保留历史迁移，按顺序增量应用 `0015_weight_records.sql`、`0016_weekly_pool_limits.sql`、`0017_weekly_timeout_reason.sql`，检查 `PRAGMA foreign_key_check` 与已有账本记录后再切换 Worker。模板无需迁移。
2. 核实供应商费率上界、最大 Token 预留及每日预算；核对服务端密钥是否存在，不复制或输出其值。保持 `AI_DEVELOPER_POOL_ENABLED=false` 直到获批，再显式开启。建议初值：`AI_DEVELOPER_DAILY_REQUEST_LIMIT=50`、`AI_DEVELOPER_CONCURRENT_LIMIT=3`、`AI_DAILY_REQUEST_LIMIT=100`、`AI_GLOBAL_HARD_DAILY_REQUEST_LIMIT=150`。金额和费率变量见 [AI 配置与预算](developer-ai-quota.md)，不得照抄未经核价的数值。
3. 按 [七天计算配置表](weekly-compute-config.md) 核对独立的 `WEEKLY_*` 限额、并发、租约和硬尝试上限。默认 Plus 滚动 12/小时、50/24 小时，账号并发 1；Developer 豁免个人产品次数，账号并发 2。两个逻辑池不等于物理 CPU 隔离，本地数据不能代表生产压力测试。
4. 用获准的测试账号分别验证 Free、Plus、Developer、已撤权 Developer；检查本账号的状态、拒绝原因、双账本与预算熔断。预览不改原计划，只有确认才应用。生产模型验收可能产生费用，需另行授权。

## 回滚

优先关闭 Developer AI / 七天计算池的各自开关，观察并等待已受理工作结算。若需回退 Worker，先暂停可能产生费用的派发，使用目标旧版本识别的配置，恢复前一版构建。两条增量迁移向旧读取路径兼容；不逆跑迁移，不删除 `ai_usage`、七天收据、订阅或历史计划。回滚 UI 不会清除本机模板，用户可在新版界面清除模板或自行清理站点数据。生产 Worker 版本、Secrets、授权、迁移与负载须由发布所有者独立核实；合并 PR 本身并不证明发布成功。

## 本地验收记录

- 基线已合入 `main@525babc`。依赖安装、Node 测试 237/237（无跳过）、类型检查、lint、生产构建和 Drizzle 元数据检查通过。独立本地 workerd/D1 验证旧库升级、重复请求竞争、过期结算及无 AI 用量。采购 API、静态价格快照、ETL 和本地支付沙箱回归通过。
- `python tests/run-developer-release.py`：九视口（320、360、375、390、414、430、768、1280、1440 px）检查编辑区控件无重叠、无横向滚动、触摸区和键盘操作；另由合成 Developer 会话在 390px 选择周一三五，批量设置 45 分钟，确认自动目标，再将周三改为 350 kcal。65 kg 测试档案的周三目标准确增加 222 kcal（350−128），基础计划已保存，七天仅预览不修改旧历史，确认后可查看购物与七天报告。
- `python tests/run-account-release.py`：模板的双重同意、默认预选、草稿不覆盖、游客与账号隔离、删除/清空和损坏恢复；另验证会员、历史、实际饮食打卡、七天和饮食洞察。均使用本地 Worker 和临时 D1。未验证微信真机、生产容量或线上付费模型。
- [自动估算](evidence/training-release/training-auto-390.png) · [手动覆盖](evidence/training-release/training-manual-390.png) · [逐日混合](evidence/training-release/training-mixed-390.png) · [批量编辑](evidence/training-release/training-batch-390.png) · [Developer 池](evidence/training-release/developer-pool-390.png) · [七天预览](evidence/training-release/weekly-preview-390.png) · [限流提示](evidence/training-release/quota-error-390.png)。
