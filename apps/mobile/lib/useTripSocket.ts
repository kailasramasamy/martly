import { useEffect, useRef, useState } from "react";
import { freshAccessToken, getAccessToken } from "./api";
import { API_URL } from "./config";

const WS_URL = API_URL.replace(/^http/, "ws");
const RETRY_MS = 1000;
const MAX_RETRY_MS = 30_000;

interface TripSocketHandlers {
  onLocation: (location: { lat: number; lng: number; heading: number | null; speed: number | null; updatedAt: string }) => void;
  onStopCompleted: () => void;
}

/**
 * Live rider updates for one trip. Reconnects after a drop, including the server closing it when its token expires,
 * with a freshly refreshed token. Resolves to whether the socket is open.
 */
export function useTripSocket(tripId: string | undefined, handlers: TripSocketHandlers) {
  const [connected, setConnected] = useState(false);
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!tripId) return;
    let ws: WebSocket | null = null;
    // Set on cleanup, so a connect still waiting on its token (a refresh can take seconds) gives up
    let cancelled = false;
    // Backs off up to 30s, so a struggling API isn't hit by every open screen every few seconds
    let delay = RETRY_MS;
    const retryLater = () => {
      setTimeout(() => { if (!cancelled) void connect(); }, delay);
      delay = Math.min(delay * 2, MAX_RETRY_MS);
    };

    const onMessage = (event: WebSocketMessageEvent) => {
      if (typeof event.data !== "string") return;
      let msg: { type?: string; tripId?: string; data?: never } | null;
      try {
        msg = JSON.parse(event.data);
      } catch (err) {
        if (err instanceof SyntaxError) return;
        throw err;
      }
      if (!msg || typeof msg !== "object" || msg.tripId !== tripId) return;
      if (msg.type === "location:updated" && msg.data) handlersRef.current.onLocation(msg.data);
      if (msg.type === "trip:stop_completed") handlersRef.current.onStopCompleted();
    };

    const connect = async () => {
      const token = await freshAccessToken();
      if (cancelled) return;
      // No token: signed out, or the refresh failed offline (the session is still there, so try again)
      if (!token) {
        if (getAccessToken()) retryLater();
        return;
      }
      ws = new WebSocket(`${WS_URL}/ws?token=${token}`);
      ws.onopen = () => {
        delay = RETRY_MS;
        setConnected(true);
        ws?.send(JSON.stringify({ type: "subscribe", tripId }));
      };
      ws.onmessage = onMessage;
      ws.onclose = () => {
        setConnected(false);
        retryLater();
      };
    };

    void connect();
    return () => {
      cancelled = true;
      if (ws) { ws.onclose = null; ws.close(); }
      setConnected(false);
    };
  }, [tripId]);

  return connected;
}
