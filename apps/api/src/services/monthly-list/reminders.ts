import type { Messaging } from "firebase-admin/messaging";
import type { PrismaClient } from "../../../generated/prisma/client.js";
import { istNow } from "../ist-day.js";
import { sendNotification } from "../notification.js";
import { alertOnce } from "../notify/once.js";
import { formatINR } from "../notify/copy.js";
import { sendTemplate } from "../whatsapp/interakt.js";
import { listMonth, monthlyListView } from "./index.js";

const MONTH_NAMES = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

type Log = { info: (msg: string) => void; error: (err: unknown, msg: string) => void };

type Reminded = "sent" | "nothing to send" | "failed";

// One list's reminder: the total at today's prices and what changed, by push and (when on) WhatsApp
async function remind(fcm: Messaging | null, prisma: PrismaClient, listId: string, log: Log): Promise<Reminded> {
  const list = await prisma.monthlyList.findUnique({
    where: { id: listId },
    select: { userId: true, pushOn: true, whatsappOn: true, user: { select: { name: true, phone: true } }, store: { select: { name: true } } },
  });
  if (!list) return "nothing to send";
  const view = await monthlyListView(prisma, list.userId, { id: listId });
  if (!view || view.items.length === 0) return "nothing to send";
  const monthName = MONTH_NAMES[Number(view.month.slice(5, 7)) - 1];
  const changed = view.items.filter((i) => i.delta != null && i.delta !== 0).length;
  const total = formatINR(view.total);
  const pushed = list.pushOn && await sendNotification(fcm, prisma, {
    userId: list.userId, type: "GENERAL",
    title: `Your ${monthName} list is ready`,
    body: `${view.items.length} items · ${total} at today's prices${changed ? `. ${changed} prices changed` : ""}. Tap to check and order.`,
    data: { screen: "monthly-list", storeId: view.storeId },
  });
  // Marked reminded once the shopper has the push, so a WhatsApp failure after it never sends the push again
  if (pushed) await prisma.monthlyList.update({ where: { id: listId }, data: { lastRemindedMonth: view.month } });
  const template = process.env.INTERAKT_MONTHLY_LIST_TEMPLATE;
  const result = list.whatsappOn && template && list.user.phone
    ? await sendTemplate({
      phone: list.user.phone, template, language: process.env.INTERAKT_TEMPLATE_LANGUAGE ?? "en",
      bodyValues: [list.user.name.split(" ")[0] || "there", monthName, list.store.name, String(view.items.length), total],
      callbackData: `monthly-list:${listId}:${view.month}`,
    }, log.info)
    : null;
  const whatsappFailed = result != null && !result.sent && result.reason === "failed";
  if (whatsappFailed) log.error(result.detail, `Interakt send failed for monthly list ${listId}`);
  if (pushed || result?.sent) return "sent";
  return (list.pushOn && !pushed) || whatsappFailed ? "failed" : "nothing to send";
}

/**
 * One list's reminder, claimed so a restart or a second instance never reminds it twice in a month. A failed send
 * gives the claim back, so a later run tries again. Whether it was sent.
 */
async function remindOnce(fcm: Messaging | null, prisma: PrismaClient, id: string, month: string, log: Log) {
  const key = `monthly-list:${id}:${month}`;
  if (!(await alertOnce(prisma, key))) return false;
  const outcome = await remind(fcm, prisma, id, log);
  if (outcome === "failed") {
    await prisma.alertOnce.deleteMany({ where: { key } });
    return false;
  }
  await prisma.monthlyList.update({ where: { id }, data: { lastRemindedMonth: month } });
  return outcome === "sent";
}

/** Reminds every active list whose day is today and that hasn't been reminded this month; safe to run more than once */
export async function sendMonthlyListReminders(fcm: Messaging | null, prisma: PrismaClient, log: Log) {
  const day = Number(istNow().key.slice(8, 10));
  const month = listMonth();
  const due = await prisma.monthlyList.findMany({
    // "Not this month" must keep the never-reminded and never-ordered lists, which a plain `not` would drop with the nulls
    where: {
      isActive: true, reminderDay: { lte: day },
      AND: [
        { OR: [{ lastRemindedMonth: null }, { lastRemindedMonth: { not: month } }] },
        { OR: [{ lastOrderedMonth: null }, { lastOrderedMonth: { not: month } }] },
      ],
    },
    select: { id: true },
  });
  let sent = 0;
  for (const { id } of due) {
    // One list's error is logged and the run goes on to the others; an errored claim is given back for another run
    const done = await remindOnce(fcm, prisma, id, month, log).catch(async (err: unknown) => {
      log.error(err, `Monthly list reminder failed for ${id}`);
      await prisma.alertOnce.deleteMany({ where: { key: `monthly-list:${id}:${month}` } }).catch((e: unknown) => log.error(e, `Claim not released for ${id}`));
      return false;
    });
    if (done) sent += 1;
  }
  log.info(`Monthly list reminders: ${sent} sent`);
  return sent;
}
