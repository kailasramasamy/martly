import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { addStoreBarcodeSchema, barcodeLookupQuerySchema, storeBarcodesQuerySchema } from "@martly/shared/schemas";
import { Permission } from "@martly/shared/constants";
import type { ApiResponse } from "@martly/shared/types";
import { authenticate } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/authorize.js";
import { verifyStoreOrgAccess } from "../../middleware/org-scope.js";
import { addStoreBarcode, findStoreProductByBarcode } from "../../services/barcodes.js";

const view = { preHandler: [authenticate, requirePermission(Permission.STOCK_VIEW)] };
const manage = { preHandler: [authenticate, requirePermission(Permission.LISTING_MANAGE)] };

/** Barcodes a store scans: the variant's manufacturer code plus the store's own codes */
export async function stockBarcodeRoutes(app: FastifyInstance) {
  app.get("/lookup", view, async (request, reply) => {
    const { storeId, code } = barcodeLookupQuerySchema.parse(request.query);
    if (!(await verifyStoreOrgAccess(request, app.prisma, storeId))) return reply.forbidden("Access denied");
    const match = await findStoreProductByBarcode(app.prisma, storeId, code);
    if (!match) return reply.notFound("No product in this store has that barcode");
    const response: ApiResponse<typeof match> = { success: true, data: match };
    return response;
  });

  app.get("/", view, async (request, reply) => {
    const { storeProductId } = storeBarcodesQuerySchema.parse(request.query);
    const listing = await app.prisma.storeProduct.findUnique({
      where: { id: storeProductId },
      select: { storeId: true, variant: { select: { barcode: true } }, barcodes: { orderBy: { createdAt: "asc" } } },
    });
    if (!listing) return reply.notFound("Store product not found");
    if (!(await verifyStoreOrgAccess(request, app.prisma, listing.storeId))) return reply.forbidden("Access denied");
    const data = { manufacturer: listing.variant.barcode, storeCodes: listing.barcodes };
    const response: ApiResponse<typeof data> = { success: true, data };
    return response;
  });

  app.post("/", manage, async (request, reply) => {
    const body = addStoreBarcodeSchema.parse(request.body);
    const listing = await app.prisma.storeProduct.findUnique({ where: { id: body.storeProductId }, select: { storeId: true } });
    if (!listing) return reply.notFound("Store product not found");
    if (!(await verifyStoreOrgAccess(request, app.prisma, listing.storeId))) return reply.forbidden("Access denied");
    const created = await addStoreBarcode(app.prisma, listing.storeId, body);
    const response: ApiResponse<typeof created> = { success: true, data: created };
    return reply.status(201).send(response);
  });

  app.delete("/:id", manage, async (request, reply) => {
    const { id } = z.object({ id: z.string().uuid() }).parse(request.params);
    const code = await app.prisma.storeBarcode.findUnique({ where: { id }, select: { storeId: true } });
    if (!code) return reply.notFound("Barcode not found");
    if (!(await verifyStoreOrgAccess(request, app.prisma, code.storeId))) return reply.forbidden("Access denied");
    await app.prisma.storeBarcode.delete({ where: { id } });
    const response: ApiResponse<{ deleted: true }> = { success: true, data: { deleted: true } };
    return response;
  });
}
