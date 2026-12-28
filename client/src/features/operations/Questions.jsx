import Paper from "./Paper";
import { useState } from "react";
import { Button, Modal } from "../../components/ui";
import { Records, Tools } from "../teaching/Controls";
import { useList } from "../teaching/data";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
const choices = {
  kind: ["Practice", "Restricted"],
  type: ["MCQ", "Short", "Long", "Numerical", "Practical"],
  difficulty: ["Easy", "Medium", "Hard"],
};
const names = [
  "unit",
  "topic",
  "outcome",
  "regulation",
  "year",
  "marks",
  "prompt",
  "solution",
  "diagram",
];
const header = [...Object.keys(choices), ...names];
function item(obj) {
  return {
    ...obj,
    marks: Number(obj.marks),
    year: Number(obj.year),
    diagram: obj.diagram || undefined,
  };
}
function parse(value) {
  const [line, ...rows] = value.trim().split(/\r?\n/);
  if (line !== header.join(",") || !rows.length || rows.length > 30)
    throw Error("Use the exact header and 1–30 rows.");
  return rows.map((row, i) => {
    const fields = [];
    let cell = "",
      quoted = false;
    for (let j = 0; j < row.length; j++) {
      const c = row[j];
      if (c === '"') {
        if (quoted && row[j + 1] === '"') {
          cell += '"';
          j++;
        } else quoted = !quoted;
      } else if (!quoted && c === ",") {
        fields.push(cell);
        cell = "";
      } else cell += c;
    }
    fields.push(cell);
    if (quoted || fields.length !== header.length) throw Error("Check CSV line " + (i + 2));
    return item(Object.fromEntries(header.map((h, n) => [h, fields[n]])));
  });
}
export default function Questions({ course }) {
  const { user, can, announce } = useAuth();
  const create = can("create", "questions"),
    review = can("review", "questions");
  const student = user.role === "student";
  const list = useList("/questions", { course, size: 10, sort: "createdAt", order: "desc" });
  const [edit, set] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState("");
  async function save(e, row) {
    e.preventDefault();
    const fields = Object.fromEntries(new FormData(e.currentTarget));
    fail("");
    wait(true);
    try {
      if (row)
        await api.post("/questions/" + row._id + "/review", {
          version: row.__v,
          note: fields.note,
          approve: e.nativeEvent.submitter.value === "approve",
        });
      else if (edit._id)
        await api.post("/questions/" + edit._id + "/revise", {
          version: edit.__v,
          item: item(fields),
        });
      else
        await api.post("/questions", {
          course,
          items: edit.csv ? parse(fields.csv) : [item(fields)],
        });
      list.reload();
      set(null);
      announce(row ? "Review saved" : "Draft saved");
    } catch (err) {
      fail(err.response ? message(err) : err.message);
    } finally {
      wait(false);
    }
  }
  if (!can("read", "questions")) return null;
  return (
    <details className="my-4">
      <summary>Question bank</summary>
      <p>
        {student
          ? "Approved practice questions for this course."
          : "Restricted items and solutions stay with the author and reviewers. Changes require fresh approval."}
      </p>
      {review && <Paper course={course} />}
      {create && (
        <div className="flex gap-3 my-3">
          <Button onClick={() => set({})}>New question</Button>
          <button onClick={() => set({ csv: true })}>Import CSV</button>
        </div>
      )}
      <Tools
        list={list}
        placeholder="Unit, topic, outcome or regulation"
        sorts={{ createdAt: "Created", topic: "Topic", year: "Year", marks: "Marks" }}
        filters={[
          ...choices.type,
          ...choices.difficulty,
          ...(student ? [] : ["Approved", "Returned", "Draft", ...choices.kind]),
        ]}
      />
      {error && !edit && <p role="alert">{error}</p>}
      <Records
        list={list}
        caption="Course question bank"
        disabled={busy}
        columns={{
          Question: (r) => (
            <div className="whitespace-pre-wrap max-w-md">
              {r.prompt}
              {r.diagram && (
                <p>
                  <a href={r.diagram} target="_blank" rel="noreferrer">
                    Diagram
                  </a>
                </p>
              )}
              <p>
                {r.type} · {r.difficulty} · {r.marks} marks
              </p>
            </div>
          ),
          Topic: (r) => (
            <>
              {r.unit} · {r.topic}
              <p>
                {r.outcome} · {r.regulation} · {r.year}
              </p>
            </>
          ),
          ...(!student
            ? {
                Review: (r) => (
                  <>
                    {r.kind} · {r.stage}
                    <p>{r.note}</p>
                    <details>
                      <summary>Solution and revisions</summary>
                      <p>{r.solution}</p>
                      {r.history?.map((v) => (
                        <p key={v.__v}>
                          {v.stage} · {v.prompt} · {v.solution}
                        </p>
                      ))}
                    </details>
                    {create && (
                      <button className="student-link" onClick={() => set(r)}>
                        Revise
                      </button>
                    )}
                    {review && r.stage === "Draft" && (
                      <form className="grid gap-2" onSubmit={(e) => save(e, r)}>
                        <input name="note" aria-label="Review note" required maxLength={300} />
                        <button disabled={busy} value="return">
                          Return for changes
                        </button>
                        <button disabled={busy} value="approve">
                          Approve question
                        </button>
                      </form>
                    )}
                  </>
                ),
              }
            : {}),
        }}
      />
      {edit && (
        <Modal title="Question bank" onClose={() => !busy && set(null)}>
          <form className="grid gap-3" onSubmit={(e) => save(e)}>
            {edit.csv ? (
              <>
                <p>
                  One question per line. Include this header. Leave the final diagram field empty if
                  unused.
                </p>
                <code className="break-all">{header.join(",")}</code>
                <textarea name="csv" required rows={8} />
              </>
            ) : (
              <>
                {Object.entries(choices).map(([k, options]) => (
                  <label key={k}>
                    {k}
                    <select name={k} defaultValue={edit[k]}>
                      {(k === "kind" && edit._id ? [edit.kind] : options).map((v) => (
                        <option key={v}>{v}</option>
                      ))}
                    </select>
                  </label>
                ))}
                {names.map((k) => (
                  <label key={k}>
                    {k}
                    {["prompt", "solution"].includes(k) ? (
                      <textarea name={k} required defaultValue={edit[k]} maxLength={2000} />
                    ) : (
                      <input
                        name={k}
                        type={
                          k === "diagram"
                            ? "url"
                            : ["year", "marks"].includes(k)
                              ? "number"
                              : "text"
                        }
                        required={k !== "diagram"}
                        defaultValue={edit[k]}
                      />
                    )}
                  </label>
                ))}
              </>
            )}
            {error && <p role="alert">{error}</p>}
            <Button busy={busy}>Save for review</Button>
          </form>
        </Modal>
      )}
    </details>
  );
}
