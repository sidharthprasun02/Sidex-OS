export function monthsFor(days) {
  if (!days.length) return [];
  const end = new Date(days.at(-1).date.slice(0, 7) + "-01T00:00:00Z");
  const months = [];
  for (let i = 11; i >= 0; i--) {
    const first = new Date(end);
    first.setUTCMonth(first.getUTCMonth() - i);
    const key = first.toISOString().slice(0, 7);
    if (key < days[0].date.slice(0, 7)) continue;
    const records = days.filter((d) => d.date.startsWith(key));
    let present = 0,
      held = 0;
    for (const d of records) {
      present += d.present;
      held += d.present + d.absent;
    }
    const last = new Date(first);
    last.setUTCMonth(last.getUTCMonth() + 1, 0);
    months.push({
      key,
      label: first.toLocaleDateString("en-IN", {
        month: "short",
        year: "numeric",
        timeZone: "UTC",
      }),
      offset: (first.getUTCDay() + 6) % 7,
      length: last.getUTCDate(),
      records,
      rate: held ? (100 * present) / held : null,
      present,
      held,
    });
  }
  return months;
}
