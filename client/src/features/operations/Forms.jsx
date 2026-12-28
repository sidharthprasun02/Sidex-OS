import { useRef } from "react";
import { StudentNeed } from "../registrar/Editor";
import { useState, useEffect } from "react";
import { useForm, useFieldArray } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { api, message } from "../../api/http";
import { Button, Input, Select } from "../../components/ui";
import { roles } from "../../utils/roles";
import { useAuth } from "../../hooks/useAuth";
import { CoursePicker } from "../teaching/Controls";
import { today } from "../teaching/data";
import { money } from "./menu";

const title = z.string().trim().min(2).max(120),
  body = z.string().trim().min(1).max(3000),
  due = z.iso.date(),
  amount = z
    .string()
    .regex(/^\d+(\.\d{1,2})?$/, "Enter rupees with up to two decimal places.")
    .transform((v) => Math.round(Number(v) * 100))
    .pipe(z.number().int().min(1).max(1000000000));
const schemas = {
  fees: {
    title,
    email: z.email(),
    due,
    lines: z
      .array(z.object({ label: z.string().trim().min(1).max(64), amount }))
      .min(1)
      .max(12),
  },
  payments: { amount, method: z.string().min(1), reference: z.string().trim().min(2).max(64) },
  notices: {
    important: z.boolean().optional(),
    expires: z.string().optional(),
    title,
    body,
    role: z.string().optional(),
    meetingDate: z.string().optional(),
    batch: z.union([z.literal(""), z.coerce.number().int().min(1900).max(2200)]).optional(),
    department: z.string().optional(),
  },
  assignments: {
    title,
    body,
    attachment: z.string().max(1000).optional(),
    due,
    maximum: z.coerce.number().int().min(1).max(1000),
  },
  submit: { body, attachment: z.string().max(1000).optional() },
  review: { score: z.coerce.number().int().min(0).optional(), feedback: body },
  revision: { feedback: body },
  recheck: { reason: body },
  exemption: { email: z.email(), reason: body.max(300), restore: z.boolean() },
  deadline: { due },
  remove: {},
};
const verbs = {
  fees: "Issue invoice",
  payments: "Record payment",
  assignments: "Post assignment",
  notices: "Publish notice",
  submit: "Submit answer",
  review: "Save review",
  revision: "Request resubmission",
  recheck: "Request re-evaluation",
  exemption: "Save exemption decision",
  deadline: "Extend deadline",
  remove: "Remove",
};
function Department({ field }) {
  const [error, setError] = useState(""),
    [choices, set] = useState([]);
  async function load() {
    try {
      setError("Loading departments…");
      let items = [],
        page = 1,
        total;
      do {
        const res = await api.get("/departments", { params: { page: page++, size: 50 } });
        items = items.concat(res.data.data.items);
        total = res.data.data.total;
      } while (items.length < total && page <= Math.ceil(total / 50));
      set(items);
      setError("");
    } catch (e) {
      setError(message(e));
    }
  }
  useEffect(() => {
    load();
  }, []);
  return (
    <>
      <Select
        label="Department"
        field={field}
        options={[
          { value: "", label: "All departments" },
          ...choices.map((c) => ({ value: c._id, label: c.name })),
        ]}
        disabled={!!error}
      />
      {error && (
        <button type="button" onClick={load}>
          {error}
        </button>
      )}
    </>
  );
}
export default function Form({ mode, path, row, task, done }) {
  const { user, announce } = useAuth();
  const [course, setCourse] = useState(""),
    [error, setError] = useState("");
  const [audience, setAudience] = useState(user.role === "faculty" ? "course" : "general");
  const {
    register,
    control,
    watch,
    handleSubmit,
    formState: { isSubmitting, errors },
  } = useForm({
    resolver: zodResolver(z.object(schemas[mode])),
    shouldUnregister: true,
    defaultValues: mode === "fees" ? { lines: [{ label: "Tuition", amount: "" }] } : {},
  });
  const [criteria, setCriteria] = useState([]);
  const fileRef = useRef(null);
  const [template, setTemplate] = useState([]);
  useEffect(() => {
    if (mode !== "fees") return;
    const c = new AbortController();
    api
      .get("/setup/fees", { signal: c.signal })
      .then((r) => setTemplate(r.data.data))
      .catch(() => {
        if (!c.signal.aborted)
          setError("Could not load the fee template. You can still enter lines manually.");
      });
    return () => c.abort();
  }, [mode]);
  const lines = useFieldArray({ control, name: "lines" });
  const input = (key, label, props = {}) => (
    <Input label={label} field={register(key)} required error={errors[key]} {...props} />
  );
  const area = (key, label) => (
    <label className="field">
      {label}
      <textarea
        rows={5}
        required
        maxLength={3000}
        {...register(key)}
        defaultValue={row?.[key] && mode === "review" ? row[key] : ""}
      />
    </label>
  );
  const saving = useRef(false);
  async function save(fields, form) {
    if (saving.current) return;
    setError("");
    const data = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== ""));
    if (data.role !== "parent" || audience !== "general") delete data.meetingDate;
    if (mode === "fees") data.amount = data.lines.reduce((sum, l) => sum + l.amount, 0);
    if (mode === "assignments" || (mode === "notices" && audience === "course"))
      data.course = course;
    if (["review", "revision", "recheck"].includes(mode) || (mode === "submit" && row))
      data.version = row.__v;
    if (mode === "revision") data.revision = true;

    if (mode === "assignments") {
      data.allowLate = form.has("allowLate");
      if (form.get("opens")) data.opens = form.get("opens");
      data.rubric = criteria.map((_, i) => ({
        label: form.get("criterion" + i),
        points: Number(form.get("points" + i)),
      }));
      if (criteria.length && data.rubric.reduce((sum, r) => sum + r.points, 0) !== data.maximum)
        return setError("Rubric points must equal the maximum score.");
    }
    if (mode === "review" && task.rubric?.length)
      data.marks = task.rubric.map((_, i) => Number(form.get("mark" + i)));
    const upload = fileRef.current?.files?.[0];
    if (upload) {
      if (
        upload.size > 16384 ||
        !upload.size ||
        upload.name.length > 80 ||
        !/^\w[\w .-]*\.txt$/i.test(upload.name)
      )
        return setError("Use a non-empty .txt file up to 16 KiB with a simple filename.");
      try {
        data.file = {
          name: upload.name,
          text: new TextDecoder("utf-8", { fatal: true }).decode(await upload.arrayBuffer()),
        };
      } catch {
        return setError("Choose a UTF-8 plain text file.");
      }
    }
    if (mode === "deadline") data.previous = row.due;
    try {
      saving.current = true;
      await api.request({
        url: path,
        method:
          mode === "remove"
            ? "delete"
            : ["review", "revision", "deadline"].includes(mode)
              ? "patch"
              : "post",
        data,
      });
      announce(
        {
          remove: "Record removed",
          review: "Review saved",
          revision: "Revision requested",
          recheck: "Re-evaluation requested",
          exemption: "Exemption updated",
          deadline: "Deadline extended.",
          submit: "Answer submitted",
          payments:
            data.method === "Cheque"
              ? "Cheque received for independent clearance"
              : "Payment recorded",
          fees: "Invoice issued",
          notices: "Notice published",
          assignments: "Assignment posted",
        }[mode],
      );
      done();
    } catch (e) {
      setError(message(e));
    } finally {
      saving.current = false;
    }
  }
  return (
    <form
      onSubmit={(event) => {
        const form = new FormData(event.currentTarget);
        return handleSubmit((fields) => save(fields, form))(event);
      }}
    >
      <fieldset disabled={isSubmitting} className="op-form">
        {mode === "remove" && <p>Remove “{row.title}”? This cannot be undone.</p>}
        {mode === "fees" && <StudentNeed />}
        {mode === "fees" && input("email", "Student email", { type: "email" })}
        {mode === "notices" && (
          <>
            <label className="flex gap-2 items-center">
              <input type="checkbox" style={{ width: "auto" }} {...register("important")} /> Pin as
              important
            </label>
            {input("expires", "Show through (optional, IST)", {
              type: "date",
              min: today(),
              required: false,
            })}
          </>
        )}
        {mode === "notices" && user.role !== "faculty" && (
          <Select
            label="Audience"
            value={audience}
            onChange={(e) => setAudience(e.target.value)}
            options={[
              {
                value: "general",
                label: user.role === "hod" ? "My department" : "Campus or selected group",
              },
              { value: "course", label: "One course" },
            ]}
          />
        )}
        {mode === "notices" && audience === "general" && (
          <>
            {user.role !== "hod" && <Department field={register("department")} />}
            <Select
              label="Role"
              field={register("role")}
              options={[
                { value: "", label: "All roles" },
                ...Object.entries(roles).map(([value, [label]]) => ({ value, label })),
              ]}
            />
            {watch("role") === "parent" &&
              input("meetingDate", "Parent meeting date (optional, IST)", {
                type: "date",
                min: today(),
                required: false,
              })}
            {input("batch", "Student batch (optional)", {
              type: "number",
              min: 1900,
              max: 2200,
              required: false,
            })}
          </>
        )}
        {(mode === "assignments" || (mode === "notices" && audience === "course")) && (
          <CoursePicker value={course} onChange={setCourse} />
        )}
        {["fees", "notices", "assignments"].includes(mode) &&
          input("title", mode === "fees" ? "Fee and term" : "Title", { maxLength: 120 })}
        {["notices", "assignments", "submit"].includes(mode) &&
          area(
            "body",
            mode === "assignments" ? "Instructions" : mode === "submit" ? "Your answer" : "Message",
          )}
        {["assignments", "submit"].includes(mode) && (
          <label className="field">
            Private attachment · UTF-8 text, up to 16 KiB
            <input type="file" accept=".txt" ref={fileRef} />
          </label>
        )}
        {mode === "assignments" && (
          <>
            <label className="field">
              Opens on (IST, optional)
              <input name="opens" type="date" />
            </label>
            <label>
              <input type="checkbox" name="allowLate" style={{ width: "auto" }} /> Accept late
              submissions
            </label>
            <strong>Grading rubric · optional</strong>
            {criteria.map((_, i) => (
              <div className="flex gap-2" key={i}>
                <label>
                  Criterion {i + 1}
                  <input required maxLength={80} name={"criterion" + i} />
                </label>
                <label>
                  Points
                  <input required type="number" min="1" max="1000" name={"points" + i} />
                </label>
              </div>
            ))}
            <div className="flex flex-wrap gap-3">
              {criteria.length < 12 && (
                <button
                  type="button"
                  className="op-link"
                  onClick={() => setCriteria([...criteria, true])}
                >
                  Add criterion
                </button>
              )}
              {!!criteria.length && (
                <button
                  type="button"
                  className="op-link"
                  onClick={() => setCriteria(criteria.slice(0, -1))}
                >
                  Remove last criterion
                </button>
              )}
            </div>
          </>
        )}
        {mode === "exemption" && (
          <>
            {input("email", "Enrolled student email", { type: "email" })}
            {input("reason", "Reason", { maxLength: 300 })}
            <label>
              <input type="checkbox" style={{ width: "auto" }} {...register("restore")} /> Restore
              assignment requirement
            </label>
          </>
        )}
        {mode === "recheck" && area("reason", "What should be reviewed again?")}
        {mode === "revision" && area("feedback", "Changes required")}
        {mode === "deadline" && (
          <>
            <p>
              {row.title} · Current deadline {row.due}
            </p>
            {input("due", "New deadline (IST)", { type: "date", min: today() })}
          </>
        )}
        {["assignments", "submit"].includes(mode) &&
          input("attachment", "Shared file link (optional, HTTPS)", {
            type: "url",
            required: false,
            maxLength: 1000,
            pattern: "https://.*",
          })}{" "}
        {["fees", "assignments"].includes(mode) &&
          input("due", "Due date (IST)", {
            type: "date",
            min: mode === "assignments" ? today() : undefined,
          })}
        {mode === "assignments" &&
          input("maximum", "Maximum score", {
            type: "number",
            min: 1,
            max: 1000,
            defaultValue: 100,
          })}
        {mode === "payments" && (
          <>
            <p>
              Outstanding {money(row.amount - row.paid - (row.aid || 0))} · {row.student.email}
            </p>
            <label className="field">
              Payment method
              <select required {...register("method")} defaultValue="">
                <option value="">Choose a method</option>
                {["Cash", "Bank transfer", "UPI", "Card", "Net banking", "Cheque", "Other"].map(
                  (m) => (
                    <option key={m}>{m}</option>
                  ),
                )}
              </select>
            </label>
            {input("reference", "Unique receipt reference", { maxLength: 64 })}
          </>
        )}
        {mode === "fees" && (
          <>
            {template.length > 0 && (
              <button
                type="button"
                className="op-link"
                onClick={() =>
                  lines.replace(
                    template.map((t) => ({ label: t.label, amount: (t.amount / 100).toFixed(2) })),
                  )
                }
              >
                Replace lines with institution template
              </button>
            )}
            {lines.fields.map((item, i) => (
              <div className="grid grid-cols-2 gap-2" key={item.id}>
                {input("lines." + i + ".label", "Fee component", { maxLength: 64 })}
                {input("lines." + i + ".amount", "Amount (₹)", {
                  type: "number",
                  step: 0.01,
                  min: 0.01,
                  max: 10000000,
                })}
                {lines.fields.length > 1 && (
                  <button type="button" className="op-link" onClick={() => lines.remove(i)}>
                    Remove line
                  </button>
                )}
              </div>
            ))}
            {lines.fields.length < 12 && (
              <button
                type="button"
                className="op-link"
                onClick={() => lines.append({ label: "", amount: "" })}
              >
                + Add fee component
              </button>
            )}
            <strong>
              Total{" "}
              {money(
                (watch("lines") || []).reduce(
                  (s, l) => s + Math.round((Number(l?.amount) || 0) * 100),
                  0,
                ),
              )}
            </strong>
          </>
        )}
        {mode === "payments" &&
          input("amount", "Amount (₹)", {
            type: "number",
            min: 0.01,
            step: 0.01,
            max: mode === "payments" ? (row.amount - row.paid - (row.aid || 0)) / 100 : 10000000,
          })}
        {mode === "review" && (
          <>
            <p className="whitespace-pre-wrap">{row.body}</p>
            {task.rubric?.length
              ? task.rubric.map((r, i) => (
                  <label className="field" key={i}>
                    {r.label} / {r.points}
                    <input
                      required
                      type="number"
                      name={"mark" + i}
                      min="0"
                      max={r.points}
                      defaultValue={row.marks?.[i]}
                    />
                  </label>
                ))
              : input("score", "Score out of " + task.maximum, {
                  type: "number",
                  min: 0,
                  max: task.maximum,
                  defaultValue: row.score,
                })}
            {area("feedback", "Feedback")}
          </>
        )}
        {(error || Object.keys(errors).length > 0) && (
          <p role="alert">
            {error || Object.values(errors)[0].message || "Check the fee components and amounts."}
          </p>
        )}
        <Button busy={isSubmitting}>{verbs[mode]}</Button>
      </fieldset>
    </form>
  );
}
