export const SubscriptionStatus = {
  ACTIVE: "ACTIVE",
  PAUSED: "PAUSED",
  CANCELLED: "CANCELLED",
} as const;
export type SubscriptionStatus = (typeof SubscriptionStatus)[keyof typeof SubscriptionStatus];

export const SubscriptionStatusLabels: Record<SubscriptionStatus, string> = {
  ACTIVE: "Active",
  PAUSED: "Paused",
  CANCELLED: "Cancelled",
};

/** What an owner's post to shoppers is about */
export const StorePostKind = {
  FRESH_TODAY: "FRESH_TODAY",
  NEW_IN_STORE: "NEW_IN_STORE",
  BACK_IN_STOCK: "BACK_IN_STOCK",
} as const;
export type StorePostKind = (typeof StorePostKind)[keyof typeof StorePostKind];

/** An aisle shows at most this many owner's picks, so each one means something */
export const MAX_PICKS_PER_AISLE = 3;

export const SubscriptionFrequency = {
  DAILY: "DAILY",
  ALTERNATE_DAYS: "ALTERNATE_DAYS",
  SPECIFIC_DAYS: "SPECIFIC_DAYS",
  WEEKLY: "WEEKLY",
  BIWEEKLY: "BIWEEKLY",
  MONTHLY: "MONTHLY",
} as const;
export type SubscriptionFrequency = (typeof SubscriptionFrequency)[keyof typeof SubscriptionFrequency];

export const SubscriptionFrequencyLabels: Record<SubscriptionFrequency, string> = {
  DAILY: "Daily",
  ALTERNATE_DAYS: "Alternate Days",
  SPECIFIC_DAYS: "Specific Days",
  WEEKLY: "Weekly",
  BIWEEKLY: "Every 2 Weeks",
  MONTHLY: "Monthly",
};

export const SubscriptionDeliveryMode = {
  DEDICATED: "DEDICATED",
  SLOT_BASED: "SLOT_BASED",
} as const;
export type SubscriptionDeliveryMode = (typeof SubscriptionDeliveryMode)[keyof typeof SubscriptionDeliveryMode];

export const SubscriptionDeliveryModeLabels: Record<SubscriptionDeliveryMode, string> = {
  DEDICATED: "Dedicated Window",
  SLOT_BASED: "Regular Slots",
};

export const DAY_LABELS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

export const Difficulty = {
  EASY: "EASY",
  MEDIUM: "MEDIUM",
  HARD: "HARD",
} as const;
export type Difficulty = (typeof Difficulty)[keyof typeof Difficulty];

export const DifficultyLabels: Record<Difficulty, string> = {
  EASY: "Easy",
  MEDIUM: "Medium",
  HARD: "Hard",
};
