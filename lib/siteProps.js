import { getSiteContent } from "./store";
import { mergeSite } from "./site";
import { resolveLang } from "./i18n";

export async function siteProps({ req, query }) {
  const lang = resolveLang(req, query);
  let saved = null;
  try { saved = await getSiteContent(); } catch (e) { console.error(e); }
  return { props: { site: mergeSite(saved), lang } };
}
