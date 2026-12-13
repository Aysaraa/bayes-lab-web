import { C, LABELS, api, h, icon, seg, plot, layout, axis, loading, loaded, failed, CONFIG_3D, onScreen } from "../core.js";

// Use case: tuning a terrain-following drone. Each experiment is one simulated
// test flight over the same mountain course; BO-EI and Random Search pick the
// three controller settings (Kp, Kv, look-ahead L).
const KEYS = { bo: "bo_ei", rs: "random_search" };
// cost of a test flight in a small robotics lab (an assumption, written on the page)
const MIN = 5, PROP = 15; // minutes per flight (charge, set up, fly), euros of propellers per crash
const SMOOTH = 3;          // cm above the best possible flight
const NB = " ";
const time = (n) => { const m = n * MIN, h = Math.floor(m / 60); return h ? `${h}${NB}h${m % 60 ? `${NB}${m % 60}${NB}min` : ""}` : `${m}${NB}min`; };
const STATUS = { smooth: ["match", "smooth"], ok: ["close", "good"], wobbly: ["near", "rough"], crash: ["far", "crashed"] };
const STROKE = { smooth: "#0b7a5d", ok: "#0e8a69", wobbly: "#b07d00", crash: "#d6334a" };
const ZMAX = 6.4;
const COURSE_NAMES = { alps: "Alps", hills: "Hills", canyon: "Canyon" };
// what each course looks like, for the side panel
const MISSIONS = {
  alps: [["14 m", "a hill"], ["28 m", "a steep <b>peak</b>"], ["36 m", "a <b>down-gust</b> in the valley"], ["47 m", "a <b>cliff</b> up to the mesa"]],
  hills: [["10 m", "five rolling hills"], ["40 m", "a <b>down-gust</b>"], ["48 m", "the <b>big hill</b>"], ["", "gentle ground, no cliffs"]],
  canyon: [["12 m", "a <b>drop</b> into the canyon"], ["20 m", "a rock and a <b>down-gust</b>"], ["31 m", "a 3 m <b>wall</b>"], ["55 m", "a narrow <b>pinnacle</b>"]],
};
const DEBRIS = Array.from({ length: 9 }, (_, j) => [Math.cos(j * 2.4) * (40 + (j * 17) % 30), -60 - (j * 23) % 50, 2 + (j % 3)]);
const gainText = (g, sep = " · ") => `Kp ${g[0]}${sep}Kv ${g[1]}${sep}look-ahead ${(+g[2]).toFixed(1)}${NB}m`;
let COURSE = null;

