import { Tag } from "antd";
import { inr } from "../offers/describe";

/** Whether a listing follows Martly's master price or the store set its own */
export const MasterPriceTag = ({ ownPrice, masterPrice }: { ownPrice?: boolean; masterPrice?: string | number | null }) => {
  if (ownPrice === undefined) return null;
  if (!ownPrice) return <Tag color="teal" style={{ marginInlineEnd: 0 }}>Master price</Tag>;
  const master = masterPrice == null ? null : Number(masterPrice);
  return <Tag style={{ marginInlineEnd: 0 }}>{master === null ? "Own price" : `Own price · master ${inr(master)}`}</Tag>;
};
