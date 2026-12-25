import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import test from "node:test";

const ABOUT = readFileSync("about/index.html", "utf8");
const ROOT = readFileSync("index.html", "utf8");
const HELP = readFileSync("mcp/index.html", "utf8");
const LLMS = readFileSync("public/llms.txt", "utf8");
const ROBOTS = readFileSync("public/robots.txt", "utf8");
const SITEMAP = readFileSync("public/sitemap.xml", "utf8");
const README = readFileSync("README.md", "utf8");
const TAGLINE = "限られた時間で目標を達成したい人のための、AIが管理しやすいライフマネージャー";
const ENGLISH =
  "A free, AI-friendly life manager (MCP-native) for people with clear goals and limited time";

test("public about page is readable without login or javascript", () => {
  assert.equal(existsSync("about/index.html"), true);
  assert.match(ABOUT, /<html lang="ja">/);
  assert.match(ABOUT, new RegExp(TAGLINE));
  assert.match(ABOUT, new RegExp(ENGLISH.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(ABOUT, /長期プロジェクト/);
  assert.match(ABOUT, /Habit Task/);
  assert.match(ABOUT, /Todoist/);
  assert.match(ABOUT, /Habitify/);
  assert.match(ABOUT, /Google Calendar/);
  assert.match(ABOUT, /href="\.\.\/"/);
  assert.match(ABOUT, /href="\.\.\/mcp\/"/);
  assert.match(ABOUT, /href="\.\.\/privacy\.html"/);
  assert.match(ABOUT, /href="\.\.\/terms\.html"/);
  assert.doesNotMatch(ABOUT, /<script type="module"/);
  assert.doesNotMatch(ABOUT, /config\.js/);
  assert.doesNotMatch(ABOUT, /type="password"/);
});

test("root metadata describes the product and keeps the app shell", () => {
  assert.match(ROOT, /<title>LIFEMANAGER<\/title>/);
  assert.match(ROOT, /rel="manifest" href="\.\/manifest\.webmanifest"/);
  assert.match(ROOT, /name="description"/);
  assert.match(ROOT, new RegExp(TAGLINE));
  assert.match(ROOT, /property="og:title"/);
  assert.match(ROOT, /property="og:url" content="https:\/\/karasawhatup\.github\.io\/lifemanager\/"/);
  assert.match(ROOT, /"@type": "SoftwareApplication"/);
  assert.match(ROOT, /<noscript>/);
  assert.match(ROOT, /href="\.\/about\/"/);
  assert.match(ROOT, /<div id="app"><\/div>/);
  assert.match(ROOT, /src="\.\/config\.js"/);
  assert.match(ROOT, /src="\/src\/main\.ts"/);
});

test("mcp help, llms.txt, robots, and sitemap stay on the GitHub Pages base path", () => {
  assert.match(HELP, /index,follow/);
  assert.match(HELP, /href="\.\.\/about\/"/);
  assert.match(HELP, /href="\.\/authorize\/"/);
  assert.match(LLMS, /https:\/\/karasawhatup\.github\.io\/lifemanager\/about\//);
  assert.match(LLMS, /https:\/\/karasawhatup\.github\.io\/lifemanager\/mcp\//);
  assert.match(LLMS, /https:\/\/karasawhatup\.github\.io\/lifemanager\/privacy\.html/);
  assert.match(LLMS, /https:\/\/karasawhatup\.github\.io\/lifemanager\/terms\.html/);
  assert.match(LLMS, /https:\/\/github\.com\/karasawhatup\/lifemanager/);
  assert.match(LLMS, new RegExp(TAGLINE));
  assert.match(ROBOTS, /Sitemap: https:\/\/karasawhatup\.github\.io\/lifemanager\/sitemap\.xml/);
  assert.match(ROBOTS, /Disallow: \/lifemanager\/mcp\/authorize\//);
  assert.match(SITEMAP, /https:\/\/karasawhatup\.github\.io\/lifemanager\/about\//);
  assert.match(SITEMAP, /https:\/\/karasawhatup\.github\.io\/lifemanager\/mcp\//);
  assert.doesNotMatch(SITEMAP, /mcp\/authorize/);
});

test("README is a public product introduction", () => {
  assert.match(README, new RegExp(TAGLINE));
  assert.match(README, /https:\/\/karasawhatup\.github\.io\/lifemanager\/about\//);
  assert.match(README, /開発者向け/);
  assert.doesNotMatch(README, /このプルリクエストを `main` にマージする/);
  assert.doesNotMatch(README, /予定と ENGLISHMANAGER を読み書きできます/);
});
