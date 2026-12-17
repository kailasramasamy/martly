import { kilosText } from "../../shared/weight"
import type { useBilling } from "../hooks/useBilling"
import { ChooseMrp } from "./mrp/ChooseMrp"
import { WeightDialog } from "./weight/WeightDialog"

/** Asks what has to be known about the item that was just picked or scanned: its weight, or which MRP is on the pack. */
export function AskItem({ billing }: { billing: ReturnType<typeof useBilling> }) {
  const { question } = billing
  if (!question) return null
  const { id, kind, product, replaces } = question
  if (kind === "mrp") return <ChooseMrp key={id} product={product} onChoose={billing.choseMrp} onClose={billing.noAnswer} />
  const onBill = billing.lines.find((l) => l.product.id === product.id)?.qty
  return (
    <WeightDialog key={id} product={product} title={replaces ? "Change the weight" : "Type the weight"} grams={replaces ? onBill : undefined}
      note={onBill && !replaces ? `${kilosText(onBill)} on the bill already, this is added to it` : undefined}
      submitLabel={replaces ? "Change" : "Add to bill"} onWeight={billing.weighed} onClose={billing.noAnswer} />
  )
}
