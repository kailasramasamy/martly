# Full-repo code review plan

The repo had never been through a code review before 2026-12-01. This plan works through it in small chunks, riskiest code
first. From 2026-12-01, every change is also reviewed with `/code-review` before it's committed.

**Size:** about 2,300 TypeScript files and 216K lines.

| Area | Lines |
|---|---|
| API (`apps/api/src`) | 46K |
| Admin | 39K |
| Mobile | 96K, of which 35K is the Manage persona |
| Website | 6K |
| Shared package | 7K |
| Prisma and scripts | 20K |
| Rider app | 3K |

## How each chunk runs

1. Run `/code-review <level> <paths>` with the chunk's paths. Use `high` for money, orders, access and prod-data code, and
   `medium` for the rest. Don't pass `--fix` on the first run.
2. Go through the findings together. For each one, decide:
   - **fix now**
   - **later**: add it to the backlog below
   - **not a problem**: note why, so the next review doesn't raise it again
3. Fix the "fix now" findings, run `/code-review` on the fix, then commit. One commit per chunk, `fix(review): <chunk>`.
4. Deploy API and admin fixes. Mobile fixes wait for the next app build. Update the chunk's status and finding counts here.

Rules for every chunk:
- **Stay inside the chunk.** A finding that leads into another chunk goes in the backlog, not into this chunk's fix.
- **Behaviour changes need the user's OK** before fixing: pricing, permissions, anything customers see. Plain bugs can just be fixed.
- **Test what you fix:**
  - API fixes: run `npx tsx --test 'src/**/*.test.ts'` plus a check of the changed endpoint on the local DB.
  - App fixes: run the typecheck.

Status values: `todo` · `reviewing` · `fixing` · `done`. "Findings" is written as found / fixed / deferred.

## Phase 1: money and orders (API, `high`)

| # | Chunk | Paths | ~Lines | Status | Findings |
|---|---|---|---|---|---|
| 1.1 | Orders | `apps/api/src/routes/orders/`, `services/order-*.ts`, `services/returns/`, `services/reorder.ts`, `services/cart-review.ts`, `services/cart-transfer.ts` | 3.2K | done (2026-12-01) | 10 / 9 / 1; the fix reviews found 9 more, fixed or backlogged |
| 1.2 | Payments and wallet | `services/payment.ts`, `services/wallet-recharge.ts`, `services/membership-purchase.ts`, `routes/payment-webhooks/`, `routes/wallet/`, `routes/memberships/` | 1.3K | done (2026-12-01) | 10 / 9 / 1; the fix review found 8 more, 7 fixed, 1 accepted |
| 1.3 | Pricing, offers, price review | `services/pricing.ts`, `services/line-pricing.ts`, `services/store-offers.ts`, `services/coupons.ts`, `services/coupon-offers.ts`, `services/pack-deals.ts`, `services/master-price.ts`, `services/price-review/`, `services/promo/`, `routes/coupons/`, `routes/promos/`, `routes/offers/`, `routes/price-review/`, `routes/store-products/` | 3.4K | done (2026-12-01) | 10 / 9 / 1 (coupon race was already guarded); the fix reviews found 9 more, 8 fixed, 1 backlogged |
| 1.4 | Ledger, credits, loyalty, referrals | `services/ledger/`, `services/credits/`, `services/referral-code.ts`, `routes/ledger/`, `routes/credits/`, `routes/loyalty/`, `routes/referrals/` | 2.4K | done (2026-12-01) | 10 / 9 / 1; the fix reviews found 11 more, 9 fixed, 2 accepted |
| 1.5 | Subscriptions and monthly list | `routes/subscriptions/`, `services/subscriptions/`, `services/monthly-list/`, `routes/monthly-list/` | 2.0K | done | 13 / 12 / 1 (+19 more found and fixed reviewing the fix) |
| 1.6 | Stock | `services/stock.ts`, `services/stock-ledger.ts`, `services/stock-count-review.ts`, `services/stock-check/`, `routes/stock/`, `routes/stock-check/` | 1.4K | done (2026-12-01) | 10 / 10 / 0 (+ about 30 more found over 11 fix reviews; 3 backlogged) |

Paths in this table and the next two are under `apps/api/src/`.

