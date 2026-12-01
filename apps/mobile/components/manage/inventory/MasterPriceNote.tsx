import { View, Text, StyleSheet } from "react-native";
import { colors, fonts } from "../../../constants/theme";
import { Button } from "../ui/Button";
import { formatINR } from "../ui/tokens";
import type { StoreProductItem } from "./types";

interface Props {
  item: StoreProductItem;
  running: boolean;
  onUseMaster: () => void;
}

/** Whether this listing follows Martly's master selling price, or the store's own price differs from it */
export function MasterPriceNote({ item, running, onUseMaster }: Props) {
  if (!item.ownPrice) return <Text style={styles.note}>Follows master price</Text>;
  const master = item.variant.sellingPrice;
  if (master == null) return null;
  return (
    <View style={styles.box}>
      <Text style={styles.note}>{`Store's own price · master ${formatINR(Number(master), { decimals: true })}`}</Text>
      <Button label="Use master price" variant="secondary" compact onPress={onUseMaster} loading={running} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: 8, marginBottom: 12, alignItems: "flex-start" },
  note: { fontFamily: fonts.medium, fontSize: 12.5, color: colors.textSecondary, marginBottom: 8 },
});
