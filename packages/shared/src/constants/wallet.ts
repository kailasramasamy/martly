// Which way a wallet transaction moved money (mirrors Prisma WalletTransactionType)
export const WalletTransactionType = {
  CREDIT: "CREDIT",
  DEBIT: "DEBIT",
} as const;
export type WalletTransactionType = (typeof WalletTransactionType)[keyof typeof WalletTransactionType];

// Why a wallet transaction happened (mirrors Prisma WalletTxnReason)
export const WalletTxnReason = {
  ORDER_PAYMENT: "ORDER_PAYMENT",
  CANCEL_REFUND: "CANCEL_REFUND",
  RETURN_REFUND: "RETURN_REFUND",
  DOOR_REFUND: "DOOR_REFUND",
  REFERRAL: "REFERRAL",
  RECHARGE: "RECHARGE",
  SUPPORT: "SUPPORT",
  SUBSCRIPTION: "SUBSCRIPTION",
  FORFEIT: "FORFEIT",
} as const;
export type WalletTxnReason = (typeof WalletTxnReason)[keyof typeof WalletTxnReason];

// A wallet top-up through Razorpay (mirrors Prisma WalletRechargeStatus)
export const WalletRechargeStatus = {
  PENDING: "PENDING",
  PAID: "PAID",
} as const;
export type WalletRechargeStatus = (typeof WalletRechargeStatus)[keyof typeof WalletRechargeStatus];
