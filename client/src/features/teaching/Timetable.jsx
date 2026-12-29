import { useAcademicOptions } from "../../hooks/branding";
import { useState, useEffect } from "react";
import { useForm, Controller } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus } from "lucide-react";
import { Card, Button, Modal, Input } from "../../components/ui";
import { useAuth } from "../../hooks/useAuth";
import { api, message } from "../../api/http";
import { days, useList, today } from "./data";
import { CoursePicker, Records, Tools } from "./Controls";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Choose a time.");
const schema = z
  .object({
    course: z.string().min(1, "Select a course."),
    day: z.coerce.number().int().min(1).max(7),
    room: z.string().trim().min(1).max(48),
    start: time,
    end: time,
  })
  .refine((d) => d.start < d.end, {
    message: "Choose an end time after the start.",
    path: ["end"],
  });
function SlotForm({ slot, finish }) {
  const opts = useAcademicOptions();
  const {
    register,
    control,
    getFieldState,
    setValue,
    watch,
    handleSubmit,
    formState: { errors, isSubmitting },
    setError,
  } = useForm({
    resolver: zodResolver(schema),
    defaultValues: slot || { day: 1, start: "09:00", end: "10:00", course: "", room: "" },
  });
  const start = watch("start");
  useEffect(() => {
    if (!opts || slot) return;
    if (!getFieldState("day").isDirty) setValue("day", opts.workingDays[0]);
    if (start && !getFieldState("end").isDirty) {
      const [h, m] = start.split(":").map(Number),
        end = h * 60 + m + opts.duration;
      if (end < 1440)
        setValue(
          "end",
          String(Math.floor(end / 60)).padStart(2, "0") + ":" + String(end % 60).padStart(2, "0"),
        );
    }
  }, [opts, slot, getFieldState, start, setValue]);
  async function submit(values) {
    try {
      if (slot) await api.patch("/timetable/" + slot._id, { ...values, version: slot.version });
      else await api.post("/timetable", values);
      finish("Class saved.");
    } catch (e) {
      setError("root", { message: message(e) });
    }
  }
  return (
    <form className="record-form" noValidate onSubmit={handleSubmit(submit)}>
      <Controller
        name="course"
        control={control}
        render={({ field }) => (
          <CoursePicker value={field.value} onChange={field.onChange} existing={slot} />
        )}
      />
      {errors.course && <span role="alert">{errors.course.message}</span>}
      <label className="field">
        Weekday
        <select {...register("day")}>
          {days.map((day, i) => (
            <option disabled={opts && !opts.workingDays.includes(i + 1)} key={day} value={i + 1}>
              {day}
            </option>
          ))}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <Input label="Start (IST)" type="time" field={register("start")} error={errors.start} />
        <Input label="End (IST)" type="time" field={register("end")} error={errors.end} />
      </div>
      <Input label="Room" field={register("room")} error={errors.room} />
      {errors.root && <p role="alert">{errors.root.message}</p>}
      <Button busy={isSubmitting}>Save class</Button>
    </form>
  );
}
export default function Timetable() {
  const list = useList("/timetable", { sort: "week" });
  const { can, announce } = useAuth();
  const historical = !!list.params.asOf;
  const edit = !historical && can("update", "timetable");
  const [dialog, show] = useState(null);
  const [error, fail] = useState("");
  const [busy, wait] = useState(false);
  function finish(text) {
    announce(text);
    show(null);
    list.reload();
  }
  async function remove() {
    wait(true);
    try {
      await api.delete("/timetable/" + dialog.slot._id, { data: { version: dialog.slot.version } });
      finish("Class removed.");
    } catch (e) {
      fail(message(e));
    } finally {
      wait(false);
    }
  }
  const columns = {
    "Day and time": (r) => (
      <div className="slot-time">
        {days[r.day - 1]}
        <small>
          {r.start} – {r.end}
        </small>
      </div>
    ),
    "Course and class": (r) => (
      <div className="slot-course">
        {r.code} · {r.name}
        <small>{r.group}</small>
      </div>
    ),
    Faculty: (r) => (
      <>
        {r.faculty}
        {r.substitute && (
          <p>
            {r.nextDate} · Covered by {r.substitute}
          </p>
        )}
      </>
    ),
    Room: (r) => r.room,
    [historical ? "Snapshot date" : "Next scheduled class"]: (r) =>
      historical ? (
        list.params.asOf
      ) : r.nextDate ? (
        <button
          className="student-link"
          onClick={async () => {
            try {
              const { calendar, download } = await import("../exams/files");
              download(
                calendar(
                  {
                    ...r,
                    _id: r._id + "-" + r.nextDate,
                    date: r.nextDate,
                    title: r.name + " · " + r.group,
                  },
                  "Timetable",
                ),
                r.code + "-" + r.nextDate + ".ics",
              );
            } catch {
              announce("Calendar export unavailable. Try again.");
            }
          }}
        >
          Calendar · {r.nextDate}
        </button>
      ) : r.endsBeforeTransfer ? (
        "Section changes before next class"
      ) : (
        "No working date in 90 days"
      ),
    ...(edit
      ? {
          Actions: (r) => (
            <div className="row-tools">
              <button onClick={() => show({ title: "Edit class", slot: r })}>Edit</button>
              <button
                onClick={() => {
                  fail("");
                  show({ title: "Remove class", remove: true, slot: r });
                }}
              >
                Remove
              </button>
            </div>
          ),
        }
      : {}),
  };
  return (
    <>
      <div className="directory-title">
        <p>Weekly classes · India Standard Time</p>
        {edit && (
          <Button onClick={() => show({ title: "New class" })}>
            <Plus size={17} /> New class
          </Button>
        )}
      </div>
      <div className="flex flex-wrap gap-3 items-center my-4">
        <label>
          Weekly schedule as of{" "}
          <input
            type="date"
            max={today()}
            value={list.params.asOf || ""}
            onChange={(e) => list.change({ asOf: e.target.value || undefined })}
          />
        </label>
        {historical && (
          <button className="student-link" onClick={() => list.change({ asOf: undefined })}>
            Return to current week
          </button>
        )}
      </div>
      {historical && (
        <p className="teaching-note">
          Read-only schedule at the end of the selected date in IST, based on recorded changes.
          Course labels and faculty reflect the current catalogue. Earlier records may be
          incomplete.
        </p>
      )}
      {list.data?.transfer && (
        <p className="teaching-note">
          Section {list.data.transfer.section} is scheduled from {list.data.transfer.effective} IST.
          This timetable shows your current section until the transfer takes effect.
        </p>
      )}
      <Tools
        list={list}
        sorts={{ week: "Weekday and time", name: "Course", faculty: "Faculty", room: "Room" }}
        placeholder="Course, teacher, class or room"
      >
        <select
          aria-label="Weekday"
          value={list.params.day || ""}
          onChange={(e) => list.change({ day: e.target.value || undefined })}
        >
          <option value="">All days</option>
          {days.map((day, i) => (
            <option key={day} value={i + 1}>
              {day}
            </option>
          ))}
        </select>
        {["program", "batch", "semester", "section"].map((key) => (
          <input
            key={key}
            aria-label={key}
            placeholder={
              {
                program: "Program code",
                batch: "Batch year",
                semester: "Semester",
                section: "Section",
              }[key]
            }
            type={["section", "program"].includes(key) ? "text" : "number"}
            value={list.params[key] || ""}
            onChange={(e) => list.change({ [key]: e.target.value || undefined })}
          />
        ))}
        <button onClick={() => window.print()}>Print this page</button>
      </Tools>
      <Card>
        <Records
          list={list}
          columns={columns}
          caption="Weekly schedule"
          empty="No classes match this schedule."
        />
      </Card>
      {dialog && (
        <Modal
          title={dialog.title}
          onClose={() => {
            if (!busy) show(null);
          }}
        >
          {dialog.remove ? (
            <div className="record-form">
              <p>
                Remove {dialog.slot.code} every {days[dialog.slot.day - 1]} at {dialog.slot.start}?
              </p>
              {error && <span role="alert">{error}</span>}
              <Button busy={busy} onClick={remove}>
                Remove class
              </Button>
            </div>
          ) : (
            <SlotForm slot={dialog.slot} finish={finish} />
          )}
        </Modal>
      )}
    </>
  );
}
