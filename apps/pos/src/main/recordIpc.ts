import type { BillChangeInput } from "../shared/counterRecord"
import { IPC } from "../shared/ipc"
import { counterRecord, noteBillChange, noteNoSale } from "./counterRecord"
import type { Db } from "./db"
import { handle } from "./handle"
import type { CounterSession } from "./session"
import { approvingManager } from "./staff"

/** The counter's record of what came off bills, and the drawer opened with no sale */
export function registerRecordIpc(db: Db, session: CounterSession): void {
  // a manager opens it alone; a cashier needs a manager's PIN, as cash can go missing this way
  handle(IPC.openNoSale, (_e, reason: string, pin: string) => {
    const staff = session.requireStaff()
    const approvedBy = staff.role === "manager" ? null : approvingManager(db, pin).id
    noteNoSale(db, staff.id, reason, approvedBy)
  })
  // before any money is taken, so a refused PIN never strands a part-paid bill; saving checks it again
  handle(IPC.checkManagerPin, (_e, pin: string) => {
    session.requireStaff()
    return approvingManager(db, pin).name
  })
  handle(IPC.noteBillChange, (_e, input: BillChangeInput) => noteBillChange(db, session.requireStaff().id, input))
  handle(IPC.counterRecord, (_e, day: string) => {
    session.requireManager()
    return counterRecord(db, day)
  })
}
