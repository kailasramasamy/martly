import { Prisma, type PrismaClient } from "../../../generated/prisma/client.js";
import { UNBRANDED, type PriceReviewGroupsQuery, type PriceReviewItemsQuery } from "@martly/shared/schemas";
import type { PriceReviewCounts, PriceReviewDepartment, PriceReviewGroup, PriceReviewSummary } from "@martly/shared/types";
import { brandPopularitySql } from "../brand-popularity.js";
import { istDay } from "../ist-day.js";
import { utc } from "../listing-sql.js";
import { toItem, type ItemRow } from "./listing.js";
import { MASTER_ROWS, MASTER_SOLD_CTE, SELLS_CTE, SHOWN_PRICE, masterWhere } from "./master-scope.js";

/** Master prices are set for the whole country, so brands rank by their national popularity */
const REGION = null;

/** Progress on the master catalog's prices, and what's left per department */
export async function masterSummary(prisma: PrismaClient): Promise<PriceReviewSummary> {
  const where = masterWhere({});
  const [[totals], departments] = await Promise.all([
    prisma.$queryRaw<Omit<PriceReviewSummary, "departments">[]>`
      WITH ${SELLS_CTE}, ${MASTER_SOLD_CTE}
      SELECT count(*)::int AS "total",
        count(*) FILTER (WHERE v.price_reviewed_at IS NULL)::int AS "pending",
        count(*) FILTER (WHERE v.price_reviewed_at IS NOT NULL)::int AS "reviewed",
        count(*) FILTER (WHERE v.price_review_outcome = 'KEPT')::int AS "kept",
        count(*) FILTER (WHERE v.price_review_outcome = 'CHANGED')::int AS "changed",
        0 AS "notCarried", 0 AS "mrpCorrected",
        count(*) FILTER (WHERE v.price_reviewed_at >= ${utc(istDay().start)})::int AS "reviewedToday",
        count(*) FILTER (WHERE v.price_reviewed_at IS NULL AND msold.units > 0)::int AS "topSellersPending"
      FROM ${MASTER_ROWS} WHERE ${where}`,
    prisma.$queryRaw<PriceReviewDepartment[]>`
      WITH ${SELLS_CTE}, ${MASTER_SOLD_CTE}
      SELECT d.id, d.name, count(*)::int AS "total", count(*) FILTER (WHERE v.price_reviewed_at IS NULL)::int AS "pending"
      FROM ${MASTER_ROWS} JOIN departments d ON d.id = c.department_id
      WHERE ${where}
      GROUP BY d.id, d.name, d.sort_order
      ORDER BY d.sort_order, d.name`,
  ]);
  return { ...totals, departments };
}

const groupKeys = {
  brand: { id: Prisma.sql`COALESCE(b.id, ${UNBRANDED})`, name: Prisma.sql`COALESCE(b.name, 'Unbranded')`, image: Prisma.sql`b.image_url`, rank: Prisma.sql`, COALESCE(MAX(${brandPopularitySql(REGION)}), 0) DESC`, only: Prisma.empty },
  subcategory: { id: Prisma.sql`sc.id`, name: Prisma.sql`sc.name`, image: Prisma.sql`sc.image_url`, rank: Prisma.empty, only: Prisma.sql` AND sc.id IS NOT NULL` },
};

const HAVING = {
  pending: Prisma.sql`HAVING count(*) FILTER (WHERE v.price_reviewed_at IS NULL) > 0`,
  reviewed: Prisma.sql`HAVING count(*) FILTER (WHERE v.price_reviewed_at IS NOT NULL) > 0`,
  notCarried: Prisma.sql`HAVING FALSE`,
  all: Prisma.empty,
};

