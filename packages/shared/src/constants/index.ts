export const UserRole = {
  SUPER_ADMIN: "SUPER_ADMIN",
  ORG_ADMIN: "ORG_ADMIN",
  STORE_MANAGER: "STORE_MANAGER",
  STAFF: "STAFF",
  RIDER: "RIDER",
  CUSTOMER: "CUSTOMER",
  BRAND_PARTNER: "BRAND_PARTNER",
} as const;
export type UserRole = (typeof UserRole)[keyof typeof UserRole];

export const UserRoleLabels: Record<UserRole, string> = {
  SUPER_ADMIN: "Super Admin",
  ORG_ADMIN: "Owner",
  STORE_MANAGER: "Store Manager",
  STAFF: "Staff",
  RIDER: "Rider",
  CUSTOMER: "Customer",
  BRAND_PARTNER: "Brand partner",
};

// Staff capabilities (mirrors Prisma Permission). Roles grant a preset; owners grant add-ons per member.
export const Permission = {
  ORDERS_VIEW: "ORDERS_VIEW",
  ORDERS_PROCESS: "ORDERS_PROCESS",
  ORDERS_DISPATCH: "ORDERS_DISPATCH",
  ORDERS_CANCEL: "ORDERS_CANCEL",
  DELIVERY_DELIVER: "DELIVERY_DELIVER",
  RIDERS_MANAGE: "RIDERS_MANAGE",
  CATALOG_PRODUCTS: "CATALOG_PRODUCTS",
  CATALOG_BRANDS: "CATALOG_BRANDS",
  CATALOG_COLLECTIONS: "CATALOG_COLLECTIONS",
  LISTING_AVAILABILITY: "LISTING_AVAILABILITY",
  LISTING_MANAGE: "LISTING_MANAGE",
  LISTING_PRICES: "LISTING_PRICES",
  STOCK_VIEW: "STOCK_VIEW",
  STOCK_RECEIVE: "STOCK_RECEIVE",
  STOCK_COUNT: "STOCK_COUNT",
  STOCK_ADJUST: "STOCK_ADJUST",
  STOCK_APPROVE: "STOCK_APPROVE",
  RETURNS_HANDLE: "RETURNS_HANDLE",
  SUPPORT_HANDLE: "SUPPORT_HANDLE",
  REFUNDS_ISSUE: "REFUNDS_ISSUE",
  MARKETING_MANAGE: "MARKETING_MANAGE",
  DELIVERY_CONFIG: "DELIVERY_CONFIG",
  STORE_SETTINGS: "STORE_SETTINGS",
  TEAM_MANAGE: "TEAM_MANAGE",
  REPORTS_VIEW: "REPORTS_VIEW",
  FINANCE_MANAGE: "FINANCE_MANAGE",
} as const;
export type Permission = (typeof Permission)[keyof typeof Permission];

export const StoreStatus = {
  PENDING: "PENDING",
  ACTIVE: "ACTIVE",
  SUSPENDED: "SUSPENDED",
  CLOSED: "CLOSED",
} as const;
export type StoreStatus = (typeof StoreStatus)[keyof typeof StoreStatus];

export const OrderStatus = {
  PENDING: "PENDING",
  CONFIRMED: "CONFIRMED",
  PREPARING: "PREPARING",
  READY: "READY",
  OUT_FOR_DELIVERY: "OUT_FOR_DELIVERY",
  DELIVERED: "DELIVERED",
  CANCELLED: "CANCELLED",
} as const;
export type OrderStatus = (typeof OrderStatus)[keyof typeof OrderStatus];

export const PaymentStatus = {
  PENDING: "PENDING",
  PAID: "PAID",
  FAILED: "FAILED",
  REFUNDED: "REFUNDED",
} as const;
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus];

export const PaymentMethod = { ONLINE: "ONLINE", COD: "COD" } as const;
export type PaymentMethod = (typeof PaymentMethod)[keyof typeof PaymentMethod];

