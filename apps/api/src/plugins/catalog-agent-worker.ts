import fp from "fastify-plugin";
import type { FastifyInstance } from "fastify";
import { runDraft } from "../services/catalog-agent/pipeline.js";
import { notifyDraftsFinished } from "../services/notify/catalog-alerts.js";

const POLL_MS = 5_000;
const CONCURRENCY = 2;
// A draft still PROCESSING with no heartbeat for this long was cut off by a restart; it is requeued and resumes with
// its finished shots kept. A running draft refreshes claimed_at every HEARTBEAT_MS, so a slow run is never requeued.
const STALE_MS = 10 * 60_000;
const HEARTBEAT_MS = 60_000;
const MAX_ATTEMPTS = 2;

type Db = FastifyInstance["prisma"];

// Takes the oldest queued draft; SKIP LOCKED keeps two API instances from taking the same one
async function claim(prisma: Db) {
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    UPDATE catalog_drafts SET status = 'PROCESSING', claimed_at = now() AT TIME ZONE 'UTC', attempts = attempts + 1, updated_at = now() AT TIME ZONE 'UTC'
    WHERE id = (
      SELECT id FROM catalog_drafts WHERE status = 'QUEUED' ORDER BY created_at
      FOR UPDATE SKIP LOCKED LIMIT 1
    )
    RETURNING id`;
  return rows[0]?.id;
}

async function requeueStale(prisma: Db) {
  const cutoff = new Date(Date.now() - STALE_MS);
  await prisma.catalogDraft.updateMany({
    where: { status: "PROCESSING", claimedAt: { lt: cutoff }, attempts: { gte: MAX_ATTEMPTS } },
    data: { status: "FAILED", error: "Stopped twice before finishing" },
  });
  await prisma.catalogDraft.updateMany({ where: { status: "PROCESSING", claimedAt: { lt: cutoff } }, data: { status: "QUEUED" } });
}

/** A failed run goes back in the queue for one more try, unless it has used its attempts */
async function recordFailure(prisma: Db, id: string, err: unknown) {
  const draft = await prisma.catalogDraft.findUnique({ where: { id }, select: { attempts: true } });
  const retry = (draft?.attempts ?? MAX_ATTEMPTS) < MAX_ATTEMPTS;
  // updateMany: the draft may have been deleted while it ran
  await prisma.catalogDraft.updateMany({
    where: { id },
    data: { status: retry ? "QUEUED" : "FAILED", error: err instanceof Error ? err.message.slice(0, 500) : String(err) },
  });
}

/**
 * Runs one draft. A heartbeat refreshes its claim every minute meanwhile, so a slow run isn't
 * taken for one cut off by a restart; `beats` holds the live heartbeats, cleared on shutdown.
 */
async function work(app: FastifyInstance, id: string, beats: Set<ReturnType<typeof setInterval>>) {
  const beat = setInterval(() => {
    app.prisma.catalogDraft.updateMany({ where: { id, status: "PROCESSING" }, data: { claimedAt: new Date() } })
      .catch((err: unknown) => app.log.warn({ err, id }, "Catalog draft heartbeat failed"));
  }, HEARTBEAT_MS);
  beats.add(beat);
  try {
    await runDraft(app.prisma, id, app.log);
  } catch (err) {
    app.log.error(err, `Catalog draft ${id} failed`);
    await recordFailure(app.prisma, id, err);
  } finally {
    clearInterval(beat);
    beats.delete(beat);
  }
}

async function catalogAgentWorkerPlugin(app: FastifyInstance) {
  let running = 0;
  let finished: string[] = [];
  let polling = false;
  let interval: ReturnType<typeof setInterval> | undefined;

  const beats = new Set<ReturnType<typeof setInterval>>();

  // Once the queue drains, tells each creator about everything that finished since the last drain
  async function flushFinished() {
    const ids = finished;
    finished = [];
    await notifyDraftsFinished(app.fcm, app.prisma, ids);
  }

  async function tick() {
    while (running < CONCURRENCY) {
      const id = await claim(app.prisma);
      if (!id) {
        if (running === 0 && finished.length > 0) await flushFinished();
        return;
      }
      running++;
      void work(app, id, beats)
        .catch((err: unknown) => app.log.error({ err, id }, "Catalog draft bookkeeping failed"))
        .finally(() => { running--; finished.push(id); });
    }
  }

  app.addHook("onReady", async () => {
    interval = setInterval(() => {
      if (polling) return;
      polling = true;
      requeueStale(app.prisma).then(tick).catch((err: unknown) => app.log.error(err, "Catalog agent poll failed")).finally(() => { polling = false; });
    }, POLL_MS);
    app.log.info(`Catalog agent worker started (every ${POLL_MS / 1000}s, ${CONCURRENCY} at a time)`);
  });

  app.addHook("onClose", () => {
    if (interval) clearInterval(interval);
    for (const beat of beats) clearInterval(beat);
  });
}

export default fp(catalogAgentWorkerPlugin, { name: "catalog-agent-worker" });
