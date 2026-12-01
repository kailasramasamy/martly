/**
 * Geo utilities — Haversine formula + Google Maps geocoding
 */

const EARTH_RADIUS_KM = 6371;
// Google Maps calls give up after this, so a slow API can't hold a request open
export const MAPS_TIMEOUT_MS = 10_000;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/** Calculate distance between two lat/lng points in km using Haversine formula */
export function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(EARTH_RADIUS_KM * c * 100) / 100; // round to 2 decimals
}

function getGoogleMapsKey(): string | undefined {
  return process.env.GOOGLE_MAPS_API_KEY;
}

/** A Geocoding API reply, or null when Google can't be reached, takes too long or answers with something other than JSON */
async function geocodeJson<T>(url: string): Promise<T | null> {
  const res = await fetch(url, { signal: AbortSignal.timeout(MAPS_TIMEOUT_MS) }).catch((err: unknown) => {
    if (err instanceof TypeError || (err instanceof DOMException && err.name === "TimeoutError")) return null;
    throw err;
  });
  if (!res?.ok) return null;
  return (res.json() as Promise<T>).catch((err: unknown) => {
    // SyntaxError: not JSON; TypeError: the connection dropped mid-reply; TimeoutError: too slow
    if (err instanceof SyntaxError || err instanceof TypeError || (err instanceof DOMException && err.name === "TimeoutError")) return null;
    throw err;
  });
}

type Placed = { lat: number; lng: number; pincode?: string };

/**
 * Where Google places an address: the coordinates, "not-found" when it answered but couldn't place it, or
 * "unavailable" when it couldn't be asked (no key, unreachable, too slow, a bad reply).
 */
export async function lookupAddress(address: string): Promise<Placed | "not-found" | "unavailable"> {
  const key = getGoogleMapsKey();
  if (!key) return "unavailable";

  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${key}`;
  const data = await geocodeJson<{
    status: string;
    results: Array<{
      geometry: { location: { lat: number; lng: number } };
      address_components: Array<{ types: string[]; long_name: string }>;
    }>;
  }>(url);
  if (!data) return "unavailable";
  if (data.status === "ZERO_RESULTS" || (data.status === "OK" && !data.results[0])) return "not-found";
  if (data.status !== "OK") return "unavailable";

  const result = data.results[0];
  const pinComp = result.address_components.find((c) => c.types.includes("postal_code"));
  return { lat: result.geometry.location.lat, lng: result.geometry.location.lng, pincode: pinComp?.long_name };
}

/** Geocode an address string to coordinates; null when Google can't place it or can't be asked, so a save still goes through */
export async function geocodeAddress(address: string): Promise<Placed | null> {
  const placed = await lookupAddress(address);
  return typeof placed === "string" ? null : placed;
}

/** Reverse geocode coordinates to address + pincode */
export async function reverseGeocode(
  lat: number,
  lng: number,
): Promise<{ formattedAddress: string; pincode?: string } | null> {
  const key = getGoogleMapsKey();
  if (!key) return null;

  const url = `https://maps.googleapis.com/maps/api/geocode/json?latlng=${lat},${lng}&key=${key}`;
  const data = await geocodeJson<{
    status: string;
    results: Array<{
      formatted_address: string;
      address_components: Array<{ types: string[]; long_name: string }>;
    }>;
  }>(url);

  if (data?.status !== "OK" || !data.results[0]) return null;

  const result = data.results[0];
  const pinComp = result.address_components.find((c) => c.types.includes("postal_code"));

  return {
    formattedAddress: result.formatted_address,
    pincode: pinComp?.long_name,
  };
}

// ── Google Directions API ────────────────────────

/** Decode a Google Maps encoded polyline string into coordinate array */
export function decodePolyline(encoded: string): Array<{ lat: number; lng: number }> {
  const points: Array<{ lat: number; lng: number }> = [];
  let index = 0;
  let lat = 0;
  let lng = 0;

  while (index < encoded.length) {
    let shift = 0;
    let result = 0;
    let byte: number;

    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    lat += result & 1 ? ~(result >> 1) : result >> 1;

    shift = 0;
    result = 0;

    do {
      byte = encoded.charCodeAt(index++) - 63;
      result |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);

    lng += result & 1 ? ~(result >> 1) : result >> 1;

    points.push({ lat: lat / 1e5, lng: lng / 1e5 });
  }

  return points;
}

export interface DirectionsLeg {
  durationSeconds: number;
  distanceMeters: number;
}

export interface DirectionsResult {
  polyline: Array<{ lat: number; lng: number }>;
  legs: DirectionsLeg[];
  /** With `optimize`, the visiting order Google chose, as indexes into the waypoints passed in */
  waypointOrder?: number[];
  totalDurationSeconds: number;
  totalDistanceMeters: number;
}

/** Fetch driving directions from Google Routes API (new) */
export async function getDirectionsRoute(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  waypoints?: Array<{ lat: number; lng: number }>,
  optimize = false,
): Promise<DirectionsResult | null> {
  const key = getGoogleMapsKey();
  if (!key) return null;

  const body: Record<string, unknown> = {
    origin: { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
    destination: { location: { latLng: { latitude: destination.lat, longitude: destination.lng } } },
    travelMode: "DRIVE",
    routingPreference: "TRAFFIC_AWARE",
    computeAlternativeRoutes: false,
  };

  if (waypoints && waypoints.length > 0) {
    body.intermediates = waypoints.map((w) => ({
      location: { latLng: { latitude: w.lat, longitude: w.lng } },
    }));
    if (optimize) body.optimizeWaypointOrder = true;
  }

  const fieldMask = "routes.polyline.encodedPolyline,routes.legs.duration,routes.legs.distanceMeters"
    + (optimize ? ",routes.optimizedIntermediateWaypointIndex" : "");

  const res = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    signal: AbortSignal.timeout(MAPS_TIMEOUT_MS),
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": key,
      "X-Goog-FieldMask": fieldMask,
    },
    body: JSON.stringify(body),
  });

  const data = (await res.json()) as {
    routes?: Array<{
      optimizedIntermediateWaypointIndex?: number[];
      polyline: { encodedPolyline: string };
      legs: Array<{
        duration: string; // e.g. "300s"
        distanceMeters: number;
      }>;
    }>;
    error?: { message: string };
  };

  if (!data.routes?.[0]) return null;

  const route = data.routes[0];
  const polyline = decodePolyline(route.polyline.encodedPolyline);
  const legs = route.legs.map((leg) => ({
    durationSeconds: parseInt(leg.duration) || 0,
    distanceMeters: leg.distanceMeters || 0,
  }));

  return {
    polyline,
    legs,
    waypointOrder: route.optimizedIntermediateWaypointIndex,
    totalDurationSeconds: legs.reduce((sum, l) => sum + l.durationSeconds, 0),
    totalDistanceMeters: legs.reduce((sum, l) => sum + l.distanceMeters, 0),
  };
}

/** Coordinates (and pincode) for a typed delivery address; null when Google can't place it or can't be reached */
export async function locateAddress(address: string, pincode: string | null) {
  return geocodeAddress([address, pincode, "India"].filter(Boolean).join(", "));
}
