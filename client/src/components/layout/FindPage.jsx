import { createElement, useState, useRef, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { ArrowUpRight, Search } from "lucide-react";
import { Modal } from "../ui";
import { matches } from "./navigation";
import { useAuth } from "../../hooks/useAuth";
export default function FindPage({ links, close }) {
  const [query, change] = useState(""),
    [index, select] = useState(0);
  const input = useRef(null),
    results = useRef(null);
  const { can } = useAuth();
  const items = matches(links, query, can);
  const go = useNavigate();
  function choose(path) {
    close();
    go(path);
  }
  useEffect(() => {
    input.current.focus();
  }, []);
  useEffect(() => {
    results.current.children[index]?.scrollIntoView({ block: "nearest" });
  }, [index, query]);
  function onKey(e) {
    if (!items.length) return;
    if (e.key === "Enter") {
      e.preventDefault();
      choose(items[index][0]);
    }
    if (["ArrowDown", "ArrowUp"].includes(e.key)) {
      e.preventDefault();
      select((index + items.length + (e.key === "ArrowDown" ? 1 : -1)) % items.length);
    }
  }
  return (
    <Modal title="Find a page" onClose={close}>
      <div className="page-search">
        <Search size={18} />
        <input
          ref={input}
          role="combobox"
          aria-expanded="true"
          aria-controls="page-options"
          aria-activedescendant={items.length ? "page-" + index : undefined}
          aria-label="Search pages"
          placeholder="Search by page or task"
          value={query}
          onChange={(e) => {
            change(e.target.value);
            select(0);
          }}
          onKeyDown={onKey}
        />
      </div>
      <div id="page-options" role="listbox" aria-label="Available pages" ref={results}>
        {items.map(([url, label, Icon], i) => (
          <button
            type="button"
            role="option"
            id={"page-" + i}
            aria-selected={index === i}
            tabIndex={-1}
            key={url}
            onClick={() => choose(url)}
          >
            {createElement(Icon, { size: 18 })}
            {label}
            <ArrowUpRight size={16} />
          </button>
        ))}
      </div>
      {!items.length && <p role="status">No matching pages. Try a different word.</p>}
    </Modal>
  );
}
