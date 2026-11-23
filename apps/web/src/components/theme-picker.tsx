"use client";

import { useState, useTransition } from "react";
import { THEME_PRESETS, parseTheme, themeCss, DEFAULT_THEME } from "@keka/services/src/theme-math";
import { saveThemeAction } from "@/app/actions/theme";
import { toast } from "./toast";

/** Put a theme on screen now: its colours, and light or dark mode for the shell. */
function show(value: string) {
  const el = document.getElementById("boss-theme");
  if (el) el.textContent = themeCss(value);
  document.querySelector(".r-shell")?.setAttribute("data-mode", parseTheme(value).dark ? "dark" : "light");
}

/**
 * Appearance, in the account menu: Light or Dark, and for those who want
 * more, the other colour themes or any colour of their own. The choice
 * applies the moment it is clicked and is saved to their account, so it
 * follows them to every device.
 */
export function ThemePanel({ initial }: { initial: string | null }) {
  const [current, setCurrent] = useState(initial ?? DEFAULT_THEME);
  const [more, setMore] = useState(false);
  const [custom, setCustom] = useState(() => (initial?.startsWith("custom:") ? initial.slice(7) : "#0968ca"));
  const [, start] = useTransition();

  const apply = (value: string, save = true) => {
    setCurrent(value);
    show(value);
    if (save) start(async () => {
      const r = await saveThemeAction(value === DEFAULT_THEME ? "" : value);
      toast(r.message, r.ok ? "success" : "danger");
    });
  };
  const dark = !!parseTheme(current).dark;

  return (
    <div className="theme-panel">
      <div className="b-menu-title">Appearance</div>
      <div className="b-mode" role="group" aria-label="Light or dark">
        <button type="button" aria-pressed={current === DEFAULT_THEME} onClick={() => apply(DEFAULT_THEME)}>Light</button>
        <button type="button" aria-pressed={dark} onClick={() => apply("dark")}>Dark</button>
        <button type="button" aria-pressed={more} aria-expanded={more} onClick={() => setMore((v) => !v)}>Colours</button>
      </div>
      {more ? (
        <>
          <div className="theme-grid">
            {THEME_PRESETS.filter((p) => p.key !== DEFAULT_THEME && p.key !== "dark").map((p) => (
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
          <p className="theme-note">{parseTheme(current).label} · only you see your choice.</p>
        </>
      ) : null}
    </div>
  );
}
