import crypto from "node:crypto";
import type { Prisma } from "../../generated/prisma/client.js";

const PHONE_EMAIL = "@phone.martly.app";

/** OTP-only logins carry a placeholder email made from the phone */
export const isPhoneEmail = (email: string) => email.endsWith(PHONE_EMAIL);

/**
 * A free placeholder email for a new OTP login. `<phone>@…` can already be taken by an account that has since
 * changed its number, so a taken one gets a random suffix.
 */
export async function freePhoneEmail(tx: Prisma.TransactionClient, phone: string) {
  const plain = `${phone}${PHONE_EMAIL}`;
  const taken = await tx.user.findUnique({ where: { email: plain }, select: { id: true } });
  return taken ? `${phone}.${crypto.randomBytes(4).toString("hex")}${PHONE_EMAIL}` : plain;
}
