import { useBrand } from "../../hooks/branding";
import { useState, useEffect } from "react";
import { ArrowUpRight, GraduationCap, ScanLine } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { api, message, session } from "../../api/http";
import { useAuth } from "../../hooks/useAuth";
import { Brand, Button, Card, Input } from "../../components/ui";
const email = z.string().trim().email("Enter a valid college email.").max(254);
const secret = z
  .string()
  .min(1, "Enter your password.")
  .refine((s) => new TextEncoder().encode(s).length <= 72, "Use at most 72 bytes.");
const replacement = z.object({
  password: secret.refine((s) => s.trim().length >= 12, "Use at least 12 characters."),
  confirm: z.string(),
});
const match = (schema) =>
  schema.refine((d) => d.password === d.confirm, {
    message: "Passwords must match.",
    path: ["confirm"],
  });
const modes = {
  login: [
    "Welcome back",
    "Sign in with your college email.",
    "Sign in",
    z.object({ email, password: secret }),
  ],
  "forgot-password": [
    "Recover access",
    "Enter your college email to request a reset link.",
    "Request reset",
    z.object({ email }),
  ],
  "reset-password": [
    "Reset password",
    "Choose a password with at least 12 characters.",
    "Reset password",
    match(replacement),
  ],
  "change-password": [
    "Change password",
    "Use at least 12 characters and choose a new password.",
    "Update password",
    match(replacement.extend({ currentPassword: secret })),
  ],
};
export default function AccountForm({ mode }) {
  const [title, hint, cta, schema] = modes[mode];
  const { user, announce, signOut } = useAuth();
  const brand = useBrand();
  const navigate = useNavigate();
  const [token] = useState(() => window.location.hash.slice(1));
  const [notice, setNotice] = useState("");
  const [waking, setWaking] = useState(false);
  const login = mode === "login",
    forgot = mode === "forgot-password",
    change = mode === "change-password";
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(schema) });
  useEffect(() => {
    if (mode === "reset-password") window.history.replaceState(null, "", window.location.pathname);
  }, [mode]);
  useEffect(() => {
    if (!isSubmitting) return;
    const t = setTimeout(() => setWaking(true), 3000);
    return () => clearTimeout(t);
  }, [isSubmitting]);
  async function submit(values) {
    try {
      const payload = { ...values };
      delete payload.confirm;
      if (mode === "reset-password") payload.token = token;
      const { data } = await api.post("/auth/" + mode, payload);
      if (forgot) {
        setNotice(data.data.message);
        announce("Request received.");
        return;
      }
      if (login) {
        session(data.data);
        announce("Signed in.");
        navigate("/", { replace: true });
      } else {
        session(null);
        announce(data.data.message);
        navigate("/login", { replace: true });
      }
    } catch (e) {
      setError("root", { message: message(e) });
    } finally {
      setWaking(false);
    }
  }
  const input = (key, label, type, autoComplete) => (
    <Input
      label={label}
      type={type}
      autoComplete={autoComplete}
      field={register(key)}
      error={errors[key]}
    />
  );
  return (
    <main className="center account-page">
      <div className="account-stack">
        <Card className="account">
          <Brand />
          {brand.name && (
            <div className="identity33">
              {brand.logo && <img alt="" src={brand.logo} />}
              <div>
                <strong>{brand.name}</strong>
                {brand.campus && <p>{brand.campus}</p>}
              </div>
            </div>
          )}
          {!brand.name && <p>One operating system for your entire campus.</p>}
          <h1>{title}</h1>
          <p>
            {change && user?.mustChangePassword
              ? "Replace your temporary password to continue. "
              : ""}
            {hint}
          </p>
          {notice ? (
            <p role="status" className="mt-6">
              {notice}
            </p>
          ) : (
            <form onSubmit={handleSubmit(submit)} noValidate>
              {(login || forgot) && input("email", "College email", "email", "username")}
              {change &&
                input("currentPassword", "Current password", "password", "current-password")}
              {!forgot &&
                input(
                  "password",
                  login ? "Password" : "New password",
                  "password",
                  login ? "current-password" : "new-password",
                )}
              {!login &&
                !forgot &&
                input("confirm", "Confirm password", "password", "new-password")}
              {errors.root && <p role="alert">{errors.root.message}</p>}
              <Button busy={isSubmitting}>{waking ? "Waking up server..." : cta}</Button>
            </form>
          )}
          <footer>
            {login ? (
              <Link to="/forgot-password">Forgot password?</Link>
            ) : change && user?.mustChangePassword ? (
              <button onClick={() => signOut().catch((e) => announce(message(e)))}>Sign out</button>
            ) : (
              <Link to={change ? "/profile" : "/login"}>
                {change ? "Back to profile" : "Back to sign in"}
              </Link>
            )}
          </footer>
          {login && (
            <details className="help33">
              <summary>Help and support</summary>
              <p>
                Use your institution-issued email. For access issues, contact the college office.
              </p>
              {brand.email && <a href={"mailto:" + brand.email}>{brand.email}</a>}
              {brand.contact && <p>{brand.contact}</p>}
              {brand.address && <p>{brand.address}</p>}
              {brand.website && (
                <a href={brand.website} target="_blank" rel="noreferrer">
                  Institution website
                </a>
              )}
              {brand.affiliation && <p>{brand.affiliation}</p>}
            </details>
          )}
          <p className="text-center text-sm mt-4">Powered by Antimatra Lab</p>
        </Card>
        {login && (
          <div className="guest-links">
            <Link to="/admissions">
              <GraduationCap size={18} />
              Admissions
              <ArrowUpRight size={14} />
            </Link>
            <Link to="/verify">
              <ScanLine size={18} />
              Verify document
              <ArrowUpRight size={14} />
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
