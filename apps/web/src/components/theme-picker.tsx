"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { THEME_PRESETS, parseTheme, themeCss, DEFAULT_THEME } from "@keka/services/src/theme-math";
import { saveThemeAction } from "@/app/actions/theme";
import { toast } from "./toast";

/**
 * Colours, chosen by each person: a set of ready themes and any colour of
 * their own. The choice applies the moment it is clicked and is saved to
 * their account, so it follows them to every device.
 */
export function ThemePicker({ initial }: { initial: string | null }) {
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState(initial ?? DEFAULT_THEME);
  const [custom, setCustom] = useState(() => (initial?.startsWith("custom:") ? initial.slice(7) : "#2f6fde"));
  const [, start] = useTransition();
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away); document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const apply = (value: string, save = true) => {
    setCurrent(value);
    const el = document.getElementById("boss-theme");
    if (el) el.textContent = themeCss(value);
    if (save) start(async () => {
      const r = await saveThemeAction(value === DEFAULT_THEME ? "" : value);
      toast(r.message, r.ok ? "success" : "danger");
    });
  };

  return (
    <div ref={ref} className="b-pop">
      <button type="button" className="b-icon-btn" aria-label="Colour theme" title="Colour theme" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3a9 9 0 1 0 0 18c1.1 0 1.8-.9 1.8-1.9 0-.5-.2-.9-.5-1.3-.3-.3-.5-.8-.5-1.2 0-1 .8-1.8 1.8-1.8H17a4 4 0 0 0 4-4C21 6.5 17 3 12 3z" />
          <circle cx="7.5" cy="11" r="1.2" fill="currentColor" /><circle cx="10" cy="7" r="1.2" fill="currentColor" /><circle cx="14.5" cy="7" r="1.2" fill="currentColor" />
        </svg>
      </button>
      {open ? (
        <div className="b-menu theme-menu" role="dialog" aria-label="Choose your colours">
          <div className="b-menu-title">Your colours</div>
          <div className="theme-grid">
            {THEME_PRESETS.map((p) => (
              <button key={p.key} type="button" className={`theme-swatch${current === p.key ? " on" : ""}`} onClick={() => apply(p.key)} aria-pressed={current === p.key}>
                <span className="theme-chip" style={{ background: p.rail }}><span style={{ background: p.accent }} /></span>
                <span>{p.label}</span>
              </button>
            ))}
          </div>
          <div className="theme-custom">
            <label>
              <span>Your own colour</span>
              <input type="color" value={custom} onChange={(e) => { setCustom(e.target.value); apply(`custom:${e.target.value}`, false); }} aria-label="Pick any colour" />
            </label>
            <button type="button" className="btn sm primary" onClick={() => apply(`custom:${custom}`)}>Use it</button>
          </div>
          <p className="theme-note">
            {parseTheme(current).label} · only you see your choice.{" "}
            {current !== DEFAULT_THEME ? <button type="button" className="theme-reset" onClick={() => apply(DEFAULT_THEME)}>Reset</button> : null}
          </p>
        </div>
      ) : null}
    </div>
  );
}
