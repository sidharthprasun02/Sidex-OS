import { useState } from "react";
import { useList } from "../teaching/data";
import { money } from "../operations/menu";
export default function ScholarshipPicker() {
  const list = useList("/registry", {
    view: "schemes",
    filter: "Open",
    sort: "deadline",
    size: 10,
  });
  const [choice, set] = useState("");
  const row = list.data?.items.find((r) => r._id === choice);
  function change(p) {
    set("");
    list.change(p);
  }
  return (
    <>
      <label>
        Find a published scheme
        <input
          type="search"
          value={list.params.q}
          maxLength={80}
          onChange={(e) => change({ q: e.target.value })}
        />
      </label>
      {list.error && (
        <p role="alert">
          {list.error}{" "}
          <button type="button" onClick={list.reload}>
            Retry
          </button>
        </p>
      )}
      {!list.data && !list.error && <p role="status">Loading schemes…</p>}
      <label>
        Scholarship
        <select required value={choice} onChange={(e) => set(e.target.value)}>
          <option value="">Choose a scheme</option>
          {list.data?.items.map((r) => (
            <option key={r._id} value={r._id}>
              {r.subject}
            </option>
          ))}
          <option value="external">Other or external scheme</option>
        </select>
      </label>
      {list.data?.total > 10 && (
        <div>
          <button
            type="button"
            disabled={list.params.page <= 1}
            onClick={() => change({ page: list.params.page - 1 })}
          >
            Previous
          </button>{" "}
          {list.params.page}{" "}
          <button
            type="button"
            disabled={list.params.page * 10 >= list.data.total}
            onClick={() => change({ page: list.params.page + 1 })}
          >
            Next
          </button>
        </div>
      )}
      {row && (
        <>
          <p>
            {row.description} · Up to {money(row.amount)} per invoice · Apply by {row.deadline}
          </p>
          <input type="hidden" name="scheme" value={row._id} />
          <input type="hidden" name="detail" value={row.subject} />
        </>
      )}
      {choice === "external" && (
        <label>
          Scheme name
          <input name="detail" required minLength={3} maxLength={120} />
        </label>
      )}
    </>
  );
}
