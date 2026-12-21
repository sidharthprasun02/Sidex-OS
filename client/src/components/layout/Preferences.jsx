import { createElement, useState, useEffect } from "react";
import { Star, ChevronDown } from "lucide-react";
import { NavLink, useNavigate } from "react-router-dom";

export function read(key, fallback) {
  try {
    const value = JSON.parse(localStorage.getItem(key));
    return Array.isArray(fallback)
      ? Array.isArray(value)
        ? value
        : fallback
      : (value ?? fallback);
  } catch {
    return fallback;
  }
}
export function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* Private sessions can still use the controls. */
  }
}
const themeKey = "sidex.theme";
const themes = ["system", "light", "dark"];
const initial = read(themeKey, "system");
const media = window.matchMedia("(prefers-color-scheme: dark)");
let preference = themes.includes(initial) ? initial : "system";
function applyTheme() {
  const value = preference;
  document.documentElement.dataset.theme =
    value === "light" || value === "dark" ? value : media.matches ? "dark" : "light";
}
applyTheme();
media.addEventListener("change", applyTheme);
export function Theme() {
  const [theme, set] = useState(preference);
  return (
    <select
      className="theme-picker"
      aria-label="Colour theme"
      value={theme}
      onChange={(e) => {
        const mode = e.target.value;
        set(mode);
        preference = mode;
        save(themeKey, mode);
        applyTheme();
      }}
    >
      {themes.map((t) => (
        <option key={t} value={t}>
          {t[0].toUpperCase() + t.slice(1)}
        </option>
      ))}
    </select>
  );
}
export function Sections({ groups, allowed, path, account, close, icons }) {
  const navigate = useNavigate();
  const key = "sidex.nav." + account;
  const [folded, fold] = useState(() => read(key + ".folded", []));
  const [stars, star] = useState(() => read(key + ".stars", []));
  const [recent, remember] = useState(() => read(key + ".recent", []));
  const current = groups.find(([, items]) => items.some(([url]) => url === path))?.[0];
  useEffect(() => {
    if (!current) return;
    const next = [path, ...read(key + ".recent", []).filter((v) => v !== path)].slice(0, 5);
    save(key + ".recent", next);
    remember(next);
    fold((prev) => prev.filter((v) => v !== current));
  }, [current, key, path]);
  function toggle(name, values, set, value) {
    const next = values.includes(value) ? values.filter((v) => v !== value) : [...values, value];
    set(next);
    save(key + name, next);
  }
  const lookup = (urls) => urls.map((u) => allowed.find(([url]) => url === u)).filter(Boolean);
  const lists = [
    ["Favourites", lookup(stars)],
    ["Recent", lookup(recent.filter((v) => v !== path && !stars.includes(v)))],
    ...groups,
  ];
  return lists.map(([name, items], i) => {
    if (!items.length || (icons && i < 2)) return null;
    const open = icons || !folded.includes(name);
    return (
      <div key={name}>
        {!icons && (
          <h2>
            <button
              type="button"
              className="category-toggle"
              aria-expanded={open}
              onClick={() => toggle(".folded", folded, fold, name)}
            >
              {name}
              <ChevronDown size={14} />
            </button>
          </h2>
        )}
        {open &&
          items.map(([url, title, Icon]) => (
            <div className="nav-line" key={url}>
              {i < 2 ? (
                <button
                  className="shortcut-link"
                  onClick={() => {
                    close();
                    navigate(url);
                  }}
                >
                  {createElement(Icon, { size: 18 })}
                  <span>{title}</span>
                </button>
              ) : (
                <NavLink to={url} end onClick={close} title={title} aria-label={title}>
                  <Icon size={18} aria-hidden="true" />
                  <span>{title}</span>
                </NavLink>
              )}
              {!icons && i !== 1 && (
                <button
                  type="button"
                  className="pin-page"
                  aria-label={"Favourite " + title}
                  aria-pressed={stars.includes(url)}
                  onClick={() => toggle(".stars", stars, star, url)}
                >
                  <Star size={14} fill={stars.includes(url) ? "currentColor" : "none"} />
                </button>
              )}
            </div>
          ))}
      </div>
    );
  });
}