## Phase 2: access and platform (`high`)

| # | Chunk | Paths | ~Lines | Status | Findings |
|---|---|---|---|---|---|
| 2.1 | Auth and access | `middleware/`, `services/otp.ts`, `services/auth-tokens.ts`, `services/permissions.ts`, `services/ws-access.ts`, `services/order-access.ts`, `services/catalog-access.ts`, `services/rate-limit.ts`, `services/secrets.ts`, `services/signed-link.ts`, `services/account-deletion.ts`, `routes/auth/`, `routes/users/`, `routes/organizations/` | 1.9K | done (2026-12-01) | 10 / 10 / 0; the fix reviews found about 20 more over 6 passes, fixed or backlogged (7) |
| 2.2 | Server setup | `app.ts`, `server.ts`, `load-env.ts`, `plugins/`, `lib/`, `utils/`, `services/ws-manager.ts`, `services/error-reply.ts` | 1.8K | done (2026-12-02) | 10 / 10 / 0; the fix reviews found about 25 more over 5 passes, fixed or backlogged (4) |
| 2.3 | Shared permissions and constants | `packages/shared/src/permissions/`, `packages/shared/src/constants/` | ~1.5K | done (2026-12-02) | 10 / 10 / 0; fix reviews found 9 more over 2 passes, fixed or backlogged (1) |

## Phase 3: rest of the API (`medium`)

| # | Chunk | Paths | ~Lines | Status | Findings |
|---|---|---|---|---|---|
| 3.1 | Catalog | `routes/products/`, `routes/brands/`, `routes/categories/`, `routes/catalog-drafts/`, `services/catalog-agent/`, `services/product-delete.ts`, `services/brands.ts`, `services/brand-*.ts`, `services/loose-staples.ts`, `services/units.ts` | 3.5K | done (2026-12-02) | 10 / 10 / 0; the fix review found 3 more, 1 fixed, 2 backlogged |
| 3.2 | Store onboarding and stores | `services/onboarding/`, `routes/onboarding/`, `routes/stores/`, `services/store-resolve.ts`, `services/store-discovery.ts`, `services/towns.ts`, `routes/towns/` | 2.0K | done (2026-12-02) | 10 / 10 / 0; fix reviews found 17 more over 2 passes, fixed or backlogged (2) |
| 3.3 | Search | `services/search*.ts`, `services/store-search.ts`, `services/spell.ts`, `services/sponsored*.ts`, `services/ranked-page.ts`, `routes/search/` | 1.5K | todo | |
| 3.4 | Delivery | `services/delivery/`, `services/delivery-trips.ts`, `services/driving-distance.ts`, `routes/delivery-*/`, `routes/riders/`, `routes/rider-location/`, `routes/express-delivery/` | 2.6K | todo | |
| 3.5 | Notifications and support | `services/notify/`, `services/notification.ts`, `services/staff-alerts.ts`, `services/order-broadcast.ts`, `services/whatsapp/`, `services/scheduler/`, `routes/notifications/`, `routes/support/` | 3.1K | todo | |
| 3.6 | Home, storefront, web shop | `services/home/`, `services/storefront/`, `routes/home/`, `routes/home-layout/`, `routes/storefront/` | 2.8K | todo | |
| 3.7 | Web shop and seasonal | `services/web-shop/`, `services/seasonal/`, `services/festive-hero.ts`, `services/festival-rank.ts`, `routes/web/`, `routes/festive/`, `routes/festival-events/` | 2.8K | todo | |
| 3.8 | Marketing | `services/marketing/`, `services/brand-campaigns/`, `routes/marketing/`, `routes/marketing-admin/`, `routes/brand-campaigns/`, `routes/collections/`, `services/collection-*.ts`, `routes/banners/` | 3.0K | todo | |
| 3.9 | AI, media, images | `services/item-sketch/`, `services/pack-render/`, `services/pack-tiles/`, `services/pack-images.ts`, `services/media.ts`, `services/translate/`, `services/speech/`, `services/store-voice/`, `services/cart-builder/`, `routes/ai/`, `routes/uploads/`, `routes/speech/`, `routes/store-voice/` | 2.7K | todo | |
| 3.10 | Remaining routes | `routes/recipes/`, `routes/reviews/`, `routes/store-ratings/`, `routes/review-analytics/`, `routes/customer-insights/`, `routes/store-intelligence/`, `routes/dashboard/`, `routes/shopping-list/`, `routes/wishlist/`, `routes/addresses/`, `routes/places/`, `routes/smart-reorder/`, `routes/list-*/`, `routes/store-walk/`, `services/store-walk.ts`, everything else not covered above | 4.5K | todo | |

