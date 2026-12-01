// Why a store product's stock changed (mirrors Prisma StockMovementType)
export const StockMovementType = {
  RECEIVE: "RECEIVE",
  COUNT: "COUNT",
  DAMAGE: "DAMAGE",
  EXPIRY: "EXPIRY",
  MANUAL: "MANUAL",
  SALE: "SALE",
  UNDO_SALE: "UNDO_SALE",
  RETURN: "RETURN",
} as const;
export type StockMovementType = (typeof StockMovementType)[keyof typeof StockMovementType];

export const StockMovementTypeLabels: Record<StockMovementType, string> = {
  RECEIVE: "Received",
  COUNT: "Stock count",
  DAMAGE: "Damaged",
  EXPIRY: "Expired",
  MANUAL: "Correction",
  SALE: "Sold",
  UNDO_SALE: "Delivery undone",
  RETURN: "Customer return",
};

// Blind stock count lifecycle (mirrors Prisma StockCountStatus)
export const StockCountStatus = {
  DRAFT: "DRAFT",
  SUBMITTED: "SUBMITTED",
  RECOUNT: "RECOUNT",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
} as const;
export type StockCountStatus = (typeof StockCountStatus)[keyof typeof StockCountStatus];

// How a stock count line was revised (mirrors Prisma StockCountRevisionKind)
export const StockCountRevisionKind = {
  COUNT: "COUNT",
  RECOUNT: "RECOUNT",
  CORRECTION: "CORRECTION",
} as const;
export type StockCountRevisionKind = (typeof StockCountRevisionKind)[keyof typeof StockCountRevisionKind];
