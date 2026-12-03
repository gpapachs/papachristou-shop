// psitopoleiopapachristou.gr/menu — ο κατάλογος με προεπιλογή τα αγγλικά
// (εδώ δείχνει το QR στα σουπλά). Ο επισκέπτης αλλάζει γλώσσα από το κουμπί στην κορυφή.
import Katalogos from "./katalogos";
import { catalogueProps } from "../lib/catalogueProps";

export const getServerSideProps = (ctx) => catalogueProps(ctx, "en", "/menu");
export default Katalogos;