## Phase 4: shared schemas and types (`medium`)

| # | Chunk | Paths | ~Lines | Status | Findings |
|---|---|---|---|---|---|
| 4.1 | Schemas and types | `packages/shared/src/schemas/`, `packages/shared/src/types/`, the rest of `packages/shared/src/` | 5.5K | todo | |

## Phase 5: mobile, customer side (`medium`; checkout chunk `high`)

| # | Chunk | Paths | ~Lines | Status | Findings |
|---|---|---|---|---|---|
| 5.1 | Cart, checkout, payments (`high`) | `apps/mobile/components/{cart,checkout,order,orders,credits,membership}/`, `apps/mobile/app/{order,order-success,subscription}/`, `apps/mobile/app/{checkout,wallet,membership,live-tracking,return-request}.tsx` | 5.5K | todo | |
| 5.2 | App core | `apps/mobile/lib/`, `apps/mobile/app/_layout.tsx`, `apps/mobile/app/(auth)/`, `apps/mobile/app/(tabs)/`, `apps/mobile/components/account/`, `apps/mobile/components/location/` | 12K: split if the review is too long | todo | |
| 5.3 | Browse | `apps/mobile/components/{home,search,store-discovery,brands,collection,category-directory,festival}/`, `apps/mobile/app/{product,category,brand,collection,store,festival,deals}/` | 9K | todo | |
| 5.4 | Store walk and lists | `apps/mobile/components/{store-walk,monthly-list,cart-builder,shopping-list,store-voice}/`, `apps/mobile/app/recipe/`, the rest of `apps/mobile/app/*.tsx` | 7K | todo | |

## Phase 6: mobile Manage persona (`medium`)

| # | Chunk | Paths | ~Lines | Status | Findings |
|---|---|---|---|---|---|
| 6.1 | Orders and money | `components/manage/{orders,finance,returns,customers,today,credits}/`, matching `app/manage/` screens | 4.5K | todo | |
| 6.2 | Catalog and pricing | `components/manage/{products,add-product,price-review,loose-staples,catalog-drafts,item-capture}/`, matching screens | 5.5K | todo | |
| 6.3 | Stock | `components/manage/{inventory,stock,stock-check}/`, matching screens | 3.2K | todo | |
| 6.4 | Delivery and riders | `components/manage/{delivery,rider,fleet,delivery-config}/`, matching screens | 5.2K | todo | |
| 6.5 | Marketing and storefront | `components/manage/{marketing,storefront,home-layout,collections,offers,recipes,reviews}/`, matching screens | 7K | todo | |
| 6.6 | Platform (super admin) | `components/manage/platform/`, matching screens | 5.5K | todo | |
| 6.7 | Shared Manage UI and the rest | `components/manage/{ui,org,taxonomy,insights,store-voice,onboard,support}/`, `components/manage/*.tsx`, `app/(manage)/`, the remaining `app/manage/` | 6K | todo | |

Paths in this table are under `apps/mobile/`.

## Phase 7: admin panel (`medium`)

| # | Chunk | Paths | ~Lines | Status | Findings |
|---|---|---|---|---|---|
| 7.1 | Shell, providers, shared parts | `App.tsx`, `providers/`, `hooks/`, `components/` | 3K | todo | |
| 7.2 | Catalog | `pages/{products,brands,categories,catalog-drafts,store-products,price-review,loose-staples,featured-products}/` | 7K | todo | |
| 7.3 | Orders, money, customers | `pages/{orders,finance,customers,return-requests,subscriptions,subscription-config,loyalty,referrals,welcome-credit,coupons,memberships,offers}/` | 6K | todo | |
| 7.4 | Marketing | `pages/{brand-campaigns,marketing,notifications,promos,collections,home-layout,storefront,store-posts,festival-calendar,recipes}/` | 10K: split if the review is too long | todo | |
| 7.5 | Stores, stock, delivery, the rest | `pages/{stores,users,stock,stock-counts,stock-check,stock-receive,delivery-*,riders,express-delivery,dashboard,store-intelligence,customer-insights,support-tickets,reviews,review-analytics,onboarding,list-glossary}/` | 8K | todo | |

