/** A business buyer on a tax invoice; their state comes from the GSTIN */
export interface Buyer {
  gstin: string
  name: string
  address: string
}

/** GST state codes, the first two digits of a GSTIN */
const STATES: Record<string, string> = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana",
  "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland",
  "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand",
  "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
  "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh", "97": "Other Territory",
}

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"
const SHAPE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/

/** The 15th character: a weighted sum of the first 14 in base 36 */
function checkChar(first14: string): string {
  let sum = 0
  for (let i = 0; i < 14; i++) {
    const product = CHARS.indexOf(first14[i]) * (i % 2 === 0 ? 1 : 2)
    sum += Math.floor(product / 36) + (product % 36)
  }
  return CHARS[(36 - (sum % 36)) % 36]
}

export const cleanGstin = (text: string): string => text.replace(/\s+/g, "").toUpperCase()

/** Why this can't be a GSTIN, or null when it can */
export function gstinProblem(text: string): string | null {
  const gstin = cleanGstin(text)
  if (gstin.length !== 15) return "A GSTIN has 15 letters and digits"
  if (!SHAPE.test(gstin) || !(gstin.slice(0, 2) in STATES)) return "That isn't a GSTIN: check it"
  if (checkChar(gstin.slice(0, 14)) !== gstin[14]) return "A letter or digit is wrong in this GSTIN: check it"
  return null
}

/** "Tamil Nadu (33)" */
export const stateText = (gstin: string): string => `${STATES[gstin.slice(0, 2)] ?? "Unknown state"} (${gstin.slice(0, 2)})`

/** Why the buyer can't go on a bill, or null */
export function buyerProblem(buyer: Buyer): string | null {
  if (typeof buyer.gstin !== "string" || typeof buyer.name !== "string" || typeof buyer.address !== "string") return "Bad buyer"
  const problem = gstinProblem(buyer.gstin)
  if (problem) return problem
  if (buyer.name.trim() === "") return "Type the buyer's name"
  if (buyer.name.trim().length > 80 || buyer.address.trim().length > 120) return "The name or address is too long"
  return null
}
