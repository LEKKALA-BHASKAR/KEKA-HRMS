"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar } from "./avatar";
import { IconSearch } from "./icons";

export interface QuickAction { label: string; href: string; keywords: string }
interface PersonHit { id: string; name: string; title: string | null; department: string | null; photoUrl: string | null }

const OPEN_EVENT = "boss:open-search";
/** Opens the search palette from anywhere (the sidebar's search button). */
export function openSearch() { window.dispatchEvent(new Event(OPEN_EVENT)); }

/**
 * The search box in the top bar: colleagues by name, number or title, the
 * actions this viewer can take, and every page they can open ("Go to…").
 * ⌘K (Ctrl+K) or "/" opens it from anywhere.
 */
export function SearchPalette({ actions, pages = [] }: { actions: QuickAction[]; pages?: QuickAction[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [people, setPeople] = useState<PersonHit[]>([]);
  const [cursor, setCursor] = useState(0);
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen(true); }
      // "/" opens search too, unless the person is typing somewhere.
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName));
      if (e.key === "/" && !typing && !e.metaKey && !e.ctrlKey) { e.preventDefault(); setOpen(true); }
      if (e.key === "Escape") setOpen(false);
    };
    const onOpen = () => setOpen(true);
    document.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => { document.removeEventListener("keydown", onKey); window.removeEventListener(OPEN_EVENT, onOpen); };
  }, []);
  useEffect(() => { if (open) { setTimeout(() => input.current?.focus(), 0); } else { setQ(""); setPeople([]); setCursor(0); } }, [open]);

  // Colleagues, debounced; a stale response never overwrites a newer one.
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) { setPeople([]); return; }
    const ctl = new AbortController();
    const t = setTimeout(() => {
      fetch(`/api/search?q=${encodeURIComponent(term)}`, { signal: ctl.signal })
        .then((r) => (r.ok ? r.json() : { people: [] }))
        .then((d: { people: PersonHit[] }) => setPeople(d.people))
        .catch(() => {});
    }, 140);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [q]);

  const matched = useMemo(() => {
    const term = q.trim().toLowerCase();
    // Every word must appear somewhere, so "tax proof" finds "Review tax proofs".
    const words = term.split(/\s+/).filter(Boolean);
    const hit = (a: QuickAction) => { const hay = `${a.label} ${a.keywords}`.toLowerCase(); return words.every((w) => hay.includes(w)); };
    return (term ? actions.filter(hit) : actions).slice(0, term ? 6 : 8);
  }, [q, actions]);
  const matchedPages = useMemo(() => {
    const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const taken = new Set(matched.map((a) => a.href));
    return pages.filter((p) => !taken.has(p.href) && words.every((w) => `${p.label} ${p.keywords}`.toLowerCase().includes(w))).slice(0, 6);
  }, [q, pages, matched]);
  const results = useMemo(() => [
    ...people.map((p) => ({ kind: "person" as const, key: p.id, href: `/directory/${p.id}`, person: p })),
    ...matched.map((a) => ({ kind: "action" as const, key: a.href, href: a.href, action: a })),
    ...matchedPages.map((a) => ({ kind: "page" as const, key: `page:${a.href}`, href: a.href, action: a })),
  ], [people, matched, matchedPages]);
  useEffect(() => { setCursor(0); }, [results.length]);

  const go = useCallback((href: string) => { setOpen(false); router.push(href); }, [router]);

  return (
    <>
      <button type="button" className="k-search" onClick={() => setOpen(true)} aria-label="Search people, pages and actions">
        <IconSearch width={17} height={17} />
        <span className="k-search-text">Search employees or actions (Ex: Apply Leave)</span>
        <kbd className="k-kbd">⌘ + K</kbd>
      </button>
      {open ? (
        <div className="k-palette-scrim" onMouseDown={() => setOpen(false)}>
          <div className="k-palette" role="dialog" aria-modal="true" aria-label="Search" onMouseDown={(e) => e.stopPropagation()}>
            <div className="k-palette-input">
              <IconSearch width={18} height={18} />
              <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Try “apply leave”, “payslip”, a colleague or a page" aria-label="Search"
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") { e.preventDefault(); setCursor((c) => Math.min(c + 1, results.length - 1)); }
                  if (e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
                  if (e.key === "Enter" && results[cursor]) { e.preventDefault(); go(results[cursor].href); }
                }} />
              <kbd className="k-kbd light">Esc</kbd>
            </div>
            <div className="k-palette-results" role="listbox">
              {people.length ? <div className="k-palette-group">Employees</div> : null}
              {results.map((r, i) => (
                <div key={`${r.kind}:${r.key}`}>
                  {r.kind === "action" && i === people.length ? <div className="k-palette-group">{q.trim() ? "Actions" : "Quick actions"}</div> : null}
                  {r.kind === "page" && i === people.length + matched.length ? <div className="k-palette-group">Go to</div> : null}
                  <button type="button" role="option" aria-selected={i === cursor} className={`k-palette-item${i === cursor ? " active" : ""}`}
                    onMouseEnter={() => setCursor(i)} onClick={() => go(r.href)}>
                    {r.kind === "person" ? (
                      <>
                        <Avatar name={r.person.name} photoUrl={r.person.photoUrl} size={30} />
                        <span style={{ minWidth: 0 }}>
                          <span className="strong" style={{ display: "block" }}>{r.person.name}</span>
                          <span className="text-xs muted">{[r.person.title, r.person.department].filter(Boolean).join(" · ")}</span>
                        </span>
                      </>
                    ) : (
                      <>
                        <span className="k-palette-action-icon" aria-hidden="true">{r.kind === "page" ? "↗" : "→"}</span>
                        <span>{r.action.label}</span>
                      </>
                    )}
                  </button>
                </div>
              ))}
              {results.length === 0 ? <div className="empty" style={{ padding: 28 }}><div className="empty-title">No matches</div>Try a name, an employee number or an action like “payslip”.</div> : null}
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}
