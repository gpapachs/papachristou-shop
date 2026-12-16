// Μόνο server: φόρτωση των παραμετρικών λειτουργιών από τις ρυθμίσεις.
import { features } from "./posFeatures";
export async function loadFeatures() {
  const { getOrderSettings } = await import("./orders");
  const cfg = await getOrderSettings();
  return features((cfg && cfg.pos) || {});
}
