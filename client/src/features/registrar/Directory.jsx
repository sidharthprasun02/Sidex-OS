import { useLocation } from "react-router-dom";
import DataGrid, { ListState } from "../../components/ui/DataGrid";
import { read, save } from "../../components/layout/Preferences";
import { useEffect, useState } from "react";
import { Plus, ArrowUp, ArrowDown, Search, ChevronLeft, ChevronRight } from "lucide-react";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { Button, Card, Modal } from "../../components/ui";
import { roles } from "../../utils/roles";
import { registry, title } from "./resources";
import Transfer from "./Transfer";
import Editor from "./Editor";
import "./registry.css";

function Filters({ resource, params, change }) {
  const { user } = useAuth();
  const field = resource === "programs" ? "semesters" : "semester";
  if (resource === "departments")
    return (
      <input
        aria-label="Department code"
        placeholder="Exact code"
        maxLength={20}
        value={params.code || ""}
        onChange={(e) => change({ code: e.target.value || undefined })}
      />
    );
  if (resource === "users")
    return (
      <>
        <select
          aria-label="Filter role"
          value={params.role || ""}
          onChange={(e) => change({ role: e.target.value || undefined })}
        >
          <option value="">All roles</option>
          {user.managedRoles.map((role) => (
            <option value={role} key={role}>
              {roles[role][0]}
            </option>
          ))}
        </select>
        <select
          aria-label="Account status"
          value={params.active || ""}
          onChange={(e) => change({ active: e.target.value || undefined })}
        >
          <option value="">All accounts</option>
          <option value="true">Enabled</option>
          <option value="false">Disabled</option>
        </select>
      </>
    );
  return (
    <select
      aria-label="Semester filter"
      value={params[field] || ""}
      onChange={(e) => change({ [field]: e.target.value || undefined })}
    >
      <option value="">{field === "semester" ? "All semesters" : "All durations"}</option>
      {Array.from({ length: 16 }, (_, i) => (
        <option key={i} value={i + 1}>
          {field === "semester"
            ? "Semester " + (i + 1)
            : i === 0
              ? "1 semester"
              : i + 1 + " semesters"}
        </option>
      ))}
    </select>
  );
}

