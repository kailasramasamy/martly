import { z } from "zod";
import { UserRole } from "../constants/index.js";
import { accountEmail } from "./reserved-email.js";

/**
 * A phone is an OTP login, so only its owner sets it, by OTP. `phone` is accepted only so the API can refuse it
 * clearly: older app builds still send it.
 */
export const createUserSchema = z.object({
  email: accountEmail,
  password: z.string().min(8),
  name: z.string().min(1),
  phone: z.string().nullish(),
  role: z.nativeEnum(UserRole).default(UserRole.CUSTOMER),
});
export type CreateUserInput = z.infer<typeof createUserSchema>;

export const updateUserSchema = z.object({
  name: z.string().min(1).optional(),
  role: z.nativeEnum(UserRole).optional(),
  /** May resend the user's current email, even a made one; a new email can't be on the reserved domains */
  email: z.string().email().optional(),
  /** Blank keeps the current password */
  password: z.preprocess((v) => (v === "" ? undefined : v), z.string().min(8).optional()),
  /** Edit forms send the current phone back, null when there is none */
  phone: z.string().nullish(),
});
export type UpdateUserInput = z.infer<typeof updateUserSchema>;

export const userListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(20),
  q: z.string().optional(),
  role: z.nativeEnum(UserRole).optional(),
});
