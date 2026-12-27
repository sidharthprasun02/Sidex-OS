import { useState, useRef } from "react";
import { Link } from "react-router-dom";
import { api, message } from "../api/http";
import { applyBrand } from "../hooks/branding";
import { Card, Button } from "../components/ui";
import { useAuth } from "../hooks/useAuth";

const fields = {
  name: "Institution name",
  code: "Institution code",
  address: "Postal address",
  contact: "Support phone or hours",
  website: "Website",
  email: "Official email",
  affiliation: "Academic affiliation",
  campus: "Campus details",
  accent: "Primary colour",
  secondary: "Hover colour",
};
const types = { website: "url", email: "email", accent: "color", secondary: "color" };
function Asset({ name, value, update }) {
  const [error, fail] = useState("");
  async function load(e) {
    const file = e.target.files[0];
    if (!file) return;
    fail("");
    try {
      if (file.type !== "image/png" || file.size > 70000) throw Error("Choose a PNG up to 70 KB.");
      const image = await createImageBitmap(file);
      const large = image.width > 1024 || image.height > 1024;
      image.close();
      if (large) throw Error("Choose an image up to 1024 pixels per side.");
      const reader = new FileReader();
      reader.onload = () => update(reader.result);
      reader.onerror = () => fail("Unable to read this file.");
      reader.readAsDataURL(file);
    } catch (err) {
      fail(err.message);
      e.target.value = "";
    }
  }
  return (
    <div>
      <label className="field">
        {name} · PNG, up to 70 KB
        <input type="file" accept="image/png" onChange={load} />
      </label>
      {value && (
        <div className="flex items-center gap-3">
          <img src={value} alt={name + " preview"} className="size-12 object-contain" />
          <button type="button" onClick={() => update("")}>
            Remove {name}
          </button>
        </div>
      )}
      {error && <p role="alert">{error}</p>}
    </div>
  );
}
function Profile({ data, submit, busy }) {
  const [draft, set] = useState(data.profile);
  const update = (k, v) => set((old) => ({ ...old, [k]: v }));
  return (
    <form
      className="config33"
      onSubmit={(e) => {
        e.preventDefault();
        submit({ profile: draft, revision: data.revision });
      }}
    >
      <p>These details are public. Use an office contact for login support.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {Object.entries(fields).map(([k, label]) => (
          <label className="field" key={k}>
            {label}
            <input
              type={types[k] || "text"}
              required={["name", "code"].includes(k)}
              value={draft[k]}
              onChange={(e) => update(k, e.target.value)}
            />
          </label>
        ))}
        {["logo", "favicon"].map((k) => (
          <Asset
            key={k}
            name={k === "logo" ? "Institution logo" : "Favicon"}
            value={draft[k]}
            update={(v) => update(k, v)}
          />
        ))}
        {["timeZone", "currency"].map((k) => (
          <label className="field" key={k}>
            {k === "timeZone" ? "Campus time zone" : "Preferred currency"}
            <select value={draft[k]} onChange={(e) => update(k, e.target.value)}>
              {[
                ...new Set([
                  ...Intl.supportedValuesOf(k),
                  ...(k === "timeZone" ? ["UTC", "Asia/Kolkata"] : []),
                ]),
              ]
                .sort()
                .map((v) => (
                  <option key={v}>{v}</option>
                ))}
            </select>
          </label>
        ))}
      </div>
      <p>
        Local time · {new Date().toLocaleString("en-IN", { timeZone: draft.timeZone })} · Example
        amount{" "}
        {new Intl.NumberFormat("en-IN", { style: "currency", currency: draft.currency }).format(
          1000,
        )}
      </p>
      <p>Regional preferences do not convert existing INR balances or reschedule IST classes.</p>
      <Button busy={busy}>Save institution</Button>
    </form>
  );
}
function Policy({ data, submit, busy }) {
  const { version, ...initial } = data.rules;
  const [rules, set] = useState(initial);
  const change = (k, v) => set((prev) => ({ ...prev, [k]: v }));
  const numbers = {
    semesters: ["Default semesters", 1, 16],
    duration: ["Lecture minutes", 5, 240],
    attendanceMinimum: ["Attendance minimum (%)", 1, 100],
    internal: ["Internal marks", 1, 99],
  };
  const last = rules.bands.length - 1;
  return (
    <form
      className="config33"
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        const split = (k) =>
          String(form.get(k))
            .split(/[,\n]/)
            .map((v) => v.trim())
            .filter(Boolean);
        submit({
          version,
          rules: {
            ...rules,
            external: 100 - rules.internal,
            examTypes: split("types"),
            holidays: split("dates"),
            teachingDates: split("teachingDates"),
            requirePlanReview: form.has("reviewPlans"),
          },
        });
      }}
    >
      <p>
        Version {version} · New grading rules apply when a course first records marks. Calendar,
        attendance alerts and promotion checks change on publication.
      </p>
      <div className="flex gap-4 flex-wrap">
        <Link to="/administration">Manage academic sessions →</Link>
        <Link to="/programs">Program semesters →</Link>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        {Object.entries(numbers).map(([k, [label, min, max]]) => (
          <label className="field" key={k}>
            {label}
            <input
              type="number"
              min={min}
              max={max}
              required
              value={rules[k] ?? ""}
              onChange={(e) => change(k, e.target.value === "" ? null : Number(e.target.value))}
            />
          </label>
        ))}
        <label className="field">
          External marks
          <input readOnly value={100 - rules.internal} />
        </label>
        <label className="field">
          GPA calculation
          <select value={rules.creditMode} onChange={(e) => change("creditMode", e.target.value)}>
            <option value="weighted">Weight by credits</option>
            <option value="equal">Equal course weight</option>
          </select>
        </label>
        <label className="field">
          Maximum backlogs for promotion (blank for unlimited)
          <input
            type="number"
            min="0"
            max="100"
            value={rules.maxBacklogs ?? ""}
            onChange={(e) =>
              change("maxBacklogs", e.target.value === "" ? null : Number(e.target.value))
            }
          />
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            checked={rules.requireResults}
            onChange={(e) => change("requireResults", e.target.checked)}
          />
          Require all current results before promotion
        </label>
        <label className="field">
          Exam types, comma separated
          <textarea name="types" required defaultValue={rules.examTypes.join(", ")} />
        </label>
        <label className="field">
          Extra teaching dates, one YYYY-MM-DD per line
          <textarea name="teachingDates" defaultValue={(rules.teachingDates || []).join("\n")} />
        </label>
        <label>
          <input name="reviewPlans" type="checkbox" defaultChecked={rules.requirePlanReview} />{" "}
          Require registrar approval for new generated timetables
        </label>
        <label className="field">
          Holidays, one YYYY-MM-DD per line
          <textarea name="dates" defaultValue={rules.holidays.join("\n")} />
        </label>
      </div>
      <fieldset>
        <legend>Working days</legend>
        <div className="flex gap-4 flex-wrap">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day, i) => (
            <label key={day}>
              <input
                type="checkbox"
                checked={rules.workingDays.includes(i + 1)}
                onChange={(e) =>
                  change(
                    "workingDays",
                    e.target.checked
                      ? [...rules.workingDays, i + 1].sort()
                      : rules.workingDays.filter((v) => v !== i + 1),
                  )
                }
              />{" "}
              {day}
            </label>
          ))}
        </div>
      </fieldset>
      <h3>Grading scale</h3>
      <p>
        Minimum score, grade and points in descending order. Pass mark · {rules.bands[last - 1][0]}{" "}
        / 100
      </p>
      {rules.bands.map((row, i) => (
        <div className="grid grid-cols-4 gap-2" key={i}>
          {row.map((v, j) => (
            <input
              key={j}
              required
              readOnly={i === last}
              aria-label={["Minimum", "Grade", "Points"][j] + " " + (i + 1)}
              type={j === 1 ? "text" : "number"}
              value={v}
              onChange={(e) =>
                change(
                  "bands",
                  rules.bands.map((r, a) =>
                    a === i
                      ? r.map((x, b) =>
                          b === j
                            ? j === 1
                              ? e.target.value.toUpperCase()
                              : e.target.value === ""
                                ? ""
                                : Number(e.target.value)
                            : x,
                        )
                      : r,
                  ),
                )
              }
            />
          ))}
          {i !== last && last > 1 && (
            <button
              type="button"
              onClick={() =>
                change(
                  "bands",
                  rules.bands.filter((_, a) => a !== i),
                )
              }
            >
              Remove
            </button>
          )}
        </div>
      ))}
      {last < 10 && (
        <button
          className="underline"
          type="button"
          onClick={() => change("bands", [["", "", ""], ...rules.bands])}
        >
          Add grade above
        </button>
      )}
      <Button busy={busy}>Publish version {version + 1}</Button>
      <details>
        <summary>Recent versions</summary>
        {data.versions.map((v) => (
          <p key={v._id}>
            v{v._id} · {new Date(v.createdAt).toLocaleString()} · {v.rules.internal}/
            {v.rules.external} · Pass {v.rules.bands.at(-2)[0]} · Attendance{" "}
            {v.rules.attendanceMinimum}%
          </p>
        ))}
      </details>
    </form>
  );
}
export default function InstitutionSettings({ initial }) {
  const [data, set] = useState(initial),
    [busy, wait] = useState(false),
    [error, fail] = useState(""),
    [tab, choose] = useState("Profile");
  const lock = useRef(false);
  const { announce } = useAuth();
  async function submit(body) {
    if (lock.current) return;
    lock.current = true;
    wait(true);
    fail("");
    try {
      if (body.profile) {
        const {
          data: { data: result },
        } = await api.patch("/settings/institution", body);
        applyBrand(result.profile);
        set({ ...data, ...result });
      } else {
        await api.post("/settings/rules", body);
        const version = body.version + 1,
          rules = { ...body.rules, version };
        set({
          ...data,
          rules,
          versions: [{ _id: version, createdAt: new Date(), rules }, ...data.versions].slice(0, 20),
        });
      }
      announce(body.profile ? "Institution updated" : "Policy published");
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
      lock.current = false;
    }
  }
  return (
    <Card>
      <div className="segment flex-wrap max-w-full">
        {["Profile", "Academic rules", "Single sign-on"].map((t) => (
          <button
            key={t}
            disabled={busy}
            aria-pressed={tab === t}
            onClick={() => {
              choose(t);
              fail("");
            }}
          >
            {t}
          </button>
        ))}
      </div>
      <div hidden={tab !== "Profile"}>
        <Profile {...{ data, submit, busy }} />
      </div>
      <div hidden={tab !== "Academic rules"}>
        <Policy key={data.rules.version} {...{ data, submit, busy }} />
      </div>
      {tab === "Single sign-on" && (
        <>
          <h2>Institutional sign-in</h2>
          {data.providers.map((p) => (
            <p key={p.name}>
              {p.name} · Disabled ·{" "}
              {p.registration ? "Registration details supplied" : "Registration details missing"}
            </p>
          ))}
          <p>
            Institutional sign-in requires a registered identity provider and verified callback.
            Email and password remain available.
          </p>
        </>
      )}
      {error && <p role="alert">{error}</p>}
    </Card>
  );
}
