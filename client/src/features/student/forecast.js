export function forecast({ present, held }, minimum, attend = 0, miss = 0) {
  const count = held + attend + miss;
  const balance = 100 * (present + attend) - minimum * count;
  return {
    percent: count ? Number(((100 * (present + attend)) / count).toFixed(2)) : null,
    needed: balance < 0 ? Math.ceil(-balance / (100 - minimum)) : 0,
    allowance: balance >= 0 ? Math.floor(balance / minimum) : 0,
  };
}
