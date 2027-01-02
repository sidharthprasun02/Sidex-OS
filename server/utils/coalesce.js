import { connection } from "../config/tenant.js";
// Group only overlapping requests on the same connection. Never retain a completed answer.
export function together(work) {
  const pending = new WeakMap();
  return () => {
    const db = connection();
    let task = pending.get(db);
    if (!task) {
      task = Promise.resolve()
        .then(work)
        .finally(() => pending.delete(db));
      pending.set(db, task);
    }
    return task;
  };
}
// Collect a short burst of independent inputs, then route results by position.
export const batchLimit = 128;
export function batch(work) {
  const queues = new WeakMap();
  return (input) => {
    const db = connection();
    let q = queues.get(db);
    if (!q) {
      q = { inputs: [] };
      queues.set(db, q);
      q.promise = new Promise((resolve) => setTimeout(resolve, 4)).then(() => {
        if (queues.get(db) === q) queues.delete(db);
        return work(q.inputs);
      });
    }
    const index = q.inputs.push(input) - 1;
    if (q.inputs.length >= batchLimit) queues.delete(db);
    return q.promise.then((results) => results[index]);
  };
}
