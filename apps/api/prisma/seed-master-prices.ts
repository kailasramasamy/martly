/**
 * Gives master-catalog sizes their first master selling price, then marks which store listings follow it.
 * The price comes from what Martly's template stores charge, else the fallback store's price, capped at the MRP.
 * A store listing follows the master price when it already charges it; any other price stays as the store's own.
 *
 *   cd apps/api && npx tsx prisma/seed-master-prices.ts --fallback-store <store id> [--apply]
 *
 * Without --apply it only reports. Sizes that already have a master price keep it.
 */
import { PrismaClient } from "../generated/prisma/client.js";

const argv = process.argv.slice(2);
const apply = argv.includes("--apply");
const fallbackStore = argv.includes("--fallback-store") ? argv[argv.indexOf("--fallback-store") + 1] : null;
if (!fallbackStore) throw new Error("Pass --fallback-store <store id>");

const prisma = new PrismaClient();

const PICK = `
  WITH template AS (
    SELECT sp.variant_id, percentile_cont(0.5) WITHIN GROUP (ORDER BY sp.price) AS price
    FROM store_products sp JOIN stores st ON st.id = sp.store_id JOIN organizations o ON o.id = st.organization_id
    WHERE o.is_template GROUP BY sp.variant_id),
  fallback AS (SELECT variant_id, price FROM store_products WHERE store_id = $1)
  SELECT v.id, ROUND(LEAST(COALESCE(t.price, f.price), COALESCE(v.mrp, COALESCE(t.price, f.price)))::numeric, 2) AS price,
    CASE WHEN t.price IS NOT NULL THEN 'template' ELSE 'fallback' END AS source
  FROM product_variants v JOIN products p ON p.id = v.product_id
    LEFT JOIN template t ON t.variant_id = v.id LEFT JOIN fallback f ON f.variant_id = v.id
  WHERE p.organization_id IS NULL AND v.selling_price IS NULL AND COALESCE(t.price, f.price) > 0`;

async function main() {
  const [counts] = await prisma.$queryRawUnsafe<{ template: number; fallback: number }[]>(
    `SELECT count(*) FILTER (WHERE source = 'template')::int AS template, count(*) FILTER (WHERE source = 'fallback')::int AS fallback FROM (${PICK}) x`,
    fallbackStore,
  );
  console.log(`master prices to set: ${counts.template} from template stores, ${counts.fallback} from the fallback store`);
  if (!apply) return;

  const priced = await prisma.$executeRawUnsafe(
    `UPDATE product_variants v SET selling_price = x.price, updated_at = now() AT TIME ZONE 'UTC' FROM (${PICK}) x WHERE x.id = v.id`,
    fallbackStore,
  );
  const marked = await prisma.$executeRaw`
    UPDATE store_products sp SET own_price = (sp.price <> v.selling_price)
    FROM product_variants v
    WHERE v.id = sp.variant_id AND v.selling_price IS NOT NULL AND sp.own_price IS DISTINCT FROM (sp.price <> v.selling_price)`;
  const [split] = await prisma.$queryRaw<{ follow: number; own: number }[]>`
    SELECT count(*) FILTER (WHERE NOT sp.own_price)::int AS follow, count(*) FILTER (WHERE sp.own_price)::int AS own
    FROM store_products sp JOIN product_variants v ON v.id = sp.variant_id WHERE v.selling_price IS NOT NULL`;
  console.log(`set ${priced} master prices; ${marked} listings re-marked; ${split.follow} follow the master price, ${split.own} keep their own`);
}

main().finally(() => prisma.$disconnect());
