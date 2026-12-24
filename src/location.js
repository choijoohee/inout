// A single foreground attempt, with a bounded retry window for transient fixes.
// No persistent watches, coordinate storage or permission state caching.
export async function locate(report = () => {}) {
  if (!window.isSecureContext || !navigator.geolocation)
    throw { code: "unsupported" };
  const end = Date.now() + 20000;
  let best = Infinity,
    last = 3;
  for (let n = 0; n < 4; n++) {
    if (document.hidden) throw { code: "hidden" };
    const remaining = end - Date.now();
    if (remaining < 500) break;
    report(
      n === 0
        ? "현재 위치를 확인하고 있습니다…"
        : "더 정확한 위치를 확인하고 있습니다…",
    );
    try {
      const coords = await new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => resolve(coords),
          reject,
          {
            timeout: Math.min(12000, remaining),
            maximumAge: 0,
            enableHighAccuracy: true,
          },
        );
      });
      if (document.hidden) throw { code: "hidden" };
      if (
        !Number.isFinite(coords.latitude) ||
        !Number.isFinite(coords.longitude) ||
        !Number.isFinite(coords.accuracy) ||
        coords.accuracy < 0 ||
        Math.abs(coords.latitude) > 90 ||
        Math.abs(coords.longitude) > 180
      ) {
        last = 2;
      } else {
        if (coords.accuracy <= 200) return coords;
        best = Math.min(best, coords.accuracy);
      }
    } catch (error) {
      if (error.code === "hidden") throw error;
      if (
        error.code === 1 ||
        error.name === "SecurityError" ||
        error.name === "NotAllowedError"
      )
        throw { code: 1 };
      last = error.code === 3 ? 3 : 2;
    }
    if (n < 3 && end - Date.now() > 2000)
      await new Promise((done) => setTimeout(done, 1500));
  }
  if (Number.isFinite(best))
    throw { code: "accuracy", meters: Math.ceil(best) };
  throw { code: last };
}
