# Master prices

Most groceries and FMCG packs sell at the same price in every store. So the master catalog carries a selling price for each size,
next to its MRP, and store listings follow it unless the store sets its own price.

## Data

- `product_variants.selling_price`: the master selling price. Super admins set it for master products. An org admin can set it
  on their own org's products.
- `product_variants.price_reviewed_at` / `price_reviewed_by_id` / `price_review_outcome`: where the master price review has got to.
- `store_products.own_price`:
  - `false`: the listing follows the master price.
  - `true`: the store set its own price.
- `store_products.price` is still the price customers pay. Cart, orders and search read it as before. A master price change is
  copied into it (`syncFollowers` in `apps/api/src/services/master-price.ts`). A store's own lower MRP still caps the price a
  follower is given.

## Rules

| What happens | Result |
|---|---|
| A master price is set or changed: master Price review, or the product's selling price field | Every following listing of that size takes the new price in the same request |
| Someone types a store price: store Price review, store product edit, stock check sizes, loose staples, publishing an item-capture draft that matches the catalog | `own_price = true`, unless the typed price equals the master price |
| The system picks a price for a new listing: onboarding, product create auto-listing, shelf-photo publish | The master price when there is one, else the old rule; `own_price = false` |
| "Use master price": a store product edit with `ownPrice: false`, or "Use master" in Price review | The listing goes back to the master price and follows it |

- Discounts, member price and buy-X-get-Y offers stay per store.
- Loose-staple starting prices now try the master price first (`suggestedFrom: "MASTER"`), then the template store, then the
  aisle rate.

## Master price review

The price review endpoints (`/api/v1/price-review/*`) take an optional `storeId`. Without it, they review the master catalog.
Only super admins may do that.

- **Which sizes are covered:** active master products that a real store sells. A real store is any store outside the template
  orgs, and the size must be active and in range there.
- **Order:** units sold across all stores in the last 30 days, then how many stores sell the size, then brand popularity.
- **The price shown:** the master price. If a size has none yet, the review shows the median price stores charge for it.
  Keeping that price makes it the master price.
- **Item ids are variant ids.** Bulk scopes and reopen take them in `storeProductIds`.
- **Not allowed here:** hide and not-sold, since those only make sense for a store.
- **MRP edits** change the master MRP.

In the Manage app, picking "All stores" while signed in as a super admin opens master mode.

## First prices (prod backfill)

```
cd apps/api && DATABASE_URL=<prod> npx tsx prisma/seed-master-prices.ts --fallback-store <Sree Ranga store id> [--apply]
```

1. Each size's first master price is the median of the template store prices. If the template stores don't carry it, the
   fallback store's price is used. Either way it is capped at the MRP.
2. Existing listings are then marked:
   - Ones already charging the master price follow it.
   - Ones charging anything else keep their price, with `own_price = true`.
   - Nothing changes for customers on the day this runs.

Sizes that already have a master price keep it. Run without `--apply` to see the counts first.

## Tested (local DB)

- The migration applies with no drift.
- The backfill set 28,574 master prices. 32,536 listings follow them and 22,108 keep their own price.
- Master review results:
  - Summary: 17,887 sizes.
  - Brand groups: Cadbury, Amul and Aachi first.
  - Items show the store count.
- Changing one master price moved Template, Sree Ranga and PSB together. Setting it back restored all three.
- A selling price above the MRP is refused.
- Undo by batch and by ids both work.
- A bulk "keep" over a brand works.
- In the store review, PSB items show their master price and the own-price flag.

## Needs manual checks

- Manage app:
  - Price review on "All stores": groups, a single change, bulk keep and % off MRP, then undo.
  - A store's review: "Use master".
  - Product edit: the selling price field.
  - Store product: "Use master price".
- Admin: the same screens.
- On prod after deploy, run the backfill dry run and check the counts before `--apply`.
