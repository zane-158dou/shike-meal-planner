# 食刻 Editorial Kitchen v2.0 验收

改版基线为 `73942b8`。基线截图来自旧版 Worker，新截图来自新版生产构建的本地 Worker。对照图左为改版前，右为改版后。两侧均采用无密钥的可复现工作区和相同视口。

| 页面 | 手机 390 × 844 | 桌面 1440 × 960 |
| --- | --- | --- |
| 计划 | [截图对照](mobile-plan.webp) | [截图对照](desktop-plan.webp) |
| 清单 | [截图对照](mobile-shopping.webp) | [截图对照](desktop-shopping.webp) |
| 采购 | [截图对照](mobile-map.webp) | [截图对照](desktop-map.webp) |
| 食谱 | [截图对照](mobile-recipes.webp) | [截图对照](desktop-recipes.webp) |

![手机端计划页左为改版前、右为改版后的截图](mobile-plan.webp)

另附 [新版手机端门店列表](mobile-map-live.webp)。截图在本地新版中复用现有线上高德接口的真实响应，保留其门店、地址和搜索距离。

改版期间 `main` 合入了 [食刻 Fit](https://github.com/zane-158dou/shike-meal-planner/pull/8)。本分支已接入其表单、模型规划和训练日/休息日的餐次目标，保留档案隐私约束。可查看 [新版手机端 Fit 表单](mobile-fit.webp)。

## 基线评审

基线通过 36 项单元和 API 测试、6 项浏览器端到端测试、TypeScript 检查及生产构建。另对线上现有版本拍摄了首页的桌面和手机基线，线上版本与本地设计的发布状态分别记录。

Impeccable 的两份独立评审以真实截图、源码和浏览器扫描为依据。设计评审评分为 21/40。手机端的 AI 在菜单之后，多个关键控件小于 44px，换菜会清除采购勾选，手动选菜会默认替换首餐，无 Key 的采购页同时提供无法产生站内门店结果的搜索按钮和高德外链。基线首页的渲染检测在手机上报告 32 项、在桌面上报告 38 项，其中对比度问题分别为 28 项和 34 项。

## 设计实施

| Impeccable 步骤 | 产出 |
| --- | --- |
| `init` | 记录产品用户、工作流、数据及服务约束，确认食刻备份与 Mealie 移除的边界 |
| `document` | 从原源码、样式和截图提取基线，建立新版 [DESIGN.md](../../DESIGN.md) |
| `critique` | 分开执行设计评审和渲染检测，确认首屏优先级、采购反馈、触达与换菜问题 |
| `audit` | 检查对比度、结构、响应式、动效和实现质量，保存源码和渲染检测结果 |
| `shape` | 确立 AI 与本地规划双入口、日期菜单、采购路径和高级设置边界 |
| `bolder` | 用宋体一级标题和自有备餐主题图建立首页视觉重心 |
| `layout` | 按日期和餐次排菜单，购物进度与待买食材独立，采购以位置和门店为先 |
| `typeset` | 使用宋体标题、中文系统无衬线和可读的数量/状态文字 |
| `colorize` | 统一六个指定颜色，用更深陶土承载普通文字 |
| `distill` | 移除重复导航、介绍性区块、嵌套采购模块和重复食谱入口 |
| `adapt` | 实现四项手机底栏、底部偏好表单、44px 主要触控区和七档视口验证 |
| `animate` | 对话框保留轻量进入过渡，等待状态尊重减少动态效果选项 |
| `delight` | 买齐时提供完成反馈，手动重置采购进度支持撤销 |
| `harden` | 分离 AI、定位和地理编码状态，验证 API Key、位置权限、失败回退及旧备份 |
| `polish` | 用本地生产构建拍摄对照，复测触屏、键盘焦点、对比度、长列表和空状态 |

## 代码变更清单

| 文件 | 变更 |
| --- | --- |
| `components/shike-app.tsx` | 首屏规划、日期菜单、显式换菜、采购清单、高德搜索与高级设置 |
| `components/fitness-panel.tsx` | 将并行合入的食刻 Fit 接入新版计划页，沿用偏好和估算流程 |
| `components/shike-dialog.tsx` | 原生对话框、ESC、焦点恢复和动态视口适配 |
| `app/globals.css`、`app/layout.tsx` | 设计 Tokens、移动优先样式、动态视口与安全区 |
| `app/procurement.css` | 删除文件，将使用中的采购样式迁入统一样式 |
| `components/food-art.tsx`、`public/editorial-kitchen.webp` | 原创菜谱本示意插画与生成的备餐主题图 |
| `lib/meal-engine.ts` | 计划更新时按合并后的采购用量保留、复核或移除勾选 |
| `tests/meal-engine.test.ts`、`tests/shike-e2e.py` | 数量变化、可撤销重置、旧数据、视口、键盘、接口失败、密钥和并发回归 |
| `PRODUCT.md`、`DESIGN.md`、`README.md` | 产品、设计与使用文档 |

沿用原 `.openai/hosting.json` 部署身份、Vinext 与 Worker 构建配置、数据库和 API。旧菜谱、计划和食材勾选继续使用同一工作区和 v1 备份格式。Mealie 沿用已合并的去依赖决定。

## 验证结果

| 检查 | 结果 |
| --- | --- |
| `npm test` | 42 项通过，含食刻 Fit 的计算、参数校验及模型数据边界 |
| TypeScript、生产 Worker 构建 | 通过 |
| ESLint | 应用源码通过。本地安装的 Impeccable 脚本在命令行排除 |
| 本地生产 Worker，Chrome | 13 项端到端用例通过。手机测试使用 Pixel 7 配置并发送触屏事件 |
| 本地开发服务器，Windows WebKit | 同一套 13 项通过，手机测试使用 iPhone 13 配置 |
| 320、375、390、430、768、1024、1440px | 两套浏览器均检查四个页面，未发现横向溢出 |
| Impeccable detector | 源码扫描 0 项。四个页面分别以 390 和 1440px 渲染，每次仅标记指定奶油底色 `#F8F5ED` |
| axe WCAG A/AA 检查 | 四页、偏好、设置弹窗及展开的 Fit 表单共 14 个渲染状态均无自动化违规。对无法自动确认的 AI 输入框占位符单独计算了对比度，为 5.89:1 |
| 密钥隔离 | 构建和 Worker 运行时分别注入三个测试值。客户端资源、HTML、渲染后的 DOM 和 `localStorage` 中未检出。配置接口只返回三个布尔值，三种服务的托管凭据输入均隐藏 |
| 高德服务 | 线上现有站点对深圳福田示例位置的 3 公里超市查询返回 HTTP 200 和 20 个 POI。新版端到端验证站内查询、授权失败、导航方式、外链及站外地图的加载时机 |

## 验证边界

- Windows WebKit 与 Chrome 的手机配置验证了浏览器引擎和触屏布局。尚未在实体 iPhone、Android 手机上执行 Safari 或 Chrome 测试，真实软键盘、定位弹窗和高德 App 接管仍待真机验证。
- AI 用例使用受控响应验证失败回退和 Token 明细。生产 DeepSeek 或通义千问的计费请求、读屏和高德 App 内的实际导航未执行。
- 生产站点继续运行原发布版本。此次交付为独立 PR。
