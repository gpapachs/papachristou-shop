// getServerSideProps του καταλόγου (κοινό για /katalogos και /menu).
import { getMenu, getSiteContent } from "./store";
import { mergeSite } from "./site";
import { resolveLang } from "./i18n";
import { getOrderSettings } from "./orders";

export async function catalogueProps({ req, query }, fallback = "el", path = "/katalogos") {
  const lang = resolveLang(req, query, fallback);
  const data = await getMenu();
  let saved = null;
  try { saved = await getSiteContent(); } catch (e) { console.error(e); }
  const site = mergeSite(saved);
  try { site.ordersOn = !!(await getOrderSettings()).enabled; } catch (e) { site.ordersOn = false; }
  return { props: { data, lang, site, path } };
}

