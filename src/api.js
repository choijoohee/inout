import { createClient } from "@supabase/supabase-js";
export const client = createClient(
  import.meta.env.VITE_URL,
  import.meta.env.VITE_KEY,
);
export const demo =
  import.meta.env.DEV &&
  new URLSearchParams(location.search).has("local-demo") &&
  !location.hash.includes("access_token");
export async function api(action = "read", p = {}) {
  if (demo) {
    const d = await (
      await fetch("/demo-api", {
        method: "POST",
        headers: { "x-demo": "1" },
        body: JSON.stringify({
          action,
          p,
          boss: sessionStorage.boss === "yes",
        }),
      })
    ).json();
    if (d.error) throw Error(d.error);
    return d;
  }
  const { data, error } = await client.rpc("inout", { action, p });
  if (error) throw error;
  return data;
}
export const day = (date = new Date()) =>
  new Date(+date + 32400000).toISOString().slice(0, 10);
export const time = (value, sec = false) =>
  value
    ? new Date(+new Date(value) + 32400000)
        .toISOString()
        .slice(11, sec ? 19 : 16)
    : "--:--";
export function distance(a, b) {
  const rad = Math.PI / 180;
  const h =
    Math.sin(((b.lat - a.latitude) * rad) / 2) ** 2 +
    Math.cos(a.latitude * rad) *
      Math.cos(b.lat * rad) *
      Math.sin(((b.lng - a.longitude) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(h));
}
export function locate() {
  return new Promise((resolve, reject) =>
    navigator.geolocation
      ? navigator.geolocation.getCurrentPosition(
          ({ coords }) => resolve(coords),
          reject,
          { timeout: 10000, maximumAge: 0, enableHighAccuracy: true },
        )
      : reject({ code: "unsupported" }),
  );
}