export const UnitType = {
  KG: "KG",
  GRAM: "GRAM",
  LITER: "LITER",
  ML: "ML",
  PIECE: "PIECE",
  PACK: "PACK",
  DOZEN: "DOZEN",
  BUNDLE: "BUNDLE",
} as const;
export type UnitType = (typeof UnitType)[keyof typeof UnitType];

export const UnitTypeLabels: Record<UnitType, string> = {
  KG: "Kilogram",
  GRAM: "Gram",
  LITER: "Liter",
  ML: "Milliliter",
  PIECE: "Piece",
  PACK: "Pack",
  DOZEN: "Dozen",
  BUNDLE: "Bundle",
};

/** Short unit labels as sizes are written: "500g", "1L", "6 pcs" */
export const UNIT_SHORT_LABELS: Record<UnitType, string> = {
  KG: "kg",
  GRAM: "g",
  LITER: "L",
  ML: "ml",
  PIECE: "pcs",
  PACK: "pack",
  DOZEN: "doz",
  BUNDLE: "bundle",
};

const METRIC_UNITS: UnitType[] = ["KG", "GRAM", "LITER", "ML"];

/** A size's name in the catalog's style: metric units run on ("1kg"), counts take a space ("6 pcs") */
export function variantName(unitType: UnitType, unitValue: number) {
  const unit = UNIT_SHORT_LABELS[unitType];
  return METRIC_UNITS.includes(unitType) ? `${unitValue}${unit}` : `${unitValue} ${unit}`;
}

export const FoodType = {
  VEG: "VEG",
  NON_VEG: "NON_VEG",
  VEGAN: "VEGAN",
  EGG: "EGG",
} as const;
export type FoodType = (typeof FoodType)[keyof typeof FoodType];

export const FoodTypeLabels: Record<FoodType, string> = {
  VEG: "Vegetarian",
  NON_VEG: "Non-Vegetarian",
  VEGAN: "Vegan",
  EGG: "Egg",
};

export const ProductType = {
  GROCERY: "GROCERY",
  SNACKS: "SNACKS",
  BEVERAGES: "BEVERAGES",
  DAIRY: "DAIRY",
  FROZEN: "FROZEN",
  FRESH_PRODUCE: "FRESH_PRODUCE",
  BAKERY: "BAKERY",
  PERSONAL_CARE: "PERSONAL_CARE",
  HOUSEHOLD: "HOUSEHOLD",
  BABY_CARE: "BABY_CARE",
  PET_CARE: "PET_CARE",
  OTC_PHARMA: "OTC_PHARMA",
} as const;
export type ProductType = (typeof ProductType)[keyof typeof ProductType];

export const ProductTypeLabels: Record<ProductType, string> = {
  GROCERY: "Grocery",
  SNACKS: "Snacks",
  BEVERAGES: "Beverages",
  DAIRY: "Dairy",
  FROZEN: "Frozen",
  FRESH_PRODUCE: "Fresh Produce",
  BAKERY: "Bakery",
  PERSONAL_CARE: "Personal Care",
  HOUSEHOLD: "Household",
  BABY_CARE: "Baby Care",
  PET_CARE: "Pet Care",
  OTC_PHARMA: "OTC Pharma",
};

export const StorageType = {
  AMBIENT: "AMBIENT",
  REFRIGERATED: "REFRIGERATED",
  DEEP_CHILLED: "DEEP_CHILLED",
  FROZEN: "FROZEN",
  COOL_DRY: "COOL_DRY",
  HUMIDITY_CONTROLLED: "HUMIDITY_CONTROLLED",
} as const;
export type StorageType = (typeof StorageType)[keyof typeof StorageType];

export const StorageTypeLabels: Record<StorageType, string> = {
  AMBIENT: "Room Temperature",
  REFRIGERATED: "Refrigerated (2-8°C)",
  DEEP_CHILLED: "Deep Chilled (0-2°C)",
  FROZEN: "Frozen (-18°C)",
  COOL_DRY: "Cool & Dry",
  HUMIDITY_CONTROLLED: "Humidity Controlled",
};

