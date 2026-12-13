import { C, LABELS, api, h, icon, seg, plot, layout, axis, panelLabel, loading, loaded, failed, fmtPlain, rgba, toast } from "../core.js";

// Draw any 1D function with the mouse; the real group code runs BO-EI and
// Random Search on it with the same seed and the same number of evaluations.
const N = 121;          // heights stored on an even grid over [0, 1]
const TOP = 10;         // the top of the drawing area is f = 10, the bottom f = 0

const PRESETS = {
  waves: (x) => 5 + 3 * Math.sin(14 * x) * (0.6 + 0.4 * x) - 2 * x,
  valleys: (x) => 8.5 - 5.5 * Math.exp(-((x - 0.22) ** 2) / 0.004) - 7 * Math.exp(-((x - 0.78) ** 2) / 0.003),
  needle: (x) => 7 + 1.2 * Math.sin(6 * x) - 6.5 * Math.exp(-((x - 0.63) ** 2) / 0.0006),
  bowl: (x) => 1.5 + 30 * (x - 0.35) ** 2,
};

export async function render(main) {
  const s = { budget: 12, run: 0, k: 0, timer: null };
  const page = h(`<div class="page">
    <div class="page-head">
      <span class="eyebrow">Explore · Draw a function</span>
      <h1 class="page-title" style="margin-top:12px">Draw any function. <span class="serif">Watch BO find its minimum.</span></h1>
      <p class="lead" style="font-size:16.5px">BO does not need a formula: it only asks for function values. Draw a curve, and our Python code runs
        BO-EI and Random Search on it with the <b>same seed</b> and the <b>same number of evaluations</b>.</p>
    </div>

    <div class="card tight" style="margin-bottom:16px">
      <div class="controls">
        <div class="field" style="min-width:0"><label>Start from</label><div class="row" style="gap:6px;flex-wrap:wrap" id="d-presets">
          <button class="btn sm" data-p="waves">Waves</button><button class="btn sm" data-p="valleys">Two valleys</button>
          <button class="btn sm" data-p="needle">Narrow hole</button><button class="btn sm" data-p="bowl">Bowl</button>
          <button class="btn sm" id="d-clear">Clear</button></div></div>
        <div class="field"><label>Evaluations</label><div id="d-budget"></div></div>
        <div class="spacer"></div>
        <button class="btn primary" id="d-run">${icon("play")} Run BO vs Random Search</button>
      </div>
    </div>

    <div class="draw-grid">
      <div class="card chart-card">
        <div class="card-title">1 · Your function <span class="hint">lower on the screen = lower f · the minimum is the lowest point</span></div>
        <div class="draw-pad"><canvas id="d-canvas" aria-label="Drawing area for the function"></canvas><div class="draw-empty" id="d-empty">Draw a curve here</div></div>
      </div>
      <div class="card chart-card">
        <div class="card-title">2 · The race <span class="hint" id="d-step"></span></div>
        <div class="chart" id="d-chart" style="height:340px"><div class="draw-wait"><p>Draw a curve (or pick one above) and press <b>Run</b>.</p></div></div>
      </div>
    </div>

    <div class="grid g3" id="d-score" style="margin-top:16px"></div>
  </div>`);
  main.appendChild(page);

  // ------------------------------------------------------------------ drawing
  const canvas = page.querySelector("#d-canvas"), ctx = canvas.getContext("2d"), empty = page.querySelector("#d-empty");
  let vals = new Array(N).fill(null), last = null, down = false;
  const size = () => {
    const r = canvas.getBoundingClientRect(), dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.width = r.width * dpr; canvas.height = r.height * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); paint();
  };
  const at = (e) => {
    const r = canvas.getBoundingClientRect();
    const i = Math.round(Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)) * (N - 1));
    const v = Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)) * TOP;
    return [i, v];
  };
  const put = ([i, v]) => {
    if (last) { // fill the indices between two pointer events, fast strokes skip some
      const [i0, v0] = last, n = Math.abs(i - i0);
      for (let j = 1; j < n; j++) vals[i0 + Math.sign(i - i0) * j] = v0 + ((v - v0) * j) / n;
    }
    vals[i] = v; last = [i, v]; paint();
  };
  canvas.addEventListener("pointerdown", (e) => { down = true; last = null; canvas.setPointerCapture(e.pointerId); put(at(e)); });
  canvas.addEventListener("pointermove", (e) => { if (down) put(at(e)); });
  canvas.addEventListener("pointerup", () => { down = false; last = null; });

  // missing parts are filled by straight lines; the ends are kept flat
  function filled() {
    const idx = vals.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0);
    if (idx.length < 2) return null;
    return vals.map((v, i) => {
      if (v !== null) return v;
      const a = [...idx].reverse().find((j) => j < i), b = idx.find((j) => j > i);
      if (a === undefined) return vals[b];
      if (b === undefined) return vals[a];
      return vals[a] + ((vals[b] - vals[a]) * (i - a)) / (b - a);
    });
  }

  function paint() {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = "#f0f0f1"; ctx.lineWidth = 1;
    for (let i = 1; i < 10; i++) { const x = (i / 10) * W, y = (i / 10) * H; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    const f = filled();
    empty.style.opacity = vals.some((v) => v !== null) ? 0 : 1;
    if (!f) return;
    const X = (i) => (i / (N - 1)) * W, Y = (v) => (1 - v / TOP) * H;
    // soft fill under the curve, then the curve itself
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "rgba(10,10,11,0.06)"); g.addColorStop(1, "rgba(10,10,11,0)");
    ctx.beginPath(); ctx.moveTo(0, H); f.forEach((v, i) => ctx.lineTo(X(i), Y(v))); ctx.lineTo(W, H); ctx.closePath(); ctx.fillStyle = g; ctx.fill();
    ctx.beginPath(); f.forEach((v, i) => (i ? ctx.lineTo(X(i), Y(v)) : ctx.moveTo(X(i), Y(v))));
    ctx.strokeStyle = C.ink; ctx.lineWidth = 2.4; ctx.lineJoin = "round"; ctx.stroke();
    const m = f.indexOf(Math.min(...f));
    ctx.fillStyle = C.min; ctx.beginPath(); ctx.arc(X(m), Y(f[m]), 4.5, 0, 7); ctx.fill();
    ctx.font = '10.5px "Geist Mono", ui-monospace, monospace'; ctx.fillStyle = C.muted; ctx.textAlign = "center";
    ctx.fillText("true minimum", Math.min(W - 44, Math.max(44, X(m))), Math.min(H - 6, Y(f[m]) + 18));
  }
  new ResizeObserver(size).observe(canvas);

  page.querySelectorAll("[data-p]").forEach((b) => (b.onclick = () => {
    const fn = PRESETS[b.dataset.p];
    vals = Array.from({ length: N }, (_, i) => Math.min(TOP, Math.max(0, fn(i / (N - 1))))); paint();
  }));
  page.querySelector("#d-clear").onclick = () => { vals = new Array(N).fill(null); paint(); };
  seg(page.querySelector("#d-budget"), [["8", "8"], ["12", "12"], ["20", "20"]], "12", (v) => { s.budget = Number(v); });

  // ------------------------------------------------------------------ the race
  const chartEl = page.querySelector("#d-chart"), runBtn = page.querySelector("#d-run");
  let data = null, token = 0;
  runBtn.onclick = async () => {
    const f = filled();
    if (!f) return toast("Draw a curve first (or pick one of the examples).");
    stop();
    const my = ++token;
    loading(chartEl, "Running the real Python BO code on your curve…");
    try {
      const q = new URLSearchParams({ y: f.map((v) => v.toFixed(3)).join(","), budget: s.budget, run: s.run });
      const r = await api("/api/drawn?" + q);
      if (my !== token) return;
      data = r; loaded(chartEl); s.k = 0; draw(); start();
      s.run = (s.run + 1) % 30; // the next press uses another seed
    } catch (e) { if (my === token) failed(chartEl, e); }
  };
  function start() { s.timer = setInterval(() => { if (s.k >= data.bo.steps.length) return stop(); s.k++; draw(); }, 750); }
  function stop() { clearInterval(s.timer); s.timer = null; }

  function draw() {
    const d = data, k = s.k, steps = d.bo.steps, done = k >= steps.length;
    const n = done ? d.budget : d.n_init + k;               // points evaluated so far (both methods)
    const st = steps[Math.min(k, steps.length - 1)], x = d.axes;
    const up = st.mean.map((m, i) => m + 2 * st.std[i]), lo = st.mean.map((m, i) => m - 2 * st.std[i]);
    const traces = [
      { x, y: up, mode: "lines", line: { width: 0 }, hoverinfo: "skip" },
      { x, y: lo, mode: "lines", line: { width: 0 }, fill: "tonexty", fillcolor: rgba(C.bo_ei, 0.1), hoverinfo: "skip" },
      { x, y: d.true, mode: "lines", line: { color: "#d4d4d8", width: 2 }, hoverinfo: "skip" },
      { x, y: st.mean, mode: "lines", line: { color: C.bo_ei, width: 1.6, dash: "4px,3px" }, hoverinfo: "skip" },
      { x: d.rs.X.slice(0, n), y: d.rs.y.slice(0, n), mode: "markers", marker: { size: 9, color: C.random_search, line: { color: "#fff", width: 1.5 } }, hovertemplate: "Random Search<br>f = %{y:.3f}<extra></extra>" },
      { x: d.bo.X.slice(0, n), y: d.bo.y.slice(0, n), mode: "markers", marker: { size: 9, color: C.bo_ei, line: { color: "#fff", width: 1.5 } }, hovertemplate: "BO-EI<br>f = %{y:.3f}<extra></extra>" },
      { x: [d.x_min], y: [d.f_min], mode: "markers", marker: { symbol: "x-thin", size: 12, line: { color: C.min, width: 2.4 } }, hovertemplate: "true minimum<extra></extra>" },
    ];
    if (!done) traces.push({ x: [st.x_next], y: [st.y_next], mode: "markers", marker: { symbol: "star", size: 18, color: C.star, line: { color: C.ink, width: 1.2 } }, hovertemplate: "BO's next point<extra></extra>" });
    plot(chartEl, traces, layout({
      margin: { l: 36, r: 10, t: 8, b: 30 }, hovermode: "closest",
      xaxis: axis({ range: [0, 1], showgrid: false }), yaxis: axis({ range: [-0.4, TOP + 0.4] }),
      annotations: [panelLabel("dashed: what the GP believes · band: μ ± 2σ", 0.01, 0.99)],
    }));
    page.querySelector("#d-step").textContent = `evaluation ${n} of ${d.budget}${done ? " · finished" : ""}`;

    const best = (y) => Math.min(...y.slice(0, n));
    const bo = best(d.bo.y), rs = best(d.rs.y), gb = bo - d.f_min, gr = rs - d.f_min;
    const lead = gb < gr - 1e-9 ? "bo" : gr < gb - 1e-9 ? "rs" : null;
    const card = (key, m, b, g) => `<div class="card kpi${done && lead === key ? " win" : ""}"><div class="k"><span class="swatch" style="background:${C[m]}"></span>${LABELS[m]}${done && lead === key ? '<span class="badge">closer</span>' : ""}</div>
      <div class="v">${fmtPlain(g, 3)}</div><div class="s">gap to the true minimum · best f = ${fmtPlain(b, 4)}</div></div>`;
    const hitBo = d.bo.regret.findIndex((r) => r < 0.05), hitRs = d.rs.regret.findIndex((r) => r < 0.05);
    const verdict = !done ? `<div class="k">Running…</div><div class="v">${n}<span class="muted" style="font-size:18px"> / ${d.budget}</span></div><div class="s">evaluations used by each method</div>`
      : `<div class="k">Within 0.05 of the minimum</div><div class="v" style="font-size:20px">BO ${hitBo >= 0 ? "after " + (hitBo + 1) : "never"} · RS ${hitRs >= 0 ? "after " + (hitRs + 1) : "never"}</div>
         <div class="s">${d.n_init} of BO's evaluations are Latin hypercube start points. Press Run again for another seed.</div>`;
    page.querySelector("#d-score").innerHTML = card("bo", "bo_ei", bo, gb) + card("rs", "random_search", rs, gr) + `<div class="card kpi">${verdict}</div>`;
  }

  page.querySelector('[data-p="waves"]').click();
  return () => { stop(); token++; };
}
