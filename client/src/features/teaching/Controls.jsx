import { read, save } from "../../components/layout/Preferences";
import { Need } from "../registrar/Editor";
import { useState } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import DataGrid, { ListState } from "../../components/ui/DataGrid";
import { Modal } from "../../components/ui";
import { useList } from "./data";

export function Tools({
  list,
  sorts,
  filters = [],
  children,
  placeholder = "Search",
  disabled = false,
}) {
  const { params: p, change } = list;
  const { user, announce } = useAuth();
  const pref = [
    "sidex.view",
    user.id,
    user.role,
    list.path,
    p.view,
    p.kind,
    Object.keys(sorts).join(","),
    filters.join(","),
  ].join(".");
  const [, refresh] = useState(0);
  const saved = read(pref, null);
  const usable =
    saved &&
    Object.hasOwn(sorts, saved.sort) &&
    ["asc", "desc"].includes(saved.order) &&
    (!saved.filter || filters.includes(saved.filter));
  function remember() {
    const next = { sort: p.sort, order: p.order, filter: p.filter || null };
    save(pref, next);
    refresh((n) => n + 1);
    announce("View saved on this device.");
  }
  return (
    <fieldset disabled={disabled} className="directory-tools">
      {children}
      <input
        aria-label={placeholder}
        placeholder={placeholder}
        type="search"
        maxLength={80}
        value={p.q}
        onChange={(e) => change({ q: e.target.value })}
      />
      {filters.length > 0 && (
        <select
          aria-label="Filter records"
          value={p.filter || ""}
          onChange={(e) => change({ filter: e.target.value || undefined })}
        >
          <option value="">All records</option>
          {filters.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      )}
      <select
        aria-label="Sort by"
        value={p.sort}
        onChange={(e) => change({ sort: e.target.value })}
      >
        {Object.entries(sorts).map(([key, text]) => (
          <option value={key} key={key}>
            {text}
          </option>
        ))}
      </select>
      <button
        type="button"
        aria-label="Reverse sort"
        onClick={() => change({ order: p.order === "asc" ? "desc" : "asc" })}
      >
        {p.order === "asc" ? <ArrowUp size={16} /> : <ArrowDown size={16} />}
      </button>
      {list.path && (
        <button type="button" onClick={remember}>
          Save view
        </button>
      )}
      {list.path && usable && (
        <button
          type="button"
          onClick={() =>
            change({
              sort: saved.sort,
              order: saved.order,
              filter: saved.filter || undefined,
              q: "",
            })
          }
        >
          Apply saved view
        </button>
      )}
    </fieldset>
  );
}
export function Records({ list, columns, caption, disabled, empty = "No matching records." }) {
  const { params: p, data, error, change, reload } = list;
  const { can } = useAuth();
  const resource = list.path?.split("/")[1];
  if (error || !data?.items?.length)
    return (
      <ListState
        status={list.status}
        error={error}
        loading={!error && !data}
        retry={reload}
        query={p.q}
        filtered={p.filter}
        reset={() => change({ q: "", filter: undefined })}
      >
        <p>{empty === "No matching records." ? "Nothing is available in this view yet." : empty}</p>
      </ListState>
    );
  const rows = data.items.map((r) => ({
    id: r._id,
    ...Object.fromEntries(Object.entries(columns).map(([k, render]) => [k, render(r)])),
  }));
  return (
    <>
      <DataGrid
        key={JSON.stringify(p)}
        gridKey={list.path}
        allowExport={!!resource && can("report", resource) && !disabled}
        caption={caption}
        columns={Object.keys(columns).map((key) => ({ key, label: key }))}
        rows={rows}
      />
      <fieldset className="directory-pages" disabled={disabled}>
        <select
          aria-label="Page size"
          value={p.size}
          onChange={(e) => change({ size: Number(e.target.value) })}
        >
          {(list.path === "/attendance" ? [10, 20, 50, 60] : [10, 20, 50]).map((n) => (
            <option key={n} value={n}>
              {n} per page
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={p.page === 1}
          aria-label="Previous page"
          onClick={() => change({ page: p.page - 1 })}
        >
          <ChevronLeft size={17} />
        </button>
        <span>
          {p.page} / {Math.ceil(data.total / p.size)} · {data.total}{" "}
          {data.total === 1 ? "record" : "records"}
        </span>
        <button
          type="button"
          disabled={p.page * p.size >= data.total}
          aria-label="Next page"
          onClick={() => change({ page: p.page + 1 })}
        >
          <ChevronRight size={17} />
        </button>
      </fieldset>
    </>
  );
}
export function CoursePicker({ value, onChange, disabled, all = false, existing }) {
  const list = useList("/courses", { sort: "code", size: 20 });
  const [selected, set] = useState(
    existing
      ? { _id: existing.course, code: existing.code, name: existing.name, group: existing.group }
      : null,
  );
  const options = list.data?.items || [];
  const choices =
    selected && selected._id === value && !options.some((c) => c._id === value)
      ? [selected, ...options]
      : options;
  return (
    <fieldset className="course-pick" disabled={disabled}>
      <label className="field">
        Course
        <select
          required={!all}
          value={value || ""}
          onChange={(e) => {
            set(choices.find((c) => c._id === e.target.value));
            onChange(e.target.value);
          }}
        >
          <option value="">{all ? "All courses" : "Select a course"}</option>
          {choices.map((c) => (
            <option value={c._id} key={c._id}>
              {c.code} · {c.name} ·{" "}
              {c.group || [c.program.code, c.batch, "S" + c.semester, c.section].join(" · ")}
            </option>
          ))}
        </select>
      </label>
      {list.error ? (
        <p role="alert">
          {list.error}{" "}
          <button type="button" onClick={list.reload}>
            Retry
          </button>
        </p>
      ) : !list.data ? (
        <p role="status">Loading courses…</p>
      ) : !options.length && !list.params.q ? (
        <Need path="courses" reload={list.reload}>
          No courses assigned yet. Set up a program and faculty member, then assign a course before
          scheduling classes, taking attendance or creating exams.
        </Need>
      ) : !options.length ? (
        <p>
          No courses match.{" "}
          <button type="button" onClick={() => list.change({ q: "" })}>
            Clear search
          </button>
        </p>
      ) : null}
      {(list.params.q || list.data?.total > 20 || list.params.page > 1) && (
        <div className="lookup-tools">
          <input
            type="search"
            aria-label="Find course"
            placeholder="Code or course name"
            value={list.params.q}
            onChange={(e) => list.change({ q: e.target.value })}
          />
          <button
            type="button"
            disabled={list.params.page === 1}
            onClick={() => list.change({ page: list.params.page - 1 })}
          >
            Previous
          </button>
          <button
            type="button"
            disabled={!list.data || list.params.page * 20 >= list.data.total}
            onClick={() => list.change({ page: list.params.page + 1 })}
          >
            Next
          </button>
        </div>
      )}
    </fieldset>
  );
}
export const percent = (r, minimum) => (
  <span className={r.low ? "low" : ""}>
    {r.percent === null ? "—" : r.percent + "%"}
    {r.low ? " · Below " + minimum + "%" : ""}
  </span>
);
export const statuses = ["Present", "Absent", "Excused"];
export function History({ course, onClose, onPick }) {
  const list = useList("/attendance/history", { course, sort: "date", order: "desc", size: 10 });
  return (
    <Modal title="Attendance history" onClose={onClose}>
      <Tools
        list={list}
        sorts={{ date: "Date", period: "Period" }}
        filters={statuses}
        placeholder="YYYY-MM-DD"
      />
      <Records
        list={list}
        caption={list.params.filter ? "Sessions · " + list.params.filter + " only" : "Sessions"}
        columns={{
          Date: (r) => r.date,
          Period: (r) => r.period,
          ...(onPick
            ? {
                ...Object.fromEntries(
                  statuses
                    .filter((s) => !list.params.filter || s === list.params.filter)
                    .map((s) => [s, (r) => r[s.toLowerCase()]]),
                ),
                Open: (r) => <button onClick={() => onPick(r)}>View</button>,
              }
            : { Status: (r) => (r.present ? "Present" : r.absent ? "Absent" : "Excused") }),
        }}
      />
    </Modal>
  );
}
