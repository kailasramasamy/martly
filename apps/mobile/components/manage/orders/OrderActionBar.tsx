import { StyleSheet } from "react-native";
import { awaitingPayment } from "@martly/shared/order-flow";
import { Button } from "../ui/Button";
import { useAuth } from "../../../lib/auth-context";
import { actionColor, actionLabel, canCancel, forwardStatus } from "./order-flow";
import type { OrderDetail } from "./types";

interface OrderActionBarProps {
  order: OrderDetail;
  running: boolean;
  onAdvance: (status: string) => void;
  onCancel: () => void;
}

export function OrderActionBar({ order, running, onAdvance, onCancel }: OrderActionBarProps) {
  const { user } = useAuth();
  const next = forwardStatus(order, user);
  return (
    <>
      {canCancel(order, user) && <Button label="Cancel" variant="danger" icon="close-circle-outline" onPress={onCancel} disabled={running} style={styles.cancel} />}
      {next && (
        <Button
          // Confirming an unpaid online order asks Razorpay whether the payment came in, and confirms it only if it did
          label={next === "CONFIRMED" && awaitingPayment(order) ? "Check payment" : actionLabel(next, order.fulfillmentType)}
          onPress={() => onAdvance(next)}
          loading={running}
          style={{ ...styles.primary, backgroundColor: actionColor(next), borderColor: actionColor(next) }}
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  cancel: { flex: 1 },
  primary: { flex: 2 },
});