Paths in this table are under `apps/admin/src/`.

## Phase 8: website and rider app (`medium`)

| # | Chunk | Paths | ~Lines | Status | Findings |
|---|---|---|---|---|---|
| 8.1 | martlyshop.in | `apps/web/src/` | 5.6K | todo | |
| 8.2 | Rider app | `apps/rider/` | 3.1K | todo | |

## Phase 9: scripts that write to prod (`low`)

| # | Chunk | Paths | ~Lines | Status | Findings |
|---|---|---|---|---|---|
| 9.1 | Imports | `apps/api/scripts/shelf-photos/`, `apps/api/scripts/item-batch/` | 3K | todo | |
| 9.2 | Prod seeds still in use | `apps/api/prisma/seed-generic-*.ts`, `seed-pack-designs.ts`, `seed-search-intents.ts`, `seed-hsn-gst.ts`, `seed-master-prices.ts`, `prisma/lib/` | ~4K | todo | |

Demo seeds (`prisma/seed.ts` and the like) and old one-off scripts are skipped.

## Backlog

Findings deferred from a chunk go here, with the chunk number. Each one waits until a later chunk or feature work picks it up.

| From | Finding | Why deferred |
|---|---|---|
| 1.1 | `routes/orders/index.ts` is 1,394 lines: the POST / handler is about 465 and PATCH /:id/status about 290, far over the 500-line file and 50-line function limits. `order-broadcast.ts` has a bare `catch {}`. Move order placement, delivery side effects (loyalty, referral) and the delivery board into services, and catch only expected errors. | A large refactor of the order flow. It is safer done on its own than mixed into bug fixes. |
| 1.1 | The success screen says "paid by wallet" for an order a coupon or credit brought to ₹0 (`checkout.tsx` reads `walletFullyCovered`). Send a separate `nothingToPay` flag, or check `walletAmountUsed` before saying so. | Mobile change; goes with chunk 5.1. |
| 1.2 | `routes/memberships/index.ts` upgrade handler (~95 lines) and the wallet admin adjust handler (~85 lines) are over the 50-line limit. | Split with the order refactor; the shared upgrade credit (`upgradeQuote`) is already out. |
| 1.2 | A top-up verify that runs before Razorpay captures the payment answers 400. The app shows "verification pending" and the webhook credits it moments later. | Reads right to the customer; a pending answer can come with the next wallet work. |
| 1.3 | `routes/store-products/index.ts` GET / handler is about 93 lines, over the 50-line limit. | Split with the other long handlers. |
| 1.3 | `packages/shared/src/schemas/index.ts` is 1,824 lines, far over the 500-line limit. Move each area's schemas into its own module, as `schemas/offers.ts` and `schemas/marketing.ts` already are. | A file-wide move that touches every app's imports; do it on its own. |
| 1.4 | Loyalty `/adjust` and `GET /`, and referrals `/apply`, `GET /` and `/list` are 56–83 lines; both route files write every handler inline. | Split with the other long handlers. |
| 1.4 | Store managers with marketing permission still see the loyalty and referral settings screens (admin and Manage app), and saving now answers "Insufficient permissions". | Hide them for store-level roles with the next app work. |
| 1.5 | `routes/subscriptions/index.ts` is 951 lines and the create, PATCH and admin list handlers are over 50. Move the admin and config routes into their own module and the handlers' bodies into `services/subscriptions/`. | Split with the other long handlers. |
| 1.6 | Stock-check bulk updates (`carryUpdate`, `saveSizes`) lock rows in scan order, not id order, so they can still deadlock with a count approval on the same aisle. Lock with `ORDER BY id COLLATE "C" FOR UPDATE` first. | Rare (an aisle-wide stock check during an approval of that aisle); low risk. |
| 1.6 | Packed units on a count's shelf snapshot are `quantity` only. BOGO `freeQuantity` units are packed too, but delivery also deducts only `quantity`, so free units never leave stock. | A ledger question for buy X get Y offers; check with chunk 1.3's offers owner. |
| 1.6 | In the admin, an approver entering a recount sends every line, not just the flagged ones, and gets "Only the products sent for recount can be counted again". | Admin change; send only `recountRequested` lines during RECOUNT. |
| 2.1 | A team member removed from their last store (Users, store staff or Riders) keeps their STAFF/RIDER role with no organization, so login and OTP refuse them and they lose their shopper account and wallet. Turning them back into a CUSTOMER breaks adding them back (store-staff add never sets the role). | Design decision: login falls back to a shopper session for an org role with no organization, or adding to a store sets the role. |
| 2.1 | Rider routes (`POST /riders`, `PUT /riders/:id`) still set a phone (an OTP login), email and password from the request, with no OTP, so a manager could put their own number on a rider's login. | Behaviour change: riders are created by phone today. Decide how riders get their number (invite + OTP). |
| 2.1 | Trip creation and assignment don't lock the rider, so a removal or deletion can pass `assertNoActiveTrips` while a trip is being assigned. `DELETE /riders/:id` ignores PLANNED trips. | Delivery chunk: take `lockUser` in the trip-assign transactions; reuse `assertNoActiveTrips` in the riders route. |
| 2.1 | Admin user create and edit compare emails case-sensitively and don't map P2002 to 409, so `Owner@x.in` and `owner@x.in` can both exist. | Lowercase emails in the user schemas (login too) after checking prod for case duplicates. |
| 2.1 | A super admin demoting staff to CUSTOMER leaves their store links, and can delete an organization's only ORG_ADMIN with no warning. | Admin guardrails. |
| 2.1 | `verify-otp` for a brand-new number double-tapped can 500 on the unique phone. | Catch P2002 on create and re-read by phone. |
| 2.1 | Owners lost "Delete customer" (it always returned 403). If owners should be able to drop a shopper from their org, that needs its own route. | Product decision. |
| 2.2 | A catalog draft whose run hangs (an AI or image call that never returns) stays PROCESSING and holds a worker slot until the API restarts. A time limit alone lets a second run overlap the abandoned one. | Make `runDraft` cancellable (AbortSignal through the pipeline), then fail it after a time limit. |
| 2.2 | A slot auto-planned with no rider rostered isn't re-planned when a rider is added later; staff re-plan by hand (they get the "0 trips, N over capacity" notice). | Product decision: re-try automatically when the roster changes. |
| 2.2 | `services/order-broadcast.ts` swallows every error in a bare `catch {}`. | Orders chunk: catch only what a broadcast can throw, and log it. |
| 2.2 | Live sockets learn about a removed account, role change or new store assignment within 5 minutes (access re-check), not instantly. | Fine for now; push a close to the user's sockets from the team routes if it matters. |
| 2.3 | Customer detail screens load the wallet (REFUNDS_ISSUE) while the module needs TEAM_MANAGE; only owners hold either today. | Gate the wallet card and fetch on `customers` edit in admin and mobile. |
| 3.1 | Product edit: a sketch redraw that fails after the new size is saved (e.g. S3 down) returns 500 for a save that went through. | Queue sketch redraws, or log and carry on, so the save still returns. |
| 3.1 | Product edit: the price-within-MRP check reads variants before the transaction, so two saves at once (one lowering the MRP, one raising the price) can leave a price above the MRP. | Re-check inside the transaction with the variant rows locked. |
| 3.2 | `GET /stores/:id/products` passes the query's `foodType`, `page` and `pageSize` to Prisma unchecked, so an unknown food type is a 500. | Parse the listing query with a Zod schema. |
| 3.2 | `suggestPrices` runs its three price lookups with `Promise.all`, which inside catalog apply's transaction share one connection. | Run them one after another when given a transaction. |
| 1.1 | A bulk status change that hits a non-409 error stops partway. Orders already moved are notified, but the caller gets a 500 with no list. | Rare (database errors only); fold into the order refactor above. |

## Progress

- **Phases:** 1 of 9 done (phase 1, 2026-12-01). Phase 2 in progress.
- **Chunks:** 11 of 40 done.
- **Started:** 2026-12-01.
- **Now:** Phase 3, chunk 3.3: next.
