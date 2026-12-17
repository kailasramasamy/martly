import { IPC } from "../shared/ipc"
import { listCustomers, renameCustomer } from "./customers"
import type { Db } from "./db"
import { handle } from "./handle"
import { balanceOf } from "./points"
import { customersEnding, findCustomer } from "./sales"
import type { CounterSession } from "./session"

/** Customers by mobile number: looked up while billing, and the Customers window (F2) */
export function registerCustomerIpc(db: Db, session: CounterSession): void {
  handle(IPC.findCustomer, (_e, phone: string) => {
    session.requireStaff()
    return findCustomer(db, phone)
  })
  handle(IPC.customerPoints, (_e, phone: string) => {
    session.requireStaff()
    return balanceOf(db, phone)
  })
  handle(IPC.customersEnding, (_e, digits: string) => {
    session.requireStaff()
    return customersEnding(db, digits)
  })
  handle(IPC.listCustomers, (_e, search: string) => {
    session.requireStaff()
    return listCustomers(db, search)
  })
  handle(IPC.renameCustomer, (_e, phone: string, name: string) => {
    session.requireManager()
    renameCustomer(db, phone, name)
  })
}
