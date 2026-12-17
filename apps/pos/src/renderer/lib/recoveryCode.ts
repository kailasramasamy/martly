import { buildRecoverySlip } from "../../shared/recoverySlip"
import { pos } from "./api"
import { rasterizeText } from "./raster"

/** Printed once, as only its hash is kept; the screen shows it too, for when the printer is off */
export async function printRecoveryCode(code: string): Promise<void> {
  const { store, printer } = await pos.getSettings()
  await pos.print(buildRecoverySlip(code, store, printer, rasterizeText))
}
