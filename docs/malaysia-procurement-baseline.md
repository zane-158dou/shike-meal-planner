# 马来西亚采购基础：开发前审计

范围：阶段 1–3。本记录不是新功能的验收报告，也不是生产部署授权。

## 起点与基线

- 远端 `main`：`aa90ecb53b88dad4477edb1e4a2b62a76f5bb339`；审计时 `gh pr list --state open` 返回空列表。使用独立 worktree，不改已有功能分支。该提交的 [main CI](https://github.com/zane-158dou/shike-meal-planner/actions/runs/47050674773) 成功，不代表新分支已通过远端 CI。
- 没有跟踪的 `AGENTS.md`。README、`.openai/hosting.json`、`.github/workflows/ci.yml`、`package.json`、`drizzle.config.ts` 定义运行与发布约定。
- Windows、Node 24.19.0；对比两个工作树的 `package-lock.json` 哈希后复制已安装依赖。此基线不是从空缓存重装。改动前依次运行 `npm test`（148 通过，0 跳过）、`npm run typecheck`、`npm run lint`、`npm run build`，均退出 0。生产 Worker 构建有 vinext 路由静态分类提示，非失败。

## 现有实现决定的边界

| 已核对的入口 | 对本次工作的影响 |
|---|---|
| `app/page.tsx` → `components/shike-app.tsx` | 采购清单与地图是现有主应用内的功能，不新增独立页面。移动端布局重排、展示真实门店是后续阶段。 |
| `lib/map-location.ts`、`lib/map-provider.ts` | 国家采购规则与地图服务选择是两件事。保留显式地图偏好、坐标系和原有高德/Google 路径；不根据界面语言猜国家。 |
| 浏览器主动定位、采购地址解析、`/api/profile` | 账户同步的是地图模式，不扩展为存储精确位置、采购地址或门店历史。访客使用本地采购逻辑无需账号。 |
| `/api/places`、`/api/google-places`、`lib/map-usage*.ts` | 已有高德及 Google Nearby、Text Search、地理编码和配额记录，不重建；本轮无需真实地图 Key、远程 Places 或 LLM。 |
| `db/index.ts`、`db/schema.ts`、`drizzle/` | Cloudflare D1 绑定 `DB`，Drizzle SQLite 方言；基线迁移编号 `0000`–`0010`。新数据表不得依赖用户身份或覆盖用户数据。 |
| `tests/*.test.ts`、`.github/workflows/ci.yml` | CI 使用 Node 24；安装后执行 Node 测试、类型检查、lint、Worker 构建。现有浏览器与真实地图脚本是独立验证，不能用单测替代真实 API 验收。 |

## 数据源核对

取自[官方 PriceCatcher 名录](https://data.gov.my/data-catalogue/lookup_premise)的 CSV（KPDN / DOSM，CC BY 4.0）。审计样本 SHA-256：`28fdc9e7143aa55a41eacaeea391b7e985e718df3bc07ce52f0f77374c9f1c84`。表头是 `premise_code,premise,address,premise_type,state,district`，没有坐标。源中有 `-1` 未知门店、餐饮类别、带逗号的地址和尾部空格。导入后只把符合采购条件的记录作为默认候选，不承诺门店仍营业、库存、售价或认证；不把行政区中心当作门店坐标。
