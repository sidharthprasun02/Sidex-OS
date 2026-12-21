import { useState } from "react";
import { CircleAlert, Search, Inbox, LoaderCircle } from "lucide-react";
import { useAuth } from "../../hooks/useAuth";
import { read, save } from "../layout/Preferences";
import { csvFile } from "../../features/desk/report";
import { download } from "../../features/exams/files";
import { spreadsheet } from "./sheet";

export function ListState({
  error,
  status,
  loading,
  query,
  filtered,
  reset,
  retry,
  children,
  action,
}) {
  const Icon = loading ? LoaderCircle : error ? CircleAlert : query ? Search : Inbox;
  const heading = loading
    ? "Loading records"
    : error
      ? status === 403
        ? "Access restricted"
        : !status
          ? "Connection unavailable"
          : status >= 500
            ? "Service unavailable"
            : "Request failed"
      : query
        ? "No search results"
        : filtered
          ? "No records match these filters"
          : "No records yet";
  return (
    <div className="help32" role={error ? "alert" : "status"}>
      <Icon aria-hidden size={20} />
      <strong>{heading}</strong>
      {loading ? (
        <p>Checking available records…</p>
      ) : error ? (
        <>
          <p>{error}</p>
          {status === 403 ? (
            <p>Contact your administrator for access.</p>
          ) : (
            <button type="button" onClick={retry}>
              Retry
            </button>
          )}
        </>
      ) : query || filtered ? (
        <>
          <p>Try a broader search or remove restrictions.</p>
          <button type="button" onClick={reset}>
            {filtered ? "Clear filters" : "Clear search"}
          </button>
        </>
      ) : (
        <>
          {children}
          {action || (
            <button type="button" onClick={retry}>
              Refresh records
            </button>
          )}
        </>
      )}
    </div>
  );
}
export default function DataGrid({ columns, rows, caption, gridKey, allowExport = false }) {
  const { user } = useAuth();
  const key = [
    "sidex.columns",
    user.id,
    user.role,
    gridKey,
    columns.map((c) => c.key).join("|"),
  ].join(".");
  const [hidden, hide] = useState(() => read(key, [])),
    [selected, select] = useState([]);
  const visible = columns.filter((c, i) => !i || !hidden.includes(c.key));
  const fields = visible.filter(
    (c) =>
      !/^actions?$/i.test(c.key) &&
      rows.every(
        (r) => r[c.key] == null || ["number", "string", "boolean"].includes(typeof r[c.key]),
      ),
  );
  const exportable = allowExport && fields.length > 0;
  const chosen = rows.filter((r) => selected.includes(r.id));
  function output(excel) {
    const matrix = [
      fields.map((c) => c.label),
      ...(chosen.length ? chosen : rows).map((r) => fields.map((c) => r[c.key])),
    ];
    download(excel ? spreadsheet(matrix) : csvFile(matrix), excel ? "records.xml" : "records.csv");
  }
  return (
    <>
      <div className="tools32">
        <details>
          <summary>Columns</summary>
          {columns.map((c, i) => (
            <label key={c.key}>
              <input
                type="checkbox"
                disabled={!i}
                checked={!i || !hidden.includes(c.key)}
                onChange={(e) => {
                  const next = e.target.checked
                    ? hidden.filter((k) => k !== c.key)
                    : [...hidden, c.key];
                  hide(next);
                  save(key, next);
                }}
              />
              {c.label}
            </label>
          ))}
        </details>
        {exportable && (
          <>
            <span>
              {chosen.length ? chosen.length + " selected" : "Current page"} · visible text columns
            </span>
            <button type="button" onClick={() => output(false)}>
              Export CSV
            </button>
            <button type="button" onClick={() => output(true)}>
              Excel XML
            </button>
          </>
        )}
      </div>
      <div
        className="overflow-x-auto adaptive-records"
        tabIndex={0}
        role="region"
        aria-label={String(caption || "Records")}
      >
        <table>
          <caption>{caption}</caption>
          <thead>
            <tr>
              {exportable && (
                <th scope="col">
                  <input
                    type="checkbox"
                    aria-label="Select current page"
                    checked={!!rows.length && chosen.length === rows.length}
                    onChange={(e) => select(e.target.checked ? rows.map((r) => r.id) : [])}
                  />
                </th>
              )}
              {visible.map((c) => (
                <th scope="col" key={c.key}>
                  {c.label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr key={row.id}>
                {exportable && (
                  <td data-label="Select">
                    <input
                      type="checkbox"
                      aria-label={"Select row " + (i + 1)}
                      checked={selected.includes(row.id)}
                      onChange={(e) =>
                        select(
                          e.target.checked
                            ? [...selected, row.id]
                            : selected.filter((id) => id !== row.id),
                        )
                      }
                    />
                  </td>
                )}
                {visible.map((c) => (
                  <td key={c.key} data-label={c.label}>
                    {row[c.key]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
