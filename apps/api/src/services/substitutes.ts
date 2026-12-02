import type { PrismaClient } from "../../generated/prisma/client.js";
import { calculateEffectivePrice } from "./pricing.js";
import { storeVariant } from "./units.js";

/** Subcategories a substitute may come from: the product's own and its siblings under the same category */
async function substituteSubcategoryIds(prisma: PrismaClient, subcategoryId: string | null): Promise<string[]> {
  if (!subcategoryId) return [];
  const subcat = await prisma.subcategory.findUnique({ where: { id: subcategoryId }, select: { categoryId: true } });
  if (!subcat?.categoryId) return [subcategoryId];
  const siblings = await prisma.subcategory.findMany({ where: { categoryId: subcat.categoryId }, select: { id: true } });
  return siblings.map((s) => s.id);
}

async function reviewAggregates(prisma: PrismaClient, productIds: string[]) {
  if (productIds.length === 0) return new Map<string, { averageRating: number; reviewCount: number }>();
  const aggs = await prisma.review.groupBy({
    by: ["productId"],
    where: { productId: { in: productIds }, status: "APPROVED" },
    _avg: { rating: true },
    _count: { rating: true },
  });
  return new Map(aggs.map((r) => [r.productId, { averageRating: Math.round((r._avg.rating ?? 0) * 10) / 10, reviewCount: r._count.rating }]));
}

/** In-stock alternatives to a listed product: similar subcategory, same food type, price within +-50%; null when the store doesn't list it */
export async function storeSubstitutes(prisma: PrismaClient, storeId: string, productId: string) {
  const targetSp = await prisma.storeProduct.findFirst({ where: { storeId, productId }, include: { product: true, variant: true } });
  if (!targetSp) return null;

  const target = targetSp.product;
  const targetPrice = Number(targetSp.price);
  const subcategoryIds = await substituteSubcategoryIds(prisma, target.subcategoryId);
  const priceLow = Math.round(targetPrice * 0.5 * 100) / 100;
  const priceHigh = Math.round(targetPrice * 1.5 * 100) / 100;

  const substitutes = await prisma.storeProduct.findMany({
    where: {
      storeId,
      isActive: true,
      stock: { gt: 0 },
      productId: { not: productId },
      price: { gte: priceLow, lte: priceHigh },
      product: {
        isActive: true,
        ...(subcategoryIds.length > 0 ? { subcategoryId: { in: subcategoryIds } } : {}),
        ...(target.foodType ? { foodType: target.foodType } : {}),
      },
    },
    include: { product: { include: { subcategory: true, variants: true } }, variant: true },
    orderBy: [{ price: "asc" }],
    take: 10,
  });

  // One listing per product (the cheapest size)
  const seen = new Set<string>();
  const unique = substitutes.filter((sp) => {
    if (seen.has(sp.productId)) return false;
    seen.add(sp.productId);
    return true;
  }).slice(0, 5);

  const reviewMap = await reviewAggregates(prisma, unique.map((sp) => sp.productId));
  return unique.map((sp) => {
    const pricing = calculateEffectivePrice(
      sp.price as unknown as number,
      sp.variant as Parameters<typeof calculateEffectivePrice>[1],
      sp as unknown as Parameters<typeof calculateEffectivePrice>[2],
      (sp as unknown as { memberPrice: number | null }).memberPrice,
    );
    const reviews = reviewMap.get(sp.productId);
    const product = reviews ? { ...sp.product, averageRating: reviews.averageRating, reviewCount: reviews.reviewCount } : sp.product;
    return { ...sp, product, variant: storeVariant(sp), pricing, availableStock: sp.stock - sp.reservedStock };
  });
}
