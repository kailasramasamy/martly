export const SUPPORTED_LANGUAGES = {
  ta: "Tamil (தமிழ்)",
  kn: "Kannada (ಕನ್ನಡ)",
  te: "Telugu (తెలుగు)",
  hi: "Hindi (हिन्दी)",
} as const;
export type LanguageCode = keyof typeof SUPPORTED_LANGUAGES;

export const SearchSortBy = {
  RELEVANCE: "relevance",
  PRICE_ASC: "price_asc",
  PRICE_DESC: "price_desc",
  DISCOUNT: "discount",
} as const;
export type SearchSortBy = (typeof SearchSortBy)[keyof typeof SearchSortBy];

// What a shopper did with a search result (mirrors Prisma SearchEventType)
export const SearchEventType = {
  CLICK: "CLICK",
  ADD_TO_CART: "ADD_TO_CART",
} as const;
export type SearchEventType = (typeof SearchEventType)[keyof typeof SearchEventType];

// Where a list-to-cart request came from (mirrors Prisma CartBuilderSource)
export const CartBuilderSource = {
  VOICE: "VOICE",
  LIST: "LIST",
  PHOTO: "PHOTO",
  WHATSAPP: "WHATSAPP",
} as const;
export type CartBuilderSource = (typeof CartBuilderSource)[keyof typeof CartBuilderSource];

// How sure the cart builder is about a line: added for them, three to pick from, or nothing in stock
export const CartLineConfidence = {
  MATCHED: "MATCHED",
  PICK: "PICK",
  NOT_FOUND: "NOT_FOUND",
} as const;
export type CartLineConfidence = (typeof CartLineConfidence)[keyof typeof CartLineConfidence];

export const SearchSortLabels: Record<SearchSortBy, string> = {
  relevance: "Relevance",
  price_asc: "Price (low to high)",
  price_desc: "Price (high to low)",
  discount: "Discount (high to low)",
};
