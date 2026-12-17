/** A counter customer, known by their mobile number; Martly matches them to the same customer online */
export interface Customer {
  /** 10 digits, without +91 */
  phone: string
  /** May be empty: the number alone is enough */
  name: string
}

/** "98765 43210", "+91 98765-43210" or "098765 43210" as 10 digits; null when it isn't an Indian mobile number */
export function mobileOf(text: string): string | null {
  const digits = text.replace(/[\s-]/g, "").replace(/^(\+91|0)/, "")
  return /^[6-9]\d{9}$/.test(digits) ? digits : null
}

/** For paper the customer takes home and others may see: only the last four digits, in plain letters the printer has */
export const maskedPhone = (phone: string): string => `XXXXXX${phone.slice(-4)}`

/** Why the customer can't go on a bill, or null */
export function customerProblem(customer: Customer): string | null {
  if (typeof customer.phone !== "string" || typeof customer.name !== "string") return "Bad customer"
  if (!mobileOf(customer.phone)) return "A mobile number has 10 digits and starts with 6, 7, 8 or 9"
  if (customer.name.trim().length > 60) return "The name is too long"
  return null
}

/** A customer in the Customers window (F2): what they have bought here and their points */
export interface CustomerSummary extends Customer {
  points: number
  /** Bills not cancelled, and what they came to */
  bills: number
  spentPaise: number
  lastAt: string
}
