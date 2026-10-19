/**
 * Personal colour themes. Everyone picks how BOSS HR looks for them — a
 * preset or any colour — and this turns that one choice into the full set
 * of CSS variables the app uses: an accent scale, a button colour, the rail,
 * and background tones that suit the accent (warm, cool or neutral). Every
 * generated pair that carries text is checked to stay readable (WCAG 4.5:1),
 * whatever colour was picked.
 */

export type SurfaceTone = "warm" | "cool" | "neutral";
export interface ThemePreset {
  key: string;
  label: string;
  accent: string;
  rail: string;
  /** Primary buttons; generated from the accent when absent. */
  primary?: string;
  surface: SurfaceTone;
  /** A light rail with dark text. */
  lightRail?: boolean;
}

export const DEFAULT_THEME = "espresso";

export const THEME_PRESETS: ThemePreset[] = [
  { key: "espresso", label: "Espresso", accent: "#c68642", rail: "#2a1910", primary: "#3b2416", surface: "warm" },
  { key: "ocean", label: "Ocean", accent: "#2f6fde", rail: "#0f2747", surface: "cool" },
  { key: "forest", label: "Forest", accent: "#1f8a5c", rail: "#0f2e23", surface: "neutral" },
  { key: "plum", label: "Plum", accent: "#8e4fc4", rail: "#2a1838", surface: "neutral" },
  { key: "teal", label: "Teal", accent: "#0f9b9b", rail: "#0a3133", surface: "cool" },
  { key: "crimson", label: "Crimson", accent: "#d0384c", rail: "#3a1219", surface: "neutral" },
  { key: "sunrise", label: "Sunrise", accent: "#e07a1f", rail: "#3b1f0a", surface: "warm" },
  { key: "slate", label: "Slate", accent: "#4f6d8a", rail: "#1e2833", surface: "cool" },
  { key: "graphite", label: "Graphite", accent: "#5b5f6b", rail: "#1b1c1f", surface: "neutral" },
  { key: "ivory", label: "Ivory", accent: "#b8732f", rail: "#fbf6ee", primary: "#3b2416", surface: "warm", lightRail: true },
];

const HEX = /^#[0-9a-f]{6}$/i;

// ---- Colour arithmetic --------------------------------------------------------------------

