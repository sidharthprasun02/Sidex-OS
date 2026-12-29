import Questions from "./Questions";
import { useState } from "react";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { Button, Card, Modal } from "../../components/ui";
import { CoursePicker, Tools, Records } from "../teaching/Controls";
import { useList } from "../teaching/data";

export function Attachment({ url }) {
  if (!url || !/^https:\/\//i.test(url) || !URL.canParse(url)) return null;
  return (
    <a className="underline block" href={url} target="_blank" rel="noopener noreferrer">
      Open attachment · {new URL(url).hostname} ↗
    </a>
  );
}
function Outcomes() {
  const list = useList("/lessons", { view: "outcomes", size: 10, sort: "program", order: "asc" });
  return (
    <section className="my-4">
      <p>
        Internal quiz evidence by programme, batch and session. Each submission counts once. Target
        attainment uses the goal set on each quiz. Only courses you can access are included.
      </p>
      <Tools
        list={list}
        placeholder="Programme, session, PO or PSO"
        filters={["With submissions", "No submissions"]}
        sorts={{
          program: "Programme",
          batch: "Batch",
          attempts: "Submissions",
          mean: "Mean score",
          quizzes: "Quizzes",
        }}
      />
      <Records
        list={list}
        caption="Programme outcomes"
        columns={{
          Programme: (r) => [r.program, r.batch, r.session].join(" · "),
          Outcome: (r) => [r.po, r.pso].filter(Boolean).join(" · "),
          Quizzes: (r) => r.quizzes,
          Submissions: (r) => r.attempts,
          Mean: (r) => (r.mean == null ? "—" : r.mean.toFixed(1) + "%"),
          "Met target": (r) => (r.attempts ? r.met + " of " + r.attempts : "—"),
        }}
      />
    </section>
  );
}
export default function Learning() {
  const { can } = useAuth();
  const [report, toggle] = useState(false);
  const [course, pick] = useState("");
  return (
    <Card>
      <details>
        <summary className="cursor-pointer font-semibold">
          Course library · Notes and quizzes
        </summary>
        <p className="my-3">Select a subject to open lessons and see progress.</p>
        {can("read", "performance") && (
          <details onToggle={(e) => toggle(e.currentTarget.open)}>
            <summary>Programme outcome report</summary>
            {report && <Outcomes />}
          </details>
        )}
        <CoursePicker value={course} onChange={pick} />
        {course && (
          <>
            <Questions key={"bank" + course} course={course} />
            <Library key={course} course={course} />
          </>
        )}
      </details>
    </Card>
  );
}
function Library({ course }) {
  const list = useList("/lessons", { course, size: 8, sort: "createdAt", order: "desc" });
  const { can, user, announce } = useAuth(),
    student = user.role === "student";
  const [item, open] = useState(null),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [count, setCount] = useState(0);
  function show(row) {
    fail("");
    setCount(0);
    open(row);
  }
  async function save(e) {
    e.preventDefault();
    if (busy) return;
    const fields = new FormData(e.currentTarget),
      get = (k) => fields.get(k);
    const data = item.create
      ? {
          course,
          title: get("title"),
          resource: get("resource"),
          session: get("session") || undefined,
          outcome: get("outcome") || undefined,
          programOutcome: get("programOutcome") || undefined,
          specificOutcome: get("specificOutcome") || undefined,
          goal: get("goal") ? Number(get("goal")) : undefined,
          notes: get("notes"),
          attachment: get("attachment") || undefined,
          questions: Array.from({ length: count }, (_, i) => ({
            prompt: get("prompt" + i),
            options: [0, 1, 2].map((j) => get(i + "choice" + j)),
            correct: Number(get("correct" + i)),
            feedback: get("feedback" + i),
          })),
        }
      : { lesson: item._id, answers: item.questions.map((_, i) => Number(get("answer" + i))) };
    wait(true);
    fail("");
    try {
      const {
        data: { data: result },
      } = await api.post(item.create ? "/lessons" : "/lessons/complete", data);
      if (item.create) {
        list.change({ q: "", filter: undefined, sort: "createdAt", order: "desc" });
        open(null);
        announce("Lesson published");
      } else {
        open(null);
        announce(
          item.quiz
            ? "Score " + result.score + " / " + item.questions.length + ". Reopen for feedback."
            : "Reading completed",
        );
      }
      list.reload();
    } catch (err) {
      fail(message(err));
    } finally {
      wait(false);
    }
  }
  return (
    <div className="grid gap-4 mt-4 min-w-0">
      {student && list.data && (
        <div>
          <strong>
            {list.data.done} of {list.data.lessons} lessons completed
          </strong>{" "}
          <progress
            aria-label="Course completion"
            value={list.data.done}
            max={list.data.lessons || 1}
          />
        </div>
      )}
      {can("create", "assignments") && (
        <div>
          <Button onClick={() => show({ create: true })}>New lesson</Button>
        </div>
      )}
      <Tools
        list={list}
        sorts={{ createdAt: "Publication date", title: "Title" }}
        filters={["Reading", "Quiz", "Online class", "Video", "Past paper", "Syllabus"]}
        placeholder="Title, session or outcome"
      />
      {error && !item && <p role="alert">{error}</p>}
      <Records
        list={list}
        caption="Course library"
        columns={{
          Lesson: (r) => (
            <button className="underline" onClick={() => show(r)}>
              {r.title}
            </button>
          ),
          Type: (r) =>
            [
              r.resource || "Reading",
              r.session,
              r.outcome,
              r.quiz && r.questions.length + " questions",
            ]
              .filter(Boolean)
              .join(" · "),
          ...(!student
            ? {
                Attainment: (r) =>
                  r.goal ? (
                    <details>
                      <summary>
                        {r.count
                          ? Math.round((r.mean * 100) / r.questions.length) + "% mean"
                          : "No attempts"}{" "}
                        · target {r.goal}%
                      </summary>
                      <p>
                        {r.outcome} → {r.programOutcome} {r.specificOutcome} · internal quiz
                        evidence only
                      </p>
                      {r.actions?.map((a) => (
                        <div key={a._id}>
                          <strong>{a.stage}</strong> · {a.note}
                          <Attachment url={a.evidence} />
                        </div>
                      ))}
                      {r.count > 0 &&
                        ((user.role === "faculty" &&
                          (!r.actions?.length || r.actions.at(-1).stage === "Returned")) ||
                          (["hod", "super_admin"].includes(user.role) &&
                            r.actions?.at(-1)?.stage === "Proposed")) && (
                          <form
                            className="grid gap-2"
                            onSubmit={async (e) => {
                              e.preventDefault();
                              const data = Object.fromEntries(new FormData(e.currentTarget));
                              wait(true);
                              fail("");
                              try {
                                await api.post("/lessons/" + r._id + "/action", {
                                  ...data,
                                  version: r.__v,
                                  evidence: data.evidence || undefined,
                                });
                                list.reload();
                                announce("Outcome action saved");
                              } catch (err) {
                                fail(message(err));
                              } finally {
                                wait(false);
                              }
                            }}
                          >
                            <label>
                              Outcome action
                              <select name="stage">
                                {user.role === "faculty" ? (
                                  <option>Proposed</option>
                                ) : (
                                  <>
                                    <option>Returned</option>
                                    <option>Accepted</option>
                                  </>
                                )}
                              </select>
                            </label>
                            <label>
                              Reason or improvement
                              <textarea name="note" required minLength={5} maxLength={500} />
                            </label>
                            <label>
                              Evidence link
                              <input name="evidence" type="url" />
                            </label>
                            <Button busy={busy}>Record action</Button>
                          </form>
                        )}
                    </details>
                  ) : (
                    "—"
                  ),
              }
            : {}),
          Progress: (r) =>
            student
              ? r.count
                ? r.quiz
                  ? "Score " + r.mean + "/" + r.questions.length
                  : "Completed"
                : "Start"
              : r.count +
                " completed" +
                (r.quiz && r.count
                  ? " · Average " + Math.round((100 * r.mean) / r.questions.length) + "%"
                  : ""),
        }}
      />
      {item && (
        <Modal
          title={item.create ? "New lesson" : item.title}
          onClose={() => {
            if (!busy) open(null);
          }}
        >
          <form className="grid gap-4 min-w-0" onSubmit={save}>
            {item.create ? (
              <>
                <label className="field">
                  Title
                  <input name="title" required maxLength={120} />
                </label>
                <label className="field">
                  Lecture notes
                  <textarea name="notes" required rows={5} maxLength={3000} />
                </label>
                <label className="field">
                  Resource type
                  <select name="resource">
                    {["Reading", "Video", "Online class", "Past paper", "Syllabus"].map((v) => (
                      <option key={v}>{v}</option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  Academic session
                  <input name="session" maxLength={60} />
                </label>
                <label className="field">
                  Course outcome
                  <input name="outcome" maxLength={50} />
                </label>
                <label className="field">
                  Programme outcome for quiz (optional)
                  <input name="programOutcome" placeholder="PO1" />
                </label>
                <label className="field">
                  Specific outcome (optional)
                  <input name="specificOutcome" placeholder="PSO1" />
                </label>
                <label className="field">
                  Target mean score (%)
                  <input name="goal" type="number" min={1} max={100} />
                </label>
                <label className="field">
                  Authorised HTTPS link (optional for reading)
                  <input type="url" name="attachment" maxLength={1000} placeholder="https://…" />
                </label>
                <label className="field">
                  Quiz questions
                  <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
                    {[0, 1, 2, 3, 4, 5].map((n) => (
                      <option key={n} value={n}>
                        {n || "Reading only"}
                      </option>
                    ))}
                  </select>
                </label>
                {Array.from({ length: count }, (_, i) => (
                  <fieldset key={i} className="grid gap-3">
                    <legend>Question {i + 1}</legend>
                    <label className="field">
                      Prompt
                      <input required maxLength={240} name={"prompt" + i} />
                    </label>
                    {[0, 1, 2].map((j) => (
                      <label className="field" key={j}>
                        Option {j + 1}
                        <input name={i + "choice" + j} required maxLength={120} />
                      </label>
                    ))}
                    <label className="field">
                      Correct option
                      <select name={"correct" + i}>
                        {[0, 1, 2].map((j) => (
                          <option key={j} value={j}>
                            {j + 1}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="field">
                      Explanation after submission
                      <input name={"feedback" + i} required maxLength={240} />
                    </label>
                  </fieldset>
                ))}
                <p>Check all answers before publishing. Published lessons are fixed.</p>
                <Button busy={busy}>Publish lesson</Button>
              </>
            ) : (
              <>
                <p className="whitespace-pre-wrap break-words">{item.notes}</p>
                <Attachment url={item.attachment} />
                {item.receipt && (
                  <p>
                    Completion receipt · {item.receipt} ·{" "}
                    {new Date(item.completedAt).toLocaleString()}
                  </p>
                )}
                {student && item.quiz && !item.count && (
                  <p>One attempt. This practice score is separate from exam marks.</p>
                )}
                {item.questions.map((q, i) => (
                  <fieldset className="grid gap-2" key={i}>
                    <legend className="font-semibold">
                      {i + 1}. {q.prompt}
                    </legend>
                    {q.options.map((o, j) => (
                      <label key={j} className="flex gap-2 items-center">
                        {student && !item.count && (
                          <input type="radio" name={"answer" + i} required value={j} />
                        )}
                        {o}
                        {q.correct === j ? " · Correct" : ""}
                        {item.answers?.[i] === j ? " · Your answer" : ""}
                      </label>
                    ))}
                    {q.feedback && <p>{q.feedback}</p>}
                  </fieldset>
                ))}
                {student && !item.count && (
                  <Button busy={busy}>
                    {item.quiz ? "Submit final answers" : "Mark reading complete"}
                  </Button>
                )}
              </>
            )}
            {error && <p role="alert">{error}</p>}
          </form>
        </Modal>
      )}
    </div>
  );
}
