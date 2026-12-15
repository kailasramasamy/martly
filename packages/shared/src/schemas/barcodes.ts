import { z } from "zod";
import { isValidEan13 } from "../barcodes/index.js";

/** As a scanner sends it: EAN-8/13, UPC-A, or a store's own Code 128 label. A 13-digit code must have a valid check digit. */
export const barcodeCodeSchema = z
  .string()
  .trim()
  .regex(/^[0-9A-Za-z-]{4,32}$/, "Enter the barcode as printed: 4–32 letters or digits")
  .refine((code) => !/^\d{13}$/.test(code) || isValidEan13(code), "This EAN-13 barcode's last digit is wrong; check for a typo");

export const STORE_BARCODE_KINDS = ["IN_HOUSE", "ALTERNATE"] as const;
export type StoreBarcodeKind = (typeof STORE_BARCODE_KINDS)[number];

export const barcodeLookupQuerySchema = z.object({ storeId: z.string().uuid(), code: barcodeCodeSchema });

export const storeBarcodesQuerySchema = z.object({ storeProductId: z.string().uuid() });

export const addStoreBarcodeSchema = z.object({
  storeProductId: z.string().uuid(),
  code: barcodeCodeSchema,
  kind: z.enum(STORE_BARCODE_KINDS),
});
export type AddStoreBarcodeInput = z.infer<typeof addStoreBarcodeSchema>;
