import { Prisma } from "../../../generated/prisma/client.js";
import { UNBRANDED, type PriceReviewItemsQuery, type PriceReviewScope } from "@martly/shared/schemas";
import { IN_RANGE, NOW_UTC, likeTerm } from "../listing-sql.js";

/**
 * The master catalog review covers Martly's own sizes that real stores sell (template stores only mirror the catalog).
 * `sells` gives each size's store count and the usual price stores charge, which stands in until a master price is set.
 */
export const SELLS_CTE = Prisma.sql`sells AS (
  SELECT sp.variant_id, count(DISTINCT sp.store_id)::int AS stores,
    ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY sp.price)::numeric, 2) AS usual
  FROM store_products sp JOIN stores st ON st.id = sp.store_id JOIN organizations o ON o.id = st.organization_id
  WHERE NOT o.is_template AND sp.is_active AND ${IN_RANGE}
  GROUP BY sp.variant_id)`;

/** Units sold across every store in the last 30 days, the review's order of importance */
export const MASTER_SOLD_CTE = Prisma.sql`msold AS (
  SELECT oi.variant_id, SUM(oi.quantity)::int AS units
  FROM order_items oi JOIN orders o ON o.id = oi.order_id
  WHERE o.status <> 'CANCELLED' AND o.created_at > ${NOW_UTC} - interval '30 days'
  GROUP BY oi.variant_id)`;

export const MASTER_ROWS = Prisma.sql`product_variants v
  JOIN sells ON sells.variant_id = v.id
  JOIN products p ON p.id = v.product_id
  LEFT JOIN subcategories sc ON sc.id = p.subcategory_id
  LEFT JOIN categories c ON c.id = sc.category_id
  LEFT JOIN brands b ON b.id = p.brand_id
  LEFT JOIN msold ON msold.variant_id = v.id`;

/** The price the review shows: the master price, else what stores usually charge */
export const SHOWN_PRICE = Prisma.sql`COALESCE(v.selling_price, sells.usual)`;

type Filter = Partial<Pick<PriceReviewItemsQuery, "outcome" | "departmentId" | "categoryId" | "subcategoryId" | "brandId" | "q">> & {
  status?: "pending" | "reviewed" | "all";
};

const STATUS = {
  pending: Prisma.sql`v.price_reviewed_at IS NULL`,
  reviewed: Prisma.sql`v.price_reviewed_at IS NOT NULL`,
  all: Prisma.sql`TRUE`,
};

/** WHERE clause over MASTER_ROWS for the picked filters */
export function masterWhere(f: Filter): Prisma.Sql {
  const parts = [Prisma.sql`p.organization_id IS NULL AND p.is_active`, STATUS[f.status ?? "all"]];
  if (f.outcome) parts.push(Prisma.sql`v.price_review_outcome = ${f.outcome}::"PriceReviewOutcome"`);
  if (f.departmentId) parts.push(Prisma.sql`c.department_id = ${f.departmentId}`);
  if (f.categoryId) parts.push(Prisma.sql`sc.category_id = ${f.categoryId}`);
  if (f.subcategoryId) parts.push(Prisma.sql`p.subcategory_id = ${f.subcategoryId}`);
  if (f.brandId) parts.push(f.brandId === UNBRANDED ? Prisma.sql`p.brand_id IS NULL` : Prisma.sql`p.brand_id = ${f.brandId}`);
  if (f.q) parts.push(Prisma.sql`(p.name ILIKE ${likeTerm(f.q)} OR b.name ILIKE ${likeTerm(f.q)})`);
  return Prisma.join(parts, " AND ");
}

/** Sizes a bulk action touches: a brand, aisle or department settles only what's still pending; picked ids settle as picked */
export function masterScopeWhere(scope: PriceReviewScope): Prisma.Sql {
  if ("storeProductIds" in scope) return Prisma.sql`${masterWhere({})} AND v.id IN (${Prisma.join(scope.storeProductIds)})`;
  return masterWhere({ ...scope, status: "pending" });
}
