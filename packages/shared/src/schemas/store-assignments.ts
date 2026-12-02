import { z } from "zod";

export const assignStoreProductSchema = z.object({
  variantId: z.string().uuid(),
  price: z.number().positive(),
  stock: z.number().int().min(0),
});

export const assignStoreStaffSchema = z.object({
  userId: z.string().uuid(),
  role: z.enum(["ORG_ADMIN", "STORE_MANAGER", "STAFF", "RIDER"]).optional(),
});
