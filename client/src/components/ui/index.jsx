import { useLayoutEffect, useEffect, useRef, useId, useState } from "react";
import { LoaderCircle, X, Eye, EyeOff } from "lucide-react";
export function Brand() {
  return (
    <span className="brand">
      <img alt="Sidex OS" src="/sidex-os.png" width="1774" height="887" />
    </span>
  );
}
export function Button({ busy = false, children, className = "", disabled, ...props }) {
  return (
    <button
      className={"primary " + className}
      disabled={busy || disabled}
      aria-busy={busy}
      {...props}
    >
      {busy && <LoaderCircle className="animate-spin" size={17} />} {children}
    </button>
  );
}
export function Input({ label, field, error, ...props }) {
  const [shown, reveal] = useState(false);
  const uid = useId();
  const id = props.id || uid;
  const secret = props.type === "password";
  const input = (
    <input
      {...props}
      {...field}
      id={id}
      type={secret && shown ? "text" : props.type}
      aria-invalid={!!error}
      aria-describedby={error ? id + "-error" : undefined}
    />
  );
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      {secret ? (
        <div className="password-wrap">
          {input}
          <button
            type="button"
            aria-label={(shown ? "Hide " : "Show ") + label.toLowerCase()}
            onClick={() => reveal(!shown)}
          >
            {shown ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
      ) : (
        input
      )}
      {error && (
        <span id={id + "-error"} role="alert">
          {error.message}
        </span>
      )}
    </div>
  );
}
export function Select({ label, options, field, ...props }) {
  return (
    <label className="field">
      {label}
      <select {...field} {...props}>
        {options.map(({ value, label }) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
export function Card({ children, className = "" }) {
  return <section className={"card " + className}>{children}</section>;
}
export function Badge({ children }) {
  return <span className="badge">{children}</span>;
}
export function Table({ columns, rows, caption }) {
  return (
    <div className="overflow-x-auto adaptive-records">
      <table>
        <caption>{caption}</caption>
        <thead>
          <tr>
            {columns.map((c) => (
              <th scope="col" key={c.key}>
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id}>
              {columns.map((c) => (
                <td key={c.key} data-label={c.label}>
                  {row[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function Modal({ title, onClose, children }) {
  const ref = useRef(null);
  // Close before React detaches the dialog so the browser restores keyboard focus.
  useLayoutEffect(() => {
    const el = ref.current;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      aria-label={title}
    >
      <div className="flex justify-between items-center mb-5">
        <h2>{title}</h2>
        <button aria-label="Close" onClick={onClose}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
export function Toast({ event, dismiss }) {
  useEffect(() => {
    const timer = setTimeout(dismiss, 5500);
    return () => clearTimeout(timer);
  }, [event, dismiss]);
  return (
    <div role="status" className="toast">
      {event.text}
      <button aria-label="Dismiss" onClick={dismiss}>
        <X size={16} />
      </button>
    </div>
  );
}
export function EmptyState({ title, children }) {
  return (
    <Card>
      <h2>{title}</h2>
      <p>{children}</p>
    </Card>
  );
}
export function Skeleton({ text }) {
  return (
    <div role="status" className="center">
      <div className="space-y-4">
        <Brand />
        <div className="pulse animate-pulse" />
        <p>{text}</p>
      </div>
    </div>
  );
}
