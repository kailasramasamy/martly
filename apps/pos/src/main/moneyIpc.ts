import type { CashCount, DrawerPlace, MovementInput } from "../shared/cash"
import { IPC } from "../shared/ipc"
import type { MoneyRequest, RefundInput } from "../shared/refunds"
import type { Days } from "../shared/salesReport"
import type { StaffChange, StaffInput } from "../shared/staff"
import { needsApproval, type UnlistedInput } from "../shared/unlisted"
import type { Db } from "./db"
import { approveMoney, confirmMoney, dropMoney, pendingMoney } from "./pendingMoney"
import { saveRefund, type Approved } from "./refunds"
import { salesReport } from "./salesReport"
import type { CounterSession } from "./session"
import { getSettings } from "./settings"
import { cashMovement, cashMovements, closeShift, countShift, moveCash, noteDrawerOpened, openShift, ShiftError, shiftReport, shiftsToPrint, slipsToPrint, startShift } from "./shifts"
import { addFirstManager, addStaff, approvingManager, changeStaff, listStaff, StaffError } from "./staff"
import { requireClock } from "./clock"
import { handle } from "./handle"
import { newRecoveryCode, recoverPin } from "./recovery"
import { addUnlisted, listUnlisted } from "./unlisted"

/** Logging in, and the list of cashiers. Changing the list asks for a manager's PIN again, as one may have left the counter logged in. */
export function registerStaffIpc(db: Db, session: CounterSession): void {
  handle(IPC.session, () => session.read())
  // the recovery code comes with the first manager: no one else can have made one yet
  handle(IPC.addFirstManager, (_e, name: string, pin: string, oldPin: string) => {
    session.logInAs(addFirstManager(db, name, pin, oldPin))
    return newRecoveryCode(db)
  })
  handle(IPC.logIn, (_e, id: string, pin: string) => session.logIn(id, pin))
  handle(IPC.logOut, () => session.logOut())
  // a manager's PIN again, as a counter left logged in would let anyone make a code and reset a manager's PIN with it
  handle(IPC.newRecoveryCode, (_e, pin: string) => {
    session.requireManager()
    approvingManager(db, pin)
    return newRecoveryCode(db)
  })
  // before logging in: that's who forgot their PIN
  handle(IPC.recoverPin, (_e, code: string, managerId: string, pin: string) => recoverPin(db, code, managerId, pin))
  handle(IPC.listStaff, () => {
    session.requireManager()
    return listStaff(db)
  })
  handle(IPC.addStaff, (_e, input: StaffInput, pin: string) => {
    session.requireManager()
    approvingManager(db, pin)
    return addStaff(db, input)
  })
  handle(IPC.changeStaff, (_e, id: string, change: StaffChange, pin: string) => {
    const manager = session.requireManager()
    approvingManager(db, pin)
    if (id === manager.id && !(change.active && change.role === "manager")) throw new StaffError("Ask another manager to change your own login")
    changeStaff(db, id, change)
  })
}

/** Refunds, and the cash in the drawer. */
export function registerMoneyIpc(db: Db, session: CounterSession, onShiftClosed: () => void): void {
  const counterCode = () => getSettings(db).store.counterCode
  const limitPaise = () => getSettings(db).store.cashLimit * 100
  // a clock gone back would date the paper before earlier ones
  const approved = (pin: string): Approved => (requireClock(db), { ...session.stamp(), approvedBy: approvingManager(db, pin).id })

  handle(IPC.approveMoney, (_e, request: MoneyRequest, pin: string) => approveMoney(db, request, counterCode(), new Date(), approved(pin)))
  handle(IPC.confirmMoney, () => {
    session.requireStaff()
    return confirmMoney(db, counterCode())
  })
  handle(IPC.dropMoney, () => {
    session.requireStaff()
    dropMoney(db)
  })
  handle(IPC.pendingMoney, () => pendingMoney(db))
  handle(IPC.refund, (_e, input: RefundInput, pin: string) => {
    const by = approved(pin)
    const now = new Date()
    return saveRefund(db, input, counterCode(), now, now, by)
  })
  handle(IPC.noteDrawerOpened, (_e, place: DrawerPlace) => noteDrawerOpened(db, session.requireStaff().id, place))
  handle(IPC.startShift, (_e, openingPaise: number) => {
    requireClock(db)
    return startShift(db, session.requireStaff().id, openingPaise)
  })
  handle(IPC.moveCash, (_e, input: MovementInput, pin: string) => {
    requireClock(db)
    const by = session.stamp()
    // once the shortage is known, an invented "taken out" could hide it
    const approvedBy = openShift(db)?.isCounted ? approvingManager(db, pin).id : null
    return moveCash(db, input, by, approvedBy)
  })
  handle(IPC.countShift, (_e, count: CashCount) => {
    session.requireStaff()
    return countShift(db, count, limitPaise())
  })
  handle(IPC.closeShift, (_e, pin: string) => {
    const closedBy = session.requireStaff().id
    if (pendingMoney(db)) throw new ShiftError("A refund is waiting for an answer: finish it first")
    requireClock(db)
    const report = closeShift(db, closedBy, limitPaise(), () => approvingManager(db, pin).id)
    onShiftClosed()
    // their work is done; someone who closed it for another goes on to start their own
    if (report.staffId === closedBy) session.logOut()
    return report
  })
  handle(IPC.cashMovements, () => cashMovements(db, session.stamp().shiftId))
  handle(IPC.cashMovement, (_e, id: string) => cashMovement(db, id))
}

/** Figures to read and print: closed shifts for everyone, sales for managers. */
export function registerReportIpc(db: Db, session: CounterSession): void {
  handle(IPC.shiftReport, (_e, id: string) => {
    const report = shiftReport(db, id)
    // it says what should be in the drawer, which isn't told before the count
    if (!report?.closedAt) throw new ShiftError("This shift isn't closed yet")
    return report
  })
  handle(IPC.slipsToPrint, () => slipsToPrint(db))
  handle(IPC.shiftsToPrint, () => shiftsToPrint(db))
  handle(IPC.salesReport, (_e, days: Days) => {
    // a cashier could work out what should be in the drawer from it, before counting
    session.requireManager()
    return salesReport(db, days)
  })
}

/** Items billed at a typed price, as the list doesn't have them. */
export function registerUnlistedIpc(db: Db, session: CounterSession): void {
  handle(IPC.addUnlisted, (_e, input: UnlistedInput, pin: string) => {
    const { staffId } = session.stamp()
    const approvedBy = needsApproval(input.pricePaise) ? approvingManager(db, pin).id : null
    return addUnlisted(db, input, staffId, approvedBy)
  })
  handle(IPC.listUnlisted, () => {
    session.requireManager()
    return listUnlisted(db)
  })
}
