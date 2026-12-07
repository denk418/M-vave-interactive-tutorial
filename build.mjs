// SPDX-License-Identifier: GPL-3.0-only
// Builds dist/jiant-live-tutorial.html: src/app.html with the JIANT manual's tutorial (steps, English text and the
// reference screens) put inside, so the page is one file that works offline.
//
//   node build.mjs [path to a JIANT checkout]      (default: ../juanjiant-bit/jiant)
//
// The steps and their words come from JIANT (web/manual/tour.js, tour.en.js, shots/), GPL-3.0-only,
// Copyright (C) 2026 Juan Ignacio Antonucci (Juan Jiant). Those files are only read as text (never run): every line
// this needs has a fixed shape, and the build stops if one doesn't.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const JIANT = path.resolve(process.argv[2] || path.join(HERE, "..", "juanjiant-bit", "jiant"));
const MAN = path.join(JIANT, "web", "manual");
if (!existsSync(path.join(MAN, "tour.js"))) throw new Error(`no JIANT manual at ${MAN}`);
const tourJs = readFileSync(path.join(MAN, "tour.js"), "utf8");
const tourEn = readFileSync(path.join(MAN, "tour.en.js"), "utf8");

/* a double-quoted JS string literal's body -> its text (JSON.parse: data, not code) */
const STR = String.raw`"((?:\\.|[^"\\])*)"`;
const unq = (body) => JSON.parse(`"${body.replace(/\\'/g, "'")}"`);

/* tour.js: CHAPTERS = [ { id: "c", steps: [ { id: "s", do: "X", layer: "Y", shot: 'z' }, ... ] }, ... ] */
const chBlock = tourJs.slice(tourJs.indexOf("const CHAPTERS = ["), tourJs.indexOf("const QUESTIONS = ["));
if (!chBlock) throw new Error("tour.js: no CHAPTERS");
const chapters = [];
for (const line of chBlock.split("\n")) {
  const c = /\{ id: "([a-z0-9_]+)", steps: \[/.exec(line);
  if (c) chapters.push({ id: c[1], steps: [] });
  const stepRx = /\{ id: "([a-z0-9_]+)"(?:, do: "([^"]*)")?(?:, layer: "([^"]*)")?(?:, shot: '([a-z0-9_]+)')? \}/g;
  for (let m; (m = stepRx.exec(line));) {
    if (!chapters.length) throw new Error(`tour.js: a step before any chapter: ${line}`);
    chapters.at(-1).steps.push({ id: m[1], do: m[2] || "", shot: m[4] || "" });
  }
}
const questions = [];
const qBlock = tourJs.slice(tourJs.indexOf("const QUESTIONS = ["), tourJs.indexOf("const LANGS"));
for (let m, rx = /\{ id: "([a-z0-9_]+)", go: "([a-z0-9_.]+)" \}/g; (m = rx.exec(qBlock));) questions.push({ id: m[1], go: m[2] });

/* tour.js's targets(): "SEQ+G5" -> SEQ, G5; "STEP+KNOB 2" -> KNOB 2 (a step held is a key of the grid) */
const targets = (d) => (d ? (String(d).match(/OCT[+-]|[^+]+/g) || []).map((x) => x.trim()).filter((x) => x && x !== "STEP") : []);

/* tour.en.js: chapters  id: { t: "..", d: ".." },  steps  "c.s": { t: "..", d: ".." },  questions  q_x: { q: ".." } */
const section = (name, next) => {
  const a = tourEn.indexOf(`\n${name}: {`), b = next ? tourEn.indexOf(`\n${next}: {`, a) : tourEn.length;
  if (a < 0 || b < 0) throw new Error(`tour.en.js: no ${name}`);
  return tourEn.slice(a, b);
};
const enCh = {}, enSt = {}, enQ = {};
for (let m, rx = new RegExp(String.raw`\b([a-z0-9_]+): \{ t: ${STR}, d: ${STR} \}`, "g"), s = section("chapters", "steps"); (m = rx.exec(s));)
  enCh[m[1]] = { t: unq(m[2]), d: unq(m[3]) };
for (let m, rx = new RegExp(String.raw`"([a-z0-9_]+\.[a-z0-9_]+)": \{ t: ${STR}, d: ${STR} \}`, "g"), s = section("steps", "questions"); (m = rx.exec(s));)
  enSt[m[1]] = { t: unq(m[2]), d: unq(m[3]) };
for (let m, rx = new RegExp(String.raw`\b(q_[a-z0-9_]+): \{ q: ${STR} \}`, "g"), s = section("questions"); (m = rx.exec(s));)
  enQ[m[1]] = unq(m[2]);

const out = chapters.map((c) => {
  if (!enCh[c.id]) throw new Error(`no English chapter text for ${c.id}`);
  return { id: c.id, ...enCh[c.id], steps: c.steps.map((s) => {
    const key = `${c.id}.${s.id}`;
    if (!enSt[key]) throw new Error(`no English text for ${key}`);
    return { id: s.id, key, do: s.do, targets: targets(s.do), shot: s.shot, ...enSt[key] };
  }) };
});
const nSteps = out.reduce((k, c) => k + c.steps.length, 0);
if (nSteps !== Object.keys(enSt).length) throw new Error(`${nSteps} steps in tour.js, ${Object.keys(enSt).length} texts in tour.en.js`);
const qs = questions.map((q) => {
  if (!enQ[q.id]) throw new Error(`no English question ${q.id}`);
  return { id: q.id, go: q.go, q: enQ[q.id] };
});

const app = readFileSync(path.join(HERE, "src", "app.html"), "utf8");
const own = [...app.matchAll(/\bbonus\(\s*"[^"]+",\s*"([a-z0-9_]+)"/g)].map((m) => ({ shot: m[1] }));   // (the page's own chapters)
const shots = {};
for (const s of out.flatMap((c) => c.steps).concat(own)) if (s.shot && !shots[s.shot]) {
  const f = path.join(MAN, "shots", s.shot + ".png");
  if (!existsSync(f)) throw new Error(`missing screen ${f}`);
  const png = readFileSync(f);
  if (png.readUInt32BE(0) !== 0x89504E47) throw new Error(`not a PNG: ${f}`);
  shots[s.shot] = "data:image/png;base64," + png.toString("base64");
}

let rev = "";
try { rev = execFileSync("git", ["-C", JIANT, "log", "-1", "--format=%h %cs"], { encoding: "utf8" }).trim(); } catch (_) {}

const data = { source: `JIANT ${rev}`.trim(), chapters: out, questions: qs, shots };
const MARK = "/*__TOUR_DATA__*/null";
if (!app.includes(MARK)) throw new Error("src/app.html: no data marker");
const json = JSON.stringify(data).replace(/</g, "\\u003c");     // (no "</script>" inside the page's script)
const html = app.replace(MARK, () => json);
mkdirSync(path.join(HERE, "dist"), { recursive: true });
writeFileSync(path.join(HERE, "dist", "jiant-live-tutorial.html"), html);
console.log(`dist/jiant-live-tutorial.html: ${out.length} chapters, ${nSteps} steps (+ the page's bonus chapters), ${qs.length} questions, ` +
  `${Object.keys(shots).length} screens, ${(html.length / 1024).toFixed(0)} KiB (${data.source})`);
