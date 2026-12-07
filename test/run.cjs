// SPDX-License-Identifier: GPL-3.0-only
// Drives dist/jiant-live-tutorial.html in Chromium against a simulated FM-1 (a Web MIDI stand-in that answers as
// JIANT FM's editor protocol does: INFO, WATCH, PING, DESC, SCREEN and the pushes 23 24 26 40 41 42 43).
//   node test/run.cjs [--shots DIR]
const { chromium } = require("playwright");
const path = require("path");
const assert = require("assert");

const PAGE = "file://" + path.resolve(__dirname, "..", "dist", "jiant-live-tutorial.html");
const SHOTS = process.argv.includes("--shots") ? process.argv[process.argv.indexOf("--shots") + 1] : null;

/* runs in the page before its own script: the simulated FM-1 */
function fakeFm1(cfg) {
  const UI_BUTTONS = ["FX", "SCL", "ENV", "LFO", "EDIT", "GLO", "HOME", "SAVE", "ARP", "SEQ", "PLAY", "REC", "OCT-", "OCT+"];
  const UI_LAYERS = ["", "FX", "GLO", "SCL", "EDIT", "SEQ", "REC", "SAVE", "MACRO"];
  const frame = (cmd, a = []) => [0xF0, 0x7D, 0x46, 0x4C, cmd, ...a, 0xF7];
  const s0 = (s) => [...s].map((c) => c.charCodeAt(0)).concat(0);
  const e14 = (v) => [(v + 8192) & 127, (v + 8192) >> 7];
  const input = { id: "in1", name: "FM-1 MIDI", type: "input", state: "connected", connection: "closed", onmidimessage: null,
    open() { this.connection = "open"; return Promise.resolve(this); }, close() { return Promise.resolve(this); },
    addEventListener() {}, removeEventListener() {} };
  const deliver = (bytes) => setTimeout(() => input.onmidimessage && input.onmidimessage({ data: Uint8Array.from(bytes) }), 1);
  const st = { section: 0, page: "HOME", layer: 0, knobs: ["CUT", "RES", "ENV", "TYPE"], screenOn: false, watch: 0 };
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
  const ui43 = (button) => frame(43, [st.section, ...s0(st.page), st.layer, button, ...st.knobs.flatMap(s0)]);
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
        if (fresh & 32) deliver(ui43(127));
      } else if (cmd === 25) deliver(frame(25, [0]));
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
    press(name, { layer, page, section } = {}) {               // a button down (and what it opens)
      const b = UI_BUTTONS.indexOf(name);
      if (layer !== undefined) st.layer = UI_LAYERS.indexOf(layer);
      if (page !== undefined) st.page = page;
      if (section !== undefined) st.section = section;
      deliver(ui43(b));
    },
    release(name) { st.layer = 0; deliver(ui43(UI_BUTTONS.indexOf(name) | 64)); },
    page(p, section) { st.page = p; if (section !== undefined) st.section = section; deliver(ui43(127)); },
    param(scope, id, v) { deliver(frame(23, [scope, id, ...e14(v)])); },
    reload(engine, preset, track) { deliver(frame(24, [engine, preset, track])); },
    step(i) { deliver(frame(26, [i, 0])); },
    transport(playing) { deliver(frame(40, [playing, 0, 1, 0])); },
    punch(bits) { deliver(frame(41, [bits & 127, (bits >> 7) & 127, (bits >> 14) & 127, (bits >> 21) & 127, 0])); },
    note(n) { deliver([0x90, n, 100]); setTimeout(() => deliver([0x80, n, 0]), 30); },
  };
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
    await check("no page errors", async () => assert.deepStrictEqual(errors, []));
    await ctx.close();
  }
}
const goKey = (page, key) => page.evaluate((k) => go(flat.findIndex((s) => s.key === k)), key);
const title = (page) => page.textContent("#title");
const stepKey = (page) => page.evaluate(() => flat[pos].key);
const isOk = (page) => page.evaluate(() => run.ok);

