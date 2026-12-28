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
export default function Learning() {
  const [course, pick] = useState("");
  return (
    <Card>
      <details>
        <summary className="cursor-pointer font-semibold">
          Course library · Notes and quizzes
        </summary>
        <p className="my-3">Select a subject to open lessons and see progress.</p>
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
        filters={["Reading", "Quiz"]}
        placeholder="Search lesson titles"
      />
      <Records
        list={list}
        caption="Course library"
        columns={{
          Lesson: (r) => (
            <button className="underline" onClick={() => show(r)}>
              {r.title}
            </button>
          ),
          Type: (r) => (r.quiz ? r.questions.length + " questions" : "Reading"),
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
                  Optional HTTPS resource link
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
