# Historical local payment simulation

For the official Vibe Pay integration and onboarding, see [Alipay web checkout](alipay-web-pay.md). This page records the earlier isolated fixture release.

**Decision at that release: no real checkout.** Neither a successful redirect nor a fixture can write a Sites membership. The deployed orders and webhook handlers still unconditionally return `503 PAYMENTS_UNCONFIGURED`; the production catalog is empty. No environment value installs a production adapter.

## Public documentation verified for this review

- [Alipay AI payment overview](https://aipay.alipay.com/docs/overview.html), §2.1: Vibe Pay targets web/mobile application collections. Basic collection provides payment, order lookup and refund primitives; the creator owns checkout, orders and entitlement management. The smart collection suite is provided through partner platforms and includes order/payment and entitlement management. These are different integration paths, not evidence that this project has either capability.
- [Official Vibe Pay product page](https://aipay.alipay.com/products/vibe-pay): individuals and enterprises may apply; the independent developer mode is selectively opened and requires approved application. Eligibility to apply is not approval. The suite advertises product/order/entitlement management. Fixed-term purchases do not imply automatic debit consent.
- No verified project approval, merchant/app authorization, keys, callback verification contract or live product configuration. Nothing here specifies an Alipay endpoint, signing algorithm, signature field, checkout URL, or notification acknowledgment. The local HMAC is **not** a provider signature. No Alipay sandbox or live transaction was attempted.

## Run the local checkout

Node ≥22.13; no external dependencies, account, DB configuration or network access required. From the project root in PowerShell:

```powershell
$env:SHIKE_PAYMENT_MODE = 'sandbox'
node payment-sandbox/server.mjs
```

Open the printed **127.0.0.1** URL. Paste the one-time terminal code, select a draft SKU, create an order and press 模拟签名付款通知. Open the unlocked test-content link; inspect the effective interval, reconcile, then simulate a full refund and try that link again. Restart to reset **all** fixture data and the signing key. Never port-forward or deploy this harness. Unset/disabled/production/unknown modes cannot start it. Do not supply real Sites cookies, merchant IDs, secrets or customer information.

The authenticated fixture catalog uses integer CNY minor units, immutable SKU versions, listing state and half-open effective windows. Prices (290/1290/690) apply only to simulated Plus 7/30-day and Fit 7-day cards; all use the `sbx_` namespace. An order snapshots SKU/version, entitlement, duration, currency and price. There are no recurring mandates. Authorization checks only unlock local test content.

## State and isolation

- The standalone process opens only SQLite `:memory:`; no filename parameter, D1 binding, platform account IDs, Sites adapter, or connection to production. Tables: `sbx_orders` (order and one grant window), `sbx_provider` (independent simulated provider state), `sbx_events` (accepted state transitions). The Sites tables `payment_orders`, `payment_events` and `subscriptions` are neither imported nor migrated. No new persistent personal data, export/deletion path or main migration is needed.
- Same-origin POSTs and a one-time opaque login token establish an expiring server-owned fixture session. The client cannot submit amount, merchant, status, dates or another owner. Duplicate `(owner, request)` returns the original order, or rejects a conflicting SKU/version.
- Pending orders expire after 15 minutes. Only a verified, fresh fixture plus matching provider lookup can deliver. A timely capture with lost notification can be recovered by reconciliation after expiry; an order not captured before the deadline cannot be paid. Verify app, merchant, local order, transaction, SKU/version, currency, amount and capture time. A mismatch errors without granting. Correct the fixture/provider discrepancy before retry; do not force a grant.
- State/entitlement dates and the unique event receipt commit together. Replay does not extend time. A second paid card of the same entitlement starts at the later of now and the last paid interval's end. Full fixture refunds are terminal: revoke **only that order's** present/future access, without shifting another grant or undoing past access. Half-open access intervals automatically lapse to Free. This fixture policy is not a production refund or consumption policy.
- Operator surface `CommercialPaymentAdapter` extends the existing normalized checkout, notification and order lookup contract with idempotent full-refund submission and bounded reconciliation pages. No live implementation or operator endpoint is registered. Per-order fixture reconciliation compares the local provider state and safely applies a missing transition; it does not download an Alipay settlement file.

## Before reconsidering production (all blocking)

1. Document the chosen integration path, invitation/approval, contracting entity, authorized merchant and app, approved product and scopes. Verify the target feature actually delivers, formal prices/versions/dates are signed off, and customer terms/refund policy cover consumed service and renewals.
2. Obtain the applicable current technical contract from the approved channel: exact checkout, lookup, refund and reporting interfaces; signature canonicalization, certificate/trust chain, timestamp/replay limits, raw callback handling, acknowledgments, retry policy and credential rotation. Confirm identity, amount, currency, capture/refund semantics, timeouts and anomaly handling. Do not transfer any local fixture convention.
3. Use separately managed non-production and live secrets/bindings, owner authorization and audit; test provider-authorized sandbox failures, reconciliation drift, disputes, privacy/retention, rollback and incident handling. Never expose credentials in browser, fixtures or logs.
4. Require an independent release review and explicit operational clearance for a separate production implementation. No mode switch in this change suffices.

## Reproducible local evidence

```powershell
node --experimental-strip-types --test tests/payment-sandbox.test.ts tests/payments.test.ts
python tests/payment-sandbox-browser.py --chromium "$env:ProgramFiles\Google\Chrome\Application\chrome.exe" --evidence "$env:PI_SCRATCH_DIR/h-payment-evidence"
```

Local verification: 10 payment scenarios passed (6 existing commercial guards, 4 new fixture/integration groups). Real browser exercised login → order → signed capture → gated fixture content → reconcile → refund → 403, with 390px screenshots `sandbox-paid.png` and `sandbox-refunded.png`. SQLite fault injection rolls back provisional delivery and reconciliation safely retries. The HTTP test issues concurrent duplicate orders/captures and checks that another account cannot see or change the entitlement. These results establish local behavior only.
