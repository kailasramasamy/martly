export const ReferralStatus = {
  PENDING: "PENDING",
  COMPLETED: "COMPLETED",
  EXPIRED: "EXPIRED",
} as const;
export type ReferralStatus = (typeof ReferralStatus)[keyof typeof ReferralStatus];

export const ReferralStatusLabels: Record<ReferralStatus, string> = {
  PENDING: "Pending",
  COMPLETED: "Completed",
  EXPIRED: "Expired",
};

export const TicketStatus = {
  OPEN: "OPEN",
  RESOLVED: "RESOLVED",
  CLOSED: "CLOSED",
} as const;
export type TicketStatus = (typeof TicketStatus)[keyof typeof TicketStatus];

export const TicketStatusLabels: Record<TicketStatus, string> = {
  OPEN: "Open",
  RESOLVED: "Resolved",
  CLOSED: "Closed",
};

export const TicketPriority = {
  LOW: "LOW",
  MEDIUM: "MEDIUM",
  HIGH: "HIGH",
} as const;
export type TicketPriority = (typeof TicketPriority)[keyof typeof TicketPriority];

export const TicketPriorityLabels: Record<TicketPriority, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
};

export const ReturnRequestStatus = {
  PENDING: "PENDING",
  IN_PROGRESS: "IN_PROGRESS",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
  EXPIRED: "EXPIRED",
} as const;
export type ReturnRequestStatus = (typeof ReturnRequestStatus)[keyof typeof ReturnRequestStatus];

export const ReturnRequestStatusLabels: Record<ReturnRequestStatus, string> = {
  PENDING: "Pending",
  IN_PROGRESS: "In progress",
  APPROVED: "Completed",
  REJECTED: "Rejected",
  EXPIRED: "Expired",
};

// What the customer gets for an approved return (mirrors Prisma ReturnRemedy)
export const ReturnRemedy = {
  REFUND: "REFUND",
  REPLACE: "REPLACE",
} as const;
export type ReturnRemedy = (typeof ReturnRemedy)[keyof typeof ReturnRemedy];

export const ReturnRemedyLabels: Record<ReturnRemedy, string> = {
  REFUND: "Refund to wallet",
  REPLACE: "Replace with next order",
};

// How a returned item gets back to the store (mirrors Prisma ReturnMethod)
export const ReturnMethod = {
  KEEP: "KEEP",
  NEXT_ORDER: "NEXT_ORDER",
  AT_STORE: "AT_STORE",
} as const;
export type ReturnMethod = (typeof ReturnMethod)[keyof typeof ReturnMethod];

export const ReturnMethodLabels: Record<ReturnMethod, string> = {
  KEEP: "Customer keeps it",
  NEXT_ORDER: "Collect with next order",
  AT_STORE: "Drop at store",
};

// Why an item was handed back at the door (mirrors Prisma RefuseReason)
export const RefuseReason = {
  DAMAGED: "DAMAGED",
  EXPIRED: "EXPIRED",
  WRONG_ITEM: "WRONG_ITEM",
  NOT_WANTED: "NOT_WANTED",
} as const;
export type RefuseReason = (typeof RefuseReason)[keyof typeof RefuseReason];

export const RefuseReasonLabels: Record<RefuseReason, string> = {
  DAMAGED: "Damaged",
  EXPIRED: "Expired or stale",
  WRONG_ITEM: "Wrong item",
  NOT_WANTED: "Didn't want it",
};

export const MembershipDuration = {
  MONTHLY: "MONTHLY",
  QUARTERLY: "QUARTERLY",
  ANNUAL: "ANNUAL",
} as const;
export type MembershipDuration = (typeof MembershipDuration)[keyof typeof MembershipDuration];

export const MembershipDurationLabels: Record<MembershipDuration, string> = {
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  ANNUAL: "Annual",
};

export const MembershipStatus = {
  ACTIVE: "ACTIVE",
  EXPIRED: "EXPIRED",
  CANCELLED: "CANCELLED",
} as const;
export type MembershipStatus = (typeof MembershipStatus)[keyof typeof MembershipStatus];

export const MembershipStatusLabels: Record<MembershipStatus, string> = {
  ACTIVE: "Active",
  EXPIRED: "Expired",
  CANCELLED: "Cancelled",
};

export const RETURN_REASONS = [
  "Damaged/broken item",
  "Wrong item received",
  "Item expired/stale",
  "Quality not as expected",
  "Missing items",
  "Other",
] as const;

export const RETURN_WINDOW_HOURS = 48;

/** Days the rider has to collect a returned item with the customer's next order before it switches to a store drop */
export const RETURN_COLLECT_DAYS = 7;

/** Days after approval before an item that never came back expires the return, and an unsent replacement becomes a refund */
export const RETURN_EXPIRY_DAYS = 14;

/** How long each kind of pending work may wait before Today flags it and owners get an escalation; null never escalates */
export const ATTENTION_STALE_MINUTES = {
  returns_review: 4 * 60,
  returns_drop: null,
  ready_unassigned: 15,
  counts_approve: 24 * 60,
  recounts: 24 * 60,
  reviews: 48 * 60,
  tickets: 4 * 60,
  catalog_drafts: 48 * 60,
  stock_check: null,
  price_review: null,
} as const;
export type AttentionKey = keyof typeof ATTENTION_STALE_MINUTES;

/** Reasons where the item is worthless to the store, so the customer keeps it by default */
export const RETURN_KEEP_REASONS: readonly string[] = ["Damaged/broken item", "Item expired/stale", "Missing items", "Quality not as expected"];
