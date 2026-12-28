import Registration from "./Registration";
import { useEffect, useState } from "react";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { Button, Card } from "../../components/ui";
export default function Requests() {
  const { user, announce } = useAuth();
  const [data, set] = useState(),
    [error, fail] = useState(""),
    [busy, wait] = useState(false);
  async function load() {
    try {
      set((await api.get("/registry/requests")).data.data);
      fail("");
    } catch (e) {
      fail(message(e));
    }
  }
  useEffect(() => {
    load();
  }, []);
  function form(row) {
    const choices = row ? row.actions : data.subjects;
    if (!choices.length) return null;
    return (
      <form
        className="record-form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy) return;
          const target = e.currentTarget,
            fields = Object.fromEntries(new FormData(target));
          wait(true);
          fail("");
          try {
            if (row)
              await api.patch("/registry/requests/" + row.id, { ...fields, version: row.version });
            else await api.post("/registry/requests", fields);
            target.reset();
            announce("Request saved.");
            await load();
          } catch (e) {
            fail(message(e));
          } finally {
            wait(false);
          }
        }}
      >
        <label>
          {row ? "Next status" : "Document type"}
          <select name={row ? "status" : "subject"}>
            {choices.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
        <label>
          Purpose or decision visible to student
          <input name="note" required minLength={5} maxLength={300} />
        </label>
        <Button busy={busy}>{row ? "Update request" : "Request document"}</Button>
      </form>
    );
  }
  return (
    <Card>
      <Registration />
      <h2>Document requests</h2>
      <button onClick={load} disabled={busy}>
        Refresh requests
      </button>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Loading requests…</p>}
      {data && user.role === "student" && form()}
      {data?.items.length === 0 && <p>No requests yet.</p>}
      {data?.items.map((r) => (
        <details key={r.id + "-" + r.version} className="my-4">
          <summary>
            {r.name} {r.subject} · {r.status}
          </summary>
          {r.history.map((h, i) => (
            <p key={i}>
              {new Date(h.at).toLocaleString()} · {h.status} · {h.note}
            </p>
          ))}
          {form(r)}
        </details>
      ))}
    </Card>
  );
}
