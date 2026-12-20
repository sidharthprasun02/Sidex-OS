import { useEffect, useState, useCallback } from "react";
import { AuthContext } from "../hooks/useAuth";
import { api, listen, renew, session, message } from "../api/http";
import { Toast, Skeleton } from "../components/ui";

export default function Provider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [wake, setWake] = useState(false);
  const [problem, setProblem] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [toast, setToast] = useState(null);
  const announce = useCallback((text) => setToast({ text }), []);
  useEffect(() => {
    const off = listen(setUser);
    const timeout = setTimeout(() => setWake(true), 3000);
    renew()
      .catch((e) => {
        if (e.response?.status !== 401) setProblem(message(e));
      })
      .finally(() => {
        clearTimeout(timeout);
        setLoading(false);
      });
    return () => {
      off();
      clearTimeout(timeout);
    };
  }, [attempt]);
  async function signOut() {
    await api.post("/auth/logout", {});
    session(null);
    announce("Signed out.");
  }
  const can = (action, resource) => !!user?.permissions?.[resource]?.includes(action);
  if (loading) return <Skeleton text={wake ? "Waking up server..." : "Opening Sidex OS…"} />;
  if (problem)
    return (
      <main className="center">
        <div role="alert">
          {problem}
          <button
            className="primary mt-4"
            onClick={() => {
              setProblem("");
              setLoading(true);
              setAttempt((x) => x + 1);
            }}
          >
            Retry
          </button>
        </div>
      </main>
    );
  return (
    <AuthContext.Provider value={{ user, can, signOut, announce }}>
      {children}
      {toast && <Toast event={toast} dismiss={() => setToast(null)} />}
    </AuthContext.Provider>
  );
}
