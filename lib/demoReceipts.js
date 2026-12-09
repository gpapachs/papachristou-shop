// Δοκιμαστικές αποδείξεις του demo (staging) της Wrapp — για έλεγχο από τον λογιστή.
// Δεν είναι παραγγελίες: φυλάσσονται χωριστά (menu.id = "wrapp_demo") και δεν μετρούν πουθενά.
import { db } from "./orders";

const KEY = "wrapp_demo";

export async function listDemo() {
  const s = await db();
  const { data } = await s.from("menu").select("data").eq("id", KEY).maybeSingle();
  return (data && data.data && Array.isArray(data.data.list) && data.data.list) || [];
}

export async function addDemo(rec) {
  const list = (await listDemo()).filter((x) => x.id !== rec.id);
  list.unshift(rec);
  list.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const s = await db();
  const { error } = await s.from("menu").upsert({ id: KEY, data: { list: list.slice(0, 50) }, updated_at: new Date().toISOString() });
  if (error) throw new Error(error.message);
}

export async function getDemo(id) {
  return (await listDemo()).find((x) => x.id === id) || null;
}
