#!/usr/bin/env node
// End-to-end checks for the Training log, run in headless Chromium.
//
//   npm install --no-save playwright@1.63.0 && npx playwright install chromium
//   node tests/app.test.js
//
// Starts its own static server for the repo, so no other setup is needed.
// Exits with code 1 if any check fails. GitHub Actions runs it on every push.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const ROOT = path.join(__dirname, "..");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2" };
const WIDTHS = [[320, 568], [375, 667], [430, 932]];
const day = n => new Date(Date.now() - n * 864e5).toISOString();
const hrs = n => new Date(Date.now() - n * 3600e3).toISOString();

let failed = 0, passed = 0;
function check(name, ok, detail = "") {
  if (ok) { passed++; return; }
  failed++; console.log(`  FAIL  ${name}${detail ? "  (" + detail + ")" : ""}`);
}

function serve() {
  return new Promise(res => {
    const srv = http.createServer((req, rsp) => {
      const p = decodeURIComponent(req.url.split("?")[0].split("#")[0]);
      if (p === "/sw.js" && serve.swOverride) { rsp.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "no-store" }); return rsp.end(serve.swOverride); }
      const f = path.join(ROOT, p === "/" ? "index.html" : p);
      if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
      rsp.writeHead(200, { "Content-Type": TYPES[path.extname(f)] || "application/octet-stream" });
      fs.createReadStream(f).pipe(rsp);
    });
    srv.listen(0, () => res(srv));
  });
}

const baseSeed = extra => Object.assign({ sessions: [], plan: null, settings: { count: 7, mute: true, lastExport: Date.now() }, custom: [], updated: 0, profile: {}, weighins: [] }, extra);

async function open(browser, url, seed, opts = {}) {
  const ctx = await browser.newContext({ viewport: { width: opts.w || 375, height: opts.h || 667 }, colorScheme: opts.scheme || "dark",
    serviceWorkers: "block", acceptDownloads: true, isMobile: !!opts.mobile, hasTouch: !!opts.mobile });
  const page = await ctx.newPage();
  page.errors = [];
  page.on("pageerror", e => page.errors.push(e.message));
  page.on("dialog", d => d.accept());
  await page.goto(url);
  if (seed) { await page.evaluate(s => localStorage.setItem("training-log-v1", JSON.stringify(s)), seed); await page.reload(); }
  return { ctx, page };
}
// Opens Settings with the gear (or stays there if the app already reopened on it)
// Presses and holds a hold-to-confirm button (pattern 2) long enough to fire it
async function holdIt(page, sel, ms = 1350) {
  const b = await page.$(sel); await b.scrollIntoViewIfNeeded(); const r = await b.boundingBox();
  await page.mouse.move(r.x + r.width / 2, r.y + r.height / 2); await page.mouse.down(); await page.waitForTimeout(ms); await page.mouse.up();
}
const toSettings = async page => { if (!(await page.$('[data-act="setclose"]'))) await page.click('[data-act="settings"]'); };
const stored = page => page.evaluate(() => JSON.parse(localStorage.getItem("training-log-v1")));
const noOverflow = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

