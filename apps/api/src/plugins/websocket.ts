import fp from "fastify-plugin";
import websocket from "@fastify/websocket";
import type { FastifyInstance, FastifyRequest } from "fastify";
import type { WebSocket } from "ws";
import type { JwtUser } from "../types/jwt.js";
import { tokenKind } from "../middleware/auth.js";
import { canWatchOrder, canWatchTrip } from "../services/ws-access.js";
import { registerClient, removeClient, setClientStores, subscribeToOrder, unsubscribeFromOrder, subscribeToTrip, unsubscribeFromTrip } from "../services/ws-manager.js";

interface WsMessage {
  type?: string;
  orderId?: unknown;
  tripId?: unknown;
}

const idOf = (value: unknown) => (typeof value === "string" && value ? value : null);

/** A subscribe is honoured only for an order or trip the user may see; anything else is ignored */
async function handleMessage(app: FastifyInstance, socket: WebSocket, request: FastifyRequest, msg: WsMessage) {
  const orderId = idOf(msg.orderId);
  const tripId = idOf(msg.tripId);
  switch (msg.type) {
    case "subscribe":
      if (orderId && (await canWatchOrder(request, app.prisma, orderId))) subscribeToOrder(socket, orderId);
      if (tripId && (await canWatchTrip(request, app.prisma, tripId))) subscribeToTrip(socket, tripId);
      break;
    case "unsubscribe":
      if (orderId) unsubscribeFromOrder(socket, orderId);
      if (tripId) unsubscribeFromTrip(socket, tripId);
      break;
    case "ping":
      socket.send(JSON.stringify({ type: "pong" }));
      break;
  }
}

const STORE_LEVEL_ROLES = new Set(["STORE_MANAGER", "STAFF", "RIDER"]);

/** The stores a store-level member hears order hints for (in the token's organization); null for everyone else */
async function memberStores(app: FastifyInstance, user: JwtUser) {
  if (!STORE_LEVEL_ROLES.has(user.role)) return null;
  return user.organizationId ? memberStoreIds(app, user.sub, user.organizationId) : [];
}

async function memberStoreIds(app: FastifyInstance, userId: string, organizationId: string) {
  const links = await app.prisma.userStore.findMany({ where: { userId, store: { organizationId } }, select: { storeId: true } });
  return links.map((l) => l.storeId);
}

const RECHECK_MS = 5 * 60_000;

/**
 * Whether the account behind a socket still has the access it connected with: not deleted, same role, and for an
 * organization role still in that organization. Refreshes a store-level member's store list on the way.
 */
export async function stillAllowed(app: FastifyInstance, socket: WebSocket, user: JwtUser) {
  const account = await app.prisma.user.findUnique({ where: { id: user.sub }, select: { role: true, deletedAt: true } });
  if (!account || account.deletedAt || account.role !== user.role) return false;
  if (!user.organizationId || user.role === "SUPER_ADMIN") return true;
  const stores = await memberStoreIds(app, user.sub, user.organizationId);
  if (stores.length === 0) return false;
  if (STORE_LEVEL_ROLES.has(user.role)) setClientStores(socket, stores);
  return true;
}

/** A socket outlives its 15-minute token, so its access is checked again every few minutes and it closes once lost */
function recheckAccess(app: FastifyInstance, socket: WebSocket, user: JwtUser) {
  return setInterval(() => {
    stillAllowed(app, socket, user)
      .then((allowed) => { if (!allowed) socket.close(4001, "Access changed"); })
      .catch((err: unknown) => app.log.warn({ err, userId: user.sub }, "WebSocket access check failed"));
  }, RECHECK_MS);
}

function parseMessage(raw: unknown): WsMessage | null {
  try {
    const msg: unknown = JSON.parse(String(raw));
    return msg && typeof msg === "object" ? (msg as WsMessage) : null;
  } catch (err) {
    if (err instanceof SyntaxError) return null;
    throw err;
  }
}

export const websocketPlugin = fp(async (app: FastifyInstance) => {
  await app.register(websocket);

  app.get("/ws", { websocket: true }, (socket, request) => {
    // Browsers can't set headers on a WebSocket, so the access token comes in the query string (redacted from logs)
    const token = new URL(request.url, "http://localhost").searchParams.get("token");
    if (!token) {
      socket.close(4001, "Missing token");
      return;
    }

    let payload: JwtUser;
    try {
      payload = app.jwt.verify<JwtUser>(token);
    } catch {
      socket.close(4001, "Invalid token");
      return;
    }
    if (tokenKind(payload) !== "access") {
      socket.close(4001, "Invalid token");
      return;
    }
    // The org-scope helpers read the user from the request
    request.user = payload;

    const recheck = recheckAccess(app, socket, payload);
    // Registered once a store-level member's stores are known, so no order hint goes out before then; messages wait
    const ready = memberStores(app, payload).then(
      (storeIds) => {
        registerClient(socket, payload.sub, payload.role, payload.organizationId, storeIds);
        app.log.info({ userId: payload.sub, role: payload.role }, "WebSocket client connected");
      },
      (err: unknown) => {
        app.log.warn({ err, userId: payload.sub }, "WebSocket store lookup failed");
        socket.close(1011, "Try again");
      },
    );

    socket.on("message", (raw) => {
      const msg = parseMessage(raw);
      if (!msg) return;
      ready.then(() => handleMessage(app, socket, request, msg)).catch((err) => app.log.warn({ err, userId: payload.sub }, "WebSocket message failed"));
    });

    socket.on("close", () => {
      clearInterval(recheck);
      void ready.then(() => removeClient(socket));
      app.log.info({ userId: payload.sub }, "WebSocket client disconnected");
    });
  });
});
