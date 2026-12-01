import type { FastifyInstance } from "fastify";
import fp from "fastify-plugin";
import { processReorderNudges } from "../services/reorder-nudge.js";

const INTERVAL_MS = 24 * 60 * 60 * 1000; // 24 hours
const STARTUP_DELAY_MS = 5 * 60 * 1000; // 5 minutes after startup

async function reorderNudgeSchedulerPlugin(app: FastifyInstance) {
  const run = app.scheduledJob("reorder-nudge", () => processReorderNudges(app));
  let startTimer: ReturnType<typeof setTimeout> | undefined;
  let intervalId: ReturnType<typeof setInterval> | undefined;

  app.addHook("onReady", () => {
    // Delay first run to let the server settle
    startTimer = setTimeout(() => {
      void run();
      intervalId = setInterval(run, INTERVAL_MS);
    }, STARTUP_DELAY_MS);
    app.log.info("Reorder nudge scheduler registered (24h interval, 5min startup delay)");
  });

  app.addHook("onClose", () => {
    clearTimeout(startTimer);
    if (intervalId) clearInterval(intervalId);
  });
}

export default fp(reorderNudgeSchedulerPlugin, { name: "reorder-nudge-scheduler" });
