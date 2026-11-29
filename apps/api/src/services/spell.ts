import type { PrismaClient } from "../../generated/prisma/client.js";
import { Prisma } from "../../generated/prisma/index.js";

// pg_trgm similarity a misspelt word needs to a catalogue word before we swap it ("deterget" → "detergent")
const MIN_SIMILARITY = 0.3;

// Close spellings weighed per misspelt word, most similar (then commonest) first
const MAX_OPTIONS = 5;

// The vocabulary is rebuilt from the catalogue at most this often per store; a new product's words wait that long
const VOCAB_TTL_MS = 10 * 60_000;
interface Vocabulary { words: string[]; counts: number[] }
const vocabCache = new Map<string, Vocabulary & { builtAt: number }>();

/** The words in this store's product and brand names and aisle search terms (the whole active catalog without a store), with how many products are named with each */
async function vocabulary(prisma: PrismaClient, storeId: string | undefined): Promise<Vocabulary> {
  const key = storeId ?? "*";
  const cached = vocabCache.get(key);
  if (cached && Date.now() - cached.builtAt < VOCAB_TTL_MS) return cached;
  const rows = await prisma.$queryRaw<{ w: string; n: number }[]>`
    SELECT t.w, (COUNT(DISTINCT p.id) FILTER (WHERE t.named))::int AS n FROM products p
    ${storeId
      ? Prisma.sql`JOIN store_products sp ON sp.product_id = p.id AND sp.store_id = ${storeId} AND sp.is_active = true`
      : Prisma.empty}
    LEFT JOIN brands b ON b.id = p.brand_id
    LEFT JOIN subcategories s ON s.id = p.subcategory_id
    -- Only product and brand names count towards a word's use: an aisle's search term ("dental") would otherwise outweigh a brand ("dettol")
    CROSS JOIN LATERAL (
      SELECT w, true AS named FROM regexp_split_to_table(lower(p.name || ' ' || COALESCE(b.name, '')), '[^a-z]+') AS w
      UNION ALL
      SELECT w, false FROM regexp_split_to_table(lower(array_to_string(COALESCE(s.search_terms, '{}'), ' ')), '[^a-z]+') AS w
    ) AS t
    WHERE p.is_active = true AND length(t.w) >= 3
    GROUP BY t.w`;
  const vocab = { words: rows.map((r) => r.w), counts: rows.map((r) => r.n), builtAt: Date.now() };
  vocabCache.set(key, vocab);
  return vocab;
}

/** Whether some product's name and brand contain every word */
async function phraseHasProducts(prisma: PrismaClient, storeId: string | undefined, words: string[]): Promise<boolean> {
  const patterns = words.map((w) => `%${w.replace(/[%_\\]/g, "\\$&")}%`);
  const rows = await prisma.$queryRaw<{ hit: boolean }[]>`
    SELECT EXISTS (
      SELECT 1 FROM products p
      ${storeId
        ? Prisma.sql`JOIN store_products sp ON sp.product_id = p.id AND sp.store_id = ${storeId} AND sp.is_active = true`
        : Prisma.empty}
      LEFT JOIN brands b ON b.id = p.brand_id
      WHERE p.is_active = true AND lower(p.name || ' ' || COALESCE(b.name, '')) LIKE ALL(${patterns}::text[])
    ) AS hit`;
  return rows[0]?.hit ?? false;
}

/**
 * Per misspelt word, the first close spelling that still finds products alongside the query's other words
 * ("surf exel" → "excel", not the fragment "exe"); the closest one when none does.
 */
async function pickInContext(prisma: PrismaClient, storeId: string | undefined, options: string[][]): Promise<string[]> {
  const picked = options.map((o) => o[0]);
  if (picked.length < 2) return picked;
  for (const [i, opts] of options.entries()) {
    if (opts.length < 2) continue;
    for (const option of opts) {
      if (await phraseHasProducts(prisma, storeId, picked.map((w, j) => (j === i ? option : w)))) {
        picked[i] = option;
        break;
      }
    }
  }
  return picked;
}

/**
 * Per-word spelling correction against the store's vocabulary.
 * Known words are kept as typed; returns undefined when nothing changed.
 */
export async function correctQuery(prisma: PrismaClient, storeId: string | undefined, q: string): Promise<string | undefined> {
  const tokens = q.split(" ").filter(Boolean);
  if (tokens.length === 0) return undefined;
  const { words, counts } = await vocabulary(prisma, storeId);
  const rows = await prisma.$queryRaw<{ token: string; options: string[]; known: boolean }[]>`
    SELECT t.token,
      t.token = ANY(${words}::text[]) AS known,
      ARRAY(SELECT v.w FROM unnest(${words}::text[], ${counts}::int[]) AS v(w, n) WHERE similarity(v.w, t.token) >= ${MIN_SIMILARITY}
        ORDER BY similarity(v.w, t.token) DESC, v.n DESC, length(v.w) LIMIT ${MAX_OPTIONS}) AS options
    FROM unnest(${tokens}::text[]) WITH ORDINALITY AS t(token, pos)
    ORDER BY t.pos`;
  const options = rows.map((r) => (r.known || r.token.length < 3 || r.options.length === 0 ? [r.token] : r.options));
  const corrected = (await pickInContext(prisma, storeId, options)).join(" ");
  return corrected !== q ? corrected : undefined;
}

/**
 * Finishes a half-typed last word with the commonest catalogue word it starts ("deter" → "detergent"),
 * so suggestions read as real searches. A last word that is already a catalogue word is left alone.
 */
export async function completeQuery(prisma: PrismaClient, storeId: string, q: string): Promise<string> {
  const tokens = q.split(" ").filter(Boolean);
  const last = tokens.at(-1);
  if (!last || last.length < 2) return q;
  const rows = await prisma.$queryRaw<{ w: string }[]>`
    SELECT w FROM products p
    JOIN store_products sp ON sp.product_id = p.id AND sp.store_id = ${storeId} AND sp.is_active = true
    LEFT JOIN brands b ON b.id = p.brand_id
    CROSS JOIN LATERAL regexp_split_to_table(lower(p.name || ' ' || COALESCE(b.name, '')), '[^a-z0-9]+') AS w
    WHERE p.is_active = true AND w LIKE ${`${last.replace(/[%_\\]/g, "\\$&")}%`}
      -- Earlier words narrow the field: "surf exc" completes from Surf products to "excel", not "excellence"
      AND lower(p.name || ' ' || COALESCE(b.name, '')) LIKE ${`%${tokens.slice(0, -1).join(" ").replace(/[%_\\]/g, "\\$&")}%`}
    GROUP BY w
    ORDER BY (w = ${last}) DESC, COUNT(DISTINCT p.id) DESC, length(w)
    LIMIT 1`;
  return rows[0] ? [...tokens.slice(0, -1), rows[0].w].join(" ") : q;
}
