import type { Session } from "../shared/cash"
import type { Stamp, Staff } from "../shared/staff"
import type { Db } from "./db"
import { openShift } from "./shifts"
import { hasOldPin, listStaff, logIn, StaffError } from "./staff"

/**
 * Who is logged in at this counter. Kept in memory only, so starting the POS always asks. What each person may do
 * is checked here in the main process, not just hidden on screen.
 */
export function counterSession(db: Db) {
  let staff: Staff | null = null
  /** The shift that has to be closed before this person can bill; not one they start afterwards */
  let toClose: string | null = null

  const requireStaff = (): Staff => {
    if (!staff) throw new StaffError("Log in first")
    return staff
  }
  const logInAs = (person: Staff, now = new Date()): void => {
    staff = person
    const shift = openShift(db)
    const someoneElses = shift !== null && shift.staffId !== person.id
    const earlierDay = shift !== null && new Date(shift.openedAt).toDateString() !== now.toDateString()
    // decided at login, so a shop open past midnight isn't stopped in the middle of a queue
    toClose = shift && (earlierDay || (someoneElses && person.role !== "manager")) ? shift.id : null
  }
  return {
    read: (): Session => {
      const people = listStaff(db)
      const shift = openShift(db)
      return { isNew: people.length === 0, people: people.filter((p) => p.active), staff, shift, mustClose: shift !== null && shift.id === toClose, hadPin: hasOldPin(db) }
    },
    logIn: (id: string, pin: string) => logInAs(logIn(db, id, pin)),
    logInAs,
    logOut: () => {
      staff = null
    },
    requireStaff,
    requireManager: (): Staff => {
      const person = requireStaff()
      if (person.role !== "manager") throw new StaffError("Only a manager can do this: switch with F7")
      return person
    },
    /** For anything that moves money: someone is logged in and may use the open shift. */
    stamp: (): Stamp => {
      const person = requireStaff()
      const shift = openShift(db)
      if (!shift) throw new StaffError("Start a shift first: enter the opening cash")
      if (shift.id === toClose) throw new StaffError(`${shift.staffName}'s shift has to be counted and closed first`)
      return { staffId: person.id, shiftId: shift.id }
    },
  }
}

export type CounterSession = ReturnType<typeof counterSession>
