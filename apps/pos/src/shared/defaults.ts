import type { PosSettings } from "./types"

/**
 * RP 3220 STAR: 72 mm print width at 180 dpi ≈ 512 dots. Characters per line depend on the
 * printer's font; 42 is a starting guess to confirm with a real test print in Phase 0.
 */
export const DEFAULT_SETTINGS: PosSettings = {
  printer: {
    transport: "preview",
    host: "192.168.1.100",
    port: 9100,
    devicePath: "/dev/usb/lp0",
    cupsQueue: "TVS_RP3220",
    paperDots: 512,
    charsPerLine: 42,
  },
  store: {
    name: "PSB Supermarket",
    nameTa: "பி.எஸ்.பி சூப்பர் மார்க்கெட்",
    address: "Dharmapuri",
    phone: "",
    email: "",
    website: "",
    gstin: "",
    fssai: "",
    footer: "Thank you! Visit again",
    footerTa: "நன்றி! மீண்டும் வருக",
    printReturnRule: false,
    // set on each counter before its first bill: two counters sharing a code would repeat bill numbers
    counterCode: "",
    upiId: "",
    returnDays: 7,
    cashLimit: 100,
    discountLimitPct: 5,
    askPhone: true,
    pointsOn: true,
    pointsPerHundred: 1,
    pointsMinSpend: 10,
    pointsMaxPct: 50,
  },
}
