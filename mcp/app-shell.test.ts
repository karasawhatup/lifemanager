import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { appSwitch, isEnglishOnlyWorker, isEnglishStudyCache } from "../src/app-shell.ts";

test("the old english worker is recognized without touching the LIFEMANAGER worker", () => {
  assert.equal(isEnglishOnlyWorker("https://karasawhatup.github.io/lifemanager/english/sw.js"), true);
  assert.equal(isEnglishOnlyWorker("https://karasawhatup.github.io/lifemanager/english/sw.js?v=2"), true);
  assert.equal(isEnglishOnlyWorker("https://karasawhatup.github.io/lifemanager/sw.js"), false);
  assert.equal(isEnglishOnlyWorker("https://karasawhatup.github.io/lifemanager/english/assets/sw.js"), false);
  assert.equal(isEnglishOnlyWorker("not a url"), false);
});

test("only the retired english caches are selected", () => {
  assert.equal(isEnglishStudyCache("english-study-v1"), true);
  assert.equal(isEnglishStudyCache("lifemanager-v5"), false);
  assert.equal(isEnglishStudyCache("english-study"), false);
});

test("app links stay inside LIFEMANAGER and name the english screen", () => {
  const html = appSwitch("english", "child");
  assert.match(html, /aria-label="LIFEMANAGER"/);
  assert.match(html, /href="\.\.\/"([^>]*)>予定/);
  assert.match(html, /href="\.\.\/projects\/"/);
  assert.match(html, /href="\.\.\/habits\/"/);
  assert.match(html, /href="\.\.\/english\/" aria-current="page">ENGLISHMANAGER/);
  assert.doesNotMatch(html, /target=/);
  const root = appSwitch("schedule", "root");
  assert.match(root, /href="\.\/" aria-current="page">予定/);
  assert.match(root, /href="\.\/english\/">ENGLISHMANAGER/);
});

test("pages share the LIFEMANAGER manifest", () => {
  for (const file of ["english/index.html", "projects/index.html", "habits/index.html"]) {
    const html = readFileSync(file, "utf8");
    assert.match(html, /rel="manifest" href="\.\.\/manifest\.webmanifest"/);
    assert.doesNotMatch(html, /href="\.\/manifest\.webmanifest"/);
    assert.match(html, /apple-mobile-web-app-title" content="LIFEMANAGER"/);
  }
  const english = readFileSync("english/index.html", "utf8");
  assert.match(english, /<title>ENGLISHMANAGER<\/title>/);
  assert.doesNotMatch(english, /英語学習/);
  assert.equal(existsSync("public/manifest.webmanifest"), true);
  assert.equal(existsSync("public/english/manifest.webmanifest"), false);
  assert.equal(existsSync("public/projects/manifest.webmanifest"), false);
  assert.equal(existsSync("public/habits/manifest.webmanifest"), false);
});

test("one service worker covers english and the old worker only unregisters", () => {
  const sw = readFileSync("public/sw.js", "utf8");
  assert.match(sw, /\.\/english\//);
  assert.match(sw, /english-study-/);
  assert.match(sw, /shell === "english"/);
  assert.doesNotMatch(sw, /english"\) return;/);
  const legacy = readFileSync("public/english/sw.js", "utf8");
  assert.match(legacy, /unregister\(/);
  assert.match(legacy, /english-study-/);
  assert.doesNotMatch(legacy, /\.respondWith\s*\(/);
  const page = readFileSync("src/english/pwa.ts", "utf8");
  assert.match(page, /register\("\.\.\/sw\.js"\)/);
  assert.doesNotMatch(page, /register\("\.\/sw\.js"/);
  assert.doesNotMatch(page, /beforeinstallprompt/);
  const ui = readFileSync("src/english/ui.ts", "utf8");
  assert.match(ui, /ENGLISH_APP_NAME/);
  assert.match(ui, /appSwitch\("english"/);
  assert.doesNotMatch(ui, /ホーム画面に追加/);
  assert.doesNotMatch(ui, /英語学習/);
});
