import { C, LABELS, SURFACE_SCALE, MARK, api, h, icon, range, plot, layout, axis, logAxis, panelLabel, endLabels, loading, loaded, failed, fmtPlain, rgba } from "../core.js";

// A real application of the project: BO-EI and Random Search tune the two
// hyperparameters of a kernel classifier. One evaluation = one training run.
const KEYS = { bo: "bo_ei", rs: "random_search" };

export async function render(main) {
  const s = { run: 0, n: 5, timer: null, showMap: true };
  const page = h(`<div class="page">
    <div class="page-head">
      <span class="eyebrow">Application · Hyperparameter tuning</span>
      <h1 class="page-title" style="margin-top:12px">From benchmarks to a real model. <span class="serif">BO tunes a classifier.</span></h1>
      <p class="lead" style="font-size:16.5px">Our report names hyperparameter tuning as the main real-world use of BO, and leaves it as future work.
        Here it is: every evaluation <b>trains a kernel classifier</b> on 120 points and scores it on 400 new ones.
        BO-EI and Random Search get the same <b>20 trainings</b> and the same seed.</p>
    </div>

    <div class="card tight" style="margin-bottom:16px">
      <div class="controls">
        <div class="row" style="gap:8px">
          <button class="btn sm icon-only" id="t-first" aria-label="First evaluation">${icon("first")}</button>
          <button class="btn sm primary" id="t-play" style="min-width:92px">${icon("play")} Play</button>
          <button class="btn sm icon-only" id="t-last" aria-label="Last evaluation">${icon("last")}</button>
        </div>
        <div id="t-slider" style="flex:1;min-width:200px"></div>
        <label class="toggle"><input type="checkbox" id="t-map" checked><span class="track"></span>Show the real loss map</label>
        <button class="btn sm" id="t-seed">${icon("restart")} <span>Seed 0</span></button>
      </div>
    </div>

    <div class="tune-grid">
      <div class="card chart-card">
        <div class="card-title">Hyperparameter space <span class="hint">dark = low validation loss · each dot is one training run</span></div>
        <div class="chart" id="t-map-chart" style="height:430px"></div>
        <div class="legend" style="margin-top:6px">
          <span><span class="swatch" style="background:${C.bo_ei}"></span>BO-EI</span>
          <span><span class="swatch" style="background:${C.random_search}"></span>Random Search</span>
          <span><span class="lg-square"></span>BO start points (LHS)</span>
          <span><span class="lg-ring"></span>best model so far</span>
          <span><span style="color:${C.min};font-weight:600">×</span> best possible</span>
        </div>
      </div>
      <div class="tune-models">
        <div class="card chart-card"><div class="card-title" id="t-h-bo"></div><div class="chart" id="t-bo" style="height:196px"></div></div>
        <div class="card chart-card"><div class="card-title" id="t-h-rs"></div><div class="chart" id="t-rs" style="height:196px"></div></div>
      </div>
    </div>

    <div class="grid g3" id="t-kpis" style="margin-top:16px"></div>

    <div class="section" style="margin-top:72px">
      <div class="section-head"><div><span class="eyebrow">Over 30 seeds</span><h2 style="margin-top:10px">Not a lucky seed.</h2>
        <p class="sub">The same comparison with the protocol of the main experiments: 30 seeds, paired runs, a Wilcoxon signed-rank test.
        Regret = validation loss (log<sub>10</sub>) of the best model minus the best possible value.</p></div></div>
      <div class="split-wide">
        <div class="card chart-card"><div class="card-title">Convergence <span class="hint">median, band = 25th–75th percentile</span></div><div class="chart" id="t-conv" style="height:340px"></div></div>
        <div class="card" id="t-sum"></div>
      </div>
    </div>

    <details class="more" style="margin-top:16px">
      <summary>What exactly is tuned?</summary>
      <div class="body">
        <p>The model is kernel ridge regression on the labels −1 and +1 with an RBF kernel k(x, x′) = exp(−γ‖x − x′‖²); the predicted class is the sign of the output.
          The data are two noisy interleaving half-moons (120 training points, 400 validation points, fixed seed).</p>
        <p>BO searches <b>log₁₀ γ ∈ [−1, 3]</b> (kernel width) and <b>log₁₀ λ ∈ [−6, 1]</b> (regularization) and minimizes log₁₀ of the
          squared hinge loss on the validation set. Small γ gives a too simple boundary, large γ with small λ memorizes the noise.</p>
        <p>The BO loop, the GP, LHS and Random Search are exactly the group code used for Branin and Hartmann-6; only the objective is new
          (<span class="mono">bonus/tune.py</span>). The loss map was computed by brute force on a 48 × 48 grid, which is the 2304 trainings that BO avoids.</p>
      </div>
    </details>
  </div>`);
  main.appendChild(page);

  const mapEl = page.querySelector("#t-map-chart"), boEl = page.querySelector("#t-bo"), rsEl = page.querySelector("#t-rs");
  const playBtn = page.querySelector("#t-play"), seedBtn = page.querySelector("#t-seed");
  let D = null, token = 0;
  const slider = range(page.querySelector("#t-slider"), { label: "Trainings used", min: 1, max: 20, step: 1, value: 5,
    format: (v) => `${v} / 20`, onInput: (v) => { stop(); s.n = v; draw(); } });

  async function load() {
    const my = ++token;
    stop();
    [mapEl, boEl, rsEl].forEach((el) => loading(el, el === mapEl ? "Training the models with the real BO code…" : " "));
    try {
      const d = await api(`/api/tune?run=${s.run}`);
      if (my !== token) return;
      D = d; [mapEl, boEl, rsEl].forEach(loaded);
      s.n = D.n_init; slider.set(s.n); draw(); play();
    } catch (e) { if (my === token) failed(mapEl, e); }
  }

  function play() {
    if (s.n >= D.budget) s.n = D.n_init;
    playBtn.innerHTML = `${icon("pause")} Pause`;
    s.timer = setInterval(() => {
      if (s.n >= D.budget) return stop();
      s.n++; slider.set(s.n); draw();
    }, 650);
  }
  function stop() { clearInterval(s.timer); s.timer = null; playBtn.innerHTML = `${icon("play")} Play`; }
  playBtn.onclick = () => { if (!D) return; s.timer ? stop() : play(); };
  page.querySelector("#t-first").onclick = () => { if (!D) return; stop(); s.n = 1; slider.set(1); draw(); };
  page.querySelector("#t-last").onclick = () => { if (!D) return; stop(); s.n = D.budget; slider.set(s.n); draw(); };
  page.querySelector("#t-map").onchange = (e) => { s.showMap = e.target.checked; if (D) draw(); };
  seedBtn.onclick = () => { s.run = (s.run + 1) % 30; seedBtn.querySelector("span").textContent = `Seed ${s.run}`; load(); };

  const bestIdx = (y, n) => { let b = 0; for (let i = 1; i < n; i++) if (y[i] < y[b]) b = i; return b; };

  function draw() {
    const d = D, n = s.n, [g1, g2] = d.map.axes;
    const traces = [{
      type: "heatmap", x: g1, y: g2, z: d.map.loss, customdata: d.map.acc, colorscale: SURFACE_SCALE, showscale: false, zsmooth: "best",
      opacity: s.showMap ? 1 : 0, hovertemplate: s.showMap ? "log₁₀γ %{x:.2f} · log₁₀λ %{y:.2f}<br>validation accuracy %{customdata:.1%}<extra></extra>" : "<extra></extra>",
    }];
    const ring = [];
    for (const key of ["rs", "bo"]) {
      const r = d[key], m = KEYS[key], X = r.X.slice(0, n), b = bestIdx(r.y, n);
      const isStart = (i) => key === "bo" && i < d.n_init;
      traces.push({
        x: X.map((p) => p[0]), y: X.map((p) => p[1]), mode: "markers", customdata: X.map((_, i) => [i + 1, r.acc[i]]),
        marker: { size: X.map((_, i) => (i === n - 1 ? 12 : 9)), symbol: X.map((_, i) => (isStart(i) ? "square" : "circle")),
          color: C[m], line: { color: "#ffffff", width: 1.5 } },
        hovertemplate: `<b>${LABELS[m]}</b> · training %{customdata[0]}<br>accuracy %{customdata[1]:.1%}<extra></extra>`,
      });
      ring.push({ x: [r.X[b][0]], y: [r.X[b][1]], mode: "markers", hoverinfo: "skip", marker: { size: 21, color: "rgba(0,0,0,0)", line: { color: C[m], width: 2 } } });
    }
    traces.push(...ring);
    traces.push({ x: [d.x_min[0]], y: [d.x_min[1]], mode: "markers", marker: MARK.min, hovertemplate: "best possible model<extra></extra>" });
    plot(mapEl, traces, layout({
      margin: { l: 52, r: 12, t: 8, b: 44 }, hovermode: "closest",
      xaxis: axis({ title: { text: "log₁₀ γ   (kernel width → more wiggly)" }, range: d.bounds[0], showgrid: false }),
      yaxis: axis({ title: { text: "log₁₀ λ   (regularization)" }, range: d.bounds[1], showgrid: false }),
    }));

    for (const key of ["bo", "rs"]) model(key, key === "bo" ? boEl : rsEl);
    kpis();
  }

  function model(key, el) {
    const d = D, r = d[key], m = KEYS[key], b = bestIdx(r.y, s.n), z = r.boundary.frames[b], [a1, a2] = r.boundary.axes;
    const tr = d.train, cls = (c) => tr.X.filter((_, i) => tr.y[i] === c);
    const neg = cls(-1), pos = cls(1);
    plot(el, [
      { type: "heatmap", x: a1, y: a2, z, zmin: -1.5, zmax: 1.5, zsmooth: "best", showscale: false, hoverinfo: "skip",
        colorscale: [[0, "#e7e7ea"], [0.5, "#fafafa"], [1, rgba(C[m], 0.16)]] },
      { type: "contour", x: a1, y: a2, z, showscale: false, hoverinfo: "skip", contours: { start: 0, end: 0, size: 1, coloring: "lines" },
        line: { color: C[m], width: 2.4, smoothing: 1 }, colorscale: [[0, C[m]], [1, C[m]]] },
      { x: neg.map((p) => p[0]), y: neg.map((p) => p[1]), mode: "markers", hoverinfo: "skip", marker: { size: 5, color: C.ink, line: { color: "#fff", width: 0.6 } } },
      { x: pos.map((p) => p[0]), y: pos.map((p) => p[1]), mode: "markers", hoverinfo: "skip", marker: { size: 5, color: "#ffffff", line: { color: C.ink, width: 1 } } },
    ], layout({
      margin: { l: 8, r: 8, t: 4, b: 8 },
      xaxis: axis({ range: d.box[0], showgrid: false, showticklabels: false, showline: false }),
      yaxis: axis({ range: d.box[1], showgrid: false, showticklabels: false, scaleanchor: "x" }),
    }));
    const [lg, ll] = r.X[b];
    page.querySelector(`#t-h-${key}`).innerHTML = `<span class="swatch" style="background:${C[m]}"></span>${LABELS[m]} · best model
      <span class="hint mono">γ = ${fmtPlain(10 ** lg, 2)} · λ = ${fmtPlain(10 ** ll, 2)} · ${(r.acc[b] * 100).toFixed(1)}%</span>`;
  }

  function kpis() {
    const d = D, n = s.n, done = n >= d.budget;
    const bb = bestIdx(d.bo.y, n), rb = bestIdx(d.rs.y, n);
    const gb = d.bo.y[bb] - d.f_min, gr = d.rs.y[rb] - d.f_min, lead = gb < gr - 1e-9 ? "bo" : gr < gb - 1e-9 ? "rs" : null;
    const card = (key, idx, gap) => {
      const m = KEYS[key], win = done && lead === key;
      return `<div class="card kpi${win ? " win" : ""}"><div class="k"><span class="swatch" style="background:${C[m]}"></span>${LABELS[m]}${win ? '<span class="badge">better model</span>' : ""}</div>
        <div class="v">${(d[key].acc[idx] * 100).toFixed(1)}<span class="muted" style="font-size:18px">%</span></div>
        <div class="s">validation accuracy of its best model · regret ${fmtPlain(Math.max(gap, 0), 2)}</div></div>`;
    };
    page.querySelector("#t-kpis").innerHTML = card("bo", bb, gb) + card("rs", rb, gr) +
      `<div class="card kpi"><div class="k">Trainings</div><div class="v">${n}<span class="muted" style="font-size:18px"> vs ${d.grid_size.toLocaleString("en-US")}</span></div>
       <div class="s">used by each method so far, vs the brute-force grid search behind the loss map (best possible: ${(d.best_acc * 100).toFixed(1)}%)</div></div>`;
  }

  // ------------------------------------------------------------------ 30 seeds
  async function summary() {
    const conv = page.querySelector("#t-conv"), side = page.querySelector("#t-sum");
    loading(conv, "Running 30 seeds of both methods…");
    let S;
    try { S = await api("/api/tune_summary"); } catch (e) { return failed(conv, e); }
    loaded(conv);
    const it = S.bo.q50.map((_, i) => i + 1), data = [];
    for (const key of ["rs", "bo"]) {
      const m = KEYS[key], q = S[key];
      data.push({ x: it, y: q.q75, mode: "lines", line: { width: 0, shape: "hv" }, hoverinfo: "skip" });
      data.push({ x: it, y: q.q25, mode: "lines", line: { width: 0, shape: "hv" }, fill: "tonexty", fillcolor: rgba(C[m], 0.08), hoverinfo: "skip" });
      data.push({ x: it, y: q.q50, mode: "lines", name: LABELS[m], line: { color: C[m], width: 2, shape: "hv" }, hovertemplate: "%{y:.3g}" });
    }
    const all = ["bo", "rs"].flatMap((k) => [...S[k].q25, ...S[k].q75]).filter((v) => v > 0);
    const yr = [Math.log10(Math.min(...all)) - 0.2, Math.log10(Math.max(...all)) + 0.15];
    const labels = endLabels(conv, ["rs", "bo"].map((k) => ({ x: it.at(-1), y: S[k].q50.at(-1), color: C[KEYS[k]], text: fmtPlain(S[k].q50.at(-1), 2) })), yr, { log: true });
    plot(conv, data, layout({
      hovermode: "x unified", margin: { r: 70 },
      xaxis: axis({ title: { text: "trainings (function evaluations)" }, range: [1, it.at(-1)] }),
      yaxis: logAxis("regret of the best model", { range: yr }),
      shapes: [{ type: "rect", xref: "x", yref: "paper", x0: 1, x1: 5, y0: 0, y1: 1, fillcolor: "rgba(10,10,11,0.025)", line: { width: 0 }, layer: "below" }],
      annotations: [...labels, panelLabel("BO start points", 0.01, 0.99)],
    }));
    const ratio = S.rs.q50.at(-1) / S.bo.q50.at(-1);
    const med = (a) => { const v = [...a].sort((x, y) => x - y); return (v[14] + v[15]) / 2; };
    side.innerHTML = `
      <div class="k" style="font-size:13px;color:var(--muted)">BO-EI ends better than Random Search in</div>
      <div class="big-num">${S.bo_wins}<span>/${S.n}</span></div>
      <div class="s">seeds · Wilcoxon p = ${fmtPlain(S.p, 2)}</div>
      <div class="tune-dots">${S.bo.final.map((v, i) => `<i class="${v < S.rs.final[i] ? "w" : ""}" title="seed ${i}"></i>`).join("")}</div>
      <hr class="hr">
      <div class="facts">
        <span class="k">Median final regret</span><span class="v">${fmtPlain(S.bo.q50.at(-1), 2)} vs ${fmtPlain(S.rs.q50.at(-1), 2)}</span>
        <span class="k">BO's advantage</span><span class="v">${Math.round(ratio)}× lower</span>
        <span class="k">Median accuracy of the chosen model</span><span class="v">${(med(S.bo.acc) * 100).toFixed(1)}% vs ${(med(S.rs.acc) * 100).toFixed(1)}%</span>
      </div>
      <p class="note" style="margin-top:14px">The same picture as RQ1 on Branin, now on a problem with real training runs.</p>`;
  }

  load();
  const io = new IntersectionObserver((en) => { if (en.some((e) => e.isIntersecting)) { io.disconnect(); summary(); } }, { rootMargin: "200px" });
  io.observe(page.querySelector("#t-conv"));
  return () => { stop(); token++; io.disconnect(); };
}
