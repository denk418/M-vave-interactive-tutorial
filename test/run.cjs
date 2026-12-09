// SPDX-License-Identifier: GPL-3.0-only
// Drives dist/jiant-live-tutorial.html in Chromium against a simulated FM-1 (a Web MIDI stand-in that answers as
// JIANT FM's editor protocol does: INFO, DESC, STEP_GET, NAMES, WATCH, PING, TRACK, TRACK_STEP, TRACK_PARAM, SCREEN and the
// pushes 23 24 26 40 41 42 43).
// Push 43 as V10.8.82 sends it (firmware/src/editor.c ed_perf): section, the page's name, 0, the layer. No button, no knob.
//   node test/run.cjs [--shots DIR]
const { chromium } = require("playwright");
const path = require("path");
const assert = require("assert");

const PAGE = "file://" + path.resolve(__dirname, "..", "dist", "jiant-live-tutorial.html");
const SHOTS = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;

/* runs in the page before its own script: the simulated FM-1 */
function fakeFm1(cfg) {
  if (cfg.none) return;                                                    // (the emulator's session: its frame has its own)
  const SECTIONS = ["HOME", "EDIT", "SEQ", "FX", "GLO", "ENV", "LFO", "SCL", "ARP", "SAVE"];
  const UI_LAYERS = ["", "FX", "GLO", "SCL", "EDIT", "SEQ", "REC", "SAVE", "MACRO"];
  const frame = (cmd, a = []) => [0xF0, 0x7D, 0x46, 0x4C, cmd, ...a, 0xF7];
  const s0 = (s) => [...s].map((c) => c.charCodeAt(0)).concat(0);
  const e14 = (v) => [(v + 8192) & 127, (v + 8192) >> 7];
  const input = { id: "in1", name: "FM-1 MIDI", type: "input", state: "connected", connection: "closed", onmidimessage: null,
    open() { this.connection = "open"; return Promise.resolve(this); }, close() { return Promise.resolve(this); },
    addEventListener() {}, removeEventListener() {} };
  const listeners = new Set();
  const deliver = (bytes) => setTimeout(() => {
    if (cfg.emu) listeners.forEach((f) => f(bytes.slice()));             // (JIANT's emulator: jiantEmu.listen, whole messages)
    else if (input.onmidimessage) input.onmidimessage({ data: Uint8Array.from(bytes) });
  }, 1);
  const st = { section: 0, page: "ECOSYSTEM", layer: 0, sel: 0, screenOn: false, watch: 0, eng: [10, 5, 14, 3, 0, 12], pre: [0, 0, 0, 0, 0, 0],
    armed: [0, 0, 0, 0, 0, 0], tr: [0, 1, 2, 3, 4, 5].map(() => Array.from({ length: 64 }, () => ({ n: 0, time: 0, hit: 0 }))),
    p: [0, 1, 2, 3, 4, 5].map(() => ({ 25: 0, 26: 0, 27: 0 })) };
  st.tr[1][2] = { n: 1, time: 0, hit: 0 };                                  // (T2's pattern before it is cleared)
  /* (eng_*.c: a few of each engine's factory sounds, enough for the bonus) */
  const NAMES = { 0: ["SAW LEAD", "SOFT PAD", "SQR BASS", "PWM STR", "ACID", "SINE KEY", "RAVE", "SUB BASS"], 3: ["BYTEBEAT", "BYTE VAR", "BYTE BENT",
    "MATH KEYS", "MATH BASS", "MATH PAD", "MATH LEAD", "MATH BELL"], 5: ["CHOIR", "SPEAK"], 10: ["808", "909"], 12: ["TINE EP", "BELL", "FM BASS",
    "BRASS", "PAD", "MARIMBA", "ORGAN", "PLUCK", "FM LEAD", "SQR LEAD", "FM GROWL", "INIT SINE", "BELL CLOUD"], 14: ["BIRD", "FROG"] };
  const stepBytes = (x) => [x.n, 0, 0, 0, 0, x.time, 0, 100, x.hit & 127, 0, x.hit >> 7, 100, 1];
  const sent = [];
  /* the screen: rows of literal colours and runs, one frame a row; rows 100..139 reuse a colour by its table slot */
  const hash = (c) => ((c >> 11) * 3 + ((c >> 5) & 63) * 5 + (c & 31) * 7) & 63;
  const lit = (c) => [0x70 | c >> 12, (c >> 5) & 127, c & 31];
  const run = (n) => { const o = []; while (n > 0) { if (n > 40) { const r = Math.min(n, 1064); o.push(0x68 | (r - 41) >> 7, (r - 41) & 127); n -= r; } else { o.push(0x40 + n - 1); n = 0; } } return o; };
  const RED = 0xF800, GREEN = 0x07E0, BLUE = 0x001F;
  function sendScreen() {
    for (let y = 0; y < 240; y++) {
      let tk;
      if (y >= 100 && y < 140) tk = [...lit(BLUE), ...run(79), ...lit(RED), ...run(79), hash(BLUE), ...run(79)];
      else tk = [...lit(y < 120 ? RED : GREEN), ...run(239)];
      deliver(frame(79, [0, 0, 0, y & 127, y >> 7, 240 & 127, 240 >> 7, 1, 0, 0, 0, 0, ...tk]));
    }
  }
  const ui43 = () => frame(43, [st.section, ...s0(st.page), st.layer]);
  const output = { id: "out1", name: "FM-1 MIDI", type: "output", state: "connected", connection: "closed",
    open() { this.connection = "open"; return Promise.resolve(this); }, close() { return Promise.resolve(this); },
    send(d) {
      const a = Array.from(d); sent.push(a);
      if (a[0] !== 0xF0) return;
      const cmd = a[4], args = a.slice(5, -1);
      if (cfg.silent) return;
      if (cmd === 1) deliver(frame(1, [...s0(cfg.version), 3, 100, 40, 64, 92, ...s0("ANALOG"), ...s0("-"), ...s0("PHASE")]));
      else if (cmd === 22) {
        const took = args[0] & cfg.watchBits, fresh = took & ~st.watch; st.watch = took;
        deliver(frame(22, [took]));
        if (fresh & 4) deliver(frame(40, [0, 0, 0, 0]));                 // (each bit asked anew: the state first)
        if (fresh & 32) deliver(ui43());
      } else if (cmd === 25) deliver(frame(25, [0]));
      else if (cmd === 27 && !args.length) deliver(frame(27, [st.sel, 6, ...[0, 1, 2, 3, 4, 5].flatMap((t) => [st.eng[t], st.pre[t], ...e14(100), 0, st.armed[t]])]));
      else if (cmd === 6 && args.length === 1) deliver(frame(6, [args[0], ...stepBytes(st.tr[st.sel][args[0]])]));
      else if (cmd === 30 && args.length === 2) deliver(frame(30, [args[0], args[1], ...stepBytes(st.tr[args[0]][args[1]])]));
      else if (cmd === 31 && args.length === 2) deliver(frame(31, [args[0], args[1], ...e14(st.p[args[0]][args[1]] | 0)]));
      else if (cmd === 10 && args.length === 1) { const n = NAMES[args[0]] || []; deliver(frame(10, [args[0], n.length, ...n.flatMap(s0), ...s0("OSC"), ...s0("-")])); }
      else if (cmd === 5) deliver(frame(5, [args[0], args[1], 0, ...e14(0), ...e14(127), ...e14(64), ...s0(args[1] === 20 ? "CUT" : "P" + args[1]), ...s0("")]));
      else if (cmd === 78 && cfg.screen) {
        const op = args[0];
        if (op === 1 || (op === 3 && st.screenOn)) { st.screenOn = true; sendScreen(); }
        if (op === 4) st.screenOn = false;
        deliver(frame(78, [op, 0, st.screenOn ? 1 : 0, 240 & 127, 240 >> 7, 240 & 127, 240 >> 7]));
      }
    } };
  window.__fm1 = {
    sent,
    screen(section, page) { st.section = SECTIONS.indexOf(section); st.page = page; deliver(ui43()); },   // (a button or SELECT moved it)
    menu() { st.page = "MENU"; deliver(ui43()); },
    hold(layer) { st.layer = UI_LAYERS.indexOf(layer); deliver(ui43()); },                              // (a button held: its layer)
    release() { st.layer = 0; deliver(ui43()); },
    param(scope, id, v) { deliver(frame(23, [scope, id, ...e14(v)])); },
    reload(engine, preset, track = st.sel) { st.sel = track; st.eng[track] = engine; st.pre[track] = preset; deliver(frame(24, [engine, preset, track])); },
    tap(i, lane) { st.tr[st.sel][i].hit ^= 1 << lane; deliver(frame(26, [i, st.sel])); },   // (a white key on the DRUM grid, lane picked)
    clear() { st.tr[st.sel].forEach((x) => Object.assign(x, { n: 0, time: 0, hit: 0 })); deliver(frame(24, [st.eng[st.sel], st.pre[st.sel], st.sel])); for (let i = 0; i < 16; i++) deliver(frame(26, [i, st.sel])); },
    /* step recording (ui_input.c seq_entry, ent_commit): n notes into step i, then its TIEs */
    write(i, n, len = 1) {
      st.tr[st.sel][i] = { n, time: 0, hit: 0 };
      for (let k = 1; k < len; k++) st.tr[st.sel][(i + k) % 16] = { n: 0, time: 1, hit: 0 };
      for (let k = 0; k < len; k++) deliver(frame(26, [(i + k) % 16, st.sel]));
    },
    clearStep(i) { st.tr[st.sel][i] = { n: 0, time: 0, hit: 0 }; deliver(frame(26, [i, st.sel])); },
    arm(on) { st.armed[st.sel] = on ? 1 : 0; },                                  // (REC: no push for it; TRACK tells it)
    scl(id, v) { for (let t = 0; t < 6; t++) if (st.eng[t] !== 10) st.p[t][id] = v; deliver(frame(23, [0, id, ...e14(v)])); },
    step(i) { deliver(frame(26, [i, st.sel])); },
    transport(playing) { deliver(frame(40, [playing, 0, 1, 0])); },
    punch(bits) { deliver(frame(41, [bits & 127, (bits >> 7) & 127, (bits >> 14) & 127, (bits >> 21) & 127, 0])); },
    note(n) { deliver([0x90, n, 100]); setTimeout(() => deliver([0x80, n, 0]), 30); },
  };
  if (cfg.emu) {                                                           // (web/emu/index-additive.html's window.jiantEmu)
    let on = false;
    window.jiantEmu = { on: () => on, sysex: (bytes) => output.send(bytes), listen: (f) => { listeners.add(f); return () => listeners.delete(f); } };
    window.__switchOn = () => { on = true; };
    return;
  }
  navigator.requestMIDIAccess = async () => ({ inputs: new Map([["in1", input]]), outputs: new Map([["out1", output]]), onstatechange: null, sysexEnabled: true });
  if (navigator.permissions) { const q = navigator.permissions.query.bind(navigator.permissions); navigator.permissions.query = (d) => (d && d.name === "midi" ? Promise.resolve({ state: "prompt" }) : q(d)); }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let failures = 0;
async function check(name, fn) {
  try { await fn(); console.log("  ok   " + name); }
  catch (e) { failures++; console.log("  FAIL " + name + "\n       " + String(e.message || e).split("\n")[0]); }
}

async function session(browser, cfg, body) {
  const ctx = await browser.newContext({ viewport: { width: 1360, height: 900 }, deviceScaleFactor: 1 });
  await ctx.addInitScript(fakeFm1, cfg);
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await page.goto(PAGE);
  await page.evaluate(() => localStorage.clear());
  await page.reload();
  try { await body(page); } finally {
    await check("no page errors", async () => assert.deepStrictEqual(errors.filter((e) => !(cfg.expect && cfg.expect.test(e))), []));
    await ctx.close();
  }
}
const goKey = (page, key) => page.evaluate((k) => go(flat.findIndex((s) => s.key === k)), key);
const title = (page) => page.textContent("#title");
const stepKey = (page) => page.evaluate(() => flat[pos].key);
const isOk = (page) => page.evaluate(() => run.ok);
const fm = (page, fn, ...a) => page.evaluate(fn, ...a);
const waitOk = (page) => page.waitForFunction(() => run.ok, null, { timeout: 1000 });
async function notOk(page, why) { await sleep(70); assert.strictEqual(await isOk(page), false, why); }

(async () => {
  const browser = await chromium.launch();

  console.log("JIANT FM V10.8.82: the screen pushes (WATCH 63)");
  await session(browser, { version: "JIANT V10.8.82", watchBits: 63, screen: true }, async (page) => {
    await check("starts on the first step, not connected", async () => {
      assert.strictEqual(await stepKey(page), "welcome.hello");
      assert.match(await page.textContent("#pill"), /연결 안 됨/);
      assert.match(await page.textContent("#status"), /읽어 보고/);
    });
    await check("every step with a control has its rule (screen and check)", async () => {
      const missing = await page.evaluate(() => flat.filter((s) => s.do && !RULES[s.key]).map((s) => s.key));
      assert.deepStrictEqual(missing, []);
    });
    await check("without a connection a step still names its screen and the way there", async () => {
      await goKey(page, "euclid.density");
      const w = await page.textContent("#where");
      assert.match(w, /SEQ › EUCLID/); assert.match(w, /가는 법/);
    });
    await goKey(page, "welcome.hello");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "0-not-connected.png") });
    await page.click("#connect");
    await page.waitForFunction(() => /연결됨/.test(document.getElementById("pill").textContent));
    await page.waitForFunction(() => ui.known, null, { timeout: 1500 });
    await check("connects: version, capabilities, the screen it is on, the selected track", async () => {
      assert.match(await page.textContent("#pill"), /JIANT V10\.8\.82/);
      const c = await page.evaluate(() => ({ ...caps }));
      assert.deepStrictEqual([c.link, c.watch, c.perf, c.ui], [true, true, true, true]);
      assert.deepStrictEqual(await page.evaluate(() => [ui.section, ui.page, ui.layer, dev.sel]), ["HOME", "ECOSYSTEM", "", 0]);
      assert.match(await page.textContent("#where"), /FM-1 지금\s*HOME › ECOSYSTEM/);
    });
    await check("only read-only commands were sent (TRACK only as a query)", async () => {
      const f = await page.evaluate(() => __fm1.sent.filter((a) => a[0] === 0xF0));
      for (const a of f) assert.ok([1, 5, 6, 10, 22, 25, 27, 30, 31, 78].includes(a[4]), `sent command ${a[4]}`);
      for (const a of f.filter((a) => a[4] === 6)) assert.strictEqual(a.length, 7, "STEP_GET takes the index alone");
      for (const a of f.filter((a) => a[4] === 27)) assert.strictEqual(a.length, 6, "TRACK with an argument would select a track");
    });
    await check("screen mirror decodes runs and table colours", async () => {
      await page.waitForFunction(() => scr.got, null, { timeout: 3000 });
      await sleep(150);
      const px = await page.evaluate(() => {
        const c = document.getElementById("scr").getContext("2d");
        const at = (x, y) => Array.from(c.getImageData(x, y, 1, 1).data.slice(0, 3));
        return { top: at(10, 10), bottom: at(10, 200), a: at(40, 120), b: at(120, 120), c: at(200, 120) };
      });
      assert.deepStrictEqual(px.top, [255, 0, 0]); assert.deepStrictEqual(px.bottom, [0, 255, 0]);
      assert.deepStrictEqual(px.a, [0, 0, 255]); assert.deepStrictEqual(px.b, [255, 0, 0]); assert.deepStrictEqual(px.c, [0, 0, 255]);
    });
    await check("the initial state pushes do not complete a step", async () => {
      await goKey(page, "gen.play");
      await notOk(page);
    });
    await goKey(page, "welcome.how");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "1-waiting-select.png") });
    await check("SELECT: a page change in the section completes it and moves on", async () => {
      await fm(page, () => __fm1.screen("HOME", "LIFE"));
      await waitOk(page);
      await page.waitForFunction(() => flat[pos].key === "welcome.emu", null, { timeout: 3000 });
    });
    await check("KNOB 1 step: SELECT (a page change) does not count", async () => {
      await goKey(page, "panel.knobs");
      assert.match(await page.textContent("#where"), /HOME › ECOSYSTEM/);
      await fm(page, () => __fm1.screen("HOME", "MACROS"));
      await notOk(page, "SELECT counted as KNOB 1");
      assert.match(await page.textContent("#status"), /SELECT로 페이지만 바뀌었어요/);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "2-select-is-not-a-knob.png") });
    });
    await check("KNOB 1 step: PRESETS and ALGORITHM (reloads) do not count", async () => {
      await fm(page, () => __fm1.reload(2, 5));
      await notOk(page, "PRESETS counted");
      await fm(page, () => __fm1.reload(3, 0, 1));
      await notOk(page, "ALGORITHM counted");
    });
    await check("KNOB 1 step: a knob on another screen does not count, and says where to go", async () => {
      await fm(page, () => __fm1.screen("SEQ", "STEP"));
      await fm(page, () => __fm1.param(0, 20, 70));
      await notOk(page, "a knob on SEQ counted for a HOME step");
      assert.match(await page.textContent("#status"), /HOME › ECOSYSTEM/);
      assert.match(await page.textContent("#where"), /아직 아니에요/);
    });
    await check("KNOB 1 step: a knob while a button is held (its layer) does not count", async () => {
      await fm(page, () => __fm1.screen("HOME", "ECOSYSTEM"));
      await fm(page, () => __fm1.hold("GLO"));
      await fm(page, () => __fm1.param(0, 20, 71));
      await notOk(page, "a layer's knob counted");
      await fm(page, () => __fm1.release());
    });
    await check("KNOB 1 step on HOME: another knob (by its parameter) does not count, and says which it was", async () => {
      assert.match(await page.textContent("#where"), /지금 여기예요/);
      assert.strictEqual(await page.evaluate(() => dev.engine), 3, "T2's engine from the reload (MATH: KNOB 1..4 = P_E1 P_E2 P_E3 P_REL)");
      await fm(page, () => __fm1.param(0, 117, 30));             // KNOB 2
      await notOk(page, "KNOB 2 counted as KNOB 1");
      assert.match(await page.textContent("#status"), /KNOB 2을\(를\) 돌렸어요/);
    });
    await check("KNOB 1 step on HOME: KNOB 1 completes it", async () => {
      await fm(page, () => __fm1.param(0, 116, 72));
      await waitOk(page);
    });
    await check("ALGORITHM is a reload with another track, PRESETS one with the same track", async () => {
      await goKey(page, "panel.algorithm");
      await fm(page, () => __fm1.reload(1, 7));                  // (same track: PRESETS)
      await notOk(page, "PRESETS counted as ALGORITHM");
      await fm(page, () => __fm1.reload(4, 0, 2));
      await waitOk(page);
      await goKey(page, "panel.presets");
      await fm(page, () => __fm1.reload(5, 0, 3));               // (another track: ALGORITHM)
      await notOk(page, "ALGORITHM counted as PRESETS");
      await fm(page, () => __fm1.reload(5, 1));
      await waitOk(page);
    });
    await check("a button step: done when the FM-1 gets to that section", async () => {
      await fm(page, () => __fm1.screen("HOME", "ECOSYSTEM"));
      await goKey(page, "panel.buttons");                        // SEQ
      await fm(page, () => __fm1.screen("EDIT", "OSC"));
      await notOk(page, "EDIT counted as SEQ");
      await fm(page, () => __fm1.screen("SEQ", "STEP"));
      await waitOk(page);
      await page.waitForFunction(() => flat[pos].key === "panel.keys", null, { timeout: 3000 });
    });
    await check("a screen step already there: done, but it waits for 다음", async () => {
      await goKey(page, "seq.roll");                             // SEQ › STEP: there already
      assert.strictEqual(await isOk(page), true);
      assert.match(await page.textContent("#status"), /이미 이 화면/);
      await sleep(1900);
      assert.strictEqual(await stepKey(page), "seq.roll");
    });
    await check("EUCLID density: a step change on STEP does not count, on EUCLID it does", async () => {
      await goKey(page, "euclid.density");
      await fm(page, () => __fm1.step(2));
      await notOk(page);
      await fm(page, () => __fm1.screen("SEQ", "EUCLID"));
      await notOk(page, "getting there is not the knob");
      await fm(page, () => __fm1.step(4));
      await waitOk(page);
    });
    await check("MENU: holding HOME", async () => {
      await goKey(page, "nav.menu");
      await fm(page, () => __fm1.menu());
      await waitOk(page);
      await fm(page, () => __fm1.screen("HOME", "ECOSYSTEM"));
    });
    await check("a key: E4 by its note (any octave)", async () => {
      await goKey(page, "sound.play");
      await fm(page, () => __fm1.note(62));                      // D4: no
      await notOk(page);
      await fm(page, () => __fm1.note(76));                      // E5: the same key with OCT+
      await waitOk(page);
    });
    await check("PLAY by the transport push", async () => {
      await goKey(page, "gen.play");
      await fm(page, () => __fm1.transport(1));
      await waitOk(page);
      await fm(page, () => __fm1.transport(0));
    });
    await check("GLO+G4: a change before the hold does not count, nor the hold alone", async () => {
      await goKey(page, "gen.undo");
      await fm(page, () => __fm1.reload(2, 3));
      await notOk(page);
      await fm(page, () => __fm1.hold("GLO"));
      await notOk(page, "holding GLO alone is not the combo");
      assert.deepStrictEqual(await page.evaluate(() => run.chips.map((c) => c.done)), [true, false]);
      await page.waitForFunction(() => !document.getElementById("scrwait").checkVisibility());
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "3-combo-half.png") });
    });
    await check("GLO+G4: the change while GLO is held completes it", async () => {
      await fm(page, () => __fm1.reload(2, 4));
      await waitOk(page);
      await fm(page, () => __fm1.release());
    });
    await check("SEQ+G5: just after the hold's release counts, long after does not", async () => {
      await goKey(page, "seq.clear");
      await fm(page, () => __fm1.hold("SEQ"));
      await fm(page, () => __fm1.release());
      await sleep(30);
      await page.evaluate(() => { layerLeft.SEQ = Date.now() - 10000; });
      await fm(page, () => __fm1.step(3));
      await notOk(page, "a step change 10 s after the hold counted");
      await page.evaluate(() => { layerLeft.SEQ = Date.now(); });
      await fm(page, () => __fm1.step(3));
      await waitOk(page);
    });
    await check("FX+F3 (punch-in) by the PUNCH push", async () => {
      await goKey(page, "mix.punch");
      await fm(page, () => __fm1.punch(1 << 3));
      await notOk(page, "punch without the FX layer");
      await fm(page, () => __fm1.hold("FX"));
      await fm(page, () => __fm1.punch(1 << 3));
      await waitOk(page);
      await fm(page, () => __fm1.release());
    });
    await check("LFO+KNOB 1 through the macro layer", async () => {
      await goKey(page, "mod.macros");
      await fm(page, () => __fm1.hold("MACRO"));
      await fm(page, () => __fm1.param(0, 49, 10));
      await waitOk(page);
      await fm(page, () => __fm1.release());
    });
    await check("GLO+SELECT tempo: only the tempo counts", async () => {
      await goKey(page, "mix.tempo");
      await fm(page, () => __fm1.hold("GLO"));
      await fm(page, () => __fm1.param(0, 20, 3));
      await notOk(page, "a track parameter counted as the tempo");
      await fm(page, () => __fm1.param(1, 0, 128));
      await waitOk(page);
      await fm(page, () => __fm1.release());
    });
    await check("PRESETS on SEQ opens PHRASES (its page has no name)", async () => {
      await fm(page, () => __fm1.screen("SEQ", "STEP"));
      await goKey(page, "seq.patterns");
      await fm(page, () => __fm1.screen("SEQ", ""));
      await waitOk(page);
    });
    await check("a step that can't be checked says so and does not complete", async () => {
      await goKey(page, "panel.master");
      assert.match(await page.textContent("#todo"), /확인 불가/);
      assert.match(await page.textContent("#status"), /확인할 수 없어요/);
      await fm(page, () => __fm1.param(0, 20, 9));
      await notOk(page);
    });
    await check("an outdated step says what V10.8.82 has instead", async () => {
      await goKey(page, "euclid.mutate");
      assert.strictEqual(await page.isVisible("#note"), true);
      assert.match(await page.textContent("#note"), /V10\.8\.82 기준/);
    });
    await check("bonus: it is the last chapter", async () => {
      assert.deepStrictEqual(await page.evaluate(() => [DATA.chapters.at(-2).id, DATA.chapters.at(-1).id, flat.at(-1).key]),
        ["controlla", "controlla2", "controlla.more"]);
      assert.strictEqual(await page.evaluate(() => Object.keys(DATA.shots).includes("pg_tape")), true, "the bonus's own screens not built in");
    });
    await check("bonus: a DRUM-X track (by its engine), not just any track", async () => {
      await fm(page, () => __fm1.reload(5, 0, 1));               // T2: VOICE
      await goKey(page, "controlla.track");
      await notOk(page, "VOICE taken as DRUM-X");
      await fm(page, () => __fm1.reload(10, 0, 0));              // T1: DRUM-X
      await waitOk(page);
    });
    await check("bonus: the tempo counts only near 78 (75-82)", async () => {
      await goKey(page, "controlla.tempo");
      await fm(page, () => __fm1.hold("GLO"));
      await fm(page, () => __fm1.param(1, 0, 94));
      await notOk(page, "94 BPM counted");
      await fm(page, () => __fm1.param(1, 0, 80));
      await waitOk(page);
      await fm(page, () => __fm1.release());
    });
    await check("bonus: REC+F3 clears", async () => {
      await goKey(page, "controlla.clear");
      await fm(page, () => __fm1.hold("REC"));
      await fm(page, () => __fm1.clear());
      await waitOk(page);
      await fm(page, () => __fm1.release());
    });
    await check("bonus: the kick read from the grid: a wrong lane says so, the right steps complete it", async () => {
      await fm(page, () => __fm1.screen("SEQ", "STEP"));
      await goKey(page, "controlla.kick");
      await sleep(150);                                          // (the grid read: 16 STEP_GET)
      await fm(page, () => __fm1.tap(0, 2));                     // CLAP on step 1: the lane not picked
      await sleep(100);
      assert.strictEqual(await isOk(page), false);
      assert.match(await page.textContent("#status"), /CLAP이\(가\) 켜졌어요/);
      await fm(page, () => __fm1.tap(0, 2));                     // (off again)
      await fm(page, () => __fm1.tap(0, 0));
      await fm(page, () => __fm1.tap(3, 0));                     // a kick too many: step 4
      await fm(page, () => __fm1.tap(7, 0));
      await fm(page, () => __fm1.tap(10, 0));
      await sleep(150);
      assert.strictEqual(await isOk(page), false, "an extra kick on step 4 passed");
      assert.match(await page.textContent("#todo"), /스텝 4 빼기/);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "6-bonus-kick.png") });
      await fm(page, () => __fm1.tap(3, 0));
      await waitOk(page);
    });
    await check("bonus: a lane step already on the grid is done at once, and waits", async () => {
      await page.evaluate(() => { __fm1.tap(4, 1); __fm1.tap(12, 1); });
      await sleep(100);
      await goKey(page, "controlla.snare");
      await page.waitForFunction(() => run.ok && run.already, null, { timeout: 1500 });
    });
    await check("bonus: swing is SEQ held + its KNOB 3 (P_SSWING), not another knob", async () => {
      await goKey(page, "controlla.swing");
      await fm(page, () => __fm1.hold("SEQ"));
      await fm(page, () => __fm1.param(0, 29, 16));              // KNOB 1: LEN
      await notOk(page, "LEN counted as SWING");
      await fm(page, () => __fm1.param(0, 31, 20));
      await waitOk(page);
      await fm(page, () => __fm1.release());
    });
    await check("bonus 2: T2 by the track ALGORITHM picks", async () => {
      await goKey(page, "controlla.t2");
      await notOk(page, "T1 taken as T2");
      await fm(page, () => __fm1.reload(5, 0, 1));
      await waitOk(page);
    });
    await check("bonus 2: the key read from the FM-1: ROOT D#, SCALE MIN, QUANT WHITE", async () => {
      await goKey(page, "controlla.key");
      await sleep(150);
      assert.match(await page.textContent("#todo"), /ROOT.*D#.*지금 C/);
      await fm(page, () => { __fm1.scl(25, 3); __fm1.scl(26, 1); __fm1.scl(27, 2); });
      await notOk(page, "MAJ taken as MIN");
      await sleep(150);
      assert.match(await page.textContent("#todo"), /MIN · 지금 MAJ/);
      await fm(page, () => __fm1.scl(26, 2));
      await waitOk(page);
    });
    await check("bonus 2: the bass by its preset's name (NAMES), on T2", async () => {
      await goKey(page, "controlla.bass");
      await sleep(150);
      assert.match(await page.textContent("#todo"), /이름에 BASS · CHOIR/);
      await fm(page, () => __fm1.reload(0, 0, 1));               // ANALOG SAW LEAD
      await notOk(page, "SAW LEAD taken as a bass");
      await fm(page, () => __fm1.reload(0, 7, 1));               // .. SUB BASS
      await waitOk(page);
    });
    await check("bonus 2: T2 cleared: read, not guessed; a track already empty is done", async () => {
      await fm(page, () => __fm1.screen("SEQ", "STEP"));
      await goKey(page, "controlla.bassclear");
      await notOk(page, "a T2 with a note taken as empty");
      await fm(page, () => { __fm1.hold("REC"); __fm1.clear(); __fm1.release(); });
      await page.waitForFunction(() => run.ok && !run.already, null, { timeout: 1500 });
      await goKey(page, "controlla.bassclear");
      await page.waitForFunction(() => run.ok && run.already, null, { timeout: 1500 });
    });
    await check("bonus 2: the bass notes: REC armed, steps 1 8 11 only, REC off", async () => {
      await goKey(page, "controlla.bassnotes");
      await fm(page, () => __fm1.transport(1));
      await page.waitForFunction(() => /멈춘 상태에서만/.test(document.getElementById("status").textContent), null, { timeout: 1500 });
      await fm(page, () => __fm1.transport(0));
      await sleep(150);
      await fm(page, () => { __fm1.arm(1); __fm1.write(0, 1); __fm1.write(3, 1); __fm1.write(7, 1); __fm1.write(10, 1); });
      await page.waitForFunction(() => /스텝 4에도 음이 있어요/.test(document.getElementById("status").textContent), null, { timeout: 1500 });
      assert.strictEqual(await isOk(page), false);
      await fm(page, () => __fm1.clearStep(3));
      await sleep(250);
      assert.strictEqual(await isOk(page), false, "done while REC still armed");
      assert.match(await page.textContent("#todo"), /T2 스텝 1·8·11쓰기 ✓/);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "7-bonus-bass.png") });
      await fm(page, () => __fm1.arm(0));                        // (no push: the 2 s read tells it)
      await page.waitForFunction(() => run.ok, null, { timeout: 3500 });
    });
    await check("bonus 2: the EP on T3, its chords on 1 and 9, long enough", async () => {
      await goKey(page, "controlla.ep");
      await fm(page, () => __fm1.reload(12, 1, 2));              // FM6 BELL: not an EP
      await notOk(page, "BELL taken as an EP");
      await fm(page, () => __fm1.reload(12, 0, 2));              // TINE EP
      await waitOk(page);
      await goKey(page, "controlla.chords");
      await fm(page, () => { __fm1.arm(1); __fm1.write(0, 4, 8); __fm1.write(8, 1); });
      await page.waitForFunction(() => /스텝 9은\(는\) 음이 하나예요/.test(document.getElementById("status").textContent), null, { timeout: 1500 });
      await fm(page, () => __fm1.write(8, 4, 2));
      await page.waitForFunction(() => /스텝 9의 코드가 짧아요/.test(document.getElementById("status").textContent), null, { timeout: 1500 });
      assert.strictEqual(await isOk(page), false);
      await fm(page, () => { __fm1.write(8, 4, 8); __fm1.arm(0); });
      await page.waitForFunction(() => run.ok, null, { timeout: 3500 });
    });
    await check("bonus 2: the filter is T3's EDIT › FILTER KNOB 2 turned down", async () => {
      await goKey(page, "controlla.filter");
      await fm(page, () => __fm1.screen("EDIT", "FILTER"));
      await fm(page, () => __fm1.param(0, 113, 120));
      await notOk(page, "a cutoff still open counted");
      await fm(page, () => __fm1.param(0, 114, 40));             // KNOB 3: RES
      await notOk(page, "RES counted as CUT");
      await fm(page, () => __fm1.reload(3, 7, 3));               // T4
      await fm(page, () => __fm1.param(0, 113, 60));
      await notOk(page, "T4's filter counted for T3");
      await fm(page, () => __fm1.reload(12, 0, 2));
      await fm(page, () => __fm1.param(0, 113, 60));
      await waitOk(page);
    });
    await check("bonus 2: the reverb send on FX › SENDS, not the delay", async () => {
      await goKey(page, "controlla.space");
      await fm(page, () => __fm1.screen("FX", "SENDS"));
      await fm(page, () => __fm1.param(0, 35, 30));
      await notOk(page, "DLY counted as REV");
      await fm(page, () => __fm1.param(0, 36, 50));
      await waitOk(page);
    });
    await check("bonus: TAPE is told by its page, its knobs can't be", async () => {
      await goKey(page, "controlla.tape");
      await fm(page, () => __fm1.screen("FX", "TAPE"));
      await sleep(80);
      assert.match(await page.textContent("#where"), /지금 여기예요/);
      assert.match(await page.textContent("#todo"), /확인 불가/);
      assert.strictEqual(await isOk(page), false);
      await fm(page, () => __fm1.screen("SEQ", "STEP"));
    });
    await check("still only read-only commands, the grid's reads included", async () => {
      const f = await page.evaluate(() => __fm1.sent.filter((a) => a[0] === 0xF0));
      assert.ok(f.some((a) => a[4] === 6), "no STEP_GET sent");
      for (const a of f) assert.ok([1, 5, 6, 10, 22, 25, 27, 30, 31, 78].includes(a[4]), `sent command ${a[4]}`);
      for (const a of f.filter((a) => a[4] === 6)) assert.strictEqual(a.length, 7, "STEP_GET takes the index alone");
      for (const a of f.filter((a) => a[4] === 27)) assert.strictEqual(a.length, 6, "TRACK with an argument would select a track");
      for (const a of f.filter((a) => a[4] === 30 || a[4] === 31)) assert.strictEqual(a.length, 8, "TRACK_STEP / TRACK_PARAM with a value would write it");
      for (const a of f.filter((a) => a[4] === 10)) assert.strictEqual(a.length, 7, "NAMES takes the engine alone");
      assert.ok(f.some((a) => a[4] === 30) && f.some((a) => a[4] === 31) && f.some((a) => a[4] === 10), "the probes' reads not sent");
    });
    await check("the monitor names a parameter by DESC", async () => {
      await page.click("#mon summary");
      await fm(page, () => __fm1.param(0, 20, 99));
      await page.waitForFunction(() => /CUT = 99/.test(document.getElementById("log").textContent), null, { timeout: 1500 });
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "4-monitor.png"), fullPage: true });
    });
    await check("progress is kept across a reload", async () => {
      const before = await page.evaluate(() => [pos, done.size]);
      await page.reload();
      const after = await page.evaluate(() => [pos, done.size]);
      assert.deepStrictEqual(after, before);
    });
  });

  const EMU = "https://juanjiant-bit.github.io/JIANT/emu/";
  console.log("the emulator: JIANT's page in a frame (a stand-in for its firmware), joined as an FM-1");
  await session(browser, { none: true }, async (page) => {
    const asked = [];
    await page.route(EMU + "**", (r) => {
      const u = r.request().url(); asked.push(u);
      const cors = { "access-control-allow-origin": "*" };
      if (u === EMU) return r.fulfill({ status: 200, headers: { ...cors, "content-type": "text/html" }, body: `<!DOCTYPE html><html><head><meta charset="utf-8">
        <title>JIANT FM emulator</title></head><body><main><p class="keys" id="edition-info">JIANT FM</p><div id="device" style="width:100%;aspect-ratio:1000/624;background:#222">
        <div id="start"><button id="go" type="button" onclick="__switchOn();this.hidden=true">Switch on</button></div></div>
        <p class="kofi">Ko-fi</p><footer>GPL-3.0</footer></main><script src="device.js"></script></body></html>` });
      if (u === EMU + "device.js") return r.fulfill({ status: 200, headers: { ...cors, "content-type": "text/javascript" },
        body: `(${fakeFm1.toString()})(${JSON.stringify({ version: "JIANT V10.8.96", watchBits: 63, emu: true })});` });
      return r.fulfill({ status: 404, headers: cors, body: "" });
    });
    await check("에뮬레이터로 하기: JIANT's page in a frame of this page, its files from its site (a <base>)", async () => {
      await page.click("#emubtn");
      await page.waitForFunction(() => document.body.classList.contains("emumode") && emu.loaded, null, { timeout: 3000 });
      assert.ok(asked.includes(EMU + "device.js"), "the page's own script not loaded from the site: " + asked.join(" "));
      const fr = page.frame({ url: /srcdoc/ }) || page.frames().find((f) => f !== page.mainFrame());
      assert.strictEqual(await fr.evaluate(() => getComputedStyle(document.querySelector(".kofi")).display), "none");
      assert.match(await page.textContent("#emustat"), /Switch on/);
      assert.strictEqual(await page.isHidden(".screens"), true);
    });
    await check("Switch on in the frame: joined as an FM-1, its screen told, no MIDI keys claimed", async () => {
      await page.frameLocator("#emuframe").locator("#go").click();
      await page.waitForFunction(() => /에뮬레이터/.test(document.getElementById("pill").textContent) && ui.known, null, { timeout: 3000 });
      assert.match(await page.textContent("#pill"), /V10\.8\.96 \(에뮬레이터\)/);
      assert.match(await page.textContent("#emustat"), /V10\.8\.82 기준/);
      const c = await page.evaluate(() => ({ ...caps }));
      assert.deepStrictEqual([c.link, c.watch, c.ui, c.notes, c.screen], [true, true, true, false, false]);
    });
    await check("the controlla bonus on the emulator: the kick read from its grid", async () => {
      await page.click("#emubonus");
      assert.strictEqual(await page.evaluate(() => flat[pos].key), "controlla.intro");
      const fr = page.frames().find((f) => f !== page.mainFrame());
      await fr.evaluate(() => __fm1.screen("SEQ", "STEP"));
      await page.evaluate(() => go(flat.findIndex((s) => s.key === "controlla.kick")));
      await sleep(200);
      await fr.evaluate(() => { __fm1.tap(0, 0); __fm1.tap(7, 0); __fm1.tap(10, 0); });
      await page.waitForFunction(() => run.ok, null, { timeout: 1500 });
    });
    await check("the bass notes on the emulator: T2's steps by TRACK_STEP", async () => {
      const fr = page.frames().find((f) => f !== page.mainFrame());
      await fr.evaluate(() => __fm1.reload(0, 7, 1));
      await page.evaluate(() => go(flat.findIndex((s) => s.key === "controlla.bassnotes")));
      await sleep(150);
      await fr.evaluate(() => { __fm1.clear(); __fm1.arm(1); __fm1.write(0, 1); __fm1.write(7, 1); __fm1.write(10, 1); __fm1.arm(0); });
      await page.waitForFunction(() => run.ok, null, { timeout: 3500 });
      const sent = await fr.evaluate(() => __fm1.sent.filter((a) => a[0] === 0xF0).map((a) => a[4]));
      for (const c of sent) assert.ok([1, 5, 6, 10, 22, 25, 27, 30, 31].includes(c), `sent command ${c}`);
      assert.ok(!sent.includes(78), "SCREEN sent to the emulator");
    });
    await check("the mode is kept across a reload; 닫기 gives the FM-1 layout back", async () => {
      await page.reload();
      await page.waitForFunction(() => document.body.classList.contains("emumode") && emu.loaded, null, { timeout: 3000 });
      await page.click("#emubtn");
      assert.strictEqual(await page.evaluate(() => document.body.classList.contains("emumode")), false);
      assert.strictEqual(await page.isHidden("#emuwrap"), true);
      assert.strictEqual(await page.isVisible(".screens"), true);
      assert.match(await page.textContent("#pill"), /연결 안 됨/);
    });
  });

  console.log("the emulator's site out of reach");
  await session(browser, { none: true, expect: /^Failed to load resource: net::ERR_INTERNET_DISCONNECTED$/ }, async (page) => {
    await page.route(EMU + "**", (r) => r.abort("internetdisconnected"));
    await check("says so, with the site's link, and the steps still go by 다음", async () => {
      await page.click("#emubtn");
      await page.waitForFunction(() => /불러오지 못했어요/.test(document.getElementById("emustat").textContent), null, { timeout: 3000 });
      assert.match(await page.innerHTML("#notice"), /juanjiant-bit\.github\.io\/JIANT\/emu\//);
      await page.click("#emubtn");
    });
  });

  const JIANT = process.env.JIANT || path.resolve(__dirname, "..", "..", "juanjiant-bit", "jiant");
  const fs = require("fs");
  if (fs.existsSync(path.join(JIANT, "web", "emu", "index-additive.html"))) {
    console.log("JIANT's own emulator page (web/emu/index-additive.html, no firmware here) in the frame");
    await session(browser, { none: true }, async (page) => {
      const types = { html: "text/html", js: "text/javascript", woff: "font/woff", txt: "text/plain" };
      await page.route(EMU + "**", (r) => {
        const rel = r.request().url().slice(EMU.length).split("?")[0] || "index-additive.html";
        const file = path.join(JIANT, "web", rel === "fm1backup.js" ? "" : "emu", rel);
        if (rel === "felucca.wasm" || !fs.existsSync(file)) return r.fulfill({ status: 404, headers: { "access-control-allow-origin": "*" }, body: "" });
        let body = fs.readFileSync(file);
        if (rel === "index-additive.html") body = body.toString().replace(/@VERSION@/g, "V10.8.96").replace(/@PREVIEW@/g, "");
        return r.fulfill({ status: 200, headers: { "access-control-allow-origin": "*", "content-type": types[rel.split(".").pop()] || "application/octet-stream" }, body });
      });
      await page.route("https://fonts.googleapis.com/**", (r) => r.abort());
      await check("its page runs in the frame and offers jiantEmu (off until switched on)", async () => {
        await page.click("#emubtn");
        await page.waitForFunction(() => emu.loaded, null, { timeout: 4000 });
        await sleep(300);
        const r = await page.evaluate(() => { const w = $("emuframe").contentWindow; return { api: !!w.jiantEmu, on: w.jiantEmu && w.jiantEmu.on(), go: !!w.document.getElementById("go"), base: w.document.baseURI }; });
        assert.deepStrictEqual(r, { api: true, on: false, go: true, base: EMU });
        assert.ok(await page.evaluate(() => $("emuframe").offsetHeight > 300), "the frame not fitted to the panel");
        if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "8-emulator.png") });
      });
    });
  }

  console.log("an older JIANT FM: no screen pushes, no screen mirror (WATCH 31)");
  await session(browser, { version: "JIANT V10.7.30", watchBits: 31, screen: false }, async (page) => {
    await page.click("#connect");
    await page.waitForFunction(() => /연결됨/.test(document.getElementById("pill").textContent));
    await sleep(1100);                                           // (the screen query's timeout)
    await check("no ui capability, no mirror", async () => {
      const c = await page.evaluate(() => ({ ...caps }));
      assert.strictEqual(c.ui, false); assert.strictEqual(c.screen, false);
      assert.strictEqual(await page.isHidden("#livefig"), true);
    });
    await check("a button step says it can't be checked", async () => {
      await goKey(page, "panel.buttons");
      assert.match(await page.textContent("#status"), /확인할 수 없어요/);
      assert.match(await page.textContent("#todo"), /확인 불가/);
      assert.match(await page.textContent("#where"), /화면 정보를 보내지 않아요/);
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "5-old-firmware.png") });
    });
    await check("knobs still work by CHANGED (the screen unknown)", async () => {
      await goKey(page, "panel.knobs");
      await page.evaluate(() => __fm1.param(0, 20, 50));
      await waitOk(page);
    });
    await check("a combo whose hold can't be seen completes on its key", async () => {
      await goKey(page, "mix.tempo");                            // GLO+SELECT
      await page.evaluate(() => __fm1.param(1, 0, 125));
      await waitOk(page);
    });
  });

  console.log("a device that does not answer SysEx (not JIANT)");
  await session(browser, { version: "", watchBits: 0, screen: false, silent: true }, async (page) => {
    await page.click("#connect");
    await page.waitForFunction(() => /연결됨/.test(document.getElementById("pill").textContent), null, { timeout: 5000 });
    await check("says so, and still checks keys", async () => {
      assert.match(await page.textContent("#notice"), /SysEx에 답하지 않아요/);
      await goKey(page, "sound.play");
      await page.evaluate(() => __fm1.note(64));
      await page.waitForFunction(() => run.ok, null, { timeout: 1000 });
    });
  });

  await browser.close();
  console.log(failures ? `\n${failures} failed` : "\nall passed");
  process.exit(failures ? 1 : 0);
})();