export const RegulatoryMark = {
  FSSAI: "FSSAI",
  ISI: "ISI",
  AGMARK: "AGMARK",
  BIS: "BIS",
  ORGANIC_INDIA: "ORGANIC_INDIA",
  HALAL: "HALAL",
  KOSHER: "KOSHER",
  ECOMARK: "ECOMARK",
  FPO: "FPO",
} as const;
export type RegulatoryMark = (typeof RegulatoryMark)[keyof typeof RegulatoryMark];

export const FulfillmentType = {
  DELIVERY: "DELIVERY",
  PICKUP: "PICKUP",
} as const;
export type FulfillmentType = (typeof FulfillmentType)[keyof typeof FulfillmentType];

export const FulfillmentTypeLabels: Record<FulfillmentType, string> = {
  DELIVERY: "Home Delivery",
  PICKUP: "Store Pickup",
};

export const DiscountType = {
  FLAT: "FLAT",
  PERCENTAGE: "PERCENTAGE",
} as const;
export type DiscountType = (typeof DiscountType)[keyof typeof DiscountType];

export const PriceReviewOutcome = {
  KEPT: "KEPT",
  CHANGED: "CHANGED",
} as const;
export type PriceReviewOutcome = (typeof PriceReviewOutcome)[keyof typeof PriceReviewOutcome];

export const ReviewStatus = {
  PENDING: "PENDING",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
} as const;
export type ReviewStatus = (typeof ReviewStatus)[keyof typeof ReviewStatus];

export const DiscountTypeLabels: Record<DiscountType, string> = {
  FLAT: "Flat Amount",
  PERCENTAGE: "Percentage",
};

export const LoyaltyTransactionType = {
  EARN: "EARN",
  REDEEM: "REDEEM",
  REVERSAL: "REVERSAL",
  ADJUSTMENT: "ADJUSTMENT",
} as const;
export type LoyaltyTransactionType = (typeof LoyaltyTransactionType)[keyof typeof LoyaltyTransactionType];

export const LoyaltyTransactionTypeLabels: Record<LoyaltyTransactionType, string> = {
  EARN: "Earned",
  REDEEM: "Redeemed",
  REVERSAL: "Reversal",
  ADJUSTMENT: "Adjustment",
};

export const TripStatus = {
  PLANNED: "PLANNED",
  CREATED: "CREATED",
  IN_PROGRESS: "IN_PROGRESS",
  COMPLETED: "COMPLETED",
  CANCELLED: "CANCELLED",
} as const;
export type TripStatus = (typeof TripStatus)[keyof typeof TripStatus];

/** How a cash-on-delivery order was paid at the door (mirrors Prisma CodCollectionMode) */
export const CodCollectionMode = { CASH: "CASH", UPI: "UPI" } as const;
export type CodCollectionMode = (typeof CodCollectionMode)[keyof typeof CodCollectionMode];

/** Why a rider couldn't hand an order over (mirrors Prisma DeliveryFailureReason) */
export const DeliveryFailureReason = {
  CUSTOMER_UNAVAILABLE: "CUSTOMER_UNAVAILABLE",
  WRONG_ADDRESS: "WRONG_ADDRESS",
  CUSTOMER_REFUSED: "CUSTOMER_REFUSED",
  PAYMENT_ISSUE: "PAYMENT_ISSUE",
  OTHER: "OTHER",
} as const;
export type DeliveryFailureReason = (typeof DeliveryFailureReason)[keyof typeof DeliveryFailureReason];

export const DELIVERY_FAILURE_LABELS: Record<DeliveryFailureReason, string> = {
  CUSTOMER_UNAVAILABLE: "Customer not available",
  WRONG_ADDRESS: "Wrong or incomplete address",
  CUSTOMER_REFUSED: "Customer refused the order",
  PAYMENT_ISSUE: "Couldn't collect payment",
  OTHER: "Other",
};

