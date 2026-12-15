// getServerSideProps του καταλόγου (κοινό για /katalogos και /menu).
import { getMenu, getSiteContent } from "./store";
import { mergeSite } from "./site";
import { resolveLang } from "./i18n";
import { getOrderSettings } from "./orders";

export async function catalogueProps({ req, query }, fallback = "el", path = "/katalogos") {
  const lang = resolveLang(req, query, fallback);
  const menu = await getMenu();
  // ο κατάλογος τραπεζιού δεν δείχνει όσα είναι «μόνο για πακέτο»
  const data = { ...menu, products: (menu.products || []).filter((p) => p.only !== "pack" && !p.posOnly) };
  let saved = null;
  try { saved = await getSiteContent(); } catch (e) { console.error(e); }
  const site = mergeSite(saved);
  try { site.ordersOn = !!(await getOrderSettings()).enabled; } catch (e) { site.ordersOn = false; }
  return { props: { data, lang, site, path } };
}

