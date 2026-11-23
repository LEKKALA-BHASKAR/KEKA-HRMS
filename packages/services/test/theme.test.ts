import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { THEME_PRESETS, parseTheme, themeVariables, themeCss, isThemeValue, contrast, mix, readableOn, hueOf, DEFAULT_THEME } from "../src/theme-math";

describe("colour arithmetic", () => {
  test("mixing and contrast", () => {
    assert.equal(mix("#000000", "#ffffff", 0.5), "#808080");
    assert.equal(Math.round(contrast("#000000", "#ffffff")), 21);
    assert.ok(contrast(readableOn("#ffff00"), "#ffffff") >= 4.5, "even yellow is darkened until white text reads");
    assert.equal(Math.round(hueOf("#ff0000")), 0);
    assert.equal(Math.round(hueOf("#0000ff")), 240);
  });
});

describe("themes", () => {
  const all = [...THEME_PRESETS.map((p) => p.key), "custom:#ffff00", "custom:#00ff00", "custom:#1a73e8", "custom:#ff69b4", "custom:#000000", "custom:#ffffff"];
  for (const key of all) {
    test(`${key}: buttons, links and the rail stay readable`, () => {
      const v = themeVariables(parseTheme(key));
      const card = v["--surface"] ?? "#ffffff";
      assert.ok(contrast(v["--primary"], "#ffffff") >= 4.5, `primary ${v["--primary"]}`);
      assert.ok(contrast(v["--brand-700"], card) >= 4.5, `links ${v["--brand-700"]} on ${card}`);
      assert.ok(contrast(v["--brand-600"], "#ffffff") >= 4.5, `brand-600 ${v["--brand-600"]}`);
      assert.ok(contrast(v["--text"], v["--bg"]) >= 7, "body text");
      assert.ok(contrast(v["--text-muted"], card) >= 4.5, "muted text on cards");
      const railText = v["--k-rail-text-active"];
      assert.ok(contrast(railText, v["--k-rail"]) >= 4.5, `rail text ${railText} on ${v["--k-rail"]}`);
    });
  }
  test("the default is the light blue theme, and dark is available", () => {
    assert.equal(parseTheme(null).key, DEFAULT_THEME);
    assert.equal(parseTheme("nonsense").key, DEFAULT_THEME);
    assert.equal(themeVariables(parseTheme(null))["--primary"], "#0968ca");
    assert.equal(parseTheme("dark").dark, true);
    assert.ok(themeCss("dark").includes("color-scheme:dark"));
    assert.equal(themeVariables(parseTheme("espresso"))["--primary"], "#3b2416");
  });
  test("a custom colour picks background tones to suit it", () => {
    assert.equal(parseTheme("custom:#1a73e8").surface, "cool");
    assert.equal(parseTheme("custom:#e09a2a").surface, "warm");
    assert.equal(parseTheme("custom:#8e4fc4").surface, "neutral");
  });
  test("only presets and custom:#rrggbb are accepted", () => {
    assert.equal(isThemeValue("ocean"), true);
    assert.equal(isThemeValue("custom:#12AB9f"), true);
    assert.equal(isThemeValue("custom:red"), false);
    assert.equal(isThemeValue("custom:#12ab9f;}body{display:none"), false);
    assert.equal(isThemeValue("javascript:alert(1)"), false);
  });
  test("the CSS is a single :root block of variables", () => {
    const css = themeCss("ocean");
    assert.match(css, /^:root\{--bg:#[0-9a-f]{6};/);
    assert.ok(!css.includes("<"));
    assert.equal(css.split("{").length, 2);
  });
});
