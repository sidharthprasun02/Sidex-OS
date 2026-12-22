export function forecast({ present, held }, minimum, attend = 0, miss = 0) {
  const count = held + attend + miss;
  const balance = 100 * (present + attend) - minimum * count;
  const valid = Number.isInteger(minimum) && minimum >= 1 && minimum <= 100;
  return {
    percent: count ? Number(((100 * (present + attend)) / count).toFixed(2)) : null,
    needed:
      !valid || (minimum === 100 && balance < 0)
        ? null
        : balance < 0
          ? Math.ceil(-balance / (100 - minimum))
          : 0,
    allowance: !valid ? null : balance >= 0 ? Math.floor(balance / minimum) : 0,
  };
}

// held excludes excused sessions. The remaining count is a student estimate.
export function semesterPlan(row, minimum, remaining) {
  if (!Number.isInteger(remaining) || remaining < 0 || forecast(row, minimum).allowance === null)
    return null;
  const total = row.held + remaining;
  if (!total) return null;
  const required = Math.max(0, Math.ceil((minimum * total) / 100) - row.present);
  return {
    required: required > remaining ? null : required,
    best: forecast(row, minimum, remaining).percent,
  };
}
