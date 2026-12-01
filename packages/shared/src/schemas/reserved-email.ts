import { z } from "zod";

/** Emails on martly.app's phone and deleted-account domains are made by the API, never chosen */
export const isReservedEmail = (email: string) => /@(phone|deleted)\.martly\.app$/i.test(email);

/** An email someone chose for their account */
export const accountEmail = z.string().email().refine((e) => !isReservedEmail(e), "Use your own email address");
