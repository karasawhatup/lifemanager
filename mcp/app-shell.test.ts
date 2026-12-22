import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";
import { APP_NAME, ENGLISH_APP_NAME, appSwitch, isEnglishOnlyWorker, isEnglishStudyCache } from "../src/app-shell.ts";

test("the old english worker is recognized without touching the LIFEMANAGER worker", () => {
  assert.equal(isEnglishOnlyWorker("https://karasawhatup.github.io/lifemanager/english/sw.js"), true);
  assert.equal(isEnglishOnlyWorker("https://karasawhatup.github.io/lifemanager/english/sw.js?v=2"), true);
  assert.equal(isEnglishOnlyWorker("https://karasawhatup.github.io/lifemanager/sw.js"), false);
  assert.equal(isEnglishOnlyWorker("https://karasawhatup.github.io/lifemanager/english/assets/sw.js"), false);
  assert.equal(isEnglishOnlyWorker("not a url"), false);
});

test("only the retired english caches are selected", () => {
  assert.equal(isEnglishStudyCache("english-study-v1"), true);
  assert.equal(isEnglishStudyCache("lifemanager-v6"), false);
  assert.equal(isEnglishStudyCache("english-study"), false);
});

test("the product name is LIFEMANAGER and ENGLISHMANAGER stays the english section", () => {
  assert.equal(APP_NAME, "LIFEMANAGER");
  assert.equal(ENGLISH_APP_NAME, "ENGLISHMANAGER");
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

test("schedule keeps habits, projects, and english in the drawer", () => {
  const ui = readFileSync("src/ui.ts", "utf8");
  assert.match(ui, /href="\.\/projects\/"/);
  assert.match(ui, /href="\.\/habits\/"/);
  assert.match(ui, /href="\.\/english\/"/);
  assert.doesNotMatch(ui, /track-summary/);
  assert.doesNotMatch(ui, /trackSummary/);
  const tracks = readFileSync("src/tracks/kit.ts", "utf8");
  assert.match(tracks, /data-action="menu"/);
  assert.match(tracks, /href: "\.\.\/habits\/"/);
  assert.match(tracks, /href: "\.\.\/projects\/"/);
  assert.match(tracks, /ENGLISH_APP_NAME/);
  assert.doesNotMatch(tracks, /appSwitch/);
});

test("pages share the LIFEMANAGER manifest", () => {
  const root = readFileSync("index.html", "utf8");
  assert.match(root, /rel="manifest" href="\.\/manifest\.webmanifest"/);
  assert.match(root, /apple-mobile-web-app-title" content="LIFEMANAGER"/);
  assert.match(root, /<title>LIFEMANAGER<\/title>/);
  for (const file of ["english/index.html", "projects/index.html", "habits/index.html"]) {
    const html = readFileSync(file, "utf8");
    assert.match(html, /rel="manifest" href="\.\.\/manifest\.webmanifest"/);
    assert.doesNotMatch(html, /href="\.\/manifest\.webmanifest"/);
    assert.match(html, /apple-mobile-web-app-title" content="LIFEMANAGER"/);
  }
  const english = readFileSync("english/index.html", "utf8");
  assert.match(english, /<title>LIFEMANAGER<\/title>/);
  assert.doesNotMatch(english, /<title>ENGLISHMANAGER<\/title>/);
  assert.doesNotMatch(english, /英語学習/);
  const manifest = JSON.parse(readFileSync("public/manifest.webmanifest", "utf8")) as {
    name: string;
    short_name: string;
  };
  assert.equal(manifest.name, "LIFEMANAGER");
  assert.equal(manifest.short_name, "LIFEMANAGER");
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
  assert.match(ui, /APP_NAME/);
  assert.match(ui, /document\.title = state\.screen === "home" \|\| state\.booting \? APP_NAME/);
  assert.match(ui, /\$\{barTitle\(state\.screen\)\} · \$\{APP_NAME\}/);
  assert.match(ui, /splash[\s\S]*APP_NAME/);
  assert.match(ui, /<h1>\$\{APP_NAME\}<\/h1>/);
  assert.match(ui, /appSwitch\("english"/);
  assert.doesNotMatch(ui, /document\.title = .*ENGLISH_APP_NAME/);
  assert.doesNotMatch(ui, /ホーム画面に追加/);
  assert.doesNotMatch(ui, /英語学習/);
});
