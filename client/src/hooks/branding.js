import { useEffect, useState, useSyncExternalStore } from "react";
import { api } from "../api/http";
const fallback = import.meta.env.VITE_INSTITUTION_LOGO || "";
const defaults = {
  name: import.meta.env.VITE_INSTITUTION_NAME || "",
  logo: /^\/[a-zA-Z0-9_.-][a-zA-Z0-9_./-]*$/.test(fallback) ? fallback : "",
};
let current = defaults,
  request = 0;
const listeners = new Set();
const subscribe = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
export function useBrand() {
  return useSyncExternalStore(subscribe, () => current);
}
export function applyBrand(profile) {
  request++;
  current = {
    ...profile,
    name: profile.name || defaults.name,
    logo: profile.logo || defaults.logo,
  };
  document.title = current.name ? current.name + " · Sidex OS" : "Sidex OS · College portal";
  document.querySelector('link[rel="icon"]').href = current.favicon || "/sidex-192.png";
  const root = document.documentElement;
  for (const [key, value] of [
    ["--institution", profile.accent],
    ["--institution-hover", profile.secondary],
  ]) {
    if (/^#[a-f0-9]{6}$/i.test(value)) {
      root.style.setProperty(key, value);
      const rgb = value
        .slice(1)
        .match(/../g)
        .map((v) => parseInt(v, 16) / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      root.style.setProperty(
        key + "-ink",
        rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722 > 0.179 ? "black" : "white",
      );
    }
  }
  listeners.forEach((fn) => fn());
}
export async function refreshBrand() {
  const id = ++request;
  try {
    const { data } = await api.get("/public/branding");
    if (id === request && typeof data.data?.name === "string") applyBrand(data.data);
  } catch {
    /* Authentication stays available with local branding. */
  }
}
export function useAcademicOptions(enabled = true) {
  const [data, set] = useState(null);
  useEffect(() => {
    if (!enabled) return;
    const c = new AbortController();
    api
      .get("/academic-options", { signal: c.signal })
      .then((r) => {
        if (!c.signal.aborted && r.data.data?.workingDays) set(r.data.data);
      })
      .catch(() => {});
    return () => c.abort();
  }, [enabled]);
  return data;
}
