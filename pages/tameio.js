import { PosApp } from "./pos";

// Ταμείο / back office του POS: χάρτης τραπεζιών, πακέτο, τηλεφωνικές, αναγνώριση κλήσεων — για υπολογιστή ή tablet.
export default function Tameio() {
  return <PosApp mode="counter" />;
}