/** Brands or aisles to settle in one go, those that sell most (then best-known brands) first */
export async function masterGroups(prisma: PrismaClient, query: PriceReviewGroupsQuery) {
  const key = groupKeys[query.by];
  const rows = await prisma.$queryRaw<(PriceReviewGroup & { totalCount: number })[]>`
    WITH ${SELLS_CTE}, ${MASTER_SOLD_CTE}
    SELECT ${key.id} AS "id", ${key.name} AS "name", ${key.image} AS "imageUrl",
      count(*)::int AS "total",
      count(*) FILTER (WHERE v.price_reviewed_at IS NULL)::int AS "pending",
      ROUND(percentile_cont(0.5) WITHIN GROUP (ORDER BY (1 - ${SHOWN_PRICE} / v.mrp) * 100) FILTER (WHERE v.mrp > 0))::int AS "typicalOffPct",
      count(*) OVER ()::int AS "totalCount"
    FROM ${MASTER_ROWS}
    WHERE ${masterWhere({ departmentId: query.departmentId, q: query.q })}${key.only}
    GROUP BY 1, 2, 3
    ${HAVING[query.status]}
    ORDER BY COALESCE(SUM(msold.units), 0) DESC${key.rank}, 5 DESC, 2
    LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}`;
  return { items: rows.map(({ totalCount: _, ...g }) => g), total: rows[0]?.totalCount ?? 0 };
}

const ORDER = {
  priority: Prisma.sql`COALESCE(msold.units, 0) DESC, sells.stores DESC, ${brandPopularitySql(REGION)} DESC, p.name, v.unit_value, v.id`,
  name: Prisma.sql`p.name, v.unit_value, v.id`,
  recent: Prisma.sql`v.price_reviewed_at DESC, v.id`,
};

async function masterCounts(prisma: PrismaClient, query: PriceReviewItemsQuery): Promise<PriceReviewCounts> {
  const [counts] = await prisma.$queryRaw<PriceReviewCounts[]>`
    WITH ${SELLS_CTE}, ${MASTER_SOLD_CTE}
    SELECT count(*) FILTER (WHERE v.price_reviewed_at IS NULL)::int AS "pending",
      count(*) FILTER (WHERE v.price_review_outcome = 'KEPT')::int AS "KEPT",
      count(*) FILTER (WHERE v.price_review_outcome = 'CHANGED')::int AS "CHANGED",
      0 AS "notCarried"
    FROM ${MASTER_ROWS}
    WHERE ${masterWhere({ ...query, status: "all", outcome: undefined })}`;
  return counts;
}

/** One page of master sizes to price, best sellers first; reviewed ones come newest first */
export async function masterItems(prisma: PrismaClient, query: PriceReviewItemsQuery) {
  const order = query.status === "reviewed" && query.sort === "priority" ? ORDER.recent : ORDER[query.sort];
  const status = query.status === "notCarried" ? "pending" : query.status;
  const rowsQuery = prisma.$queryRaw<ItemRow[]>`
    WITH ${SELLS_CTE}, ${MASTER_SOLD_CTE}
    SELECT v.id, v.product_id AS "productId", p.name AS "productName", v.name AS "variantName",
      COALESCE(v.image_url, p.image_url) AS "imageUrl", b.name AS "brandName", COALESCE(sc.name, '') AS "subcategoryName",
      v.mrp AS "mrp", v.mrp AS "masterMrp", v.selling_price AS "masterPrice", NULL::boolean AS "ownPrice", sells.stores AS "storeCount",
      ${SHOWN_PRICE} AS "price", 0 AS "stock", p.is_active AS "isActive", NULL::boolean AS "carried",
      v.price_review_outcome::text AS "outcome", v.price_reviewed_at AS "reviewedAt",
      COALESCE(msold.units, 0)::int AS "unitsSold30d", count(*) OVER ()::int AS "totalCount"
    FROM ${MASTER_ROWS}
    WHERE ${query.status === "notCarried" ? Prisma.sql`FALSE` : masterWhere({ ...query, status })}
    ORDER BY ${order}
    LIMIT ${query.pageSize} OFFSET ${(query.page - 1) * query.pageSize}`;
  const [rows, counts] = await Promise.all([rowsQuery, masterCounts(prisma, query)]);
  return { items: rows.map(toItem), total: rows[0]?.totalCount ?? 0, counts };
}