export default function Directory({ resource }) {
  const { can, announce, user } = useAuth();
  const meta = registry[resource],
    people = resource === "users";
  const initial = { page: 1, size: 10, q: "", sort: meta.sort[0], order: "asc" };
  const { state } = useLocation();
  const pref = "sidex.filters." + user.id + "." + user.role + "." + resource;
  const allowed = people
    ? ["role", "active"]
    : resource === "departments"
      ? ["code"]
      : resource === "programs"
        ? ["semesters"]
        : ["semester", "batch"];
  const pick = (values) =>
    Object.fromEntries(
      allowed
        .filter((k) => typeof values?.[k] === "string" && values[k])
        .map((k) => [k, values[k]]),
    );
  const [status, setStatus] = useState();
  const [params, setParams] = useState(() =>
    people && ["faculty", "student"].includes(state?.role)
      ? { ...initial, role: state.role, ...(state.active === "true" ? { active: "true" } : {}) }
      : { ...initial, ...pick(read(pref, {})) },
  );
  const [year, setYear] = useState(params.batch || "");
  const filtered = !!Object.keys(pick(params)).length;
  function reset() {
    setYear("");
    setParams(initial);
    save(pref, {});
  }
  const [response, setResponse] = useState(null);
  const [error, setError] = useState("");
  const [modal, setModal] = useState(
    state?.create && can("create", resource) ? { action: "New" } : null,
  );
  const [busy, setBusy] = useState(false);
  const [issue, setIssue] = useState("");
  const [reload, refresh] = useState(0);
  const change = (values) => setParams((prev) => ({ ...prev, page: 1, ...values }));
  useEffect(() => {
    const controller = new AbortController();
    setError("");
    setResponse(null);
    const timer = setTimeout(() => {
      api
        .get("/" + resource, { params, signal: controller.signal })
        .then(({ data: { data } }) => {
          if (controller.signal.aborted) return;
          if (!data.items.length && params.page > 1) {
            setParams((prev) => ({
              ...prev,
              page: Math.max(1, Math.ceil(data.total / prev.size)),
            }));
            return;
          }
          setResponse(data);
        })
        .catch((e) => {
          if (!controller.signal.aborted) {
            setStatus(e.response?.status);
            setError(message(e));
          }
        });
    }, 180);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [resource, params, reload]);
  function open(action, row) {
    setIssue("");
    setModal({ action, row });
  }
  const close = () => {
    if (!busy) setModal(null);
  };
  function saved(password, email) {
    setModal(password ? { action: "credentials", password, email } : null);
    refresh((x) => x + 1);
    if (!password) announce("Changes saved.");
  }
  async function confirm() {
    const path = "/" + resource + "/" + modal.row._id;
    setBusy(true);
    try {
      if (modal.action === "Restore") await api.post(path + "/restore", {});
      else if (modal.action === "Sign out") await api.post(path + "/revoke", {});
      else await api.delete(path, { data: {} });
      saved();
    } catch (e) {
      setIssue(message(e));
    } finally {
      setBusy(false);
    }
  }
  const editable = can("update", resource);
  const columns = Object.keys(meta.columns).map((key) => ({ key, label: key }));
  const transfer = resource === "enrollments" && can("transfer", resource);
  if (editable || transfer) columns.push({ key: "actions", label: "Actions" });
  const rows =
    response?.items.map((row) => ({
      id: row._id,
      ...Object.fromEntries(Object.entries(meta.columns).map(([key, value]) => [key, value(row)])),
      actions: (
        <div className="row-tools">
          {transfer && (
            <Transfer
              row={row}
              done={() => {
                refresh((n) => n + 1);
                announce("Section transferred.");
              }}
            />
          )}
          {editable && row.active !== false && (
            <button onClick={() => open("Edit", row)}>Edit</button>
          )}
          {people && row.active && can("update", "administration") && (
            <button onClick={() => open("Sign out", row)}>Sign out</button>
          )}
          {can("delete", resource) && (
            <button
              onClick={() => open(people ? (row.active ? "Disable" : "Restore") : "Delete", row)}
            >
              {people ? (row.active ? "Disable" : "Restore") : "Delete"}
            </button>
          )}
        </div>
      ),
    })) || [];
  const editing = modal && ["New", "Edit"].includes(modal.action);
  return (
    <section className="directory">
      <div className="directory-title">
        <h1>{meta.label}</h1>
        {can("create", resource) && (
          <Button onClick={() => open("New")}>
            <Plus size={18} />
            New {meta.single}
          </Button>
        )}
      </div>
      <p>{meta.hint}</p>
      <div className="directory-tools">
        <label>
          <Search size={17} />
          <input
            type="search"
            maxLength={80}
            aria-label={"Search " + meta.label}
            value={params.q}
            placeholder={"Search " + meta.label.toLowerCase()}
            onChange={(e) => change({ q: e.target.value })}
          />
        </label>
        <Filters {...{ resource, params, change }} />
        {["courses", "enrollments"].includes(resource) && (
          <input
            aria-label="Filter by batch"
            type="search"
            inputMode="numeric"
            placeholder="Batch year"
            maxLength={4}
            className="batch-filter"
            onChange={(e) => {
              const value = e.target.value.trim();
              if (!/^\d*$/.test(value)) return;
              setYear(value);
              change({ batch: value.length === 4 ? value : undefined });
            }}
            value={year}
          />
        )}
        <select
          aria-label="Sort by"
          value={params.sort}
          onChange={(e) => change({ sort: e.target.value })}
        >
          {meta.sort.map((k) => (
            <option key={k} value={k}>
              {title(k)}
            </option>
          ))}
        </select>
        <button
          aria-label={params.order === "asc" ? "Sort descending" : "Sort ascending"}
          onClick={() => change({ order: params.order === "asc" ? "desc" : "asc" })}
        >
          {params.order === "asc" ? <ArrowUp size={17} /> : <ArrowDown size={17} />}
        </button>
      </div>
      <div className="tools32">
        {filtered && (
          <button
            type="button"
            onClick={() => {
              save(pref, pick(params));
              announce("Filters saved on this device.");
            }}
          >
            Save filters
          </button>
        )}
        {rows.length > 0 && (filtered || params.q) && (
          <button type="button" onClick={reset}>
            {filtered ? "Clear filters" : "Clear search"}
          </button>
        )}
      </div>
      <Card>
        {!rows.length ? (
          <ListState
            error={error}
            status={status}
            loading={!error && !response}
            query={params.q}
            filtered={filtered}
            reset={reset}
            retry={() => refresh((n) => n + 1)}
            action={
              can("create", resource) ? (
                <button type="button" onClick={() => open("New")}>
                  Create {meta.single}
                </button>
              ) : null
            }
          >
            <p>
              {meta.hint} {!can("create", resource) && "Ask the office to add records."}
            </p>
          </ListState>
        ) : (
          <DataGrid
            key={JSON.stringify(params)}
            gridKey={resource}
            allowExport={can("read", resource) && can("update", resource)}
            caption={response.total + (response.total === 1 ? " record" : " records")}
            columns={columns}
            rows={rows}
          />
        )}
        {response && response.total > 0 && (
          <div className="directory-pages">
            <select
              aria-label="Rows per page"
              value={params.size}
              onChange={(e) => change({ size: Number(e.target.value) })}
            >
              {[10, 25, 50].map((n) => (
                <option key={n} value={n}>
                  {n} per page
                </option>
              ))}
            </select>
            <button
              aria-label="Previous page"
              disabled={params.page === 1}
              onClick={() => change({ page: params.page - 1 })}
            >
              <ChevronLeft size={18} />
            </button>
            <span>
              Page {params.page} of {Math.ceil(response.total / params.size)}
            </span>
            <button
              aria-label="Next page"
              disabled={params.page * params.size >= response.total}
              onClick={() => change({ page: params.page + 1 })}
            >
              <ChevronRight size={18} />
            </button>
          </div>
        )}
      </Card>
      {modal && (
        <Modal
          title={
            modal.action === "credentials" ? "Account created" : modal.action + " " + meta.single
          }
          onClose={close}
        >
          {editing ? (
            <Editor
              preset={
                people && !modal.row && user.managedRoles.includes(params.role)
                  ? { role: params.role }
                  : {}
              }
              resource={resource}
              row={modal.row}
              onSaved={saved}
              setBusy={setBusy}
            />
          ) : modal.action === "credentials" ? (
            <div className="credentials">
              <p>
                Give this temporary password to the verified account holder privately. It is shown
                only once.
              </p>
              <strong>{modal.email}</strong>
              <code>{modal.password}</code>
              <Button
                onClick={() => {
                  close();
                  announce("Account created.");
                }}
              >
                Done
              </Button>
            </div>
          ) : (
            <div className="record-form">
              <strong>{modal.row.name || modal.row.rollNumber}</strong>
              <p>
                {modal.action === "Sign out"
                  ? "End this user's sessions on all devices and invalidate pending password reset links? Their password stays the same."
                  : people
                    ? modal.row.active
                      ? "This immediately revokes sign-in access. You can restore the account later."
                      : "This restores sign-in access."
                    : "This permanently removes the record."}
              </p>
              {issue && <p role="alert">{issue}</p>}
              <div className="flex items-center justify-end gap-4">
                <button disabled={busy} onClick={close}>
                  Cancel
                </button>
                <Button busy={busy} onClick={confirm}>
                  {modal.action}
                </Button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </section>
  );
}