export async function render(main) {
  const s = { course: "alps", budget: 20, run: 0, lastRun: 0, n: 0, p: 0, raf: 0, traf: 0, done: false };
  const page = h(`<div class="page flight-page">
    <div class="page-head">
      <span class="eyebrow">Use case · Robotics</span>
      <h1 class="page-title" style="margin-top:12px">Fly over the mountains <span class="serif">without hitting one.</span></h1>
      <p class="lead" style="font-size:16.5px">A survey drone must hold 1.5 m above the ground over hills, peaks, gusty valleys and cliffs.
        Each experiment is one test flight. <b>BO</b> picks the next controller settings, <b>Random Search</b> guesses. Which drone hits the mountain?</p>
    </div>

    <div class="paint-stage card">
      <aside class="paint-side">
        <div class="flight-mission">
          <div class="field" style="margin-bottom:14px"><label>Test course</label><div id="f-course"></div></div>
          <div class="k">The course · 70 m at 5 m/s</div>
          <ol id="f-mission"></ol>
          <div class="k" style="margin-top:16px">Three settings to tune</div>
          <ul class="flight-knobs">
            <li><span class="mono">Kp</span><span>how hard it climbs or sinks back to 1.5&nbsp;m</span></li>
            <li><span class="mono">Kv</span><span>how much it brakes that motion</span></li>
            <li><span class="mono">L</span><span>how far ahead the lidar looks <i class="lidar-swatch"></i></span></li>
          </ul>
          <p>Too timid and it hits the peak. Too eager and it shakes. Looks too far ahead and it flies high for nothing.</p>
        </div>
        <div class="field"><label>Test flights</label><div id="f-budget"></div></div>
        <button class="btn primary lg block" id="f-run" data-go>${icon("play")} Start the flight tests</button>
        <div class="paint-cost">One flight = <b>${MIN} min</b> · one crash = <b>€${PROP}</b> of propellers</div>
      </aside>
      <div class="paint-benches">
        ${["bo", "rs"].map((k) => `<div class="bench" id="b-${k}">
          <div class="bench-head">
            <span class="k"><span class="swatch" style="background:${C[KEYS[k]]}"></span>${LABELS[KEYS[k]]}</span>
            <span class="hint mono" id="b-${k}-count"></span>
          </div>
          <canvas class="fscene" id="b-${k}-scene" aria-label="Side view of the test flights over the mountain course"></canvas>
          <div class="flight-stats">
            <div class="bench-de" id="b-${k}-best">—</div>
            <div class="pill" id="b-${k}-pill">waiting</div>
            <div class="flight-gains mono" id="b-${k}-gains"></div>
            <div class="flight-crash" id="b-${k}-crash"></div>
          </div>
          <div class="flights" id="b-${k}-tiles"></div>
        </div>`).join("")}
      </div>
    </div>

    <div class="card verdict" id="f-verdict" hidden></div>

    <div class="card transfer" id="f-transfer" hidden>
      <div class="transfer-head">
        <div><div class="eyebrow">Does the tuning carry over?</div>
          <h3 id="f-transfer-title">Fly the tuned drones over new terrain.</h3>
          <p class="note" id="f-transfer-note">Both methods tuned their drone on one course only. Their best settings now fly the two courses they never saw, with no new tuning.</p></div>
        <button class="btn primary" id="f-transfer-go">${icon("play")} Test on new terrain</button>
      </div>
      <div class="transfer-grid" id="f-transfer-grid"></div>
    </div>

    <div class="grid g2" style="margin-top:16px">
      <div class="card chart-card"><div class="card-title">Best flight so far <span class="hint">cm of height error above the best possible flight · log scale</span></div>
        <div class="chart" id="f-curve" style="height:320px"></div></div>
      <div class="card chart-card"><div class="card-title">Settings space <span class="hint">each dot is one test flight · red = crash · drag to rotate</span></div>
        <div class="chart" id="f-cube" style="height:320px"></div></div>
    </div>

    <div class="card luck" style="margin-top:16px">
      <div><div class="card-title" style="margin:0">One run can be lucky.</div>
        <p class="note" style="margin:4px 0 0">Repeat the whole tuning 30 times with 30 seeds, like the main experiments.</p></div>
      <div class="luck-out" id="f-luck"></div>
      <button class="btn" id="f-repeat">${icon("restart")} Repeat 30 times</button>
    </div>

    <details class="more" style="margin-top:16px">
      <summary>Is this real?</summary>
      <div class="body">
        <p>Survey, mapping and crop-spraying drones fly low over uneven ground with a terrain-following controller, and robotics teams tune
          such controllers with Bayesian Optimization, because every real test costs battery, time and sometimes hardware, and "how good was
          this flight" has no formula.</p>
        <p>The controller here works like the height controller of PX4 and ArduPilot: the height error sets a wanted climb rate
          (gain <span class="mono">Kp</span>, limited to 3 m/s up and 2.5 m/s down), and the climb-rate error sets the motor thrust
          (gain <span class="mono">Kv</span>). A forward lidar looks <span class="mono">L</span> metres ahead and the drone aims for 1.5 m above the
          highest ground it sees. The flight is Newton physics with the limits of a 1 kg drone: thrust between 0 and 2.2 g, a 120 ms motor delay,
          a 60 ms delay and noise on the height sensor (the same noise in every flight, so a flight is repeatable), air drag, and a 5 N down-gust
          in the valley. The vertical scale of the picture is stretched so the course fits.</p>
        <p>The score is the mean distance from the 1.5 m line in cm, plus a small penalty for shaky motors; touching the ground is a crash and adds 150.
          The page shows the score above the best possible flight, found by a dense search over all settings.</p>
        <p>The BO loop (EI, 4 Latin hypercube start points), the GP and Random Search are the group code. Settings specific to this task, the same for both
          methods: the three numbers are searched in log scale, BO models log(score + 1) so the crash penalty does not dominate the GP, and the GP length
          scale is 0.2 instead of 1.0, because the good settings sit in a narrow region (<span class="mono">bonus/flight.py</span>).</p>
        <p>The costs are an assumption for a small lab: ${MIN} minutes per flight (charge, set up, fly) and €${PROP} of propellers per crash.</p>
      </div>
    </details>
  </div>`);
  main.appendChild(page);

  const $ = (q) => page.querySelector(q);
  const runBtn = $("#f-run"), curve = $("#f-curve"), cube = $("#f-cube");
  let D = null, token = 0;

  seg($("#f-budget"), [["15", "15"], ["20", "20"], ["30", "30"]], String(s.budget), (v) => { s.budget = Number(v); idle(); });
  const mission = () => { $("#f-mission").innerHTML = MISSIONS[s.course].map(([t, txt]) => `<li><span class="t">${t}</span><span>${txt}</span></li>`).join(""); };
  const courseCache = {};
  async function loadCourse(name) {
    if (!courseCache[name]) courseCache[name] = await api(`/api/flight_course?course=${name}`);
    return courseCache[name];
  }
  seg($("#f-course"), Object.entries(COURSE_NAMES).map(([k, v]) => [k, v]), s.course, async (v) => {
    s.course = v; mission(); token++; stop();
    try { COURSE = await loadCourse(v); } catch (e) { /* drawn after the first run */ }
    idle();
  });

  const regret = (f) => f.cost - D.f_min;
  const status = (f) => (f.crashed ? "crash" : regret(f) < SMOOTH ? "smooth" : regret(f) < 15 ? "ok" : "wobbly");
  const bestIdx = (list, n) => { let b = 0; for (let i = 1; i < n; i++) if (list[i].cost < list[b].cost) b = i; return b; };

  // ------------------------------------------------------------------ geometry
  const groundAt = (x) => { const c = COURSE, u = Math.max(0, Math.min(c.h.length - 1.001, x / 0.25)), i = Math.floor(u); return c.h[i] + (c.h[i + 1] - c.h[i]) * (u - i); };
  const stepX = () => COURSE.speed * COURSE.dt;                                // metres between path samples
  const zAt = (z, u) => { const i = Math.floor(u); if (i >= z.length - 1) return z[z.length - 1]; return z[i] + (z[i + 1] - z[i]) * (u - i); };
  function geom(W, H) {
    const L = 10, R = 10, T = 12, B = 22;
    return { W, H, T, G: H - B, X: (x) => L + (x / COURSE.length) * (W - L - R), Y: (z) => T + (1 - z / ZMAX) * (H - B - T), L, R };
  }
  function sizeCanvas(c) {
    const r = c.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    if (c.width !== Math.round(r.width * dpr) || c.height !== Math.round(r.height * dpr)) { c.width = Math.round(r.width * dpr); c.height = Math.round(r.height * dpr); }
    const ctx = c.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return [ctx, r.width, r.height, dpr];
  }

  // the still part of the scene (sky, far ridges, terrain, labels) is drawn once per size
  const bg = new Map();
  function background(W, H, dpr) {
    const key = `${COURSE.name}:${W}x${H}x${dpr}`;
    if (bg.has(key)) return bg.get(key);
    const cv = document.createElement("canvas"); cv.width = W * dpr; cv.height = H * dpr;
    const ctx = cv.getContext("2d"); ctx.scale(dpr, dpr);
    const g = geom(W, H), { X, Y, G } = g, n = 180;
    const sky = ctx.createLinearGradient(0, 0, 0, G); sky.addColorStop(0, "#eaf0f7"); sky.addColorStop(1, "#fafbfc");
    ctx.fillStyle = sky; ctx.beginPath(); ctx.roundRect(0, 0, W, G + 2, 10); ctx.fill();
    // far ridges, only scenery
    for (const [base, amp, f1, f2, col] of [[4.6, 0.5, 0.11, 0.37, "#e8edf4"], [3.6, 0.45, 0.17, 0.45, "#e2e8f0"]]) {
      ctx.fillStyle = col; ctx.beginPath(); ctx.moveTo(X(0), G);
      for (let i = 0; i <= n; i++) { const x = (i / n) * COURSE.length; ctx.lineTo(X(x), Y(base + amp * Math.sin(x * f1 + base) + 0.35 * amp * Math.sin(x * f2))); }
      ctx.lineTo(X(COURSE.length), G); ctx.closePath(); ctx.fill();
    }
    // gust zone
    const [g0, g1] = COURSE.gust;
    ctx.fillStyle = "rgba(100,116,139,0.06)"; ctx.fillRect(X(g0), g.T, X(g1) - X(g0), G - g.T);
    // terrain
    const earth = ctx.createLinearGradient(0, Y(3.2), 0, G); earth.addColorStop(0, "#c4cfbb"); earth.addColorStop(1, "#a9b59f");
    ctx.fillStyle = earth; ctx.beginPath(); ctx.moveTo(X(0), G + 2);
    COURSE.x.forEach((x, i) => ctx.lineTo(X(x), Y(COURSE.h[i])));
    ctx.lineTo(X(COURSE.length), G + 2); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#7f8b76"; ctx.lineWidth = 1.5; ctx.beginPath();
    COURSE.x.forEach((x, i) => (i ? ctx.lineTo(X(x), Y(COURSE.h[i])) : ctx.moveTo(X(x), Y(COURSE.h[i])))); ctx.stroke();
    // the 1.5 m line the drone should follow
    ctx.setLineDash([3, 5]); ctx.strokeStyle = "rgba(71,85,105,0.55)"; ctx.lineWidth = 1.1; ctx.beginPath();
    COURSE.x.forEach((x, i) => (i ? ctx.lineTo(X(x), Y(COURSE.h[i] + COURSE.clearance)) : ctx.moveTo(X(x), Y(COURSE.h[i] + COURSE.clearance)))); ctx.stroke(); ctx.setLineDash([]);
    // labels
    ctx.font = '9.5px "Geist Mono", ui-monospace, monospace'; ctx.textAlign = "center"; ctx.fillStyle = "#4b5547";
    // low enough inside the hill that the crash marks on its slopes do not cover the name
    ctx.strokeStyle = "rgba(255,255,255,0.45)"; ctx.lineWidth = 3; ctx.lineJoin = "round";
    if (W > 520) for (const [x, name] of COURSE.features) {
      const ty = Math.min(Y(groundAt(x)) + 30, G - 7), t = name.toUpperCase();
      ctx.strokeText(t, X(x), ty); ctx.fillText(t, X(x), ty);
    }
    ctx.fillStyle = C.muted;
    ctx.fillText("DOWN-GUST", X((g0 + g1) / 2), g.T + 14);
    ctx.textAlign = "left"; ctx.fillStyle = "#64748b"; if (W > 700) ctx.fillText("1.5 m line", X(0.8), Y(groundAt(0.8) + 0.62));
    ctx.fillStyle = "#74747d"; ctx.textAlign = "center";
    for (let x = 0; x <= COURSE.length; x += W > 520 ? 10 : 20) ctx.fillText(`${x} m`, X(x) + (x === 0 ? 8 : x === COURSE.length ? -10 : 0), H - 6);
    // finish flag
    const fx = X(COURSE.length) - 3, fy = Y(groundAt(COURSE.length));
    ctx.strokeStyle = "#3f3f46"; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(fx, fy); ctx.lineTo(fx, fy - 22); ctx.stroke();
    for (let r = 0; r < 2; r++) for (let q = 0; q < 3; q++) { ctx.fillStyle = (r + q) % 2 ? "#fff" : "#18181b"; ctx.fillRect(fx - 12 + q * 4, fy - 22 + r * 4, 4, 4); }
    if (bg.size > 12) bg.clear();
    bg.set(key, cv);
    return cv;
  }

  // ------------------------------------------------------------------ the scene
  // draw with another course for a moment (the transfer test), then switch back
  function withCourse(c, fn) { const keep = COURSE; COURSE = c; try { return fn(); } finally { COURSE = keep; } }
  function wind(ctx, g, now) {
    const [g0, g1] = COURSE.gust, { X, G } = g;
    ctx.strokeStyle = "rgba(100,116,139,0.28)"; ctx.lineWidth = 1;
    for (let j = 0; j < 9; j++) {
      const px = X(g0) + 4 + ((j * 29) % Math.max(1, X(g1) - X(g0) - 8)), span = G - g.T - 30, py = g.T + 20 + ((j * 41 + now * 0.09) % span);
      ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - 3, py + 12); ctx.stroke();
    }
  }
  function trail(ctx, g, z, upto, color, w, alpha) {
    const { X, Y } = g, sx = stepX();
    ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = w; ctx.lineJoin = "round"; ctx.lineCap = "round"; ctx.beginPath();
    const m = Math.min(z.length, Math.floor(upto) + 1);
    for (let i = 0; i < m; i++) { const x = X(i * sx), y = Y(z[i]); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); }
    if (upto < z.length - 1) ctx.lineTo(X(upto * sx), Y(zAt(z, upto)));
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  // one drone in the air (or crashed) at progress u, with its trail
  function flyer(ctx, g, f, u, now, col, readout = true) {
    const { X, Y, W } = g, sx = stepX();
    const z = f.z, last = z.length - 1, uu = Math.min(u, last), crashedNow = f.crashed && u >= last;
    trail(ctx, g, z, uu, col, 2.4, 1);
    const xm = uu * sx, zz = zAt(z, uu), dx = X(xm), dy = Y(zz);
    if (crashedNow) {
      const since = (u - last) * COURSE.dt;                                    // seconds since the crash
      const r = 6 + since * 80, al = Math.max(0, 1 - since * 2.2);
      if (al > 0) { ctx.strokeStyle = `rgba(214,51,74,${al})`; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(dx, dy, r, 0, 7); ctx.stroke(); }
      const tt = Math.min(since, 0.55);
      ctx.fillStyle = "#3f3f46";
      for (const [vx, vy, sz] of DEBRIS) {
        const x = dx + vx * tt * 0.6, gy = Y(groundAt(xm + (vx * tt * 0.6) / ((X(1) - X(0)) || 1))) - sz;
        ctx.fillRect(x, Math.min(gy, dy - 4 + vy * tt + 0.5 * 260 * tt * tt), sz, sz * 0.6);
      }
      droneShape(ctx, dx, dy - 5, 0.9, now, 0, false, col, dsc(W));
      ctx.fillStyle = C.min; ctx.font = '600 11px "Geist Mono", monospace'; ctx.textAlign = "center";
      ctx.fillText("CRASH", dx, Math.max(g.T + 30, dy - 26));
    } else {
      const h0 = groundAt(xm), clr = zz - h0, e = Math.abs(clr - COURSE.clearance);
      // lidar beam to the ground L metres ahead
      const L = f.gains[2], hx = Math.min(COURSE.length, xm + L), hy = Y(groundAt(hx));
      ctx.fillStyle = "rgba(245,184,0,0.12)"; ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(X(hx) - 4, hy); ctx.lineTo(X(hx) + 4, hy); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "rgba(201,138,0,0.85)"; ctx.lineWidth = 1; ctx.setLineDash([2, 2]);
      ctx.beginPath(); ctx.moveTo(dx, dy); ctx.lineTo(X(hx), hy); ctx.stroke(); ctx.setLineDash([]);
      ctx.fillStyle = "#c98a00"; ctx.beginPath(); ctx.arc(X(hx), hy, 2.2, 0, 7); ctx.fill();
      if (readout) {
        const ec = e < 0.25 ? "#0e9f78" : e < 0.7 ? "#d39a00" : C.min;
        ctx.strokeStyle = ec; ctx.lineWidth = 1.2; ctx.setLineDash([1.5, 3]);
        ctx.beginPath(); ctx.moveTo(dx, dy + 6); ctx.lineTo(dx, Y(h0)); ctx.stroke(); ctx.setLineDash([]);
      }
      const v = (zAt(z, uu + 1) - zAt(z, Math.max(0, uu - 1))) / (2 * COURSE.dt);
      droneShape(ctx, dx, dy, 0.13 - 0.22 * Math.atan(v / 2), now, 1, true, col, dsc(W));
      if (readout) {
        ctx.font = '500 10px "Geist Mono", monospace'; ctx.fillStyle = C.text;
        const flip = dx > W - 95, gap = 38 * dsc(W); // near the finish the number goes to the left of the drone
        ctx.textAlign = flip ? "right" : "left";
        ctx.fillText(`${clr.toFixed(2)} m`, dx + (flip ? -gap : gap), dy + 4);
      }
    }
    return xm;
  }
  // f: the flight in the air, u: its progress (sample index), n: flights so far
  function drawScene(k, n, f, u, now, label) {
    const c = $(`#b-${k}-scene`), [ctx, W, H, dpr] = sizeCanvas(c);
    if (!COURSE || W < 10) return;
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(background(W, H, dpr), 0, 0, W, H);
    const g = geom(W, H), { X, Y } = g, col = C[KEYS[k]];
    wind(ctx, g, now);
    if (!D) { droneShape(ctx, X(0) + 10, Y(groundAt(0) + COURSE.clearance), 0.1, now, 1, false, col, dsc(W)); hud(ctx, g, label); return; }
    const list = D[k], cur = f ? list.indexOf(f) : -1;
    // earlier flights, crash sites, best so far
    const done = s.done ? n : n - 1;
    for (let i = 0; i < done; i++) if (i !== cur) trail(ctx, g, list[i].z, 1e9, "#71717a", 1, 0.11);
    for (let i = 0; i < done; i++) if (list[i].crashed && i !== cur) crossAt(ctx, X(list[i].x_crash), Y(groundAt(list[i].x_crash)) - 2, 0.9);
    if (!s.done && done > 0) { const b = bestIdx(list, done); if (b !== cur) trail(ctx, g, list[b].z, 1e9, col, 1.6, 0.4); }
    if (!f) { hud(ctx, g, label); return; }
    const xm = flyer(ctx, g, f, u, now, col);
    hud(ctx, g, label, `${Math.min(xm, COURSE.length).toFixed(0)} m`);
  }
  // the transfer test: both tuned drones fly together over a course they never saw
  function drawTransfer(cv, e, u, now) {
    const [ctx, W, H, dpr] = sizeCanvas(cv);
    if (W < 10) return;
    withCourse(e.course, () => {
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(background(W, H, dpr), 0, 0, W, H);
      const g = geom(W, H);
      wind(ctx, g, now);
      flyer(ctx, g, e.rs, u, now, C.random_search, false);
      const xm = flyer(ctx, g, e.bo, u, now, C.bo_ei, false);
      hud(ctx, g, COURSE_NAMES[e.course.name], `${Math.min(xm, COURSE.length).toFixed(0)} m`);
    });
  }
  const dsc = (W) => (W > 600 ? 0.8 : 0.52);
  function hud(ctx, g, label, right) {
    ctx.font = '10px "Geist Mono", ui-monospace, monospace'; ctx.fillStyle = C.muted; ctx.textAlign = "left";
    if (label) ctx.fillText(label, g.L + 6, g.T + 14);
    if (right) { ctx.textAlign = "right"; ctx.fillText(right, g.W - g.R - 6, g.T + 14); }
  }
  function crossAt(ctx, x, y, a) {
    ctx.strokeStyle = `rgba(214,51,74,${a})`; ctx.lineWidth = 1.8; ctx.beginPath();
    ctx.moveTo(x - 4, y - 4); ctx.lineTo(x + 4, y + 4); ctx.moveTo(x + 4, y - 4); ctx.lineTo(x - 4, y + 4); ctx.stroke();
  }

  function droneShape(ctx, x, y, ang, now, thr, spin, led, sc = 1) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang); ctx.scale(sc, sc);
    ctx.strokeStyle = "#52525b"; ctx.lineWidth = 1.6; ctx.lineCap = "round";
    ctx.beginPath(); ctx.moveTo(-8, 2); ctx.lineTo(-11, 9); ctx.moveTo(8, 2); ctx.lineTo(11, 9);
    ctx.moveTo(-16, 9); ctx.lineTo(-6, 9); ctx.moveTo(6, 9); ctx.lineTo(16, 9); ctx.stroke();
    ctx.strokeStyle = "#3f3f46"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-22, -4); ctx.lineTo(22, -4); ctx.stroke();
    ctx.fillStyle = "#27272a";
    for (const sx of [-22, 22]) { ctx.beginPath(); ctx.roundRect(sx - 3.5, -9, 7, 6, 1.5); ctx.fill(); }
    for (const [i, sx] of [[0, -22], [1, 22]]) {
      if (spin) {
        ctx.fillStyle = `rgba(10,10,11,${0.07 + 0.05 * Math.min(thr, 1.5)})`;
        ctx.beginPath(); ctx.ellipse(sx, -10.5, 14, 2.4, 0, 0, 7); ctx.fill();
        const w = 14 * Math.abs(Math.cos(now * 0.06 + i * 1.3));
        ctx.strokeStyle = "rgba(10,10,11,0.75)"; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(sx - w, -10.5); ctx.lineTo(sx + w, -10.5); ctx.stroke();
      } else {
        ctx.strokeStyle = "#27272a"; ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.moveTo(sx - 11, -11 + i * 2); ctx.lineTo(sx + 11, -10 - i * 2); ctx.stroke();
      }
      ctx.fillStyle = "#18181b"; ctx.beginPath(); ctx.arc(sx, -10.5, 1.6, 0, 7); ctx.fill();
    }
    ctx.fillStyle = "#0a0a0b"; ctx.beginPath(); ctx.roundRect(-13, -8, 26, 11, 4); ctx.fill();
    ctx.fillStyle = "#2f2f35"; ctx.beginPath(); ctx.roundRect(-8, -11, 16, 5, 2.5); ctx.fill();
    ctx.fillStyle = "rgba(255,255,255,0.18)"; ctx.fillRect(-10, -6, 9, 1.5);
    ctx.fillStyle = "#52525b"; ctx.beginPath(); ctx.arc(8, 5, 2.6, 0, 7); ctx.fill();           // lidar / camera at the nose
    ctx.shadowColor = led; ctx.shadowBlur = spin ? 8 : 0; ctx.fillStyle = spin ? led : "#52525b";
    ctx.beginPath(); ctx.arc(-9, -2.5, 1.9, 0, 7); ctx.fill(); ctx.shadowBlur = 0;
    ctx.restore();
  }

  // ------------------------------------------------------------------ run
  const tileTerrain = () => {
    const pts = COURSE.x.filter((_, i) => i % 4 === 0).map((x) => `${(x / COURSE.length) * 100},${32 - (groundAt(x) / ZMAX) * 30}`);
    return `<polygon points="0,32 ${pts.join(" ")} 100,32" fill="#d4dccd"/>`;
  };
  function idle() {
    stop(); token++; D = null; s.done = false;
    $("#f-verdict").hidden = true; $("#f-luck").innerHTML = ""; hideTransfer();
    for (const k of ["bo", "rs"]) {
      $(`#b-${k}-tiles`).innerHTML = Array.from({ length: s.budget }, () => "<i></i>").join("");
      $(`#b-${k}-best`).textContent = "—"; $(`#b-${k}-pill`).className = "pill"; $(`#b-${k}-pill`).textContent = "waiting";
      $(`#b-${k}-gains`).textContent = ""; $(`#b-${k}-crash`).textContent = ""; $(`#b-${k}-count`).textContent = `0 / ${s.budget}`;
      drawScene(k, 0, null, 0, 0, "ready");
    }
    [curve, cube].forEach((el) => { if (el._fullLayout) window.Plotly.purge(el); el.innerHTML = '<div class="draw-wait"><p>Press <b>Start the flight tests</b>.</p></div>'; });
  }

  runBtn.onclick = async () => {
    stop(); const my = ++token; s.done = false;
    runBtn.disabled = true;
    $("#f-verdict").hidden = true; hideTransfer();
    loading(curve, "Flying the drones with the real BO code…");
    try {
      const d = await api(`/api/flight?course=${s.course}&budget=${s.budget}&run=${s.run}`);
      if (my !== token) return;
      D = d; COURSE = d.course; courseCache[s.course] = d.course; s.lastRun = s.run; loaded(curve);
      if (cube._fullLayout) window.Plotly.purge(cube);
      cube.innerHTML = "";
      s.run = (s.run + 1) % 30;
      for (const k of ["bo", "rs"]) $(`#b-${k}-tiles`).innerHTML = Array.from({ length: D.budget }, () => "<i></i>").join("");
      s.n = 1; play(my);
    } catch (e) { if (my === token) failed(curve, e); }
    runBtn.disabled = false;
  };

  // each flight is replayed (the first ones slowly), then the next one starts
  function play(my) {
    const dur = () => (s.n <= 2 ? 3400 : s.n <= 4 ? 1700 : D.budget > 20 ? 700 : 850);
    let t0 = performance.now();
    const frame = (now) => {
      if (my !== token) return;
      s.p = Math.min(1, (now - t0) / dur());
      const total = COURSE.length / stepX();
      ["bo", "rs"].forEach((k) => drawScene(k, s.n, D[k][s.n - 1], s.p * total + (s.p >= 1 ? 30 : 0), now, `flight ${s.n}`));
      if (s.p >= 1) {
        step();
        if (s.n >= D.budget) { s.done = true; finish(); $("#f-transfer").hidden = false; return replay(my); }
        s.n++; t0 = now;
      }
      s.raf = requestAnimationFrame(frame);
    };
    s.raf = requestAnimationFrame(frame);
  }
  // after the run: the best flight of each method flies again at 2x speed, in a loop
  function replay(my) {
    const t0 = performance.now(), total = COURSE.length / stepX(), period = (COURSE.length / COURSE.speed) * 500;
    const frame = (now) => {
      if (my !== token) return;
      s.raf = requestAnimationFrame(frame);
      if (!benchVis.on) return;
      const u = (((now - t0) / period) % 1.15) * total;
      ["bo", "rs"].forEach((k) => drawScene(k, D.budget, D[k][bestIdx(D[k], D.budget)], Math.min(u, total), now, "best flight · 2×"));
    };
    s.raf = requestAnimationFrame(frame);
  }
  function stop() { cancelAnimationFrame(s.raf); s.raf = 0; cancelAnimationFrame(s.traf); s.traf = 0; }

  // ------------------------------------------------------------------ transfer test
  function hideTransfer() {
    cancelAnimationFrame(s.traf); s.traf = 0;
    $("#f-transfer").hidden = true; $("#f-transfer-grid").innerHTML = "";
    $("#f-transfer-title").textContent = "Fly the tuned drones over new terrain.";
  }
  $("#f-transfer-go").onclick = async () => {
    const btn = $("#f-transfer-go"), grid = $("#f-transfer-grid"), my = token;
    btn.disabled = true;
    grid.innerHTML = '<p class="note"><span class="spinner"></span> Flying…</p>';
    try {
      const T = await api(`/api/flight_transfer?course=${s.course}&budget=${s.budget}&run=${s.lastRun}`);
      if (my !== token) return;
      const res = (e, k) => (e[k].crashed ? `<span class="tr-crash">crashed at ${Math.round(e[k].x_crash)} m</span>` : `+${(e[k].cost - e.f_min).toFixed(1)}${NB}cm`);
      grid.innerHTML = T.courses.map((e, i) => `<div class="tr-item">
          <canvas class="tr-scene" data-i="${i}" aria-label="Both tuned drones over the ${COURSE_NAMES[e.course.name]} course"></canvas>
          <div class="tr-res"><span><span class="swatch" style="background:${C.bo_ei}"></span>BO-EI ${res(e, "bo")}</span>
            <span><span class="swatch" style="background:${C.random_search}"></span>Random ${res(e, "rs")}</span></div>
        </div>`).join("");
      const crashes = (k) => T.courses.filter((e) => e[k].crashed).length;
      const cb = crashes("bo"), cr = crashes("rs");
      $("#f-transfer-title").innerHTML = cb === 0 && cr === 0 ? "Both tunings carry over: no crash on new terrain."
        : cb < cr ? `<b>BO's</b> tuning carries over better: ${cb} crash${cb === 1 ? "" : "es"} vs ${cr}.`
        : cr < cb ? `<b>Random's</b> tuning carried over better this time: ${cr} crash${cr === 1 ? "" : "es"} vs ${cb}.`
        : `Both crashed on new terrain (${cb} each): tuned for ${COURSE_NAMES[s.course]} only.`;
      $("#f-transfer-note").innerHTML = s.course === "hills"
        ? "Gentle hills never punish a short lidar view, so a drone tuned only here can learn settings that fail at the first cliff. Real teams tune on several kinds of terrain."
        : "The settings were tuned on one course only and fly the two other courses as they are. The repeat test below counts this over 30 seeds.";
      const cvs = [...grid.querySelectorAll(".tr-scene")], t0 = performance.now(), total = COURSE.length / stepX(), period = (COURSE.length / COURSE.speed) * 500;
      const frame = (now) => {
        if (my !== token) return;
        s.traf = requestAnimationFrame(frame);
        if (!transferVis.on) return;
        const u = Math.min(((now - t0) / period) % 1.2, 1) * total;
        cvs.forEach((cv) => drawTransfer(cv, T.courses[+cv.dataset.i], u + (u >= total ? 30 : 0), now));
      };
      s.traf = requestAnimationFrame(frame);
    } catch (e) { grid.innerHTML = `<p class="note">Could not run: ${e.message}</p>`; }
    btn.disabled = false;
  };

  function step() {
    const n = s.n, terr = tileTerrain(), sx = stepX();
    for (const k of ["bo", "rs"]) {
      const list = D[k], f = list[n - 1], st = status(f), tile = $(`#b-${k}-tiles`).children[n - 1];
      const pts = f.z.map((z, i) => `${((i * sx) / COURSE.length) * 100},${32 - (z / ZMAX) * 30}`).join(" ");
      tile.className = `on ${st}${k === "bo" && n - 1 < D.n_init ? " start" : ""}`;
      tile.title = `flight ${n}: ${f.crashed ? `crashed at ${Math.round(f.x_crash)} m` : `+${regret(f).toFixed(1)} cm`} · ${gainText(f.gains)}`;
      tile.innerHTML = `<svg viewBox="0 0 100 32" preserveAspectRatio="none">${terr}<polyline points="${pts}" fill="none" stroke="${STROKE[st]}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
      const b = bestIdx(list, n), bf = list[b];
      [...$(`#b-${k}-tiles`).children].forEach((el, j) => el.classList.toggle("best", j === b));
      const [cls, label] = STATUS[status(bf)];
      $(`#b-${k}-best`).innerHTML = bf.crashed ? "crashed" : `+${regret(bf).toFixed(1)}${NB}cm`;
      const pill = $(`#b-${k}-pill`); pill.className = `pill ${cls}`; pill.textContent = `best: ${label}`;
      $(`#b-${k}-gains`).textContent = gainText(bf.gains);
      const crashes = list.slice(0, n).filter((x) => x.crashed).length;
      $(`#b-${k}-crash`).innerHTML = crashes ? `<span class="crash-dot"></span>${crashes} crash${crashes > 1 ? "es" : ""} · €${crashes * PROP}` : "no crashes";
      $(`#b-${k}-count`).textContent = `${n} / ${D.budget} · ${time(n)}`;
    }
    drawCurve(n); drawCube(n);
  }

  function finish() {
    const B = D.budget, best = (k) => D[k][bestIdx(D[k], B)];
    const rb = regret(best("bo")), rr = regret(best("rs"));
    const first = (k) => { const i = D[k].findIndex((f) => !f.crashed && regret(f) < SMOOTH); return i < 0 ? null : i + 1; };
    const crashesBefore = (k, n) => D[k].slice(0, n).filter((f) => f.crashed).length;
    const fb = first("bo"), fr = first("rs"), cb = crashesBefore("bo", B), cr = crashesBefore("rs", B);
    const sites = (k, name) => {
      const cnt = {}; D[k].forEach((f) => { if (f.crashed) { const nm = COURSE.features.reduce((a, b) => (Math.abs(b[0] - f.x_crash) < Math.abs(a[0] - f.x_crash) ? b : a))[1]; cnt[nm] = (cnt[nm] || 0) + 1; } });
      const parts = Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([nm, c]) => `${c}× ${nm}`);
      return `${name} crashed into: ${parts.length ? parts.join(", ") : "nothing"}`;
    };
    const head = rb < rr ? "<b>BO-EI</b> found the better flight" : "<b>Random Search</b> got lucky this time";
    const cell = (k, f) => f ? `after <b>${f}</b> flights<span>${time(f)} · ${crashesBefore(k, f)} crash${crashesBefore(k, f) === 1 ? "" : "es"} on the way</span>`
      : `not in ${B} flights<span>${time(B)} spent</span>`;
    let save;
    if (fb && (!fr || fr > fb)) {
      const n = (fr || B) - fb, al = fr ? "" : "at least ";
      save = `BO saved ${al}<b>${n} test flights</b> (${time(n)}) and crashed ${cr - cb > 0 ? `${cr - cb} fewer drones (€${(cr - cb) * PROP} of propellers)` : "no more often than Random Search"}.`;
    } else if (fr && (!fb || fb > fr)) save = `This time Random Search was faster by ${(fb || B) - fr} flights. One run can be lucky: press <b>Repeat 30 times</b> below.`;
    else if (fb && fr) save = "Both found a smooth flight after the same number of tests.";
    else save = `Neither found a smooth flight in ${B} tests. Try 30 test flights.`;
    const el = $("#f-verdict");
    el.innerHTML = `
      <div class="v-crash"><div><b>${cb}</b><span>BO crashes</span></div><div><b>${cr}</b><span>Random crashes</span></div></div>
      <div class="v-main"><div class="eyebrow">Result after ${B} test flights</div>
        <h3>${head}.</h3>
        <p>Best flight: BO +${rb.toFixed(1)} cm · Random Search ${best("rs").crashed ? "crashed" : `+${rr.toFixed(1)} cm`} above the best possible flight.</p>
        <p class="v-sites">${sites("bo", "BO")}<br>${sites("rs", "Random")}</p></div>
      <div class="v-cost">
        <div class="v-row v-headrow"><span>First smooth flight (within ${SMOOTH} cm of the best)</span></div>
        <div class="v-row"><span class="k"><span class="swatch" style="background:${C.bo_ei}"></span>BO-EI</span><span class="v">${cell("bo", fb)}</span></div>
        <div class="v-row"><span class="k"><span class="swatch" style="background:${C.random_search}"></span>Random</span><span class="v">${cell("rs", fr)}</span></div>
        <p class="v-save">${save}</p>
      </div>`;
    el.hidden = false;
  }

  function drawCurve(n) {
    const it = Array.from({ length: D.budget }, (_, i) => i + 1), traces = [];
    const r = (f) => Math.max(regret(f), 0.05);
    const all = [...D.bo, ...D.rs].map(r);
    for (const k of ["rs", "bo"]) {
      const best = D[k].map((_, i) => Math.min(...D[k].slice(0, i + 1).map(r))).slice(0, n);
      traces.push({ x: it.slice(0, n), y: best, mode: "lines", line: { color: C[KEYS[k]], width: 2.2, shape: "hv" }, hovertemplate: `+%{y:.1f} cm<extra>${LABELS[KEYS[k]]}</extra>` });
      const fl = D[k].slice(0, n);
      traces.push({ x: it.slice(0, n), y: fl.map(r), mode: "markers", hovertemplate: "flight %{x}<br>%{text}<extra></extra>",
        text: fl.map((f) => (f.crashed ? "crashed" : `+${regret(f).toFixed(1)} cm`)),
        marker: { size: 7, symbol: fl.map((f) => (f.crashed ? "x" : "circle")), color: fl.map((f) => (f.crashed ? C.min : "#fff")), line: { color: fl.map((f) => (f.crashed ? C.min : C[KEYS[k]])), width: 1.5 } } });
    }
    plot(curve, traces, layout({
      margin: { l: 48, r: 12, t: 8, b: 40 }, hovermode: "closest",
      xaxis: axis({ title: { text: "test flight" }, range: [0.5, D.budget + 0.5] }),
      yaxis: axis({ type: "log", title: { text: "cm above the best flight" }, range: [Math.log10(0.04), Math.log10(Math.max(...all) * 1.4)], tickvals: [0.1, 1, 3, 10, 100], ticktext: ["0.1", "1", "3", "10", "100"] }),
      shapes: [{ type: "rect", xref: "paper", x0: 0, x1: 1, yref: "y", y0: 0.01, y1: SMOOTH, fillcolor: "rgba(14,159,120,0.07)", line: { width: 0 }, layer: "below" }],
      annotations: [{ xref: "paper", x: 0.01, y: Math.log10(SMOOTH), yref: "y", xanchor: "left", yanchor: "top", showarrow: false, text: "SMOOTH", font: { family: "Geist Mono", size: 10, color: C.muted } }],
    }));
  }

  function drawCube(n) {
    const lg = (v) => Math.log10(v), traces = [];
    for (const k of ["rs", "bo"]) {
      const fl = D[k].slice(0, n);
      traces.push({ type: "scatter3d", mode: "markers", x: fl.map((f) => lg(f.gains[0])), y: fl.map((f) => lg(f.gains[1])), z: fl.map((f) => lg(f.gains[2])),
        marker: { size: 5, color: fl.map((f) => (f.crashed ? C.min : C[KEYS[k]])), line: { color: "#fff", width: 1 } },
        text: fl.map((f) => `${gainText(f.gains, "<br>")}${f.crashed ? "<br>crashed" : ""}`), hovertemplate: `${LABELS[KEYS[k]]}<br>%{text}<extra></extra>` });
    }
    const g = D.best.gains;
    traces.push({ type: "scatter3d", mode: "markers", x: [lg(g[0])], y: [lg(g[1])], z: [lg(g[2])], marker: { size: 8, symbol: "diamond", color: C.star, line: { color: C.ink, width: 2 } }, hovertemplate: "best possible settings<extra></extra>" });
    const ax = (t) => ({ title: { text: t, font: { size: 11, color: C.muted } }, tickfont: { size: 9, color: C.faint }, gridcolor: "#ececee", zeroline: false, backgroundcolor: "#fcfcfc", showbackground: true, nticks: 4 });
    window.Plotly.react(cube, traces, {
      paper_bgcolor: "rgba(0,0,0,0)", margin: { l: 0, r: 0, t: 0, b: 0 }, showlegend: false, font: { family: "Geist, sans-serif" },
      hoverlabel: { bgcolor: "#0a0a0b", font: { color: "#fafafa", family: "Geist, sans-serif" } },
      scene: { xaxis: ax("log₁₀ Kp"), yaxis: ax("log₁₀ Kv"), zaxis: ax("log₁₀ L"), aspectmode: "cube", camera: { eye: { x: 1.65, y: 1.45, z: 0.95 }, center: { x: 0, y: 0, z: -0.1 } } },
      uirevision: "keep",
    }, { ...CONFIG_3D, displayModeBar: false });
  }

  // ------------------------------------------------------------------ 30 seeds
  $("#f-repeat").onclick = async () => {
    const out = $("#f-luck"), btn = $("#f-repeat"), key = `${s.course}${s.budget}`;
    btn.disabled = true;
    out.innerHTML = '<span class="note"><span class="spinner"></span> 60 tuning runs of the real code, about half a minute…</span>';
    try {
      const S = await api(`/api/flight_summary?course=${s.course}&budget=${s.budget}`);
      if (key !== `${s.course}${s.budget}`) return;
      const pct = (v) => Math.round(v * 100) + "%";
      out.innerHTML = `<div class="luck-big">${S.bo_wins}<span>/${S.n}</span></div>
        <div class="luck-txt"><b>BO-EI</b> found the better flight in ${S.bo_wins} of ${S.n} seeds (Wilcoxon p = ${S.p.toExponential(1)}).<br>
        Smooth flight in <b>${pct(S.bo.smooth)}</b> vs ${pct(S.rs.smooth)} of runs · crashes per run <b>${S.bo.crashes.toFixed(1)}</b> vs ${S.rs.crashes.toFixed(1)}.<br>
        On the two unseen courses the tuned settings crashed in <b>${pct(S.bo.unseen_crash)}</b> vs ${pct(S.rs.unseen_crash)} of flights.</div>
        <div class="luck-dots">${S.bo.final.map((v, i) => `<i class="${v < S.rs.final[i] ? "w" : ""}" title="seed ${i}"></i>`).join("")}</div>`;
    } catch (e) { out.innerHTML = `<span class="note">Could not run: ${e.message}</span>`; }
    btn.disabled = false;
  };

  const ro = new ResizeObserver(() => { if (!s.raf) ["bo", "rs"].forEach((k) => drawScene(k, D ? s.n : 0, null, 0, performance.now(), D ? "" : "ready")); });
  ["bo", "rs"].forEach((k) => ro.observe($(`#b-${k}-scene`)));
  // the replay loops skip drawing while their canvases are scrolled away
  const benchVis = onScreen($("#b-bo").parentNode), transferVis = onScreen($("#f-transfer"));
  mission();
  try { COURSE = await loadCourse(s.course); } catch (e) { /* drawn after the first run */ }
  idle();
  return () => { stop(); token++; ro.disconnect(); benchVis.stop(); transferVis.stop(); };
}
