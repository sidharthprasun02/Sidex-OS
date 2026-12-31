import { createElement, useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useMessages } from "./Briefing";
import { Mail, ArrowUpRight, Search } from "lucide-react";
import { Modal } from "../ui";
import { matches } from "./navigation";
import { useAuth } from "../../hooks/useAuth";
export default function FindPage({ links, close }) {
  const [query, change] = useState(""),
    [index, select] = useState(0);
  const input = useRef(null),
    results = useRef(null);
  const { can } = useAuth();
  const term = query.trim();
  const searching = term.length >= 2 && can("read", "notices");
  const response = useMessages(searching ? term : null);
  const items = [
    ...matches(links, query, can),
    ...(response?.items || []).map((r) => [
      r.path,
      r.kind + " · " + r.title + " · " + r.date,
      Mail,
      r._id,
    ]),
  ];
  const activeIndex = Math.min(index, Math.max(0, items.length - 1));
  const go = useNavigate();
  function choose(path) {
    close();
    go(path);
  }
  useEffect(() => {
    input.current.focus();
  }, []);
  useEffect(() => {
    results.current.children[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, query, items.length]);
  function onKey(e) {
    if (!items.length || e.nativeEvent.isComposing) return;
    if (e.key === "Enter") {
      e.preventDefault();
      choose(items[activeIndex][0]);
    }
    if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      select((activeIndex + items.length + (e.key === "ArrowDown" ? 1 : -1)) % items.length);
    }
  }
  return (
    <Modal title="Search Sidex OS" onClose={close}>
      <div className="page-search">
        <Search size={18} />
        <input
          ref={input}
          role="combobox"
          aria-expanded="true"
          aria-autocomplete="list"
          aria-describedby="search-hint"
          aria-controls="page-options"
          aria-activedescendant={items.length ? "page-" + activeIndex : undefined}
          aria-label="Search pages"
          maxLength={80}
          placeholder="Pages, tasks, notices and reminders"
          value={query}
          onChange={(e) => {
            change(e.target.value);
            select(0);
          }}
          onKeyDown={onKey}
        />
      </div>
      <p id="search-hint" className="sr-only">
        Use Up and Down to move between results. Press Enter to open or Escape to close.
      </p>
      {items.length > 0 && (
        <span className="sr-only" role="status">
          {items.length} {items.length === 1 ? "result" : "results"}
        </span>
      )}
      <div id="page-options" role="listbox" aria-label="Available pages" ref={results}>
        {items.map(([url, label, Icon], i) => (
          <button
            type="button"
            role="option"
            id={"page-" + i}
            aria-selected={activeIndex === i}
            tabIndex={-1}
            key={url + "-" + i}
            onClick={() => choose(url)}
          >
            {createElement(Icon, { size: 18 })}
            {label}
            <ArrowUpRight size={16} />
          </button>
        ))}
      </div>
      {searching && !response && <p role="status">Searching inbox…</p>}{" "}
      {response?.error && <p role="alert">Inbox search unavailable.</p>}{" "}
      {!items.length && (!searching || response?.items) && (
        <p role="status">No matches. Try a different word.</p>
      )}
    </Modal>
  );
}