(async () => {
  const srv = await serve();
  const URL = `http://localhost:${srv.address().port}/index.html`;
  const browser = await chromium.launch();

  // ---------------------------------------------------------------- layout on phones, both themes
  console.log("layout at 320 / 375 / 430 px, dark and light");
  const busy = baseSeed({
    sessions: Array.from({ length: 6 }, (_, k) => ({ id: "s" + k, date: day(30 - k * 5), v: 2, items: [{ ex: 0, sets: [{ w: 60, r: 8 }] }, { ex: 7, sets: [{ w: 45, r: 0 }] }] })),
    plan: { created: "", v: 2, items: [{ ex: 0, sets: [{ w: 102.5, r: 8, done: false }, { w: 102.5, r: 8, done: false }] }, { ex: 7, sets: [{ w: 45, r: "", done: false }, { w: 45, r: "", done: false }] }, { ex: "ng-push-up", sets: [{ w: 0, r: 10, done: false }] }] },
    profile: { name: "Test", startW: 90, goalW: 82 }, weighins: [{ id: "w", date: day(9).slice(0, 10), w: 88 }],
  });
  for (const [w, h] of WIDTHS) for (const scheme of ["dark", "light"]) {
    const tag = `${w}px ${scheme}`;
    const { ctx, page } = await open(browser, URL, busy, { w, h, scheme });
    for (const t of ["today", "exercises", "history", "body"]) {
      await page.click(`[data-tab="${t}"]`);
      check(`${tag}: ${t} has no sideways scroll`, await noOverflow(page));
    }
    await page.click('[data-tab="today"]');
    await page.click('[data-act="open"][data-i="0"]');
    check(`${tag}: weight and reps cards fit`, await page.evaluate(() => [...document.querySelectorAll(".num input")].every(i => i.scrollWidth <= i.clientWidth + 1)));
    const ill = await page.evaluate(() => { const el = document.querySelector(".fpic"); const n = el.querySelector(".ill-s-near"); return { bg: getComputedStyle(el).backgroundColor, near: n && getComputedStyle(n).stroke }; });
    check(`${tag}: illustration has no card`, ill.bg === "rgba(0, 0, 0, 0)", ill.bg);
    check(`${tag}: figure colour follows the theme`, ill.near === (scheme === "dark" ? "rgb(245, 245, 247)" : "rgb(17, 17, 20)"), ill.near);
    await page.evaluate(() => openFocus(1));
    await page.click('[data-act="hold"]');
    await page.waitForTimeout(300);
    const pop = await page.evaluate(() => { const o = document.querySelector(".hov"); return { fits: o.scrollHeight <= o.clientHeight, done: getComputedStyle(document.querySelector(".hold-done")).color }; });
    check(`${tag}: hold pop-up fits without scrolling`, pop.fits);
    check(`${tag}: Done early text is white`, pop.done === "rgb(255, 255, 255)", pop.done);
    check(`${tag}: no page errors`, page.errors.length === 0, page.errors.join("; "));
    await ctx.close();
  }

  // ---------------------------------------------------------------- zoom and inputs
  console.log("zoom and inputs");
  {
    const { ctx, page } = await open(browser, URL, busy, { mobile: true });
    const meta = await page.getAttribute('meta[name="viewport"]', "content");
    check("viewport blocks zoom", /maximum-scale=1/.test(meta) && /user-scalable=no/.test(meta), meta);
    check("pinch gesture events are blocked", await page.evaluate(() => ["gesturestart", "gesturechange", "gestureend"].every(t => { const e = new Event(t, { bubbles: true, cancelable: true }); document.body.dispatchEvent(e); return e.defaultPrevented; })));
    check("pinch and double-tap zoom are off (scrolling only)", await page.evaluate(() => getComputedStyle(document.body).touchAction === "pan-x pan-y" && getComputedStyle(document.querySelector(".nav button")).touchAction === "pan-x pan-y"));
    const tm = await page.evaluate(() => {
      const mk = n => { const el = document.querySelector("main"); const ts = Array.from({ length: n }, (_, i) => new Touch({ identifier: i, target: el, clientX: 100 + i * 50, clientY: 200 }));
        const e = new TouchEvent("touchmove", { touches: ts, targetTouches: ts, changedTouches: ts, bubbles: true, cancelable: true }); el.dispatchEvent(e); return e.defaultPrevented; };
      return { one: mk(1), two: mk(2) };
    });
    check("two-finger moves are cancelled, one-finger scrolling is not", tm.two === true && tm.one === false, JSON.stringify(tm));
    check("long-press on buttons doesn't select text", await page.evaluate(() => getComputedStyle(document.querySelector(".nav button")).userSelect === "none"));
    await page.click('[data-tab="body"]'); await page.click('.dock [data-act="weighin"]');
    const small = await page.evaluate(() => [...document.querySelectorAll("input:not([type=file])")].filter(i => i.offsetParent && parseFloat(getComputedStyle(i).fontSize) < 16).length);
    check("form inputs are 16px or larger", small === 0, small + " smaller");
    await ctx.close();
  }

  // ---------------------------------------------------------------- native app feel
  console.log("native app feel");
  {
    const { ctx, page } = await open(browser, URL, busy, { mobile: true });
    const sel = await page.evaluate(() => ["h1", "main p", ".row", ".nav span", "main"].map(s => document.querySelector(s)).filter(Boolean).map(el => getComputedStyle(el).userSelect));
    check("no text can be selected anywhere", sel.length >= 3 && sel.every(v => v === "none"), sel.join(","));
    const cm = await page.evaluate(() => { const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true }); document.querySelector("main").dispatchEvent(e); return e.defaultPrevented; });
    check("long-press never opens the browser menu", cm);
    check("the app frame never bounces", await page.evaluate(() => getComputedStyle(document.documentElement).overscrollBehaviorY === "none" && getComputedStyle(document.documentElement).webkitTextSizeAdjust === "100%"));
    const tc = await page.$$eval('meta[name="theme-color"]', ms => ms.map(m => m.media + "=" + m.content).join("|"));
    check("status bar colour follows light and dark mode", /light\)=#F5F5F7/.test(tc) && /dark\)=#000000/.test(tc), tc);
    const imgs = await page.$$eval('link[rel="apple-touch-startup-image"]', ls => ls.map(l => l.getAttribute("href")));
    const missing = imgs.filter(h => !fs.existsSync(path.join(ROOT, h)));
    check("iPhone launch screens exist for light and dark", imgs.length === 26 && missing.length === 0, missing.join(","));

    // Android back: a sheet closes first, then the tab returns to Today; the app stays open
    await page.click('[data-tab="exercises"]'); await page.click('[data-act="detail"]');
    check("an open sheet locks the screen behind it", await page.evaluate(() => document.documentElement.classList.contains("locked") && getComputedStyle(document.body).overflowY === "hidden"));
    const bd = await page.evaluate(() => { const bg = document.querySelector(".sheet-bg"); const tch = new Touch({ identifier: 1, target: bg, clientX: 20, clientY: 40 });
      const e = new TouchEvent("touchmove", { touches: [tch], targetTouches: [tch], changedTouches: [tch], bubbles: true, cancelable: true }); bg.dispatchEvent(e); return e.defaultPrevented; });
    check("dragging the dimmed area doesn't scroll the screen behind", bd);
    await page.goBack(); await page.waitForTimeout(150);
    check("Back closes the sheet first", !(await page.$(".sheet")) && (await page.evaluate(() => tab)) === "exercises");
    await page.goBack(); await page.waitForTimeout(150);
    check("Back then returns to Today", (await page.evaluate(() => tab)) === "today" && !!(await page.$('[data-tab="today"][aria-current="page"]')));
    // closing with the X and then Back needs only one press to reach Today
    await page.click('[data-tab="history"]'); await page.click('[data-tab="body"]'); await page.click('[data-tab="today"]');
    await page.waitForTimeout(150);
    check("no leftover Back steps after returning to Today", await page.evaluate(() => !backGuard));

    // Back from the exercise screen keeps the logged set
    await page.click('[data-act="open"][data-i="0"]');
    await page.evaluate(() => { window.__vib = []; navigator.vibrate = p => { window.__vib.push(p); return true; }; });
    await page.click('#ctaBox [data-act="done"]');
    check("a logged set gives a short vibration", (await page.evaluate(() => window.__vib)).includes(35));
    await page.goBack(); await page.waitForTimeout(150);
    check("Back leaves the exercise screen and keeps the set", (await page.evaluate(() => !focus && tab === "today")) && (await stored(page)).plan.items[0].sets[0].done === true);

    // drag a sheet down to close it; a short drag springs back
    const drag = dist => page.evaluate(async d => {
      const h = document.querySelector(".sheet-h"); const pt = y => new Touch({ identifier: 7, target: h, clientX: 150, clientY: y });
      const fire = (type, y) => { const tt = type === "touchend" ? [] : [pt(y)]; h.dispatchEvent(new TouchEvent(type, { touches: tt, targetTouches: tt, changedTouches: [pt(y)], bubbles: true, cancelable: true })); };
      fire("touchstart", 300); for (let y = 300; y <= 300 + d; y += 20) { fire("touchmove", y); await new Promise(r => setTimeout(r, 30)); } fire("touchend", 300 + d);
      await new Promise(r => setTimeout(r, 350)); return !!document.querySelector(".sheet");
    }, dist);
    await page.click('[data-tab="exercises"]'); await page.click('[data-act="detail"]');
    check("a short drag down leaves the sheet open", await drag(40));
    check("dragging a sheet down closes it", !(await drag(220)));
    check("closing by drag leaves no extra Back step", await page.evaluate(() => { history.back(); return true; }) && (await page.waitForTimeout(200), (await page.evaluate(() => tab)) === "today"));
    check("native feel: no page errors", page.errors.length === 0, page.errors.join("; "));
    await ctx.close();
  }

  // ---------------------------------------------------------------- screen stays awake for the whole workout
  console.log("screen awake for the whole workout");
  {
    const { ctx, page } = await open(browser, URL, busy, { mobile: true });
    await page.evaluate(() => {
      window.__wake = { on: 0, requests: 0 };
      Object.defineProperty(navigator, "wakeLock", { configurable: true, value: { request: async () => {
        window.__wake.requests++; window.__wake.on++; const l = new EventTarget(); let done = false;
        l.release = async () => { if (done) return; done = true; window.__wake.on--; l.dispatchEvent(new Event("release")); }; return l; } } });
      releaseWake(); wakeLock = null; render();
    });
    const awake = async () => { await page.waitForTimeout(80); return page.evaluate(() => window.__wake.on); };
    check("screen may sleep before the workout starts", (await awake()) === 0);
    await page.click('[data-act="open"][data-i="0"]');
    check("screen stays awake on the exercise screen", (await awake()) === 1);
    await page.click('#ctaBox [data-act="done"]'); await page.click('[data-act="restskip"]');
    check("screen stays awake after rest is skipped", (await awake()) === 1);
    await page.click('[data-act="back"]');
    check("screen stays awake on Today while a workout is in progress", (await awake()) === 1);
    await page.click('[data-tab="history"]'); await page.click('[data-tab="today"]');
    check("only one wake lock is ever held", (await page.evaluate(() => window.__wake.requests)) === 1, String(await page.evaluate(() => window.__wake.requests)));
    await page.click('[data-act="discard"]');
    check("screen may sleep again once the workout ends", (await awake()) === 0);
    check("wake lock: no page errors", page.errors.length === 0, page.errors.join("; "));
    await ctx.close();
  }

  // ---------------------------------------------------------------- settings screen, notes, favourites, edit, CSV
  console.log("settings, notes, favourites, editing, CSV");
  {
    const { ctx, page } = await open(browser, URL, busy, { mobile: true });
    // offline cache never answers for Google; the font comes with the app
    const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");
    check("offline cache only keeps the app's own files (Drive always live)", /origin !== self\.location\.origin\) return/.test(sw));
    check("font is bundled with the app", !(await page.$('link[href*="fonts.googleapis"]')) && fs.existsSync(path.join(ROOT, "fonts/inter-latin.woff2")) && sw.includes("fonts/inter-latin.woff2")
      && await page.evaluate(async () => { await document.fonts.ready; return document.fonts.check("16px Inter"); }));
    // gear opens Settings from every tab; close returns to where you were
    for (const tb of ["today", "exercises", "history", "body"]) {
      await page.click(`[data-tab="${tb}"]`); await page.click('[data-act="settings"]');
      const ok = await page.evaluate(() => tab === "settings" && /Settings/.test(document.querySelector("h1").textContent));
      await page.click('[data-act="setclose"]');
      check(`${tb}: gear opens Settings and closing returns`, ok && (await page.evaluate(() => tab)) === tb);
    }
    await page.click('[data-tab="history"]');
    check("History no longer holds the settings", !(await page.$('[data-act="export"]')) && !(await page.$('[data-act="cnt"]')));
    await page.click('[data-act="settings"]');
    for (const a of ["cnt", "goal", "restset", "mute", "prefs", "export", "exportcsv", "import", "driveconnect", "profile", "chkupd", "shareapp"])
      check(`Settings has ${a}`, !!(await page.$(`[data-act="${a}"]`)));
    await page.goBack(); await page.waitForTimeout(150);
    check("Back from Settings returns to the tab you came from", (await page.evaluate(() => tab)) === "history");
    await page.click('[data-act="settings"]');
    const m0 = await page.evaluate(() => S.settings.mute); await page.click('[data-act="mute"]');
    check("Sound switch works in Settings", (await stored(page)).settings.mute === !m0);

    // CSV: one row per set, Excel-friendly
    const csv = await page.evaluate(() => csvData());
    const lines = csv.replace(/^﻿/, "").trim().split(/\r\n/);
    const sets = busy.sessions.reduce((n, s) => n + s.items.reduce((m, it) => m + it.sets.length, 0), 0);
    check("CSV has a header and one row per logged set", lines[0].startsWith("Date,Time,Workout,Exercise") && lines.length === sets + 1, lines.length + " lines");
    check("CSV starts with a BOM so Excel reads it", csv.charCodeAt(0) === 0xfeff);
    const [csvDl] = await Promise.all([page.waitForEvent("download"), page.click('[data-act="exportcsv"]')]);
    check("CSV downloads as a .csv file", /\.csv$/.test(csvDl.suggestedFilename()));

    // favourites and never suggest
    await page.click('[data-act="setclose"]'); await page.click('[data-tab="exercises"]');
    await page.click('[data-act="detail"][data-id="0"]'); await page.click('[data-act="pref"][data-v="never"]');
    check("Never suggest is saved", (await stored(page)).settings.exPref["0"] === "never");
    const shuffles = () => page.evaluate(() => { const plan = S.plan, ss = S.sessions; S.sessions = []; let n = 0; for (let k = 0; k < 100; k++) { generate(); n += S.plan.items.filter(it => it.ex === 0).length; } S.sessions = ss; S.plan = plan; persistPlan(); return n; });
    const picks = await shuffles();
    check("a never-suggested exercise is left out of shuffles", picks === 0, picks + " picks");
    await page.click('[data-act="pref"][data-v="fav"]');
    const favPicks = await shuffles();
    check("a favourite comes up much more often in shuffles", favPicks >= 45, favPicks + " of 100 (about 25 without)");
    await page.click('.sheet [data-act="close"].iconbtn');
    check("favourite is marked in the list", /Favourite/.test(await page.textContent('[data-act="detail"][data-id="0"]')));

    // notes
    await page.click('[data-act="detail"][data-id="0"]'); await page.click('.sheet [data-act="note"]');
    await page.fill("#note-t", "Bench 3, wide grip"); await page.click('[data-act="notesave"]');
    check("a note is saved and the exercise sheet comes back", (await stored(page)).settings.notes["0"] === "Bench 3, wide grip" && !!(await page.$('.sheet [data-act="pref"]')));
    await page.click('.sheet [data-act="close"].iconbtn'); await page.click('[data-tab="today"]');
    await page.click('[data-act="open"][data-i="0"]');
    check("the note shows on the exercise screen", /Bench 3, wide grip/.test(await page.textContent("main")));
    await page.click('[data-act="back"]');

    // edit a past workout: change kg, remove a set; a safety copy is made first
    await page.click('[data-tab="history"]'); await page.click(".hrow");
    const sid = await page.evaluate(() => sheet.id);
    await page.click('[data-act="editsess"]');
    await page.fill("#es-0-0-w", "65"); await page.fill("#es-0-0-r", "10");
    await page.click('.esrow[data-i="1"][data-j="0"] [data-act="esdel"]');
    await page.click('[data-act="essave"]'); await page.waitForTimeout(300);
    const es = (await stored(page)).sessions.find(s => s.id === sid);
    check("editing a workout saves the new numbers", es.items[0].sets[0].w === 65 && es.items[0].sets[0].r === 10, JSON.stringify(es.items[0].sets[0]));
    check("a removed set's exercise goes when it had no sets left", es.items.length === 1 && !!es.edited);
    check("the edited workout's summary is rebuilt", !!es.summary && Array.isArray(es.summary.prs));
    check("all other workouts are untouched", (await stored(page)).sessions.filter(s => s.id !== sid).every(s => JSON.stringify(s.items) === JSON.stringify(busy.sessions.find(b => b.id === s.id).items)));
    const snaps = await page.evaluate(async () => (await snapList()).map(x => x.reason));
    check("a safety copy is made before editing", snaps.includes("edit"), snaps.join(","));
    check("after saving, the summary is shown again", (await page.evaluate(() => sheet && sheet.type)) === "summary");

    // restore keeps local notes and favourites and adds the backup's
    await page.evaluate(async () => { const v = backupData(); v.settings = Object.assign({}, v.settings, { notes: { "7": "from backup", "0": "old" }, exPref: { "22": "never" } }); await applyRestore(v); }); await page.waitForTimeout(200);
    const st = (await stored(page)).settings;
    check("restore adds notes and favourites without overwriting yours", st.notes["7"] === "from backup" && st.notes["0"] === "Bench 3, wide grip" && st.exPref["22"] === "never" && st.exPref["0"] === "fav");
    check("settings features: no page errors", page.errors.length === 0, page.errors.join("; "));
    await ctx.close();
  }

  // ---------------------------------------------------------------- language: English / Serbian
  console.log("language: English and Serbian");
  {
    const { ctx, page } = await open(browser, URL, busy, { mobile: true, w: 320, h: 568 });
    const before = JSON.stringify((await stored(page)).sessions);
    check("the app starts in English", (await page.evaluate(() => LANG)) === "en" && (await page.textContent('[data-tab="today"]')).includes("Today"));
    await page.click('[data-act="settings"]');
    check("Settings has English and Srpski", !!(await page.$('[data-act="lang"][data-v="en"].on')) && !!(await page.$('[data-act="lang"][data-v="sr"]')));
    await page.click('[data-act="lang"][data-v="sr"]');
    check("switching to Serbian changes the screen at once", /Podešavanja/.test(await page.textContent("h1")) && (await page.textContent('[data-tab="today"]')).includes("Danas") && (await page.getAttribute("html", "lang")) === "sr-Latn");
    check("language choice is saved", (await stored(page)).settings.lang === "sr");
    await page.reload();
    check("Serbian is kept after reopening the app", (await page.textContent('[data-tab="history"]')).includes("Istorija"));
    const plu = await page.evaluate(() => [plu(1, "workout"), plu(3, "workout"), plu(5, "workout"), plu(21, "workout"), plu(12, "workout"), plu(2, "exercise"), plu(7, "exercise"), plu(22, "set")].join(","));
    check("Serbian plurals are right", plu === "trening,treninga,treninga,trening,treninga,vežbe,vežbi,serije", plu);
    check("every exercise has a Serbian description", await page.evaluate(() => allExercises().every(e => !e.desc || (SR_DESC[String(e.id)] && exDesc(e) !== e.desc))));
    check("exercise names stay in English", await page.evaluate(() => exById(0).name === "Bench press"));
    check("dates are written in Serbian", /novembar|decembar|januar|februar|mart|april|maj|jun|jul|avgust|septembar|oktobar/.test(await page.evaluate(() => longDate())));
    for (const tb of ["today", "exercises", "history", "body"]) {
      await page.click(`[data-tab="${tb}"]`);
      const body = await page.evaluate(() => document.querySelector("main").innerText + document.querySelector(".nav").innerText);
      check(`Serbian ${tb}: no broken text or sideways scroll at 320 px`, !/\$\{|\{[a-z]+\}|undefined|NaN/.test(body) && await noOverflow(page));
    }
    await page.click('[data-tab="today"]'); await page.click('[data-act="open"][data-i="0"]');
    check("Serbian exercise screen", /Gotovo, serija 1/.test(await page.textContent("#ctaBox")) && await noOverflow(page));
    await page.evaluate(() => { S.plan.items.forEach((it, n) => it.sets.forEach((x, k) => { x.done = !(n === S.plan.items.length - 1 && k === it.sets.length - 1); })); focus.i = S.plan.items.length - 1; selSet = null; persistPlan(); render(); });
    await page.click('#ctaBox [data-act="done"]'); await page.waitForTimeout(200);
    check("in Serbian the last set also saves the workout", await page.evaluate(() => S.plan === null && S.sessions.length === 7));
    await page.evaluate(() => undoLast()); await page.waitForTimeout(200);
    check("undo brings the workout back", await page.evaluate(() => !!S.plan && S.sessions.length === 6 && !!focus));
    await page.click('[data-act="back"]'); await page.click('[data-act="settings"]'); await page.click('[data-act="lang"][data-v="en"]');
    check("switching back to English works", /Settings/.test(await page.textContent("h1")) && (await stored(page)).settings.lang === "en");
    check("switching language never changes the workouts", JSON.stringify((await stored(page)).sessions) === before);
    check("language: no page errors", page.errors.length === 0, page.errors.join("; "));
    await ctx.close();
  }

  // ---------------------------------------------------------------- full-screen rest alert
  console.log("full-screen rest alert");
  for (const [w, h] of WIDTHS) {
    const { ctx, page } = await open(browser, URL, baseSeed({ plan: { created: "", v: 2, items: [{ ex: 0, sets: [{ w: 70, r: 8, done: false }, { w: 70, r: 8, done: false }] }, { ex: 7, sets: [{ w: 30, r: "", done: false }] }] } }), { mobile: true, w, h });
    await page.evaluate(() => { S.settings.mute = false; window.__dings = 0; ding = () => { window.__dings++; }; });
    await page.click('[data-act="open"][data-i="0"]'); await page.click('#ctaBox [data-act="done"]');
    check(`${w}px: no alert while more than 10 s of rest are left`, !(await page.$(".rov-bg")));
    await page.evaluate(() => { rest.end = Date.now() + 8000; }); await page.waitForTimeout(400);
    check(`${w}px: last 10 s of rest show full screen with the next set`, !!(await page.$(".rov-bg")) && /Set 2 of 2/.test(await page.textContent(".rov")) && /Start set 2/.test(await page.textContent(".rov-go")));
    check(`${w}px: rest alert fits the screen`, await page.evaluate(() => { const o = document.querySelector(".rov"), b = o.getBoundingClientRect().bottom; return [...o.children].every(c => c.getBoundingClientRect().bottom <= b + 1); }) && await noOverflow(page));
    await page.click(".rov-30"); await page.waitForTimeout(250);
    check(`${w}px: +30 s adds time and hides the alert until the last 10 s`, !(await page.$(".rov-bg")) && await page.evaluate(() => rest.end - Date.now() > 30000));
    await page.evaluate(() => { rest.end = Date.now() - 50; }); await page.waitForTimeout(500);
    await page.evaluate(() => { rest.beep = 0; }); await page.waitForTimeout(400);
    const d = await page.evaluate(() => window.__dings);
    check(`${w}px: when rest is over it keeps beeping until you start`, !!(await page.$(".rov-bg.over")) && d >= 2, d + " beeps");
    await page.evaluate(() => { rest.beep = Date.now() - 6000; rest.end = Date.now() - 130000; window.__dings = 0; }); await page.waitForTimeout(400);
    check(`${w}px: the alert goes quiet after 2 minutes`, (await page.evaluate(() => window.__dings)) === 0);
    check(`${w}px: the ring isn't tappable during the countdown`, await page.evaluate(() => { rest.end = Date.now() + 8000; rest.over = false; render(); return !document.querySelector(".rov-ringbtn"); }));
    await page.evaluate(() => { rest.end = Date.now() - 50; rest.over = true; render(); });
    await page.click(".rov-ringbtn", { force: true }); await page.waitForTimeout(250);
    check(`${w}px: tapping Go starts the set like the button`, !(await page.$(".rov-bg")) && await page.evaluate(() => rest === null && focus.i === 0 && selSet === 1 && S.plan.items[0].sets[1].done === false));
    await page.evaluate(() => { startRest(60000, 0); rest.end = Date.now() - 50; }); await page.waitForTimeout(500);
    await page.click(".rov-go"); await page.waitForTimeout(250);
    check(`${w}px: Start set stops the alert and opens that set without logging it`, !(await page.$(".rov-bg")) && await page.evaluate(() => rest === null && focus.i === 0 && selSet === 1 && S.plan.items[0].sets[1].done === false));
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, URL, baseSeed({ plan: { created: "", v: 2, items: [{ ex: 0, sets: [{ w: 70, r: 8, done: false }] }, { ex: 7, sets: [{ w: 30, r: "", done: false }] }] } }), { mobile: true });
    await page.click('[data-act="open"][data-i="0"]'); await page.click('#ctaBox [data-act="done"]');
    await page.click('[data-act="back"]'); await page.click('[data-tab="history"]');
    await page.evaluate(() => { rest.end = Date.now() - 50; }); await page.waitForTimeout(500);
    check("the alert shows on any tab and names the next exercise", !!(await page.$(".rov-bg")) && /Next exercise/.test(await page.textContent(".rov")) && /Start hold/.test(await page.textContent(".rov-go")));
    await page.goBack(); await page.waitForTimeout(250);
    check("Back closes the alert and goes to the next exercise", !(await page.$(".rov-bg")) && await page.evaluate(() => rest === null && focus && focus.i === 1));
    await page.click('[data-act="back"]'); await page.click('[data-act="settings"]'); await page.click('[data-act="restalert"]');
    check("the full-screen alert can be switched off in Settings", (await stored(page)).settings.restAlert === false);
    await page.click('[data-act="setclose"]'); await page.evaluate(() => openFocus(1));
    await page.evaluate(() => { startRest(60000, 1); rest.end = Date.now() + 5000; }); await page.waitForTimeout(400);
    check("with the switch off, no full-screen alert", !(await page.$(".rov-bg")));
    check("rest alert: no page errors", page.errors.length === 0, page.errors.join("; "));
    await ctx.close();
  }

  // ---------------------------------------------------------------- adding an exercise mid-workout
  console.log("adding an exercise mid-workout");
  {
    const hist = [];
    for (let k = 0; k < 4; k++) hist.push({ id: "h" + k, date: day(40 - k * 5), v: 2, items: [{ ex: 1, sets: [{ w: 100, r: 5 }] }] });
    hist.push({ id: "hc", date: day(1), v: 2, items: [{ ex: 0, sets: [{ w: 70, r: 8 }] }] });
    const plan = { created: "", v: 2, items: [{ ex: 9, sets: [{ w: 12, r: 10, done: true }, { w: 12, r: 10, done: false }] }, { ex: 3, sets: [{ w: 20, r: 10, done: false }] }] };
    for (const [w, h] of WIDTHS) {
      const { ctx, page } = await open(browser, URL, baseSeed({ sessions: hist, plan }), { mobile: true, w, h });
      await page.click('[data-act="open"][data-i="0"]');
      await page.click(".ftop .fadd");
      check(`${w}px: + on the exercise screen opens the muscle groups`, (await page.$$(".pg")).length === 7 && !!(await page.$(".pg.hl")));
      check(`${w}px: groups show when they were last trained`, /trained yesterday/.test(await page.textContent('.pg[data-g="chest"]')) && /in today's workout/.test(await page.textContent('.pg[data-g="shoulders"]')));
      await page.click('.pg[data-g="back"]');
      const sugg = await page.$$eval(".psugg .prow", x => x.map(e => e.innerText));
      check(`${w}px: up to 3 suggestions, each with a reason`, sugg.length >= 1 && sugg.length <= 3 && sugg.every(s => /\n/.test(s.trim())), JSON.stringify(sugg));
      check(`${w}px: list sorts by longest ago, with a switch to most done`, !!(await page.$('[data-act="picksort"][data-v="ago"].on')) && !!(await page.$('[data-act="picksort"][data-v="most"]')));
      check(`${w}px: picker has no sideways scroll`, await noOverflow(page));
      await page.click(".psugg .prow");
      const st = await page.evaluate(() => ({ n: S.plan.items.length, at: focus.i, first: S.plan.items[0].ex, done: S.plan.items[0].sets[0].done }));
      check(`${w}px: added right after the current exercise and opened`, st.n === 3 && st.at === 1 && st.first === 9 && st.done === true, JSON.stringify(st));
      await ctx.close();
    }
    const { ctx, page } = await open(browser, URL, baseSeed({ sessions: hist, plan: { created: "", v: 2, items: [{ ex: 9, sets: [{ w: 12, r: 10, done: false }] }] } }), { mobile: true, w: 320, h: 568 });
    await page.click('[data-act="open"][data-i="0"]');
    check("the last set's Finish workout has a quiet 'add one more' link under it", /Finish workout/.test(await page.textContent("#ctaBox .cta")) && (await page.textContent("#ctaBox .addmore")) === "Not yet — add one more exercise");
    await page.evaluate(() => { S.plan.items[0].sets[0].done = true; persistPlan(); rest = null; render(); });
    check("end of workout asks 'Had enough?' with Finish as the main button", /Had enough\?/.test(await page.textContent(".upnext.done")) && /Finish workout/.test(await page.textContent("#ctaBox .cta")));
    check("a quiet 'add one more' link sits under Finish", (await page.textContent("#ctaBox .addmore")) === "Not yet — add one more exercise" && await page.evaluate(() => document.querySelector("#ctaBox .addmore").getBoundingClientRect().bottom <= innerHeight));
    await page.click("#ctaBox .addmore");
    check("'add one more' opens the picker", /One more exercise/.test(await page.textContent(".sheet-h h2")));
    await page.click('.pg[data-g="back"]'); await page.click(".list:not(.psugg) .prow");
    check("one more exercise goes at the end and the workout isn't finished", await page.evaluate(() => S.plan && S.plan.items.length === 2 && focus.i === 1 && !S.plan.items[1].sets.some(s => s.done)));
    await page.click('[data-act="back"]');
    check("Today offers the same link once everything is done", !(await page.$('.list-foot [data-act="addmore"]')));
    check("add exercise: no page errors", page.errors.length === 0, page.errors.join("; "));
    await ctx.close();
  }

  // ---------------------------------------------------------------- keep going from the summary
  console.log("keep going from the summary");
  for (const [w, h] of WIDTHS) {
    const hist = [{ id: "old", date: day(3), v: 2, items: [{ ex: 1, sets: [{ w: 100, r: 5 }] }] }];
    const { ctx, page } = await open(browser, URL, baseSeed({ sessions: hist, plan: { created: "", v: 2, items: [{ ex: 9, sets: [{ w: 12, r: 10, done: false }] }] } }), { mobile: true, w, h });
    await page.click('[data-act="open"][data-i="0"]');
    check(`${w}px: 'add one more' is still under the last set's Finish workout`, !!(await page.$('#ctaBox [data-act="addmore"]')));
    await page.click('#ctaBox [data-act="done"]'); await page.waitForTimeout(250);
    check(`${w}px: the summary right after finishing offers Keep going`, !!(await page.$('.sheet [data-act="keepgoing"]')) && (await stored(page)).sessions.length === 2);
    check(`${w}px: summary with Keep going has no sideways scroll`, await noOverflow(page));
    await page.click('.sheet [data-act="keepgoing"]'); await page.waitForTimeout(200);
    const s1 = await stored(page);
    check(`${w}px: Keep going reopens the workout and opens the picker`, s1.sessions.length === 1 && !!s1.plan && s1.plan.items[0].sets[0].done === true && /One more exercise/.test(await page.textContent(".sheet-h h2")));
    await page.click('.pg[data-g="back"]'); await page.click(".list:not(.psugg) .prow");
    check(`${w}px: the extra exercise goes at the end of the reopened workout`, await page.evaluate(() => S.plan.items.length === 2 && focus.i === 1 && S.plan.items[0].sets[0].done));
    await page.evaluate(() => { S.plan.items[1].sets.forEach(s => { s.done = true; }); persistPlan(); finish(); }); await page.waitForTimeout(200);
    const s2 = await stored(page);
    check(`${w}px: finishing again saves it once, with both exercises`, s2.sessions.length === 2 && s2.sessions[1].items.length === 2 && !s2.plan);
    check(`${w}px: older summaries in History don't offer Keep going`, await page.evaluate(() => { sheet = { type: "summary", id: "old" }; render(); return !document.querySelector('[data-act="keepgoing"]'); }));
    check(`${w}px: keep going: no page errors`, page.errors.length === 0, page.errors.join("; "));
    await ctx.close();
  }

  // ---------------------------------------------------------------- cool-down stretch and core after the workout
  console.log("cool-down stretch and core after the workout");
  for (const [w, h] of WIDTHS) {
    const { ctx, page } = await open(browser, URL, baseSeed({ sessions: [{ id: "old", date: day(6), v: 2, items: [{ ex: 7, sets: [{ w: 45, r: "" }] }] }],
      plan: { created: "", v: 2, items: [{ ex: 0, sets: [{ w: 70, r: 8, done: true }, { w: 70, r: 8, done: false }] }] } }), { mobile: true, w, h });
    await page.click('[data-act="open"][data-i="0"]'); await page.click('#ctaBox [data-act="done"]'); await page.waitForTimeout(250);
    check(`${w}px: summary offers a cool-down stretch and core (no core today)`, !!(await page.$('.sheet [data-act="stretchgo"]')) && !!(await page.$('.sheet [data-act="corego"]')));
    check(`${w}px: first time both cards are quiet, below the summary`, (await page.$$(".sheet .nudge.lv0")).length === 2 && await noOverflow(page));
    await page.click('[data-act="stretchgo"]'); await page.waitForTimeout(250);
    check(`${w}px: the stretch player shows 4 stretches with a picture and fits`, /of 4/.test(await page.textContent(".stv .hov-set")) && !!(await page.$(".stv .ill svg")) && await page.evaluate(() => { const o = document.querySelector(".stv"), b = o.getBoundingClientRect().bottom; return [...o.children].every(c => c.getBoundingClientRect().bottom <= b + 1); }));
    check(`${w}px: stretches are not logged as sets`, (await stored(page)).sessions.slice(-1)[0].items.length === 1);
    for (let k = 0; k < 10 && await page.$(".stv"); k++) { await page.evaluate(() => { stretch.end = Date.now() - 10; }); await page.waitForTimeout(320); }
    check(`${w}px: finishing the stretch marks the workout stretched`, await page.evaluate(() => !stretch && S.sessions[S.sessions.length - 1].stretched === true) && !!(await page.$(".sheet .nudge.done")));
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, URL, baseSeed({ sessions: [{ id: "old", date: day(6), v: 2, items: [{ ex: 7, sets: [{ w: 45, r: "" }] }] }] }), { mobile: true });
    const levels = [];
    for (let n = 0; n < 5; n++) {
      await page.evaluate(() => { sheet = null; S.plan = { created: "", v: 2, items: [{ ex: 0, sets: [{ w: 70, r: 8, done: true }] }] }; finish(); });
      levels.push(await page.evaluate(() => [...document.querySelectorAll(".sheet .nudge")].map(e => (e.className.match(/lv\d/) || [""])[0]).sort().join("")));
    }
    check("skipping makes the offers stronger: quiet, then Recommended, then Highly recommended", levels.join(" ") === "lv0lv0 lv0lv0 lv1lv1 lv1lv1 lv2lv2", levels.join(" "));
    check("the strongest level says why", /Highly recommended/i.test(await page.textContent(".sheet")) && /No stretching in your last 4 workouts/.test(await page.textContent(".sheet")));
    await page.click('[data-act="nudgeskip"][data-k="st"]');
    check("Not today hides the card for this workout", !(await page.$('.sheet [data-act="stretchgo"]')));
    await page.click('[data-act="corego"]');
    check("Add a core exercise opens the picker on Abs", /Abs/.test(await page.textContent(".sheet-h h2")) && (await page.$$(".prow")).length > 0);
    await page.click(".list:not(.psugg) .prow");
    await page.evaluate(() => { S.plan.items.forEach(it => it.sets.forEach(s => { s.done = true; })); finish(); });
    check("with core done today the core card is gone and its count resets", !(await page.$('[data-act="corego"]')) && (await stored(page)).settings.nudge.core.skips === 0);
    check("cool-down: no page errors", page.errors.length === 0, page.errors.join("; "));
    await ctx.close();
  }

  // ---------------------------------------------------------------- animated exercise pictures
  console.log("tapping the exercise picture opens the explanation");
  {
    const { ctx, page } = await open(browser, URL, baseSeed({ plan: { created: "", v: 2, items: [{ ex: 0, sets: [{ w: 60, r: 8, done: false }] }] } }));
    await page.evaluate(() => openFocus(0));
    await page.click(".fpic-tap .fpic"); await page.waitForTimeout(500);
    const a = await page.evaluate(() => ({ open: howOpen, txt: !!document.querySelector(".how.open"), link: document.querySelector(".more").textContent, anim: !!(document.querySelector(".fpic .ill") || {})._anim }));
    check("tapping the picture expands the text and starts the animation", a.open && a.txt && /Show less/.test(a.link) && a.anim);
    await page.click(".fpic-tap .fpic"); await page.waitForTimeout(200);
    const b = await page.evaluate(() => ({ open: howOpen, anim: !!(document.querySelector(".fpic .ill") || {})._anim, link: document.querySelector(".more").textContent }));
    check("tapping it again collapses it and stops the animation", !b.open && !b.anim && /Show more/.test(b.link));
    await ctx.close();
  }

  console.log("animated exercise pictures");
  {
    const { ctx, page } = await open(browser, URL, baseSeed({ plan: { created: "", v: 2, items: [{ ex: 39, sets: [{ w: 80, r: 5, done: false }] }] } }), { mobile: true });
    const files = await page.evaluate(async () => {
      const ex = allExercises().filter(e => typeof e.id === "number" || NGMAP[e.id]);
      let ok = 0; const bad = [];
      for (const e of ex) { const a = await (await fetch(animOf(e))).text(), s = await (await fetch(imgOf(e))).text();
        if (/<animate /.test(a) && !/<animate /.test(s) && a.includes(e.name.replace(/&/g, "&amp;"))) ok++; else bad.push(e.name); }
      return { n: ex.length, ok, bad };
    });
    check("every exercise has an animated picture and an unchanged static one", files.ok === files.n && files.n >= 140, JSON.stringify(files.bad));
    await page.click('[data-act="open"][data-i="0"]');
    check("collapsed: the static picture, nothing moves", !(await page.$(".fpic .ill[data-anim]")) && !(await page.$(".fpic svg animate")));
    await page.click('[data-act="howtoggle"]'); await page.waitForTimeout(400);
    const poses = await page.evaluate(async () => { const s = document.querySelector(".fpic svg"), seen = new Set(); for (let k = 0; k < 5; k++) { seen.add(s.innerHTML); await new Promise(r => setTimeout(r, 170)); } return seen.size; });
    check("expanded: the picture animates", poses >= 3, poses + " poses");
    await page.click('[data-act="howtoggle"]'); await page.waitForTimeout(200);
    const still = await page.evaluate(async () => { const a = document.querySelector(".fpic svg").innerHTML; await new Promise(r => setTimeout(r, 400)); return a === document.querySelector(".fpic svg").innerHTML && !document.querySelector(".fpic .ill")._anim; });
    check("collapsed again: it stops and the static picture is back", still);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.click('[data-act="howtoggle"]'); await page.waitForTimeout(300);
    check("reduce motion: the static picture stays", !(await page.$(".fpic .ill[data-anim]")) && !(await page.evaluate(() => (document.querySelector(".fpic .ill") || {})._anim)));
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.click('[data-act="back"]'); await page.click('[data-tab="exercises"]'); await page.waitForTimeout(300);
    check("lists keep static thumbnails", !(await page.$(".ill[data-anim]")) && !(await page.$("svg animate")));
    const moves = async sel => page.evaluate(async sel => { const w = ms => new Promise(r => setTimeout(r, ms));
      for (let k = 0; k < 60 && !(document.querySelector(sel) || {})._anim; k++) await w(25);
      const s = document.querySelector(sel + " svg"), seen = new Set(); if (!s) return 0; for (let k = 0; k < 5; k++) { seen.add(s.innerHTML); await w(200); } return seen.size; }, sel);
    await page.click('[data-act="detail"][data-id="39"]');
    check("the exercise sheet (explanation always shown) animates", (await moves(".sheet .fpic .ill")) >= 3);
    await page.evaluate(() => { sheet = null; render(); });
    const st = await page.evaluate(() => STRETCHES.every(s => animOf(s) && imgOf(s) !== animOf(s)));
    check("every stretch has an animated picture", st);
    await page.evaluate(() => { S.sessions.push({ id: "z", date: new Date().toISOString(), v: 2, items: [{ ex: 0, sets: [{ w: 60, r: 8 }] }] }); startStretch("z"); });
    check("the stretch player animates the stretch", (await moves(".stv .ill")) >= 3);
    await page.evaluate(() => stretchClose());
    check("animated pictures: no page errors", page.errors.length === 0, page.errors.join("; "));
    await ctx.close();
  }

  // ---------------------------------------------------------------- backup
  console.log("backup and restore");
  {
    const { ctx, page } = await open(browser, URL, busy);
    await toSettings(page);
    const [dl] = await Promise.all([page.waitForEvent("download"), page.click('[data-act="export"]')]);
    const file = path.join(fs.mkdtempSync(path.join(require("os").tmpdir(), "tl-")), "backup.json");
    await dl.saveAs(file);
    const j = JSON.parse(fs.readFileSync(file, "utf8"));
    check("export holds workouts, profile and weigh-ins", j.sessions.length === 6 && j.profile.name === "Test" && j.weighins.length === 1);
    await page.evaluate(() => { const s = JSON.parse(localStorage.getItem("training-log-v1")); s.sessions = s.sessions.slice(0, 2); localStorage.setItem("training-log-v1", JSON.stringify(s)); });
    await page.reload(); await toSettings(page);
    await page.setInputFiles("#restore", file);
    await page.waitForSelector('[data-act="dorestore"]');
    check("import asks before changing anything", (await stored(page)).sessions.length === 2);
    await page.click('[data-act="dorestore"]');
    check("import adds the missing workouts", (await stored(page)).sessions.length === 6);
    await ctx.close();
  }
  {
    const { ctx, page } = await open(browser, URL, baseSeed({ sessions: busy.sessions, settings: { count: 7 } }));
    check("backup reminder shows when never exported", /only saved on this phone/.test((await page.textContent(".banner")) || ""));
    await ctx.close();
  }

  // ---------------------------------------------------------------- hints, plateau, PRs, charts
  console.log("plates, warm-ups, estimated max");
  {
    const hist = [[30, 80, 5], [20, 85, 5], [10, 80, 8]].map(([d, w, r], k) => ({ id: "e" + k, date: day(d), v: 2, items: [{ ex: 0, sets: [{ w, r }] }] }));
    const { ctx, page } = await open(browser, URL, baseSeed({ sessions: hist, plan: { created: "", v: 2, items: [{ ex: 0, sets: [{ w: 100, r: 5, done: false }, { w: 100, r: 5, done: false }] }, { ex: 6, sets: [{ w: 12, r: 10, done: false }] }] } }));
    const calc = await page.evaluate(() => ({ p100: platesFor(100), p20: platesFor(20), p61: platesFor(61), p62: platesFor(62.5), wu: warmups(100), wu30: warmups(30), e: bestE1RM({ sets: [{ w: 100, r: 5 }] }), e1: e1rm(100, 1), e20: e1rm(50, 20) }));
    check("plates per side for 100 kg on a 20 kg bar: 25 + 15", JSON.stringify(calc.p100) === "[25,15]" && JSON.stringify(calc.p20) === "[]" && calc.p61 === null && JSON.stringify(calc.p62) === "[20,1.25]");
    check("warm-up ramp for 100 kg: bar x10, 50 x5, 70 x3, 85 x1", JSON.stringify(calc.wu) === JSON.stringify([{ w: 20, r: 10 }, { w: 50, r: 5 }, { w: 70, r: 3 }, { w: 85, r: 1 }]) && calc.wu30.length === 0);
    check("estimated max: 100 kg x 5 is about 116.7 kg; 1 rep is itself; reps capped at 12", calc.e === 116.7 && calc.e1 === 100 && calc.e20 === 70);
    await page.evaluate(() => openFocus(0));
    check("barbell exercise shows plates and warm-up sets", /25\+15 \/side/.test(await page.textContent(".num.kg #plates")) && /Warm-up/.test(await page.textContent(".warm")));
    await page.fill('input[data-f="w"]', "60");
    check("plates update while typing the weight", /^20 \/side$/.test(await page.textContent("#plates")));
    await page.click('#ctaBox [data-act="done"]');
    check("warm-ups are hidden after the first work set", !(await page.$(".warm")));
    await page.evaluate(() => openFocus(1));
    check("no plates for dumbbell exercises", !(await page.$("#plates")));
    await page.evaluate(() => { focus = null; sheet = { type: "detail", id: 0 }; render(); });
    const det = await page.textContent(".sheet");
    check("exercise history shows estimated max and its chart", /est\. max/.test(det) && /Estimated max for 1 rep/.test(det) && /101/.test(det));
    await ctx.close();
  }

  console.log("muscle volume, lighter week, effort per set, supersets");
  {
    const mon = await (async () => 0)();
    const plan = { created: "", v: 2, items: [{ ex: 0, sets: [{ w: 60, r: 8, done: false }, { w: 60, r: 8, done: false }, { w: 60, r: 8, done: false }] }, { ex: 39, sets: [{ w: 80, r: 5, done: false }, { w: 80, r: 5, done: false }, { w: 80, r: 5, done: false }] }, { ex: 6, sets: [{ w: 12, r: 10, done: false }, { w: 12, r: 10, done: false }] }] };
    const { ctx, page } = await open(browser, URL, baseSeed({ sessions: [], plan }));
    // weekly sets per muscle: bench (chest, triceps, shoulders) x3 sets this week
    await page.evaluate(() => { const d = new Date(); S.sessions.push({ id: "wk1", date: d.toISOString(), v: 2, items: [{ ex: 0, sets: [{ w: 60, r: 8 }, { w: 60, r: 8 }, { w: 60, r: 8 }] }] }); histVer++; });
    const mv = await page.evaluate(() => weekMuscleSets());
    check("weekly sets: main muscle counts a full set, others half", mv.C === 3 && mv.T === 1.5 && mv.S === 1.5);
    await page.evaluate(() => { tab = "history"; render(); });
    check("History shows sets per muscle this week", await page.isVisible(".mvol") && (await page.$$(".mv-row")).length === 10 && /Sets per muscle this week/.test(await page.textContent(".mvol")));
    await page.evaluate(() => { S.sessions = []; histVer++; tab = "today"; render(); });

    // effort per set: chips, stored on the set, used by the next hint
    await page.evaluate(() => openFocus(0));
    check("effort chips show under the weight cards", (await page.$$(".rir .chip")).length === 4);
    await page.click('.rir [data-act="rir"][data-v="3"]');
    check("tapping effort stores reps left on the current set", (await stored(page)).plan.items[0].sets[0].rir === 3);
    const easy = await page.evaluate(() => { S.sessions.push({ id: "h1", date: new Date(Date.now() - 2 * 864e5).toISOString(), v: 2, items: [{ ex: 1, sets: [{ w: 100, r: 5, rir: 3 }, { w: 100, r: 5, rir: 4 }] }, { ex: 5, sets: [{ w: 20, r: 8, rir: 0 }] }] }); histVer++; return { e: overloadHint(1), h: overloadHint(5) }; });
    check("easy last time: hint suggests a double jump", easy.e.easy && easy.e.opts[0].w === 105 && /felt easy/.test(easy.e.text));
    check("all-out last time: hint keeps the weight and adds a rep", easy.h.opts[0].w === 20 && easy.h.opts[0].r === 9 && /all-out/.test(easy.h.text));
    await page.evaluate(() => { S.settings.rir = false; render(); });
    check("effort per set can be turned off in Settings", !(await page.$(".rir")));
    await page.evaluate(() => { delete S.settings.rir; S.sessions = []; histVer++; S.plan.items[0].sets[0].rir = undefined; render(); });

    // supersets: bench + item 2, alternate A, B, rest, A...
    await page.click('[data-act="sspair"]');
    let st = await stored(page);
    check("Superset pairs the exercise with the next one", st.plan.items[0].ss && st.plan.items[0].ss === st.plan.items[1].ss && !st.plan.items[2].ss);
    await page.click('#ctaBox [data-act="done"]');
    let f = await page.evaluate(() => ({ i: focus.i, rest: !!rest }));
    check("after a superset set it goes straight to the partner, no rest", f.i === 1 && !f.rest);
    await page.click('#ctaBox [data-act="done"]');
    f = await page.evaluate(() => ({ i: focus.i, rest: !!rest, sel: selSet }));
    check("after the round it rests and returns to the first exercise", f.i === 0 && f.rest && f.sel === 1);
    check("Today shows the superset pairing", await page.evaluate(() => { focus = null; rest = null; tab = "today"; render(); return document.querySelectorAll(".row small.sstag").length === 2; }));
    await page.evaluate(() => openFocus(0)); await page.click('[data-act="ssunpair"]');
    st = await stored(page);
    check("Unpair removes the superset", !st.plan.items[0].ss && !st.plan.items[1].ss);

    // lighter week: nudge when 3 lifts stalled, then lighter workouts
    await page.evaluate(() => { focus = null; S.plan = null;
      for (let k = 0; k < 3; k++) S.sessions.push({ id: "p" + k, date: new Date(Date.now() - (10 - k * 3) * 864e5).toISOString(), v: 2, items: [{ ex: 0, sets: [{ w: 80, r: 5 }] }, { ex: 39, sets: [{ w: 100, r: 5 }] }, { ex: 1, sets: [{ w: 120, r: 5 }] }] });
      histVer++; tab = "today"; render(); });
    check("lighter-week nudge when 3 lifts are stuck", await page.isVisible('.banner.dl [data-act="deloadstart"]'));
    await page.click('[data-act="deloadstart"]');
    await page.click('[data-act="gen"]');
    const lw = await page.evaluate(() => ({ on: deloadOn(), bench: S.plan.items.find(it => it.ex === 0), hint: overloadHint(0), banner: !!document.querySelector(".banner.dl-on") }));
    check("lighter week: about 60% of the weight and one set fewer, no push to go up", lw.on && (!lw.bench || (lw.bench.sets[0].w === 47.5 && lw.bench.sets.length === 2 && lw.bench.light)) && lw.hint === null && lw.banner);
    check("lighter-week weights are loadable", await page.evaluate(() => lighterLoad(0, 80) === 47.5 && lighterLoad(5, 20) === 10 && lighterLoad(1, 101) === 60));
    await page.click('[data-act="deloadend"]');
    check("ending the lighter week brings normal hints back", await page.evaluate(() => !deloadOn() && overloadHint(0) !== null));
    await page.evaluate(() => { S.settings.deloadSnooze = Date.now() + 864e5; render(); });
    check("the nudge can be put off", !(await page.$(".banner.dl")));
    await page.evaluate(() => { tab = "body"; render(); });
    check("no weigh-in reminder on Body (it has its own button)", !(await page.$('[data-act="wisnooze"]')));
    await ctx.close();
  }

  console.log("hints, plateau, PRs, charts");
  {
    const three = [15, 10, 5].map((d, k) => ({ id: "p" + k, date: day(d), v: 2, items: [{ ex: 0, sets: [{ w: 60, r: 8 }] }, { ex: 39, sets: [{ w: 80 + k * 2.5, r: 5 }] }] }));
    const { ctx, page } = await open(browser, URL, baseSeed({ sessions: three, plan: { created: "", v: 2, items: [{ ex: 0, sets: [{ w: 60, r: 8, done: false }, { w: 60, r: 8, done: false }] }, { ex: 39, sets: [{ w: 85, r: 5, done: false }] }, { ex: 16, sets: [{ w: 100, r: 10, done: false }] }] } }));
    check("plateau nudge after 3 sessions at 60 kg", /Third time at 60 kg.*Try 62\.5 kg/.test(await page.evaluate(() => overloadHint(0).text)));
    check("overload hint suggests weight or reps", await page.evaluate(() => overloadHint(39).text) === "try 87.5 kg or 6 reps");
    await page.evaluate(() => { openFocus(1); S.plan.items[1].sets[0].w = 90; });
    await page.click('#ctaBox [data-act="done"]');
    check("heavier set is a PR", (await stored(page)).plan.items[1].sets[0].pr === "weight");
    await page.evaluate(() => { openFocus(2); });
    await page.click('#ctaBox [data-act="done"]');
    check("first attempt is not a PR", !(await stored(page)).plan.items[2].sets[0].pr);
    await page.evaluate(() => { focus = null; sheet = { type: "detail", id: 0 }; render(); });
    check("progress chart shows for an exercise", !!(await page.$(".sheet .chart svg")));
    await ctx.close();
  }

  // ---------------------------------------------------------------- shuffle and No gym
  console.log("smarter shuffle and No gym");
  {
    const recent = baseSeed({ sessions: [{ id: "r", date: hrs(20), v: 2, items: [0, 3, 47].map(ex => ({ ex, sets: [{ w: 50, r: 8 }] })) }] });
    const { ctx, page } = await open(browser, URL, recent);
    const hits = await page.evaluate(() => { let c = 0; for (let k = 0; k < 20; k++) { generate(); c += S.plan.items.filter(it => ["C", "T"].includes(musclesOf(it.ex)[0])).length; } return c; });
    check("shuffle rests muscles trained in the last 48 h", hits === 0, hits + " chest/triceps picks");
    await page.evaluate(() => { S.plan = null; render(); });
    await page.click('[data-act="nogym"]'); await page.click('[data-act="gen"]');
    const s = await stored(page);
    check("No gym builds only bodyweight exercises", s.plan.nogym && s.plan.items.every(i => String(i.ex).startsWith("ng-")));
    check("No gym keeps each main muscle", await page.evaluate(() => S.plan.items.every((it, k) => musclesOf(it.ex)[0] === musclesOf(S.plan.gymItems[k].ex)[0])));
    const gym = JSON.stringify(s.plan.gymItems.map(i => i.ex));
    await page.click('[data-act="nogym"]');
    check("switching off restores the gym workout", JSON.stringify((await stored(page)).plan.items.map(i => i.ex)) === gym);
    check("every exercise maps to a same-muscle bodyweight one", await page.evaluate(() => SEED.ex.every((e, i) => musclesOf(i)[0] === musclesOf(noGymFor(i, new Set()))[0])));
    await ctx.close();
  }

  // ---------------------------------------------------------------- workout flow, summary, history
  console.log("workout flow, summary, history");
  {
    const old = [{ id: "o1", date: day(6), v: 2, items: [{ ex: 0, sets: [{ w: 55, r: 8 }] }] }];
    const seed = baseSeed({ sessions: old, plan: { created: "", v: 2, items: [{ ex: 0, sets: [{ w: 60, r: 8, done: false }, { w: 60, r: 8, done: false }] }, { ex: 31, sets: [{ w: 0, r: 10, done: false }] }] } });
    const { ctx, page } = await open(browser, URL, seed);
    await page.click('[data-act="open"][data-i="0"]');
    check("button reads Done, set 1", (await page.textContent("#ctaBox .cta")).trim() === "Done, set 1");
    await page.click('#ctaBox [data-act="done"]');
    check("Done logs the set and starts the rest timer", await page.evaluate(() => S.plan.items[0].sets[0].done && !!rest));
    check("rest is 2 min for a barbell lift", await page.evaluate(() => rest.total === 120000));
    await page.click(".utoast button");
    check("Undo takes the set back", await page.evaluate(() => !S.plan.items[0].sets[0].done && !rest));
    await page.click('#ctaBox [data-act="done"]'); await page.click('#ctaBox [data-act="done"]');
    check("Up next card after the last set", !!(await page.$(".upnext .un-go")));
    await page.click(".un-go");
    check("bodyweight exercise shows reps only", await page.evaluate(() => document.querySelectorAll(".num").length === 1 && !!document.querySelector(".num.reps") && !!document.querySelector(".addkg")));
    check("last set reads Finish workout", (await page.textContent("#ctaBox .cta")).trim() === "Finish workout");
    await page.evaluate(() => { S.plan.started = Date.now() - 50 * 60000; });
    await page.click('#ctaBox [data-act="done"]');
    await page.waitForSelector(".sheet .sm-time");
    const st = await stored(page), last = st.sessions[st.sessions.length - 1];
    check("summary is saved with the workout", last.summary && last.summary.durMin === 50 && Array.isArray(last.summary.recs));
    check("summary leads with the total time", /50 min/.test(await page.textContent(".sm-time")));
    check("existing history is untouched", JSON.stringify(st.sessions[0]) === JSON.stringify(old[0]));
    await page.click('.sheet .cta[data-act="close"]');
    await page.click('[data-tab="history"]');
    const rows = await page.$$eval(".hrow", r => r.map(x => x.innerText.replace(/\s+/g, " ")));
    check("History rows show the time, and nothing for workouts logged before times were recorded", /50 min/.test(rows[0]) && !/time not recorded/.test(rows.join(" ")), rows.join(" / "));
    await ctx.close();
  }

  // ---------------------------------------------------------------- the work comes first
  console.log("the work comes first (small phone)");
  {
    const day = n => new Date(Date.now() - n * 864e5).toISOString();
    const items = [1, 2, 3, 4, 5].map(ex => ({ ex, sets: [1, 2, 3].map(() => ({ w: 42.5, r: 8, done: false })) }));
    const { ctx, page } = await open(browser, URL, baseSeed({ plan: { created: "", v: 2, items },
      sessions: [1, 3, 8].map((d, k) => ({ id: "s" + k, date: day(d), items: [{ ex: 1, sets: [1, 2, 3].map(() => ({ w: 42.5, r: 8, done: true })) }] })) }));
    const above = (sel, bar) => page.evaluate(([sel, bar]) => { const top = document.querySelector(bar).getBoundingClientRect().top; return [...document.querySelectorAll(sel)].filter(e => e.getBoundingClientRect().bottom <= top).length; }, [sel, bar]);
    const rows = await above('[data-act="open"][data-i]', ".dock .cta");
    check("Today shows at least three exercises without scrolling", rows >= 3, String(rows));
    await page.click('[data-act="open"][data-i="0"]'); await page.waitForTimeout(400);
    const sets = await above(".set", ".fdock .cta");
    check("the set buttons are visible without scrolling", sets >= 3, String(sets));
    await ctx.close();
  }

  // ---------------------------------------------------------------- timed hold and goals
  console.log("timed hold and goals");
  {
    const { ctx, page } = await open(browser, URL, baseSeed({ plan: { created: "", v: 2, items: [{ ex: 7, sets: [{ w: 30, r: "", done: false }, { w: 30, r: "", done: false }] }] } }));
    await page.click('[data-act="open"][data-i="0"]'); await page.click('[data-act="hold"]');
    await page.waitForTimeout(1300); await page.click('[data-act="holdstop"]');
    check("Done early logs the time actually held", await page.evaluate(() => { const s = S.plan.items[0].sets[0]; return s.done && s.w >= 1 && s.w <= 3; }));
    await page.evaluate(() => { S.settings.weekGoal = 5; S.settings.monthGoal = 8; S.plan = null; focus = null; render(); });
    check("weekly goal sets the ring", await page.evaluate(() => document.querySelectorAll(".hero .seg").length === 5 && /\/5/.test(document.querySelector(".hero-n").textContent)));
    check("monthly goal sets the month bar", /of 8/.test(await page.textContent(".month")));
    await ctx.close();
  }

  // ---------------------------------------------------------------- update and share
  console.log("update and share");
  for (const [w, h] of WIDTHS) {
    const { ctx, page } = await open(browser, URL, baseSeed({}), { w, h });
    await toSettings(page);
    check(`${w}px: Check for updates and Share app buttons`, !!(await page.$('[data-act="chkupd"]')) && !!(await page.$('[data-act="shareapp"]')));
    await page.click('[data-act="shareapp"]');
    await page.waitForSelector(".qr-box svg");
    const qr = await page.evaluate(() => ({ url: document.querySelector(".qr-url").textContent, app: appUrl(), w: document.querySelector(".qr-box").getBoundingClientRect().width }));
    check(`${w}px: share sheet shows a QR code for the app link`, qr.url === qr.app && qr.w >= 200, JSON.stringify(qr));
    // Owner, 2026-12-26: a tap on text never opens a Google search, so NO visible text may be selectable
    const selectable = await page.evaluate(() => [...document.querySelectorAll("body, body *")].filter(e => !e.matches("input,textarea,select,option,script,style")
      && [...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) && getComputedStyle(e).userSelect !== "none").map(e => e.className || e.tagName));
    check(`${w}px: no text can be selected, the share link too`, !selectable.length, selectable.join(","));
    check(`${w}px: share sheet has no sideways scroll`, await noOverflow(page));
    if (w === 375) {
      await page.click(".sheet-h [data-act='close']");
      await page.click('[data-act="chkupd"]');
      check("update check answers without a service worker", /Reload the page|latest/.test((await page.textContent(".toast")) || ""));
      check("QR encoder makes a valid 37x37 code for the app link", await page.evaluate(() => /viewBox="0 0 37 37"/.test(qrSVG("https://bagaljivko.github.io/Trening-app/"))));
    }
    await ctx.close();
  }

  // ---------------------------------------------------------------- data safety
  console.log("data safety");
  {
    const { ctx, page } = await open(browser, URL, null);
    await page.evaluate(() => { localStorage.clear(); localStorage.setItem("training-log-v1", '{"sessions":[{"id":"x"'); });
    await page.reload();
    check("unreadable data shows a warning", !!(await page.$(".banner.bad")));
    await page.click('[data-act="gen"]');
    check("unreadable data is never overwritten", (await page.evaluate(() => localStorage.getItem("training-log-v1"))) === '{"sessions":[{"id":"x"');
    check("unreadable data is also kept as a copy", (await page.evaluate(() => localStorage.getItem("training-log-v1.unreadable"))) === '{"sessions":[{"id":"x"');
    await page.evaluate(() => { localStorage.setItem("training-log-v1", JSON.stringify({ sessions: [{ id: "a", date: new Date().toISOString(), v: 2, items: [{ ex: 0, sets: [{ w: 60, r: 8 }] }] }], settings: { count: 7, lastExport: Date.now() } })); });
    await page.reload(); await page.waitForTimeout(500);
    const sn = await page.evaluate(async () => (await snapList()).map(x => x.reason));
    check("a safety copy is made before the data format upgrade and daily", sn.includes("upgrade") && sn.includes("daily"), sn.join(","));
    check("data carries a version number", (await stored(page)).schema === 1);
    check("no deleted-ids list is added until something is deleted (data untouched)", (await stored(page)).gone === undefined);
    await page.evaluate(() => { S.sessions = []; saveLocal(); });
    await page.evaluate(() => openSnapshots()); await page.waitForTimeout(300);
    let daily = null;
    for (const r of await page.$$('[data-act="snappick"]')) if (/Daily copy/.test(await r.innerText())) { daily = r; break; }
    await daily.click();
    check("a safety copy asks with hold to confirm, not a pop-up", !!(await page.$('.hold-ask [data-hold="usesnap"]')));
    await Promise.all([page.waitForNavigation(), holdIt(page, '[data-hold="usesnap"]')]);
    check("a safety copy brings lost workouts back", (await stored(page)).sessions.length === 1);
    await page.evaluate(() => { window.__set = Storage.prototype.setItem; Storage.prototype.setItem = function () { const e = new Error("full"); e.name = "QuotaExceededError"; throw e; }; S.settings.count = 6; saveLocal(); });
    await page.waitForTimeout(100);
    check("a failed save is reported", /couldn't be saved/.test((await page.textContent(".banner.bad")) || ""));
    await page.evaluate(() => { Storage.prototype.setItem = window.__set; });
    await ctx.close();
  }

  // ---------------------------------------------------------------- Google Drive (stand-in Google)
  console.log("Google Drive backup");
  {
    const files = {}; let n = 0;
    const handler = async route => {
      const req = route.request(), u = new globalThis.URL(req.url()), json = (o, s = 200) => route.fulfill({ status: s, contentType: "application/json", body: JSON.stringify(o) });
      if (u.pathname.endsWith("/about")) return json({ user: { emailAddress: "tester@example.com" } });
      let id = (u.pathname.match(/\/files\/([^/]+)$/) || [])[1];
      if (u.pathname.startsWith("/upload/")) {
        const parts = req.postDataBuffer().toString("utf8").split(/--training[a-z0-9]+/);
        const meta = JSON.parse(parts[1].split("\r\n\r\n")[1]);
        if (!id) { id = "f" + (++n); files[id] = { id, name: meta.name }; }
        files[id].content = parts[2].split("\r\n\r\n").slice(1).join("\r\n\r\n").replace(/\r\n$/, ""); files[id].modifiedTime = new Date().toISOString();
        return json({ id, modifiedTime: files[id].modifiedTime });
      }
      if (req.method() === "POST" && u.pathname.endsWith("/files")) { const meta = req.postDataJSON(); id = "d" + (++n); files[id] = { id, name: meta.name, folder: true }; return json({ id }); }
      if (id && req.method() === "DELETE") { delete files[id]; return route.fulfill({ status: 204, body: "" }); }
      if (id && u.searchParams.get("alt") === "media") return route.fulfill({ status: 200, contentType: "application/json", body: files[id].content });
      if (id) return files[id] ? json({ id, trashed: false }) : json({ error: { message: "nf" } }, 404);
      const q = u.searchParams.get("q") || "", name = (q.match(/name='([^']+)'/) || [])[1], has = (q.match(/name contains '([^']+)'/) || [])[1];
      return json({ files: Object.values(files).filter(f => name ? f.name === name : has ? f.name.includes(has) : false).map(f => ({ id: f.id, name: f.name, modifiedTime: f.modifiedTime || new Date().toISOString() })) });
    };
    const gis = () => { window.google = { accounts: { oauth2: { initTokenClient: cfg => ({ requestAccessToken: () => setTimeout(() => cfg.callback({ access_token: "tok", expires_in: 3600 }), 5) }), hasGrantedAllScopes: () => true, revoke: () => {} } } }; };
    const backup = () => { const f = Object.values(files).find(x => x.name === "training-log-backup.json"); return f && JSON.parse(f.content); };
    const seed = baseSeed({ settings: { count: 7, mute: true, lastExport: Date.now(), rest: "90", notes: { 0: "Bench 3" } }, weighins: [{ id: "w1", date: day(2).slice(0, 10), w: 88.4, waist: 90, chest: null, arm: null }], profile: { name: "Ilija", height: 183, startW: 92, goalW: 84 }, sessions: [{ id: "a", date: day(3), v: 2, items: [{ ex: 0, sets: [{ w: 60, r: 8 }] }] }], plan: { created: "", v: 2, items: [{ ex: 0, sets: [{ w: 62.5, r: 8, done: false }, { w: 62.5, r: 8, done: false }] }] } });
    const ctx = await browser.newContext({ viewport: { width: 375, height: 667 }, serviceWorkers: "block" });
    await ctx.route("https://www.googleapis.com/**", handler); await ctx.addInitScript(gis);
    const page = await ctx.newPage(); page.on("dialog", d => d.accept());
    await page.goto(URL); await page.evaluate(s => localStorage.setItem("training-log-v1", JSON.stringify(s)), seed); await page.reload();
    await toSettings(page); await page.click('[data-act="driveconnect"]'); await page.waitForTimeout(800);
    { const wk = await page.evaluate(() => ymd(weekStart(new Date())));
      check("a dated weekly copy is kept on Drive", Object.values(files).some(f => f.name === `training-log-backup-${wk}.json` && JSON.parse(f.content).sessions.length === 1));
      for (let k = 1; k <= 9; k++) { const d = new Date(Date.now() - k * 7 * 864e5); const key = d.toISOString().slice(0, 10); files["old" + k] = { id: "old" + k, name: `training-log-backup-${key}.json`, content: JSON.stringify({ app: "training-log", sessions: [] }), modifiedTime: d.toISOString() }; }
      delete files[Object.keys(files).find(k => files[k].name === `training-log-backup-${wk}.json`)];
      await page.evaluate(async () => { drive.weekCopy = ""; await driveBackupNow(); });
      const copies = Object.values(files).filter(f => /^training-log-backup-\d/.test(f.name)).map(f => f.name).sort();
      check("only the last 8 weekly copies are kept, oldest removed", copies.length === 8 && copies[7] === `training-log-backup-${wk}.json` && !files.old9 && !files.old8);
      await toSettings(page); await page.click('[data-act="driverestore"]'); await page.waitForSelector('[data-act="drivecopy"]', { timeout: 5000 });
      check("Restore from Drive lists the latest backup and the weekly copies", (await page.$$('[data-act="drivecopy"]')).length === 8 && await page.isVisible('[data-act="drivelatest"]'));
      await page.click('[data-act="drivelatest"]'); await page.waitForSelector('[data-act="dorestore"]', { timeout: 3000 });
      check("picking a backup shows what it would add before changing anything", (await page.evaluate(() => S.sessions.length)) === 1);
      await page.evaluate(() => { sheet = null; tab = "today"; render(); }); }
    check("connecting Drive makes a first backup", backup() && backup().sessions.length === 1 && Object.values(files).some(f => f.folder && f.name === "Training log"));
    const ups = () => Object.values(files).find(x => x.name === "training-log-backup.json").modifiedTime;
    const u0 = ups();
    await page.click('[data-tab="today"]'); await page.click('[data-act="open"][data-i="0"]'); await page.click('#ctaBox [data-act="done"]'); await page.waitForTimeout(4800);
    check("no Drive upload on every set tap mid-workout", ups() === u0);
    await page.click('#ctaBox [data-act="done"]'); await page.waitForTimeout(5200);
    check("no Drive upload while the Undo bar can still take the workout back", backup().sessions.length === 1 && await page.isVisible(".utoast"));
    await page.waitForTimeout(3400);
    check("finished workout is backed up to Drive", backup().sessions.length === 2);
    await ctx.close();
    const ctx2 = await browser.newContext({ viewport: { width: 375, height: 667 }, serviceWorkers: "block" });
    await ctx2.route("https://www.googleapis.com/**", handler); await ctx2.addInitScript(gis);
    const p2 = await ctx2.newPage(); p2.on("dialog", d => d.accept());
    await p2.goto(URL);
    check("a wiped/new app offers to restore from Google Drive on Today", await p2.isVisible('.rs-ban [data-act="drivefind"]'));
    await p2.click('.rs-ban [data-act="drivefind"]'); await p2.waitForTimeout(900);
    const got = await p2.evaluate(() => ({ s: S.sessions.length, w: S.weighins.length, waist: (S.weighins[0] || {}).waist, name: S.profile.name, goal: S.profile.goalW, lang: S.settings.lang, rest: S.settings.rest, notes: S.settings.notes, connected: drive.connected, banner: !!document.querySelector(".rs-ban") }));
    check("one tap brings back every workout, weigh-in, profile and setting", got.s === 2 && got.w === 1 && got.waist === 90 && got.name === "Ilija" && got.goal === 84 && got.rest === seed.settings.rest && JSON.stringify(got.notes) === JSON.stringify(seed.settings.notes || {}) && got.connected && !got.banner);
    check("restoring didn't shrink the Drive backup", backup().sessions.length === 2 && backup().weighins.length === 1);
    await ctx2.close();
    // a phone that already has a different workout connects: the Drive backup is merged in, never overwritten
    const ctx3 = await browser.newContext({ viewport: { width: 375, height: 667 }, serviceWorkers: "block" });
    await ctx3.route("https://www.googleapis.com/**", handler); await ctx3.addInitScript(gis);
    const p3 = await ctx3.newPage(); p3.on("dialog", d => d.accept());
    await p3.goto(URL); await p3.evaluate(s => localStorage.setItem("training-log-v1", JSON.stringify(s)), baseSeed({ sessions: [{ id: "z", date: day(1), v: 2, items: [{ ex: 1, sets: [{ w: 100, r: 5 }] }] }], profile: { name: "Local" }, plan: { created: "", v: 2, items: [{ ex: 0, sets: [{ w: 50, r: 8, done: false }, { w: 50, r: 8, done: false }] }] } })); await p3.reload();
    await toSettings(p3); await p3.click('[data-act="driveconnect"]'); await p3.waitForTimeout(900);
    const m = await p3.evaluate(() => ({ s: S.sessions.map(x => x.id).sort().join(), w: S.weighins.length, name: S.profile.name }));
    check("connecting with data on the phone merges the Drive backup in (nothing lost on either side)", m.s.split(",").length === 3 && m.s.split(",").includes("a") && m.s.split(",").includes("z"));
    check("profile already on the phone is kept when merging", m.name === "Local" && m.w === 1);
    check("the Drive backup now holds everything from both", backup().sessions.length === 3 && backup().weighins.length === 1);
    // the workout in progress is backed up too, after a pause
    await p3.evaluate(() => { DRIVE.LIVE_DELAY = 300; });
    await p3.click('[data-tab="today"]'); await p3.click('[data-act="open"][data-i="0"]'); await p3.click('#ctaBox [data-act="done"]'); await p3.waitForTimeout(8200);   // 7 s Undo window, then the quiet delay
    check("the workout in progress is in the Drive backup", !!(backup().plan && backup().plan.items.some(it => it.sets.some(st => st.done))));
    await ctx3.close();
  }

  // ---------------------------------------------------------------- updates (real service worker)
  console.log("updates wait for Reload and leave Gitara alone");
  {
    const ctx = await browser.newContext({ viewport: { width: 375, height: 667 } });
    const page = await ctx.newPage();
    await page.goto(URL); await page.evaluate(async () => { await navigator.serviceWorker.ready; }); await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await page.evaluate(async () => { const c = await caches.open("gitara-v1"); await c.put("/Gitara/index.html", new Response("gitara")); });
    serve.swOverride = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8").replace(/training-v\d+/, "training-v999");   // "publish" a new version
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await page.waitForSelector("#updateBar", { timeout: 30000 });
    check("a new version waits instead of taking over", await page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration()).waiting));
    await Promise.all([page.waitForNavigation({ timeout: 30000 }), page.click("#updateBar button")]);
    await page.waitForTimeout(500);
    const keys = await page.evaluate(() => caches.keys());
    check("Reload switches to the new version", keys.includes("training-v999"), keys.join(","));
    check("an update never deletes Gitara's offline files", keys.includes("gitara-v1"), keys.join(","));
    serve.swOverride = null;
    await ctx.close();
  }

  // ---------------------------------------------------------------- motion standard (Cookbook ui-motion-standards)
  // Every pattern: assert the end state, once with motion and once with reduced motion emulated.
  for (const rm of ["no-preference", "reduce"]) {
    console.log(`motion standard (${rm === "reduce" ? "reduced motion" : "full motion"})`);
    const tag = s => `${s} [${rm}]`;
    const sess = [0, 1].map(k => ({ id: "m" + k, date: day(20 + k), v: 2, items: [{ ex: 0, sets: [{ w: 50, r: 8 }] }] }));
    const seed = baseSeed({ sessions: sess, weighins: [{ id: "wq", date: day(3).slice(0, 10), w: 80 }],
      plan: { created: "", v: 2, items: [{ ex: 0, sets: [{ w: 60, r: 8, done: false }] }, { ex: 31, sets: [{ w: 0, r: 10, done: false }] }] } });
    const { ctx, page } = await open(browser, URL, seed);
    await page.emulateMedia({ reducedMotion: rm });
    let dialogs = 0; page.on("dialog", () => dialogs++);

    // 1 toggle squash: real switches, flipped by tap and by keyboard
    await toSettings(page);
    const sw = '[role="switch"][data-act="rirset"]';
    const before = await page.getAttribute(sw, "aria-checked");
    await page.click(sw);
    check(tag("a switch flips aria-checked"), (await page.getAttribute(sw, "aria-checked")) !== before && (await page.evaluate(() => rirOn())) === (before !== "true"));
    await page.focus(sw); await page.keyboard.press("Space");
    check(tag("a switch works by keyboard"), (await page.getAttribute(sw, "aria-checked")) === before);
    check(tag("every on/off setting is a switch"), (await page.$$('.toggle:not([role="switch"])')).length === 0 && (await page.$$('[role="switch"]')).length >= 3);

    // 4 tap pill glide: the chosen chip ends selected
    await page.click('[data-act="restset"][data-v="90"]');
    check(tag("a chip moves the selection"), await page.evaluate(() => S.settings.rest === "90" && document.querySelector('[data-act="restset"].on').dataset.v === "90"));

    // 2 hold to confirm (Drive disconnect), with a stand-in connection
    await page.evaluate(() => { Object.assign(drive, { connected: true, email: "me@example.com" }); render(); });
    await page.click('[data-act="driveask"]');
    check(tag("disconnect asks with hold to confirm, no pop-up"), await page.isVisible('[data-hold="drivedisconnect"]') && dialogs === 0);
    await holdIt(page, '[data-hold="drivedisconnect"]', 400);
    check(tag("letting go early does nothing"), await page.evaluate(() => drive.connected));
    await page.focus('[data-hold="drivedisconnect"]'); await page.keyboard.down("Space"); await page.waitForTimeout(1350); await page.keyboard.up("Space");
    check(tag("holding Space for 1.2 s confirms"), await page.evaluate(() => !drive.connected));

    // 6 button to progress: busy (no %), then a tick, then back
    await page.evaluate(() => { Object.assign(drive, { connected: true, email: "me@example.com" }); window.driveBackupNow = () => new Promise(r => setTimeout(() => r(Date.now()), 500)); render(); });
    await page.click('[data-act="drivenow"]');
    const bz = await page.$eval('[data-act="drivenow"]', b => ({ s: b.dataset.s, busy: b.getAttribute("aria-busy"), t: b.innerText }));
    check(tag("Back up now turns into a busy bar without a made-up percentage"), bz.s === "busy" && bz.busy === "true" && !/%/.test(bz.t), JSON.stringify(bz));
    await page.waitForTimeout(700);
    check(tag("then shows the tick"), (await page.getAttribute('[data-act="drivenow"]', "data-s")) === "ok");
    await page.waitForTimeout(1900);
    check(tag("then goes back to the button"), (await page.getAttribute('[data-act="drivenow"]', "data-s")) === "");

    // 5 skeleton while Drive answers, then the real sheet
    await page.evaluate(() => { window.driveReadBackup = () => new Promise(r => setTimeout(() => r({ app: "training-log", sessions: [], weighins: [] }), 600)); window.driveCopies = async () => []; });
    await page.click('[data-act="driverestore"]');
    check(tag("the Drive list shows a skeleton while it loads"), (await page.$$(".row.skel")).length === 3 && !!(await page.$('[aria-busy="true"]')));
    await page.waitForSelector('[data-act="dorestore"]', { timeout: 3000 });
    check(tag("the skeleton is replaced by the real list"), (await page.$$(".row.skel")).length === 0);
    await page.evaluate(() => { sheet = null; Object.assign(drive, { connected: false }); render(); });

    // 11 undo toast: delete a workout, Undo puts it back exactly
    await page.click('[data-tab="history"]');
    const n0 = await page.evaluate(() => S.sessions.length);
    await page.evaluate(() => { sheet = { type: "summary", id: "m0" }; render(); });
    check(tag("a new sheet's contents cascade in"), !!(await page.$(".sheet.cas")));
    await page.click('[data-act="delsess"]');
    check(tag("delete shows an Undo bar with a countdown, no pop-up"), dialogs === 0 && await page.isVisible(".utoast .ucd") && /Undo/.test(await page.textContent(".utoast")));
    check(tag("the deleted id is kept so Drive can't bring it back"), JSON.stringify((await stored(page)).gone.sess) === '["m0"]' && (await stored(page)).sessions.length === n0 - 1);
    await page.click(".utoast button");
    check(tag("Undo puts the workout back where it was"), await page.evaluate(() => S.sessions.length === 2 && S.sessions[0].id === "m0" && !S.gone.sess.length && sheet && sheet.id === "m0"));
    // 13 number roll ends on the real count
    await page.evaluate(() => { sheet = null; render(); });
    await page.evaluate(() => { sheet = { type: "summary", id: "m0" }; render(); });
    await page.click('[data-act="delsess"]');
    await page.waitForTimeout(rm === "reduce" ? 100 : 1100);
    check(tag("the workout count rolls to the new number"), (await page.textContent('[data-roll="h-total"]')).trim() === String(n0 - 1));
    await page.waitForTimeout(rm === "reduce" ? 7300 : 6300);
    check(tag("after 7 s the bar closes and the delete stays"), !(await page.$(".utoast")) && (await stored(page)).sessions.length === n0 - 1);
    const rp = await page.evaluate(() => { const r = restorePlan({ sessions: [{ id: "m0", date: new Date().toISOString(), v: 2, items: [{ ex: 0, sets: [{ w: 1, r: 1 }] }] }] }); return [r.newSess.length, r.goneSess.length]; });
    check(tag("a backup holding the deleted workout doesn't add it back by itself"), rp[0] === 0 && rp[1] === 1);
    // restore on purpose: the "include deleted" switch brings it back
    await page.evaluate(() => { sheet = { type: "restore", file: "x", data: { app: "training-log", sessions: [{ id: "m0", date: new Date().toISOString(), v: 2, items: [{ ex: 0, sets: [{ w: 50, r: 8 }] }] }] } }; render(); });
    check(tag("the restore sheet offers to include deleted ones, off by default"), (await page.getAttribute('[data-act="incgone"]', "aria-checked")) === "false");
    await page.click('[data-act="incgone"]');
    check(tag("the include switch turns on"), (await page.getAttribute('[data-act="incgone"]', "aria-checked")) === "true");
    await page.click('[data-act="dorestore"]');
    check(tag("restoring with it on brings the deleted workout back"), await page.evaluate(() => S.sessions.some(s => s.id === "m0") && !S.gone.sess.includes("m0")));

    // weigh-in: 12 shake on error, then delete with Undo
    await page.click('[data-tab="body"]');
    await page.evaluate(() => { sheet = { type: "weighin" }; render(); });
    await page.fill("#wi-w", ""); await page.click('[data-act="wisave"]');
    check(tag("a wrong weight is flagged in words next to the field"), (await page.getAttribute("#wi-w", "aria-invalid")) === "true" && /Enter your weight in kg/.test(await page.textContent(".ferr")));
    await page.fill("#wi-w", "81");
    check(tag("fixing it clears the error"), !(await page.getAttribute("#wi-w", "aria-invalid")) && !(await page.$(".ferr")));
    await page.evaluate(() => { sheet = { type: "weighin", id: "wq" }; render(); });
    await page.click('[data-act="widel"]');
    check(tag("deleting a weigh-in offers Undo"), dialogs === 0 && await page.isVisible(".utoast") && (await stored(page)).gone.wi.includes("wq"));
    await page.click(".utoast button");
    check(tag("Undo brings the weigh-in back"), await page.evaluate(() => S.weighins.some(w => w.id === "wq") && !S.gone.wi.length));

    check(tag("Undo reopens the weigh-in you were on"), await page.evaluate(() => !!sheet && sheet.id === "wq"));
    await page.evaluate(() => { sheet = null; render(); });
    // Today: remove exercise and discard become Undo
    await page.click('[data-tab="today"]'); await page.click('[data-act="open"][data-i="0"]');
    await page.click('[data-act="removefocus"]');
    check(tag("remove exercise offers Undo"), dialogs === 0 && await page.isVisible(".utoast") && await page.evaluate(() => S.plan.items.length === 1));
    await page.click(".utoast button");
    check(tag("Undo puts the exercise back"), await page.evaluate(() => S.plan.items.length === 2 && S.plan.items[0].ex === 0));
    await page.evaluate(() => { focus = null; render(false); });
    await page.click('[data-act="discard"]');
    check(tag("discard offers Undo"), dialogs === 0 && await page.evaluate(() => S.plan === null) && await page.isVisible(".utoast"));
    await page.click(".utoast button");
    check(tag("Undo brings today's workout back"), await page.evaluate(() => !!S.plan && S.plan.items.length === 2));

    // 17 confetti only for the rare win: the monthly goal
    await page.evaluate(() => { S.settings.monthGoal = 1; delete S.settings.goalWon; S.sessions = S.sessions.filter(s => new Date(s.date) < new Date(new Date().getFullYear(), new Date().getMonth(), 1)); S.plan.items = [S.plan.items[0]]; saveLocal(); render(); });
    await page.click('[data-act="open"][data-i="0"]'); await page.click('#ctaBox [data-act="done"]');
    await page.waitForTimeout(150);
    check(tag("reaching the monthly goal is celebrated once"), await page.evaluate(() => !!S.settings.goalWon) && /Monthly goal reached/.test((await page.textContent(".toast")) || ""));
    check(tag("confetti only with motion on"), rm === "reduce" ? !(await page.$(".confetti")) : !!(await page.$(".confetti")));
    check(tag("no pop-ups anywhere in these flows"), dialogs === 0);
    check(tag("no errors"), !page.errors.length, page.errors.join(" | "));
    await ctx.close();
  }

  await browser.close(); srv.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
