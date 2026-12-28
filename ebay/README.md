# Burton & Found on eBay Canada

Draft integration. No deployment, credentials, subscriptions or scheduled actions are included. Run from the repository root on Node 22+. Test with `node --test ebay/sync.test.mjs`. Use an isolated sandbox seller and dedicated test database first.

## Verify the seller before connecting inventory

Use the seller OAuth grant with commerce.identity.readonly and permission to read the account email. Set BF_EBAY_SELLER_EMAIL in the private runner environment for that mode. Keep real addresses and tokens out of source control. Run `node ebay/sync.mjs --check-seller` with BF_EBAY_MODE and the three eBay credentials. This only authenticates and reads the account. It requires no database access and never publishes. Missing or mismatched email stops the check.

Verify the returned sellerId against the intended seller before saving it in private state. Keep that ID when changing an email on the same account. Never repoint existing state at a different seller. Every sync verifies both the email and saved ID before touching inventory.

## Prepare

* Reserve the BFCA- prefix exclusively for this integration. Verify there are no prior offers or inventory items under these IDs. Use one seller and one runner per private state directory. The runner reads the local storefront JavaScript at each invocation, so update the checkout with each reviewed site release.
* Create a private directory outside the checkout with mode 0700. Set BF_PRIVATE_DIR to its absolute path. Generate rules.json there using `node ebay/rules.mjs`. Inspect every listing's category, allowed condition, required item specifics (arrays of strings), seller location, payment, shipping and return IDs before setting approved to true. Confirm Canada shipping, picture dimensions, listing limits, fees and the live price for each SKU. Set rules only for stock you physically verified. Prefer singles or approve a set while excluding all its component listings.
* In a secret manager provide EBAY_CLIENT_ID, EBAY_CLIENT_SECRET and EBAY_REFRESH_TOKEN for a seller authorized for sell.inventory and sell.fulfillment.readonly. Provide SUPABASE_URL and SUPABASE_SECRET_KEY only to the trusted runner. Set BF_EBAY_MODE=sandbox, BF_TEST_DATABASE to the same isolated Supabase URL and BF_TEST_CATALOG to a controlled test /api/catalog mirror with explicit checkout_eligible flags. Sandbox writes change the configured database. Never point it at production.
* Initialize sandbox.json in that directory once with the actual client ID, database URL and an ISO timestamp before the first offer. Back up state securely and never reset it to resolve failures.

```json
{"sellerId":"VERIFIED_ID","client":"APP_ID","db":"https://PROJECT.supabase.co","since":"ISO_TIMESTAMP","offers":{},"pending":{},"blocked":[]}
```

## Pilot

Run `node ebay/sync.mjs` with BF_PUBLISH_SKUS set to one approved SKU for initial publication. Clear that variable for subsequent runs. It takes a comma-separated allowlist. Validate photo ingestion, price edits, shipping and order import with sandbox purchases. Test a website hold and expiry, overlapping sets and seller cancellation. No listing can be restored automatically after withdrawal. Review the listing and sale history before manually clearing stopped or pending state or restoring product availability.

The runner polls orders with a one-hour overlap, marks related bf_products inactive including sets, and withdraws managed offers when the site no longer permits checkout. Fulfil and handle refunds in eBay. Cancellations and unpaid orders stay blocked for review. Check concurrent Stripe holds immediately. This does not create Stripe orders or modify payment credentials. Validate the live schema against the repository and verify checkout rejects inactive SKUs before rollout.

## Production prerequisites

Use separate production.json, seller tokens, database and reviewed rules. Production requires BF_EBAY_MODE=production and BF_APPROVED_SELLER_SYNC=YES. Only enable after seller approval, sandbox verification and a controlled pilot. Use a single persistent host with a monitored recurring invocation, failure alerts and a stale-run alarm. Review a stale lock before deleting it. Reconcile the seller dashboard and database after any outage. Each run checks managed offers remotely. Price changes use price-only updates. Changed metadata requires manual review. Monitor lastSuccess separately from the order cursor. Check API quota before expanding the pilot. Never edit managed listings through a second integration.

Polling leaves a simultaneous sale window. A failed data source can leave existing offers live. Before scaling, add prompt checkout and eBay event handling, monitor conflicting reservations and implement reviewed recovery for expired holds. Allocate exclusive stock to one channel if zero oversells are required. The draft uses public photo URLs. Version image filenames when replacing a photo so the change is detected.

## Recovery and monitoring

Run the pilot with one product. Alert on any nonzero exit or a lastSuccess older than two polling intervals. Never run a second copy against the same seller. For incomplete publication, compare the exact offer and listing IDs in Seller Hub before recovering private state. A mismatched listing, unexpected quantity, unknown sale or missing metadata blocks new publication. Do not delete state to retry. Rules, tokens and state must stay outside the repository. After a failed run review live offers and web reservations immediately. No automatic relisting is performed.

After a successful single-item pilot, clear BF_PUBLISH_SKUS. Use node ebay/monitor.mjs --once for one reconciliation, then node ebay/monitor.mjs under a single supervisor. The default delay is 120 seconds after each success. Set BF_INTERVAL_SECONDS between 60 and 900 based on API quota and measured run time. The runner stops on errors or a run exceeding that interval. Configure a separate host monitor to run node ebay/monitor.mjs --check and alert on nonzero exit. Investigate before restarting, particularly after timeouts. A verified positive sold quantity also blocks the related web inventory if the order feed lags.

## Draft review

Generate rules in an empty private directory. Each conflicts list identifies other products sharing physical inventory. Prefer a single with no conflicts for the pilot. If verifyCopies is true, inspect both physical copies and all related sets. Only set copiesConfirmed on the specific rules after checking that separately catalogued items really are distinct. Leave uncertain stock unapproved. Keep approved titles, descriptions, image URLs and unit lists identical to the review snapshot. When any of these change, the product becomes ineligible and the next successful reconciliation can withdraw its offer. Compare a fresh export with private rules before rollout. Never overwrite the private state or bulk approve a new export.
