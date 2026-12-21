import { useState } from "react";
import { Link } from "react-router-dom";
import { Card } from "../../components/ui";
import { grades, targetScore, signals } from "./planning";

export function StudyPlan({ data }) {
  const row = data.items[0];
  const [internal, setInternal] = useState(String(row.internal ?? ""));
  const [goal, setGoal] = useState(grades.find(([, min]) => min > (row.total ?? 69))?.[1] ?? 90);
  const result = targetScore(internal, goal);
  const notes = signals(row, data.minimum);
  return (
    <>
      <Card>
        <h2>Study plan · {data.course.code}</h2>
        {notes.map(([label, text, path]) => (
          <div key={label} className="py-3 border-b border-current/10">
            <Link className="underline font-semibold" to={path}>
              {label} ↗
            </Link>
            <p>{text}</p>
          </div>
        ))}
        {!notes.length && (
          <p>
            {row.reviewed
              ? "Review your latest feedback and practise one question without notes."
              : "Start with your next assignment. Feedback will appear after your first review."}
          </p>
        )}
        {row.recent.length > 0 && (
          <div className="mt-4">
            <strong>Reviewed coursework · oldest to newest</strong>
            {row.recent.map((score, i) => (
              <div key={i} className="flex items-center gap-3 py-1">
                <span>{i === row.recent.length - 1 ? "Latest" : "Earlier"}</span>
                <progress
                  className="flex-1 min-w-0 accent-blue-600"
                  aria-label={"Review " + (i + 1)}
                  max="100"
                  value={score}
                />
                <span>{score}%</span>
              </div>
            ))}
          </div>
        )}
      </Card>
      <Card>
        <h2>Grade planner</h2>
        <p>
          Try a different internal score or grade. This simulation leaves your official marks
          unchanged.
        </p>
        <div className="grid gap-4 sm:grid-cols-2 my-4">
          <label className="field">
            Internal marks out of 30
            <input
              type="number"
              min="0"
              max="30"
              step="1"
              value={internal}
              onChange={(e) => setInternal(e.target.value)}
            />
          </label>
          <label className="field">
            Target grade
            <select value={goal} onChange={(e) => setGoal(Number(e.target.value))}>
              {grades.map(([name, min]) => (
                <option key={name} value={min}>
                  {name} · {min} or above
                </option>
              ))}
            </select>
          </label>
        </div>
        <div role="status">
          {!result ? (
            "Enter a whole number between 0 and 30."
          ) : !result.possible ? (
            "Maximum possible total is " +
            result.maximum +
            "/100. Choose a lower grade or adjust the assumed internal score."
          ) : (
            <>
              <strong>External target · {result.required}/70</strong>
              <p>
                {row.external == null
                  ? "You need this score to reach " + goal + "/100."
                  : row.external >= result.required
                    ? "Your released external score meets this target with the selected internal marks."
                    : "That’s " +
                      (result.required - row.external) +
                      " marks above your released external score."}
              </p>
            </>
          )}
        </div>
      </Card>
    </>
  );
}

export function ReviewPanel({ list }) {
  const { stats } = list.data;
  return (
    <Card>
      <h2>Early warnings</h2>
      <p>
        Choose a group to filter the roster. Students may appear in several groups. Counts cover the
        full class.
      </p>
      <div className="flex gap-2 flex-wrap my-3">
        {["Low attendance", "Overdue work", "Declining scores", "Failing"].map((label) => (
          <button
            key={label}
            type="button"
            aria-pressed={list.params.filter === label}
            className="rounded-full border px-4 py-2 aria-pressed:bg-blue-700 aria-pressed:text-white"
            onClick={() => list.change({ filter: label, q: "" })}
          >
            {label}
          </button>
        ))}
        <button className="underline" onClick={() => list.change({ filter: undefined, q: "" })}>
          All {stats.students} students
        </button>
      </div>
      <p role="status">
        {list.data.total} matching students · Review individual records before following up.
      </p>
    </Card>
  );
}
