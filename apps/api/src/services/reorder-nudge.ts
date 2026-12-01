import type { FastifyInstance } from "fastify";
import { Prisma } from "../../generated/prisma/client.js";
import { sendNotification } from "./notification.js";
import { istDay } from "./ist-day.js";
import { promotionalAllowed } from "./notify/once.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const BOUGHT = ["DELIVERED", "CONFIRMED"] as const;

interface Bought { productId: string; variantId: string; order: { createdAt: Date } }

/** Products (each once, whichever sizes are due) bought at least twice whose usual gap between orders has passed */
export function overdueProducts(items: Bought[], now = new Date()): string[] {
  const groups = new Map<string, { productId: string; count: number; first: Date; last: Date }>();
  for (const item of items) {
    const key = `${item.productId}:${item.variantId}`;
    const at = item.order.createdAt;
    const g = groups.get(key);
    if (!g) {
      groups.set(key, { productId: item.productId, count: 1, first: at, last: at });
      continue;
    }
    g.count += 1;
    if (at < g.first) g.first = at;
    if (at > g.last) g.last = at;
  }
  const overdue: string[] = [];
  for (const g of groups.values()) {
    if (g.count < 2) continue;
    const avgInterval = (g.last.getTime() - g.first.getTime()) / DAY_MS / (g.count - 1);
    if (avgInterval <= 0) continue;
    if ((now.getTime() - g.last.getTime()) / DAY_MS / avgInterval >= 1) overdue.push(g.productId);
  }
  return [...new Set(overdue)];
}

/** What this user is due to restock at their most recent store, unless they were already nudged today */
async function dueForUser(app: FastifyInstance, userId: string, today: { start: Date; end: Date }) {
  const nudged = await app.prisma.notification.findFirst({
    where: { userId, type: "PROMOTIONAL", createdAt: { gte: today.start, lte: today.end }, data: { path: ["screen"], equals: "smart-reorder" } },
  });
  if (nudged) return [];
  const lastOrder = await app.prisma.order.findFirst({
    where: { userId, status: { in: [...BOUGHT] } },
    orderBy: { createdAt: "desc" },
    select: { storeId: true },
  });
  if (!lastOrder) return [];
  const items = await app.prisma.orderItem.findMany({
    where: { order: { userId, storeId: lastOrder.storeId, status: { in: [...BOUGHT] } } },
    select: { productId: true, variantId: true, order: { select: { createdAt: true } } },
    orderBy: { order: { createdAt: "asc" } },
  });
  return overdueProducts(items);
}

async function nudgeUser(app: FastifyInstance, userId: string, today: { start: Date; end: Date }) {
  const overdue = await dueForUser(app, userId, today);
  if (overdue.length === 0) return;
  if ((await promotionalAllowed(app.prisma, [userId])).length === 0) return;

  const products = await app.prisma.product.findMany({ where: { id: { in: overdue.slice(0, 3) } }, select: { name: true } });
  const names = products.map((p) => p.name);
  const bodyItems = names.length > 2 ? `${names.slice(0, 2).join(", ")} and ${overdue.length - 2} more` : names.join(" and ");
  await sendNotification(app.fcm, app.prisma, {
    userId,
    type: "PROMOTIONAL",
    title: "Running low? Time to restock!",
    body: `You might need ${bodyItems}`,
    data: { screen: "smart-reorder" },
  });
  app.log.info(`Reorder nudge sent to user ${userId} (${overdue.length} overdue items)`);
}

/**
 * Nudges each push-enabled shopper about the products they usually reorder by now. A database error for one user is
 * logged and skipped, so it doesn't stop the rest; anything else ends the run (the scheduler logs it).
 */
export async function processReorderNudges(app: FastifyInstance) {
  const users = await app.prisma.deviceToken.findMany({ distinct: ["userId"], select: { userId: true } });
  // "Today" is the IST day, whatever zone the server runs in
  const today = istDay();
  for (const { userId } of users) {
    await nudgeUser(app, userId, today).catch((err: unknown) => {
      const dbError = err instanceof Prisma.PrismaClientKnownRequestError
        || err instanceof Prisma.PrismaClientUnknownRequestError
        || err instanceof Prisma.PrismaClientValidationError
        || err instanceof Prisma.PrismaClientInitializationError
        || err instanceof Prisma.PrismaClientRustPanicError;
      if (!dbError) throw err;
      app.log.error(err, `Failed to process reorder nudge for user ${userId}`);
    });
  }
}
