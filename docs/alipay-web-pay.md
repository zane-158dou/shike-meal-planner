# 食刻 Plus 支付宝网页收款

食刻 Plus 每次付款人民币 7.99 元，成功开通日起有效 30 天，到期可手动续购。电脑与手机浏览器使用支付宝 AI 付的 Vibe Pay 基础收款。电脑使用收银台二维码，移动浏览器使用支付宝提供的网页收银台。

## 商家签约

1. 打开[支付宝 AI 付产品开通](https://aipay.alipay.com/open-flow/products)，用拟用于结算且已实名认证的支付宝账号登录。选择实际经营身份，进入 **Vibe Pay AI 应用收款 → 基础收款能力 → AI 网页应用收款**，选择页面引导接入。
2. 经营网址填写 [meal-shike.website](https://meal-shike.website)，业务填写“食刻 Plus 会员，人民币 7.99 元 / 30 天，用户主动下单，到期手动续购”。按实际经营内容选择平台展示的经营类目。准备网站首页、会员商品与定价页、展示支付宝付款方式的支付页三张截图。主体资质、网站备案、费率与结算以签约页面呈现的要求为准。
3. 由商户本人复核提交资料、确认协议并完成签约。产品开通后，选择获授权的网页应用，核对生产 App ID、签约商户 PID、应用私钥和支付宝公钥。优先沿用同一主体下已经关联食刻收款的支付宝应用。应用公钥上传到支付宝，应用私钥保存在服务端。
4. 在现有 Sites 项目的生产环境为 Worker 配置下列变量。存量 Sites 项目保留原项目 ID 和 D1 绑定。沙箱和生产使用独立凭据。密钥直接写入 Sites 的 Secrets。

| 变量 | 生产值 |
| --- | --- |
| `AIPAY_SITE_ORIGIN` | `https://meal-shike.website` |
| `AIPAY_APP_ID` | 生产网页应用 App ID |
| `AIPAY_SELLER_ID` | 已签约商户的支付宝 PID |
| `AIPAY_PRIVATE_KEY` | 生产应用的 PKCS#8 私钥 |
| `AIPAY_ALIPAY_PUBLIC_KEY` | 对应生产应用的支付宝公钥 |
| `SHIKE_PAYMENT_MODE` | 发布后启用时设置为 `production` |

支付宝公网异步通知地址为 `https://meal-shike.website/api/payments/webhook`，浏览器结果页为 `https://meal-shike.website/payments/result`。生产启用前核实通知地址可从公网 POST、签约产品允许当前域名，并核对实际收款、查单、会员发放与退款。回跳页从食刻登录会话读取本人订单，付款以支付宝签名查单和异步通知为准。

## 本地官方沙箱

沙箱凭据从支付宝官方匿名沙箱取得，保存在本机忽略文件 `.alipay-sandbox.json`。其中 `sandboxAccounts.user` 为沙箱买家。可在沙箱收银台用该测试账号登录并输入测试支付密码，也可用 Android 沙箱支付宝扫描电脑版收银台二维码。[支付宝官方沙箱工具](https://open.alipay.com/develop/sandbox/tool)

本地 Worker 使用隔离的 D1 和 `SHIKE_PAYMENT_MODE=sandbox`。沙箱仅支持本机回环预览，支付结果通过支付宝签名的服务端查单确认。购买路径为 **账户 → 会员与额度 → 支付宝购买**。付款后回到食刻结果页查询，确认 Plus 生效和到期日。重复查询应继续显示同一份权益。在用 Plus 到期后，页面会重新提供购买入口。

可重复运行自动检查：

```powershell
node --experimental-strip-types --test tests/alipay-web.test.ts tests/payments.test.ts tests/payment-sandbox.test.ts
npm run typecheck
npm run build
```

交易查单、退款查询和关闭使用支付宝官方接口。退款由受授权的商户在支付宝后台处理。已付款订单的签名查单确认全额退款后，食刻撤销该订单开通的权益。客户可在会员页查询最近订单。 [支付宝产品接入指南](https://aipay.alipay.com/docs/vibe-pay/ai-web-app-payment-qianyi/ai-web-app-payment-integration-guide.html)