/** Which batch a trip belongs to: a delivery slot, or express orders sent as they're packed */
export const TripWave = { SLOT: "SLOT", EXPRESS: "EXPRESS" } as const;
export type TripWave = (typeof TripWave)[keyof typeof TripWave];

export const TripStatusLabels: Record<TripStatus, string> = {
  PLANNED: "Planned",
  CREATED: "Created",
  IN_PROGRESS: "In Progress",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export const BannerPlacement = {
  HERO_CAROUSEL: "HERO_CAROUSEL",
  CATEGORY_TOP: "CATEGORY_TOP",
  HOME_POSTER: "HOME_POSTER",
  SPONSORED_PRODUCT: "SPONSORED_PRODUCT",
  BRAND_TAB: "BRAND_TAB",
} as const;
export type BannerPlacement = (typeof BannerPlacement)[keyof typeof BannerPlacement];

export const CollectionKind = {
  STANDARD: "STANDARD",
  OCCASION: "OCCASION",
  SEASON: "SEASON",
  PROMO: "PROMO",
  STORE_SPECIAL: "STORE_SPECIAL",
} as const;
export type CollectionKind = (typeof CollectionKind)[keyof typeof CollectionKind];

export const CollectionKindLabels: Record<CollectionKind, string> = {
  STANDARD: "Standard",
  OCCASION: "Occasion / Festival",
  SEASON: "Season",
  PROMO: "Promo",
  STORE_SPECIAL: "Store special (made in-store)",
};

// Kinds an admin can pick by hand; PROMO collections are only made by the promo agent
export const EDITABLE_COLLECTION_KINDS = ["STANDARD", "OCCASION", "SEASON", "STORE_SPECIAL"] as const;

export const PromoStatus = {
  DRAFTING: "DRAFTING",
  READY: "READY",
  LIVE: "LIVE",
  ENDED: "ENDED",
  FAILED: "FAILED",
  DISCARDED: "DISCARDED",
} as const;
export type PromoStatus = (typeof PromoStatus)[keyof typeof PromoStatus];

export const CatalogDraftKind = {
  PACK: "PACK",
  ITEM: "ITEM",
} as const;
export type CatalogDraftKind = (typeof CatalogDraftKind)[keyof typeof CatalogDraftKind];

export const ItemShape = {
  ROUND: "ROUND",
  BOX: "BOX",
  FLAT: "FLAT",
} as const;
export type ItemShape = (typeof ItemShape)[keyof typeof ItemShape];

export const CatalogDraftStatus = {
  QUEUED: "QUEUED",
  PROCESSING: "PROCESSING",
  NEEDS_REVIEW: "NEEDS_REVIEW",
  PUBLISHED: "PUBLISHED",
  DUPLICATE: "DUPLICATE",
  FAILED: "FAILED",
  DISCARDED: "DISCARDED",
} as const;
export type CatalogDraftStatus = (typeof CatalogDraftStatus)[keyof typeof CatalogDraftStatus];

export const CurationSource = {
  MANUAL: "MANUAL",
  AGENT: "AGENT",
} as const;
export type CurationSource = (typeof CurationSource)[keyof typeof CurationSource];

// Festival calendar regions: "ALL" is pan-India, the rest are state codes
export const FESTIVAL_REGIONS = {
  ALL: "All India",
  TN: "Tamil Nadu",
  KA: "Karnataka",
  KL: "Kerala",
  AP: "Andhra Pradesh",
  TS: "Telangana",
  MH: "Maharashtra",
  GJ: "Gujarat",
  WB: "West Bengal",
  PB: "Punjab",
  DL: "Delhi",
  UP: "Uttar Pradesh",
} as const;
export type FestivalRegion = keyof typeof FESTIVAL_REGIONS;

// Languages the list glossary holds phrases for (catalog translations use SUPPORTED_LANGUAGES)
export const GLOSSARY_LANGUAGES = {
  ta: "Tamil",
  kn: "Kannada",
  ml: "Malayalam",
  te: "Telugu",
  hi: "Hindi",
} as const;
export type GlossaryLanguage = keyof typeof GLOSSARY_LANGUAGES;

// The language shoppers speak in each festival region, so a store's lists get that language's glossary phrases;
// regions without one get every language
export const REGION_LANGUAGES: Partial<Record<FestivalRegion, GlossaryLanguage>> = {
  TN: "ta",
  KA: "kn",
  KL: "ml",
  AP: "te",
  TS: "te",
  DL: "hi",
  UP: "hi",
};

// Longest single spoken item sent for transcription; a list item takes 2-3 seconds
export const SPEECH_MAX_SECONDS = 15;

export const BannerPlacementLabels: Record<BannerPlacement, string> = {
  HERO_CAROUSEL: "Hero Carousel",
  CATEGORY_TOP: "Category Top",
  HOME_POSTER: "Home brand poster",
  SPONSORED_PRODUCT: "Sponsored product",
  BRAND_TAB: "Bottom-bar brand tab",
};

export const BannerActionType = {
  BRAND: "BRAND",
  CATEGORY: "CATEGORY",
  PRODUCT: "PRODUCT",
  COLLECTION: "COLLECTION",
  SEARCH: "SEARCH",
  URL: "URL",
  NONE: "NONE",
} as const;
export type BannerActionType = (typeof BannerActionType)[keyof typeof BannerActionType];

export const BannerActionTypeLabels: Record<BannerActionType, string> = {
  BRAND: "Brand page",
  CATEGORY: "Category",
  PRODUCT: "Product",
  COLLECTION: "Collection",
  SEARCH: "Search",
  URL: "External URL",
  NONE: "No Action",
};

export const RegulatoryMarkLabels: Record<RegulatoryMark, string> = {
  FSSAI: "FSSAI",
  ISI: "ISI Mark",
  AGMARK: "AGMARK",
  BIS: "BIS Certification",
  ORGANIC_INDIA: "Organic India",
  HALAL: "Halal",
  KOSHER: "Kosher",
  ECOMARK: "Ecomark",
  FPO: "FPO Mark",
};

export const CampaignStatus = {
  DRAFT: "DRAFT",
  SCHEDULED: "SCHEDULED",
  SENDING: "SENDING",
  SENT: "SENT",
  FAILED: "FAILED",
} as const;
export type CampaignStatus = (typeof CampaignStatus)[keyof typeof CampaignStatus];

export const CampaignStatusLabels: Record<CampaignStatus, string> = {
  DRAFT: "Draft",
  SCHEDULED: "Scheduled",
  SENDING: "Sending",
  SENT: "Sent",
  FAILED: "Failed",
};

export const AudienceType = {
  ALL_CUSTOMERS: "ALL_CUSTOMERS",
  STORE_CUSTOMERS: "STORE_CUSTOMERS",
  ORDERED_LAST_N_DAYS: "ORDERED_LAST_N_DAYS",
  NOT_ORDERED_N_DAYS: "NOT_ORDERED_N_DAYS",
  HIGH_VALUE_CUSTOMERS: "HIGH_VALUE_CUSTOMERS",
} as const;
export type AudienceType = (typeof AudienceType)[keyof typeof AudienceType];

export const AudienceTypeLabels: Record<AudienceType, string> = {
  ALL_CUSTOMERS: "All Customers",
  STORE_CUSTOMERS: "Store Customers",
  ORDERED_LAST_N_DAYS: "Ordered Recently",
  NOT_ORDERED_N_DAYS: "Inactive Customers",
  HIGH_VALUE_CUSTOMERS: "High Value",
};

export * from "./customer-care";
export * from "./subscriptions";
export * from "./search";
export * from "./stock";
export * from "./wallet";
export * from "./marketing";
export * from "./notifications";
export * from "./home";
export * from "./ledger";
export * from "./onboarding";
export * from "./towns";
export * from "./storefront";
export * from "./browse";
export * from "./credits";
