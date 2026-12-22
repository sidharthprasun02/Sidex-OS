import { useEffect, useState } from "react";
import { api, message } from "../../api/http";
import { Attachment } from "./Learning";

export function WorkFile({ file }) {
  if (!file) return null;
  return (
    <button
      type="button"
      className="op-link"
      onClick={() => {
        const link = document.createElement("a");
        const url = URL.createObjectURL(
          new Blob([file.text], { type: "text/plain;charset=utf-8" }),
        );
        link.href = url;
        link.download = file.name;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      }}
    >
      Download {file.name}
    </button>
  );
}
export function Rubric({ task, row }) {
  return task.rubric?.length ? (
    <ul>
      {task.rubric.map((c, i) => (
        <li key={i}>
          {c.label} · {row?.marks ? row.marks[i] + " / " : ""}
          {c.points} points
        </li>
      ))}
    </ul>
  ) : null;
}
export function WorkHistory({ row, task }) {
  const [entries, set] = useState(null),
    [error, fail] = useState("");
  useEffect(() => {
    const c = new AbortController();
    api
      .get("/submissions/" + row._id + "/history", { signal: c.signal })
      .then((r) => set(r.data.data))
      .catch((e) => {
        if (!c.signal.aborted) fail(message(e));
      });
    return () => c.abort();
  }, [row._id]);
  if (error) return <p role="alert">{error}</p>;
  if (!entries) return <p role="status">Loading history…</p>;
  return (
    <div className="space-y-4">
      {[...entries, { ...row, event: "Current answer", at: row.updatedAt }]
        .reverse()
        .map((r, i) => (
          <section key={i} className="border-b pb-3 space-y-2 break-words">
            <strong>
              {r.event} · {new Date(r.at).toLocaleString()}
            </strong>
            <p>
              Submitted {new Date(r.submittedAt || row.createdAt).toLocaleString()}{" "}
              {r.late ? "· Late" : ""}
            </p>
            <p className="whitespace-pre-wrap">{r.body}</p>
            <WorkFile file={r.file} />
            <Attachment url={r.attachment} />
            {r.score != null && (
              <>
                <p>
                  {r.score} / {task.maximum}
                </p>
                <Rubric task={task} row={r} />
              </>
            )}
            {r.feedback && <p>Feedback · {r.feedback}</p>}
            {r.request && <p>Re-evaluation · {r.request}</p>}
          </section>
        ))}
    </div>
  );
}
