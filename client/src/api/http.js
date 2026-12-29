import { submitRegister } from "./registerRetry";
import axios from "axios";
const baseURL =
  window.location.origin === "https://sidex-os-erp.vercel.app"
    ? "/api"
    : import.meta.env.VITE_API_URL || (import.meta.env.DEV ? "http://127.0.0.1:4100/api" : null);
if (!baseURL) throw Error("Set VITE_API_URL before building.");
export const api = axios.create({
  baseURL,
  withCredentials: true,
  timeout: 90000,
  headers: { "Content-Type": "application/json" },
});
let token = null,
  account = null,
  pending = null;
let notify = () => {};
export function listen(callback) {
  notify = callback;
  return () => {
    notify = () => {};
  };
}
export function session(data) {
  token = data?.accessToken ?? null;
  account = data?.user?.id ?? null;
  notify(data?.user ?? null);
}
export async function renew() {
  if (!pending) {
    const refresh = async () => {
      const previous = account;
      const { data } = await api.post("/auth/refresh", {});
      if (previous && previous !== data.data.user.id) {
        session(null);
        throw Error("Account changed.");
      }
      session(data.data);
    };
    pending = (
      navigator.locks ? navigator.locks.request("campus-refresh", refresh) : refresh()
    ).finally(() => {
      pending = null;
    });
  }
  return pending;
}
api.interceptors.request.use((config) => {
  config.sessionAccount = account;
  if (token) config.headers.Authorization = "Bearer " + token;
  return config;
});
api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const request = error.config;
    if (
      error.response?.status !== 401 ||
      !request ||
      request.sessionAccount !== account ||
      request.retry ||
      !token ||
      [
        "/auth/login",
        "/auth/logout",
        "/auth/refresh",
        "/auth/reset-password",
        "/auth/forgot-password",
      ].includes(request.url)
    )
      throw error;
    request.retry = true;
    try {
      if (request.headers.Authorization === "Bearer " + token) await renew();
    } catch (e) {
      session(null);
      throw e;
    }
    return api(request);
  },
);
export function saveRegister(path, body, signal) {
  const owner = account;
  return submitRegister(
    () => api.post(path, body, { signal }),
    () => !signal.aborted && !!owner && account === owner && !!token,
  );
}
export const message = (err) =>
  err.response?.data?.error?.message ||
  "Could not reach Sidex OS. Check your connection and try again.";
