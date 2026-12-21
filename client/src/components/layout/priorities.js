export function priorities(rows, day) {
  const rank = (r) =>
    r.important && !r.read
      ? 0
      : r.kind !== "Notice" && r.date <= day
        ? 1
        : r.kind !== "Notice"
          ? 2
          : 3;
  return rows
    .filter((r) => !r.read || r.kind !== "Notice")
    .sort((a, b) => rank(a) - rank(b) || (rank(a) === 3 ? -1 : 1) * a.date.localeCompare(b.date))
    .slice(0, 3);
}
