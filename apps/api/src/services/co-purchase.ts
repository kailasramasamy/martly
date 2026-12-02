import type { PrismaClient } from "../../generated/prisma/client.js";

const CO_PURCHASE_MIN = 3;

/** Products bought with the given ones, most often first, that the store still has in stock; excludeIds are store product ids to leave out */
export function coPurchasedProducts(prisma: PrismaClient, storeId: string, productIds: string[], excludeIds: string[], limit: number) {
  // In DELIVERED orders (last 90 days). Only real patterns count: a pair seen in
  // CO_PURCHASE_MIN orders from as many different customers, so one shopper's habit or a one-off basket isn't "customers also bought"
  return prisma.$queryRawUnsafe<{ product_id: string; co_count: number }[]>(
    `
    SELECT oi2.product_id, COUNT(DISTINCT oi1.order_id)::int AS co_count
    FROM order_items oi1
    JOIN order_items oi2 ON oi1.order_id = oi2.order_id AND oi1.product_id != oi2.product_id
    JOIN orders o ON o.id = oi1.order_id
    JOIN store_products sp ON sp.store_id = $1 AND sp.product_id = oi2.product_id AND sp.is_active = true AND sp.stock > 0
    WHERE oi1.product_id = ANY($2)
      AND oi2.product_id != ALL($2)
      AND o.store_id = $1
      AND o.status = 'DELIVERED'
      AND o.created_at >= NOW() - INTERVAL '90 days'
      ${excludeIds.length > 0 ? `AND sp.id != ALL($4)` : ""}
    GROUP BY oi2.product_id
    HAVING COUNT(DISTINCT oi1.order_id) >= $3 AND COUNT(DISTINCT o.user_id) >= $3
    ORDER BY co_count DESC
    LIMIT ${limit}
    `,
    storeId,
    productIds,
    CO_PURCHASE_MIN,
    ...(excludeIds.length > 0 ? [excludeIds] : []),
  );
}
