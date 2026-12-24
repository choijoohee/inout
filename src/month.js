// Months are stored as YYYY-MM. Arithmetic is independent of the local timezone.
export function shiftMonth(month, delta) {
  const [year, value] = month.split("-").map(Number);
  const index = year * 12 + value - 1 + delta;
  return `${Math.floor(index / 12)}-${String((((index % 12) + 12) % 12) + 1).padStart(2, "0")}`;
}

export function recordDates(logs, requests, month) {
  return [...new Set([...logs, ...requests].map((x) => x.day))]
    .sort()
    .reverse()
    .filter((d) => !month || d.startsWith(month + "-"));
}
