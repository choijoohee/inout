export const MIN_RADIUS = 10;
export const MAX_RADIUS = 5000;
export const DEFAULT_RADIUS = 200;
export function workRadius(cfg) {
  const r = cfg?.radius;
  return Number.isInteger(r) && r >= MIN_RADIUS && r <= MAX_RADIUS
    ? r
    : DEFAULT_RADIUS;
}
export function validPoint(p) {
  return (
    p?.lat != null &&
    p?.lng != null &&
    String(p.lat).trim() !== "" &&
    String(p.lng).trim() !== "" &&
    Number.isFinite(Number(p.lat)) &&
    Number.isFinite(Number(p.lng)) &&
    Math.abs(Number(p.lat)) <= 90 &&
    Math.abs(Number(p.lng)) <= 180
  );
}

export function withinWorkRadius(meters, cfg) {
  return Number.isFinite(meters) && meters >= 0 && meters <= workRadius(cfg);
}
