"use client";

import Link from "next/link";
import { useEffect, useRef, useState, useTransition } from "react";
import { askBossAction, confirmBossAction } from "@/app/actions/assistant";
import type { AssistantAnswer } from "@/lib/assistant";
import { IconSparkle } from "./icons";

type Turn = { q: string; a: AssistantAnswer | null; error?: string; outcome?: { ok: boolean; message: string } | "cancelled" | "working" };
const OPEN_EVENT = "boss:open-assistant";
export const openAssistant = () => window.dispatchEvent(new Event(OPEN_EVENT));

/**
 * Ask BOSS: a side panel for questions in plain words ("how many leaves do
 * I have?", "salary kab aayegi?"). Answers come from the asker's own
 * records, with a link to act; ⌘J (Ctrl+J) opens it from anywhere.
 */
export function Assistant({ suggestions }: { suggestions: string[] }) {
  const [open, setOpen] = useState(false);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const [pending, start] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "j") { e.preventDefault(); setOpen((v) => !v); }
      if (e.key === "Escape") setOpen(false);
    };
    const onOpen = () => setOpen(true);
    document.addEventListener("keydown", onKey);
    window.addEventListener(OPEN_EVENT, onOpen);
    return () => { document.removeEventListener("keydown", onKey); window.removeEventListener(OPEN_EVENT, onOpen); };
  }, []);
  useEffect(() => { if (open) setTimeout(() => input.current?.focus(), 30); }, [open]);
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [turns, pending]);

  const send = (text: string) => {
    const question = text.trim();
    if (!question || pending) return;
    setQ("");
    setTurns((t) => [...t, { q: question, a: null }]);
    start(async () => {
      const res = await askBossAction(question);
      setTurns((t) => t.map((x, i) => (i === t.length - 1 ? ("error" in res ? { ...x, error: res.error } : { ...x, a: res }) : x)));
    });
  };

  const decide = (index: number, token: string | null) => {
    if (!token) { setTurns((t) => t.map((x, i) => (i === index ? { ...x, outcome: "cancelled" } : x))); return; }
    setTurns((t) => t.map((x, i) => (i === index ? { ...x, outcome: "working" } : x)));
    start(async () => {
      const r = await confirmBossAction(token);
      setTurns((t) => t.map((x, i) => (i === index ? { ...x, outcome: r } : x)));
    });
  };

  return (
    <>
      <button type="button" className="b-icon-btn b-ask" onClick={() => setOpen((v) => !v)} aria-expanded={open} aria-controls="ask-boss" title="Ask BOSS (⌘J)">
        <IconSparkle width={19} height={19} /><span className="b-ask-text">Ask BOSS</span>
      </button>
      {open ? <div className="ask-scrim" onClick={() => setOpen(false)} aria-hidden="true" /> : null}
      <aside id="ask-boss" className={`ask-panel${open ? " open" : ""}`} aria-label="Ask BOSS" aria-hidden={!open} {...(!open ? { inert: true } : {})}>
        <header className="ask-head">
          <div>
            <div className="ask-title"><IconSparkle width={17} height={17} /> Ask BOSS</div>
            <div className="ask-sub">Answers from your own records in BOSS HR</div>
          </div>
          <button type="button" className="b-icon-btn" onClick={() => setOpen(false)} aria-label="Close">✕</button>
        </header>
        <div className="ask-body" aria-live="polite">
          {turns.length === 0 ? (
            <div className="ask-empty">
              <p>Ask in your own words — English or Hinglish. For example:</p>
              <div className="ask-chips">
                {suggestions.map((s) => <button key={s} type="button" className="ask-chip" onClick={() => send(s)}>{s}</button>)}
              </div>
            </div>
          ) : turns.map((t, i) => (
            <div key={i} className="ask-turn">
              <div className="ask-q">{t.q}</div>
              {t.error ? <div className="ask-a ask-error">{t.error}</div> : t.a ? (
                <div className="ask-a">
                  <p>{t.a.text}</p>
                  {t.a.facts.length ? (
                    <dl className="ask-facts">
                      {t.a.facts.map((f) => <div key={f.label}><dt>{f.label}</dt><dd>{f.value}</dd></div>)}
                    </dl>
                  ) : null}
                  {t.a.links.length ? (
                    <div className="ask-links">
                      {t.a.links.map((l) => <Link key={l.href + l.label} href={l.href} onClick={() => setOpen(false)}>{l.label} →</Link>)}
                    </div>
                  ) : null}
                  {t.a.proposal ? (
                    <div className="ask-proposal">
                      <div className="ask-proposal-title">{t.a.proposal.title}</div>
                      <ul>{t.a.proposal.lines.map((l) => <li key={l}>{l}</li>)}</ul>
                      {!t.outcome ? (
                        <div className="row gap-2">
                          <button type="button" className="btn sm primary" onClick={() => decide(i, t.a!.proposal!.token)} disabled={pending}>{t.a.proposal.confirm}</button>
                          <button type="button" className="btn sm" onClick={() => decide(i, null)}>Not now</button>
                        </div>
                      ) : t.outcome === "working" ? <div className="ask-note">Working…</div>
                        : t.outcome === "cancelled" ? <div className="ask-note">Not done.</div>
                        : <div className={t.outcome.ok ? "ask-done" : "ask-error"}>{t.outcome.message}</div>}
                    </div>
                  ) : null}
                  {t.a.mode === "ai" ? <div className="ask-note">Worded by AI from your records</div> : null}
                </div>
              ) : <div className="ask-a ask-typing" aria-label="Looking that up"><span /><span /><span /></div>}
            </div>
          ))}
          <div ref={end} />
        </div>
        <form className="ask-form" onSubmit={(e) => { e.preventDefault(); send(q); }}>
          <input ref={input} value={q} onChange={(e) => setQ(e.target.value)} placeholder="Ask, or say “apply casual leave tomorrow”…" aria-label="Your question" maxLength={300} />
          <button type="submit" className="btn primary" disabled={pending || !q.trim()}>Ask</button>
        </form>
      </aside>
    </>
  );
}