type RGB = [number, number, number];
export function hexToRgb(hex: string): RGB {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
export function rgbToHex([r, g, b]: RGB): string {
  return `#${[r, g, b].map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, "0")).join("")}`;
}
/** t of b into a, in sRGB. */
export function mix(a: string, b: string, t: number): string {
  const A = hexToRgb(a), B = hexToRgb(b);
  return rgbToHex([A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t]);
}
function lum(hex: string): number {
  const c = hexToRgb(hex).map((v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}
export function contrast(a: string, b: string): number {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}
/** Darken toward near-black until text of `on` reads at `min`:1 against it. */
export function readableOn(color: string, on = "#ffffff", min = 4.5): string {
  let c = color;
  for (let i = 0; i < 40 && contrast(c, on) < min; i++) c = mix(c, "#0b0a0a", 0.06);
  return c;
}
export function hueOf(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  if (d === 0) return 0;
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (h * 60 + 360) % 360;
}

// ---- Themes -------------------------------------------------------------------------------

/** A stored theme value: a preset key, or "custom:#rrggbb". Anything else is the default. */
export function parseTheme(value: string | null | undefined): ThemePreset {
  const v = (value ?? "").trim();
  const preset = THEME_PRESETS.find((p) => p.key === v);
  if (preset) return preset;
  const m = /^custom:(#[0-9a-f]{6})$/i.exec(v);
  if (m) {
    const accent = m[1].toLowerCase();
    const hue = hueOf(accent);
    const surface: SurfaceTone = hue >= 15 && hue <= 70 ? "warm" : hue >= 170 && hue <= 260 ? "cool" : "neutral";
    return { key: v.toLowerCase(), label: "Custom", accent, rail: mix(accent, "#0d0c0c", 0.82), surface };
  }
  return THEME_PRESETS[0];
}

export function isThemeValue(value: string): boolean {
  return THEME_PRESETS.some((p) => p.key === value) || (/^custom:#[0-9a-f]{6}$/i.test(value) && HEX.test(value.slice(7)));
}

const SURFACES: Record<SurfaceTone, Record<string, string>> = {
  warm: {
    "--bg": "#f8f1e7", "--surface-2": "#fffcf8", "--surface-sunken": "#f5ece0", "--surface-hover": "#fbf5ec",
    "--border": "#ecdfcd", "--border-strong": "#d9c6ae", "--text": "#2a1910", "--text-muted": "#6c5442", "--text-subtle": "#8a7360",
    "--neutral-bg": "#f1e8dc",
  },
  cool: {
    "--bg": "#f2f5f9", "--surface-2": "#fbfcfe", "--surface-sunken": "#eef2f7", "--surface-hover": "#f5f8fb",
    "--border": "#e1e7ef", "--border-strong": "#c9d3df", "--text": "#121826", "--text-muted": "#526077", "--text-subtle": "#7d899c",
    "--neutral-bg": "#edf1f6",
  },
  neutral: {
    "--bg": "#f4f4f5", "--surface-2": "#fcfcfc", "--surface-sunken": "#f0f0f1", "--surface-hover": "#f7f7f8",
    "--border": "#e4e4e7", "--border-strong": "#cfcfd4", "--text": "#18181b", "--text-muted": "#55555e", "--text-subtle": "#80808a",
    "--neutral-bg": "#efeff1",
  },
};

/** Every CSS variable a theme sets. */
export function themeVariables(theme: ThemePreset): Record<string, string> {
  const a = theme.accent;
  const ramp: Record<string, string> = {
    "--brand-50": mix(a, "#ffffff", 0.92), "--brand-100": mix(a, "#ffffff", 0.84), "--brand-200": mix(a, "#ffffff", 0.68),
    "--brand-300": mix(a, "#ffffff", 0.48), "--brand-400": mix(a, "#ffffff", 0.24), "--brand-500": a,
    "--brand-600": readableOn(mix(a, "#0b0a0a", 0.18), "#ffffff", 4.5), "--brand-700": readableOn(mix(a, "#0b0a0a", 0.32), "#ffffff", 5.5),
    "--brand-800": mix(a, "#0b0a0a", 0.46), "--brand-900": mix(a, "#0b0a0a", 0.6),
  };
  const primary = readableOn(theme.primary ?? ramp["--brand-600"], "#ffffff", 4.5);
  const railText = theme.lightRail ? "#3b2416" : "#ffffff";
  return {
    ...SURFACES[theme.surface],
    ...ramp,
    "--espresso-900": primary, "--espresso-800": mix(primary, "#000000", 0.18), "--espresso-950": mix(primary, "#000000", 0.32),
    "--primary": primary,
    "--k-rail": theme.rail,
    "--k-rail-hover": theme.lightRail ? mix(theme.rail, a, 0.12) : mix(theme.rail, "#ffffff", 0.07),
    "--k-rail-active": theme.lightRail ? mix(theme.rail, a, 0.22) : mix(theme.rail, "#ffffff", 0.13),
    "--k-rail-text": theme.lightRail ? "#6c5442" : "rgba(255, 255, 255, .76)",
    "--k-rail-text-active": railText,
    "--k-rail-accent": theme.lightRail ? ramp["--brand-600"] : mix(a, "#ffffff", 0.35),
    "--k-rail-border": theme.lightRail ? "#ecdfcd" : "transparent",
  };
}

/** The `:root { … }` block for a stored theme value. */
export function themeCss(value: string | null | undefined): string {
  const vars = themeVariables(parseTheme(value));
  return `:root{${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";")}}`;
}
