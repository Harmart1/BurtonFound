# Burton & Found — Canadian commercial launch and owner operations

Updated December 8, 2026. This document describes the deployed Canadian store, not the deliberately locked source preview configuration. Historical pre-launch instructions below are superseded for the existing live release.

## Current verified evidence (December 8)
- [Live store](https://burtonandfound.ca/) and [private owner dashboard](https://burtonandfound.ca/admin/orders.html).
- [Live commerce monitor](https://github.com/Harmart1/BurtonFound/actions/runs/47966843861): passed live merchant, charges/payouts, signing, checkout, Canada-only rates and 229 approved/available listings at the time of the run. No payment created.
- [Public search readiness](https://github.com/Harmart1/BurtonFound/actions/runs/47981671405): passed live sitemap, canonical and indexing checks.
- [Account email readiness](https://github.com/Harmart1/BurtonFound/actions/runs/47986969110): public auth configuration passed; not proof of inbox receipt.
- [Public performance snapshot](https://github.com/Harmart1/BurtonFound/actions/runs/47993332899): passed corrected live-mode check.

## Before public promotion / first order
- [ ] Confirm receipt of the separate Burton & Found owner notification test at the authorized iCloud mailbox; check the first actual alert against Stripe and the private dashboard. Keep customer data, credentials and infrastructure separate from Strategic Freedom. The hourly alert is not a payment authorization.
- [ ] Verify actual customer signup/reset email receipt. For each guest purchase, send the full agreement and dispatch/tracking information manually if automatic customer delivery is not verified; retain records.
- [ ] Inspect originals, prepare protective materials and confirm actual packed dimensions, tracked shipping price and any insurance before dispatch. Canadian flat rates are CAD $19.95 standard / $34.95 express, not carrier quotes.
- [ ] Review new stock individually: title, edition/printing, limitation, signature, condition, ownership, unique physical unit and pricing. Do not publish unverified rare books or other incoming inventory as available.
- [ ] Review seller's current tax position and records, and verify that the existing terms, address, support process and shipping policy reflect actual operations.
- [ ] When a paid order arrives: verify payment in Stripe, review address/stock exceptions, send agreement, pack and track, update fulfillment and send customer dispatch notice. Reconcile fees/refunds/payouts against accounting records. Do not email raw payment details or private customer information in owner alerts.

## Release discipline
Existing Canada-only payment and shipping configuration is preserved by the guarded live maintenance workflow. Never deploy the default preview configuration over live commerce, activate unverified stock or widen shipping/tax/payment scope without separate approval. No real purchase has been made by this readiness review. US/international checkout and live carrier rates are deferred. Keep historical records for context; use current verified runtime results for launch decisions.

<details><summary>Historical November 25 pre-launch checklist (superseded)</summary>

# Burton & Found — current owner launch checklist

Updated November 25, 2026. The current deployment uses the existing Cloudflare **Worker**, not a new Pages project. All payment, carrier quote, payout, tax, cross-border, and indexing approvals remain off. This checklist supersedes the initial 22-listing setup instructions.

## Current sources of truth

- [Deployed storefront](https://burtonfound.timharmar.workers.dev/)
- [Private owner launch dashboard](https://burtonfound.timharmar.workers.dev/admin/orders.html)
- [Live coordination tracker](https://github.com/Harmart1/BurtonFound/issues/16)
- [Latest inventory reconciliation runs](https://github.com/Harmart1/BurtonFound/actions/workflows/launch-inventory-audit.yml) — download the current CSV rather than assuming old counts.
- [Stripe sandbox readiness and owner runbook](STRIPE_PAYMENT_LAUNCH_2026.md)
- [Canada Post and FedEx Canada/U.S. rollout](CARRIER_LAUNCH_CA_US.md)
- [Legal and policy checklist](POLICIES_LAUNCH_CHECKLIST.md)

## Owner work before test checkout

- [ ] Confirm actual seller identity, tax registration/status and appropriate tax treatment; complete Stripe verification and payout setup through Stripe itself.
- [ ] Verify the correct Stripe merchant's sandbox credentials and test webhook. Never paste secrets into source, public issues or chat.
- [ ] Choose the branded domain, configure DNS and HTTPS, establish a working seller mailbox, and test Supabase customer confirmation/reset redirects and email delivery.
- [ ] Verify owner login and admin allowlist, and confirm a normal user cannot see admin information.
- [ ] Download the current inventory reconciliation. Physically inspect, price and confirm every offered original and any shared bundle inventory. Never create stock based only on an image or a design.
- [ ] Fill the measured packed-parcel worksheet for saleable SKUs and supported combined carts. Obtain and validate carrier account credentials and genuine Canada/U.S. rates.
- [ ] Confirm tracked shipping, handling, cross-border duties/customs, returns, privacy, accessibility and support policies.
- [ ] Verify checkout cancellation, expiry, payment failure, idempotency, shared-inventory overlap, destination mismatch, tax, real carrier quote totals and anti-abuse controls in a separate test-only release.

## Release discipline

The ordinary preview deployment must remain main-branch-only and fail closed unless all preview flags match the safe defaults, including disabled checkout, payments, payouts approval, taxes, carrier quotes, provider production approvals, U.S. customs approvals and search indexing. The release guard checks these settings before Cloudflare credentials are used. This is not evidence of merchant approval or physical stock.

A future test checkout or real-money release must be separately reviewed; never bypass the preview guard or turn on a single payment flag to launch. Verify live payout status, genuine rates, approved stock, tax setup, domain and customer emails, and obtain explicit owner authorization. Never submit real cards to a preview.


</details>