(async () => {
  const browser = await chromium.launch();

  console.log("JIANT FM with button and page pushes (WATCH 63)");
  await session(browser, { version: "JIANT V10.8.82", watchBits: 63, screen: true }, async (page) => {
    await check("starts on the first step, not connected", async () => {
      assert.strictEqual(await stepKey(page), "welcome.hello");
      assert.match(await page.textContent("#pill"), /연결 안 됨/);
      assert.match(await page.textContent("#status"), /읽어 보고/);
    });
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "0-not-connected.png") });
    await page.click("#connect");
    await page.waitForFunction(() => /연결됨/.test(document.getElementById("pill").textContent));
    await check("connects: version, capabilities", async () => {
      assert.match(await page.textContent("#pill"), /JIANT V10\.8\.82/);
      const caps = await page.evaluate(() => ({ ...caps }));
      assert.deepStrictEqual([caps.link, caps.watch, caps.perf, caps.ui], [true, true, true, true]);
    });
    await check("only read-only commands were sent", async () => {
      const cmds = await page.evaluate(() => [...new Set(__fm1.sent.filter((a) => a[0] === 0xF0).map((a) => a[4]))]);
      for (const c of cmds) assert.ok([1, 5, 22, 25, 78].includes(c), `sent command ${c}`);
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
      await sleep(100);
      assert.strictEqual(await isOk(page), false);
    });
    await page.click("#next");   // gen.play -> gen.again; back to test
    await goKey(page, "welcome.how");
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "1-waiting-select.png") });
    await check("SELECT: a page change on the FM-1 completes it and moves on", async () => {
      await page.evaluate(() => __fm1.page("FILTER"));
      await page.waitForFunction(() => run.ok || flat[pos].key !== "welcome.how", null, { timeout: 1000 });
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "2-done-select.png") });
      await page.waitForFunction(() => flat[pos].key === "welcome.emu", null, { timeout: 3000 });
    });
    await check("a button press alone does not count as turning a knob", async () => {
      await goKey(page, "panel.knobs");                          // KNOB 1
      await page.evaluate(() => __fm1.press("SEQ", { page: "PATTERN", section: 2 }));
      await sleep(80);
      assert.strictEqual(await isOk(page), false);
      await page.evaluate(() => __fm1.param(0, 20, 71));
      await page.waitForFunction(() => run.ok, null, { timeout: 1000 });
    });
    await check("the right button: SEQ (not a release left from the step before, not another button)", async () => {
      await goKey(page, "panel.buttons");                        // SEQ
      await page.evaluate(() => __fm1.release("SEQ"));           // (SEQ was still held from the step before)
      await sleep(60);
      assert.strictEqual(await isOk(page), false, "a release should not count");
      await page.evaluate(() => __fm1.press("EDIT"));
      await sleep(60);
      assert.strictEqual(await isOk(page), false, "EDIT should not count");
      await page.evaluate(() => __fm1.press("SEQ"));
      await page.waitForFunction(() => run.ok, null, { timeout: 1000 });
      await page.evaluate(() => { __fm1.release("EDIT"); __fm1.release("SEQ"); });
      await sleep(30);
    });
    await check("a key: E4 by its note (any octave)", async () => {
      await goKey(page, "sound.play");                           // E4
      await page.evaluate(() => __fm1.note(62));                 // D4: no
      await sleep(60);
      assert.strictEqual(await isOk(page), false);
      await page.evaluate(() => __fm1.note(76));                 // E5: the same key with OCT+
      await page.waitForFunction(() => run.ok, null, { timeout: 1000 });
    });
    await check("PLAY by the transport push", async () => {
      await goKey(page, "gen.play");
      await page.evaluate(() => __fm1.transport(1));
      await page.waitForFunction(() => run.ok, null, { timeout: 1000 });
    });
    await check("combo GLO+G4: the key before the hold does not count", async () => {
      await page.evaluate(() => __fm1.transport(0));
      await goKey(page, "gen.undo");
      await page.evaluate(() => __fm1.reload(2, 3, 0));          // something changes, GLO not held
      await sleep(60);
      assert.strictEqual(await isOk(page), false);
      await page.evaluate(() => __fm1.press("GLO", { layer: "GLO" }));
      await sleep(60);
      assert.strictEqual(await isOk(page), false, "holding GLO alone is not the combo");
      assert.deepStrictEqual(await page.evaluate(() => run.got), [true, false], "only GLO shown as done");
      await page.waitForFunction(() => !document.getElementById("scrwait").checkVisibility());
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "3-combo-half.png") });
    });
    await check("combo GLO+G4: the key while GLO is held completes it", async () => {
      await page.evaluate(() => __fm1.reload(2, 4, 0));
      await page.waitForFunction(() => run.ok, null, { timeout: 1000 });
      await page.evaluate(() => __fm1.release("GLO"));
    });
    await check("combo told at the hold's release just after the key", async () => {
      await goKey(page, "seq.clear");                            // SEQ+G5
      assert.strictEqual(await page.evaluate(() => held.size), 0, "no button left held");
      await page.evaluate(() => __fm1.step(3));                  // the key (a step cleared), the hold not told yet
      await sleep(60);
      assert.strictEqual(await isOk(page), false);
      await page.evaluate(() => __fm1.release("SEQ"));
      await page.waitForFunction(() => run.ok, null, { timeout: 1000 });
    });
    await check("combo FX+F3 (punch-in) by the PUNCH push", async () => {
      await goKey(page, "mix.punch");
      await page.evaluate(() => __fm1.press("FX", { layer: "FX" }));
      await page.evaluate(() => __fm1.punch(1 << 3));
      await page.waitForFunction(() => run.ok, null, { timeout: 1000 });
      await page.evaluate(() => __fm1.release("FX"));
    });
    await check("combo LFO+KNOB 1 through the macro layer", async () => {
      await goKey(page, "mod.macros");
      await page.evaluate(() => __fm1.press("LFO", { layer: "MACRO" }));
      await page.evaluate(() => __fm1.param(0, 49, 10));
      await page.waitForFunction(() => run.ok, null, { timeout: 1000 });
      await page.evaluate(() => __fm1.release("LFO"));
    });
    await check("REC by the button", async () => {
      await goKey(page, "seq.steprec");
      await page.evaluate(() => __fm1.press("REC", { layer: "REC" }));
      await page.waitForFunction(() => run.ok, null, { timeout: 1000 });
    });
    await check("the monitor names a parameter by DESC", async () => {
      await page.click("#mon summary");
      await page.evaluate(() => __fm1.param(0, 20, 99));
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

  console.log("an older JIANT FM: no button pushes, no screen mirror (WATCH 31)");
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
      if (SHOTS) await page.screenshot({ path: path.join(SHOTS, "5-old-firmware.png") });
    });
    await check("knobs still work by CHANGED", async () => {
      await goKey(page, "panel.knobs");
      await page.evaluate(() => __fm1.param(0, 20, 50));
      await page.waitForFunction(() => run.ok, null, { timeout: 1000 });
    });
    await check("a combo whose hold can't be seen completes on its key", async () => {
      await goKey(page, "mix.tempo");                            // GLO+SELECT
      await page.evaluate(() => __fm1.param(1, 0, 125));
      await page.waitForFunction(() => run.ok, null, { timeout: 1000 });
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
