function minutes(value) {
  const [h, m] = value.split(":").map(Number);
  return h * 60 + m;
}
function clock(value) {
  return [Math.floor(value / 60), value % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}

export function shiftHours(hours, parts = [], lunch = true) {
  const off = Array(4).fill(false);
  for (const { slot, units } of parts) off.fill(true, slot, slot + units);
  if (off.every(Boolean)) return [];
  if (!hours) return ["미설정"];
  const [start, baseline] = hours.split("–").map(minutes);
  // Split work into quarters, allowing up to one hour between the two halves.
  const duration = baseline - start;
  const end = !lunch && duration > 240 ? baseline - 60 : baseline;
  const work = lunch
    ? duration - Math.min(60, Math.max(0, duration - 480))
    : end - start;
  const quarter = (n) => Math.round((work * n) / 4);
  const ranges = [];
  for (let i = 0; i < 4;) {
    if (off[i]) {
      i++;
      continue;
    }
    const first = i;
    while (i < 4 && !off[i]) i++;
    const from =
      first < 2 ? start + quarter(first) : end - (work - quarter(first));
    const to = i <= 2 ? start + quarter(i) : end - (work - quarter(i));
    if (from < to) ranges.push(clock(from) + "–" + clock(to));
  }
  return ranges.length ? ranges : ["시간 확인 필요"];
}
