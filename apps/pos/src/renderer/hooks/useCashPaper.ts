import type { CashMovement, DrawerPlace, ShiftReport } from "../../shared/cash"
import { withDrawerKick } from "../../shared/receipt"
import { buildMovementSlip, buildShiftSlip } from "../../shared/shiftSlip"
import { pos } from "../lib/api"
import { rasterizeText } from "../lib/raster"
import type { PrintJob } from "./usePrinter"

/** Slips for the cash drawer, and opening it. */
export function useCashPaper(printAndSay: (job: PrintJob) => Promise<void>) {
  const printShift = (report: Pick<ShiftReport, "id" | "staffName">): Promise<void> =>
    printAndSay({
      name: `${report.staffName}'s shift summary`, docId: report.id, drawer: false,
      build: async () => {
        const [latest, { store, printer }] = await Promise.all([pos.shiftReport(report.id), pos.getSettings()])
        return buildShiftSlip(latest, store, printer, rasterizeText)
      },
    })
  /** opensDrawer: the cash is being moved now; a later copy only prints */
  const printMovement = (movement: CashMovement, opensDrawer: boolean): Promise<void> =>
    printAndSay({
      name: "Cash slip", docId: movement.id, drawer: opensDrawer,
      build: async () => {
        const [latest, { store, printer }] = await Promise.all([pos.cashMovement(movement.id), pos.getSettings()])
        return buildMovementSlip(latest, store, printer, rasterizeText)
      },
    })
  /** Not a print job: one that failed must not open the drawer later, when nobody is counting */
  const openDrawer = async (place: DrawerPlace): Promise<void> => {
    await pos.noteDrawerOpened(place)
    await kickDrawer()
  }
  /** From F6, with a reason; recorded first, so a refused PIN never opens it */
  const openNoSale = async (reason: string, pin: string): Promise<void> => {
    await pos.openNoSale(reason, pin)
    await kickDrawer()
  }
  return { printShift, printMovement, openDrawer, openNoSale }
}

async function kickDrawer(): Promise<void> {
  const result = await pos.print(withDrawerKick(new Uint8Array()))
  if (result === "pending") throw new Error("The printer isn't ready: check its paper and cable. The drawer opens by itself once it is")
}
