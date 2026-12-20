import { useEffect, useState } from "react";
import { useForm, Controller } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { api, message } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { Button, Input } from "../../components/ui";
import { roles } from "../../utils/roles";
import { registry, initial, academic } from "./resources";

function Lookup({ label, path, role, department, field, error, existing, selected, disabled }) {
  const [q, search] = useState("");
  const [items, set] = useState([]);
  const [choice, choose] = useState(existing);
  const [status, show] = useState("");
  const [page, go] = useState(1);
  const [total, count] = useState(0);
  useEffect(() => {
    if (disabled) return;
    const controller = new AbortController();
    show("Loading…");
    const timer = setTimeout(() => {
      api
        .get("/" + path, {
          params: {
            q,
            page,
            size: 10,
            role,
            department: department || undefined,
            active: role ? "true" : undefined,
          },
          signal: controller.signal,
        })
        .then(({ data: { data } }) => {
          set(data.items);
          count(data.total);
          show(data.total ? "" : "No matching records.");
        })
        .catch((e) => {
          if (!controller.signal.aborted) show(message(e));
        });
    }, 180);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [q, path, role, department, page, disabled]);
  const options =
    choice && choice._id === field.value && !items.some((x) => x._id === choice._id)
      ? [choice, ...items]
      : items;
  return (
    <div className="picker">
      <label className="field">
        {label}
        <select
          ref={field.ref}
          onBlur={field.onBlur}
          disabled={disabled}
          value={field.value || ""}
          onChange={(e) => {
            const item = options.find((x) => x._id === e.target.value);
            field.onChange(item?._id || "");
            choose(item);
            selected?.(item);
          }}
        >
          <option value="">Choose {label.toLowerCase()}</option>
          {options.map((item) => (
            <option key={item._id} value={item._id}>
              {item.name} · {item.email || item.code}
            </option>
          ))}
        </select>
      </label>
      {!disabled && (total > 10 || q) && (
        <div className="lookup-tools">
          <input
            type="search"
            aria-label={"Search " + label}
            placeholder="Search…"
            value={q}
            onChange={(e) => {
              search(e.target.value);
              go(1);
            }}
          />
          <button type="button" disabled={page === 1} onClick={() => go(page - 1)}>
            Previous
          </button>
          <button type="button" disabled={page * 10 >= total} onClick={() => go(page + 1)}>
            Next
          </button>
        </div>
      )}
      {status && !disabled && <p role="status">{status}</p>}
      {error && <span role="alert">{error.message}</span>}
    </div>
  );
}

export default function Editor({ resource, row, onSaved, setBusy }) {
  const meta = registry[resource],
    { user } = useAuth();
  const {
    register,
    control,
    watch,
    setValue,
    setError,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(meta.schema), defaultValues: initial(row, user) });
  const role = watch("role");
  const [department, selectDepartment] = useState(row?.department?._id);
  const input = (key, label, type = "text") => (
    <Input field={register(key)} label={label} type={type} error={errors[key]} />
  );
  const lookup = (name, label, path, props = {}) => (
    <Controller
      name={name}
      control={control}
      render={({ field }) => (
        <Lookup
          key={name + (props.department || "")}
          label={label}
          field={field}
          path={path}
          existing={row?.[name]}
          error={errors[name]}
          {...props}
        />
      )}
    />
  );
  async function submit(data) {
    setBusy(true);
    try {
      const url = "/" + resource;
      const response = row ? await api.patch(url + "/" + row._id, data) : await api.post(url, data);
      onSaved(response.data.data.temporaryPassword, data.email);
    } catch (e) {
      setError("root", { message: message(e) });
    } finally {
      setBusy(false);
    }
  }
  const person = resource === "users",
    enroll = resource === "enrollments",
    course = resource === "courses";
  return (
    <form className="record-form" onSubmit={handleSubmit(submit)} noValidate>
      {!enroll && input("name", person ? "Full name" : "Name")}
      {!person && !enroll && input("code", "Code")}
      {person && (
        <>
          {input("email", "College email", "email")}
          <label className="field">
            Role
            <select
              {...register("role", {
                onChange: (e) => {
                  if (!academic(e.target.value)) setValue("department", null);
                },
              })}
              disabled={!!row}
            >
              {user.managedRoles.map((r) => (
                <option value={r} key={r}>
                  {roles[r][0]}
                </option>
              ))}
            </select>
          </label>
          {academic(role) && lookup("department", "Department", "departments")}
          {input("phone", "Phone (optional)", "tel")}
          {role === "student"
            ? input("guardian", "Guardian (optional)")
            : input("designation", "Designation (optional)")}
          {!row && (
            <p>
              A temporary password will be shown once. The account holder must replace it at first
              sign-in.
            </p>
          )}
        </>
      )}
      {resource === "programs" && (
        <>
          {lookup("department", "Department", "departments")}
          {input("semesters", "Number of semesters", "number")}
        </>
      )}
      {(course || enroll) && (
        <>
          {lookup("program", "Program", "programs", {
            selected: (p) => {
              selectDepartment(p?.department?._id);
              setValue(course ? "faculty" : "student", "");
            },
          })}
          {lookup(course ? "faculty" : "student", course ? "Faculty" : "Student", "users", {
            role: course ? "faculty" : "student",
            department,
            disabled: !department,
          })}
          <div className="grid grid-cols-2 gap-3">
            {input("semester", "Semester", "number")}
            {input("section", "Section")}
          </div>
          {input("batch", "Batch start year", "number")}
          {course ? input("credits", "Credits", "number") : input("rollNumber", "Roll number")}
        </>
      )}
      {errors.root && <p role="alert">{errors.root.message}</p>}
      <Button busy={isSubmitting}>{row ? "Save changes" : "Create " + meta.single}</Button>
    </form>
  );
}
