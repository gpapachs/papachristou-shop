// psitopoleiopapachristou.gr/menu — ο κατάλογος με προεπιλογή τα αγγλικά
// (εδώ δείχνει το QR στα σουπλά). Ο επισκέπτης αλλάζει γλώσσα από το κουμπί στην κορυφή.
import Katalogos, { catalogueProps } from "./katalogos";

export const getServerSideProps = (ctx) => catalogueProps(ctx, "en", "/menu");
export default Katalogos;
