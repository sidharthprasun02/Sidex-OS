import { useState } from "react";
import { createPortal } from "react-dom";
import { Button, Modal } from "../../components/ui";
import { api, message } from "../../api/http";
export default function Paper({ course }) {
  const [draft, set] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function generate(e) {
    e.preventDefault();
    wait(true);
    fail("");
    const data = Object.fromEntries(new FormData(e.currentTarget));
    if (!data.difficulty) delete data.difficulty;
    try {
      set(
        (await api.post("/questions/paper", { ...data, course, marks: Number(data.marks) })).data
          .data,
      );
    } catch (err) {
      fail(message(err));
    } finally {
      wait(false);
    }
  }
  const content = draft && (
    <article style={{ lineHeight: 1.6, overflowWrap: "anywhere" }}>
      <h2>
        {draft.code} · {draft.name}
      </h2>
      <p>
        {draft.kind} draft · {draft.regulation} · {draft.marks} marks
      </p>
      {draft.items.map((q, i) => (
        <section key={q._id} style={{ breakInside: "avoid", marginTop: "1em" }}>
          <strong>
            {i + 1}. {q.type} · {q.marks} marks
          </strong>
          <p style={{ whiteSpace: "pre-wrap" }}>{q.prompt}</p>
          {q.diagram && <p>Diagram · {q.diagram}</p>}
        </section>
      ))}
    </article>
  );
  return (
    <details>
      <summary>Build a question paper</summary>
      <form className="campus-form" onSubmit={generate}>
        <label>
          Bank
          <select name="kind">
            <option>Practice</option>
            <option>Restricted</option>
          </select>
        </label>
        <label>
          Regulation
          <input name="regulation" required maxLength={50} />
        </label>
        <label>
          Difficulty
          <select name="difficulty">
            <option value="">Any</option>
            <option>Easy</option>
            <option>Medium</option>
            <option>Hard</option>
          </select>
        </label>
        <label>
          Total marks
          <input name="marks" required type="number" min={1} max={500} />
        </label>
        <Button busy={busy}>Generate draft</Button>
        {error && <p role="alert">{error}</p>}
      </form>
      {draft && (
        <>
          <Modal title="Review before printing" onClose={() => set(null)}>
            {content}
            <Button onClick={() => window.print()}>Print or save PDF</Button>
          </Modal>
          {createPortal(
            <div id="sidex-paper">
              <style>{`#sidex-paper{display:none}@media print{body > :not(#sidex-paper){display:none!important}body > #sidex-paper{display:block!important;color:black;background:white}body{overflow:visible!important}}`}</style>
              {content}
            </div>,
            document.body,
          )}
        </>
      )}
    </details>
  );
}
