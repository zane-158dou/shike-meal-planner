---
name: 食刻 SHIKE
description: Editorial Kitchen · 家常菜单、采购清单与高德导航
colors:
  primary: "#234638"
  sage: "#DCE5D2"
  canvas: "#F8F5ED"
  surface: "#FFFDF8"
  accent: "#BF6542"
  accent-ink: "#93432B"
  ink: "#202B24"
  muted: "#58675C"
typography:
  display:
    fontFamily: "Songti SC, Noto Serif CJK SC, SimSun, serif"
    fontSize: "clamp(2rem, 5.4vw, 3.5rem)"
    fontWeight: 700
    lineHeight: 1.2
  body:
    fontFamily: "PingFang SC, Noto Sans CJK SC, Microsoft YaHei, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  sm: "8px"
  md: "12px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "16px"
  lg: "24px"
  xl: "32px"
components:
  primary-button:
    backgroundColor: "{colors.primary}"
    textColor: "#FFFFFF"
    rounded: "{rounded.sm}"
    height: "44px"
---

# Food planning in Editorial Kitchen

## Overview

以现代美食杂志的标题、纸张底色和备餐照片引导用户开始规划。任务界面沿用易扫读的日期、食材行、门店行和表单。视觉节奏主要来自间距和浅色分组。实际样式与 CSS Tokens 由 `app/globals.css` 维护。

## Colors

深绿用于主要操作、焦点层级和当前导航。浅绿用于日期标题、偏好入口和采购进度。暖白区分操作面板与纸色背景。陶土色 `#BF6542` 用于装饰，普通强调文字使用深陶土 `#93432B`。正文使用 `#202B24`，说明、占位符与数量元信息使用 `#58675C`。错误由可读文字、颜色和状态语义共同表达。

## Typography

页面一级标题和品牌使用系统宋体，表单、卡片、导航、数量和日期使用中文系统无衬线。正文及输入框使用 16px，次级信息以 14px 为主。依赖系统字体后备，免去外部字体请求。

## Layout

- 手机底部和桌面顶部统一为今日、规划、采购、记录、我的。今日先展示菜单与清单入口，排餐工具放在规划，设置与备份放在我的。
- 日期分组在手机上单列，宽屏铺为多列。采购清单在桌面把进度和门店入口放在右侧，在手机上使用随手可达的底部采购按钮。
- 使用 44px 最小主要触控区域、系统安全区、动态视口高度和 `VisualViewport` 约束表单面板。输入聚焦时让手机固定操作给键盘让位。

## Elevation & Depth

常规页面保持平面，以纸色和细分隔线区分区域。确认面板使用原生对话框的遮罩。过渡用于面板出现和加载状态，尊重减少动态效果的系统选项。

## 账号、权益和付费状态

「我的食刻」分区按需加载，切换账号时清除上一人的视图。会员页区别展示月度已用、处理中、剩余和北京时间重置日期；同时提示日限额可能先达到。没有有效期的账号不显示虚构日期，未知价格不显示为零元。套餐比较不宣称尚未实现的高级功能；支付未开放时不显示收款码、结算按钮或成功页。

## 商业化页面的证据与确认

在金额旁显示币种、报价日期、覆盖/缺失项数量；多方案采用相同统计口径。图表附可读数据表和样本数，区分明确跳过、无数据与已知零。自适应建议给出依据及单项确认，拒绝不改变原计划。测试订单的整个流程明确标出“沙盒 / 不扣款”，不使用与真实支付成功相同的权益文案。主流程须在 320px 到 1920px 内可读，不用整页横向滚动容纳比较表。

## Components

- **用餐规划** 单独触发 AI 或本地菜谱，保留失败时的当前菜单和输入。Token 详情默认折叠，数值取服务端返回。
- **食刻 Fit** 健身饮食规划通过「规划 → 健身饮食」进入。启用时，菜单标明训练日或休息日和每餐规划目标。更换菜谱或日期时清除相应目标展示。
- **采购** 已买量仍足够时保留勾选，用量增加时提示重新确认。门店仅展示高德返回的数据，保留可直接打开的高德链接。
- **高级设置** 模型、高德与备份独立分区。平台模型密钥不回显；可选的自带模型密钥输入默认留空。个人菜谱通过现有本机工作区或食刻备份保留。
- **图片** `public/editorial-kitchen.webp` 是本次生成并保存到仓库的备餐主题图，仅用于首页表达场景。食谱库用项目原创的菜谱本示意插画，避免把通用图当成具体菜品照片。
