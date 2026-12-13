import { threeMaps, C, api, h, icon, seg, range, stepper, popover, plot, layout, axis, loading, loaded, failed, fmt, fmtPlain, rgba, panelLabel, SURFACE_SCALE, ACQ_SCALE } from "../core.js";

// normal pdf / cdf for the explore-exploit split of EI
const pdf = (z) => Math.exp(-0.5 * z * z) / Math.sqrt(2 * Math.PI);
function cdf(z) { // Abramowitz-Stegun approximation, good enough for a picture
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp(-z * z / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

export async function render(main) {
  const s = { problem: "forrester", acq: "ei", run: 0, xi: 0.01, kappa: 2, ls: 0.2, budget: 15, k: 0, playing: false };
  const page = h(`<div class="page">
    <div class="page-head">
      <span class="eyebrow">Explore · Live GP</span>
      <h1 class="page-title" style="margin-top:12px">One BO run, one step at a time</h1>
      <p class="lead" style="font-size:16.5px">Every step fits the Gaussian Process again, scores all candidates with the acquisition function
        and evaluates only the best one. Step through a run of our code with the buttons or the arrow keys.</p>
    </div>

    <div class="card tight" style="margin-bottom:16px">
      <div class="controls">
        <div class="field"><label>Problem</label><div id="c-prob"></div></div>
        <div class="field"><label>Acquisition function</label><div id="c-acq"></div></div>
        <div class="spacer"></div>
        <div class="pop" id="c-pop">
          <button class="btn" type="button">Settings</button>
          <div class="pop-panel">
            <div id="c-param"></div>
            <div id="c-ls"></div>
            <div id="c-budget"></div>
            <div class="field"><label>Run (seed = 327 + run)</label><div id="c-run"></div></div>
          </div>
        </div>
      </div>
      <hr class="divider">
      <div class="player">
        <button class="btn sm icon-only" id="p-first" aria-label="First step">${icon("first")}</button>
        <button class="btn sm icon-only" id="p-prev" aria-label="Previous step">${icon("prev")}</button>
        <button class="btn sm primary" id="p-play" style="min-width:92px">${icon("play")} Play</button>
        <button class="btn sm icon-only" id="p-next" aria-label="Next step">${icon("next")}</button>
        <button class="btn sm icon-only" id="p-last" aria-label="Last step">${icon("last")}</button>
        <div class="timeline"><div class="ticks" id="ticks"></div><input type="range" id="p-range" min="0" max="1" value="0" aria-label="BO step"></div>
        <span class="step-label" id="p-label">–</span>
      </div>
    </div>

    <div class="grid g4" id="kpis" style="margin-bottom:16px"></div>

    <div class="split">
      <div class="card chart-card">
        <div class="legend" id="legend" style="padding:0 4px 8px"></div>
        <div class="chart" id="chart" style="height:560px"></div>
      </div>
      <div class="card" id="why"></div>
    </div>

    <details class="more" style="margin-top:16px">
      <summary>How to read this page</summary>
      <div class="body" id="howto"></div>
    </details>
  </div>`);
  main.appendChild(page);

  const chartEl = page.querySelector("#chart");
  let run = null, timer = null, token = 0;
  const closePop = popover(page.querySelector("#c-pop"));

  // ---------------------------------------------------------------- settings
  let paramCtl, lsCtl, budgetCtl;
  function buildSettings() {
    const isEI = s.acq === "ei";
    paramCtl = range(page.querySelector("#c-param"), isEI
      ? { label: "ξ (exploration of EI)", min: 0, max: 4, step: 1, value: [0, 0.001, 0.01, 0.1, 1].indexOf(s.xi),
          format: (i) => [0, 0.001, 0.01, 0.1, 1][i], onChange: (i) => { s.xi = [0, 0.001, 0.01, 0.1, 1][i]; load(); } }
      : { label: "κ (exploration of LCB)", min: 0, max: 4, step: 1, value: [0.5, 1, 2, 4, 8].indexOf(s.kappa),
          format: (i) => [0.5, 1, 2, 4, 8][i], onChange: (i) => { s.kappa = [0.5, 1, 2, 4, 8][i]; load(); } });
    const lsEl = page.querySelector("#c-ls");
    lsEl.style.display = s.problem === "forrester" ? "" : "none";
    lsCtl = range(lsEl, { label: "GP length scale", min: 0.05, max: 1, step: 0.05, value: s.ls, format: (v) => v.toFixed(2),
      onChange: (v) => { s.ls = v; load(); } });
    const bmax = s.problem === "forrester" ? 25 : 50;
    budgetCtl = range(page.querySelector("#c-budget"), { label: "Budget (evaluations)", min: s.problem === "forrester" ? 8 : 20, max: bmax, step: 1,
      value: s.budget, onChange: (v) => { s.budget = v; load(); } });
  }
  stepper(page.querySelector("#c-run"), { min: 0, max: 29, value: 0, onChange: (v) => { s.run = v; load(); } });
  seg(page.querySelector("#c-prob"), [["forrester", "Forrester 1D"], ["branin", "Branin 2D"]], s.problem, (v) => {
    s.problem = v; s.ls = v === "forrester" ? 0.2 : 1.0; s.budget = v === "forrester" ? 15 : 50; buildSettings(); load();
  });
  seg(page.querySelector("#c-acq"), [["ei", '<span class="wide">Expected Improvement</span><span class="narrow">EI</span>'], ["lcb", '<span class="wide">Lower Confidence Bound</span><span class="narrow">LCB</span>']], s.acq, (v) => { s.acq = v; buildSettings(); load(); });
  buildSettings();

  // ---------------------------------------------------------------- player
  const rangeEl = page.querySelector("#p-range"), playBtn = page.querySelector("#p-play");
  const go = (k) => { if (!run) return; s.k = Math.max(0, Math.min(run.steps.length - 1, k)); draw(); };
  page.querySelector("#p-first").onclick = () => { stop(); go(0); };
  page.querySelector("#p-prev").onclick = () => { stop(); go(s.k - 1); };
  page.querySelector("#p-next").onclick = () => { stop(); go(s.k + 1); };
  page.querySelector("#p-last").onclick = () => { stop(); go(1e9); };
  rangeEl.oninput = () => { stop(); go(Number(rangeEl.value)); };
  playBtn.onclick = () => (s.playing ? stop() : start());
  function start() {
    if (!run) return;
    if (s.k >= run.steps.length - 1) go(0);
    s.playing = true; playBtn.innerHTML = `${icon("pause")} Pause`;
    timer = setInterval(() => { if (s.k >= run.steps.length - 1) return stop(); go(s.k + 1); }, 1100);
  }
  function stop() { s.playing = false; clearInterval(timer); playBtn.innerHTML = `${icon("play")} Play`; }
  const onKey = (e) => {
    if (e.target.closest("input, button")) return;
    if (e.key === "ArrowRight") { stop(); go(s.k + 1); }
    if (e.key === "ArrowLeft") { stop(); go(s.k - 1); }
    if (e.key === " ") { e.preventDefault(); s.playing ? stop() : start(); }
  };
  document.addEventListener("keydown", onKey);

  // ---------------------------------------------------------------- data
  async function load() {
    stop(); closePop();
    const my = ++token;
    loading(chartEl, s.problem === "branin" ? "Running BO on Branin with the real Python code… (about 10 s the first time)" : undefined);
    const q = new URLSearchParams({ problem: s.problem, acq: s.acq, run: s.run, xi: s.xi, kappa: s.kappa, ls: s.ls, budget: s.budget });
    try {
      const r = await api("/api/bo?" + q);
      if (my !== token) return;
      run = r; loaded(chartEl);
      rangeEl.max = run.steps.length - 1;
      s.k = Math.min(s.k, run.steps.length - 1);
      ticks(); legend(); howto(); draw();
    } catch (e) { if (my === token) failed(chartEl, e); }
  }

  function ticks() {
    page.querySelector("#ticks").innerHTML = run.steps.map(() => "<i></i>").join("");
  }

  function legend() {
    const m = "bo_" + s.acq;
    page.querySelector("#legend").innerHTML = run.dim === 1
      ? `<span><i class="mk line" style="background:#0a0a0b"></i>GP mean μ(x)</span><span><i class="mk" style="background:${rgba(C.bo_ei, .28)};border-radius:3px"></i>μ ± σ</span><span><i class="mk" style="background:${rgba(C.bo_ei, .12)};border-radius:3px"></i>μ ± 2σ</span>
         <span><i class="mk dash"></i>true f (hidden from BO)</span><span><i class="mk sq"></i>start points (LHS)</span>
         <span><i class="mk dot" style="background:#16181d"></i>BO points</span><span><i class="mk star"></i>next point</span><span><i class="mk line" style="background:#c98410"></i>${s.acq === "ei" ? "EI" : "−LCB"}</span>`
      : `<span><i class="mk sq"></i>start points (LHS)</span><span><i class="mk dot" style="background:${C[m]}"></i>BO points</span>
         <span><i class="mk star"></i>next point</span><span><i class="mk x"></i>global minima</span><span class="muted">darker = lower f</span>`;
  }

  function howto() {
    page.querySelector("#howto").innerHTML = run.dim === 1
      ? `<p>The dashed line is the true Forrester function; BO never sees it. The light line and the band are the GP mean and μ ± 2σ, fitted only on the points so far.
         The amber curve at the bottom is the acquisition function. Its maximum is the next point (yellow star). Squares are the ${run.n_init} Latin hypercube start points.
         Small length scales make a wiggly GP with a wide band between the points; large length scales make it smooth and confident.</p>
         <p>${s.acq === "ei" ? "<b>EI</b> is high where μ is low (exploit) or σ is large (explore); a larger ξ gives more weight to exploration." : "<b>LCB</b> = μ − κσ is low where μ is low or σ is large; a larger κ gives more weight to σ (exploration)."}</p>`
      : `<p>Left: the true Branin function (BO never sees it). Middle: what the GP believes after the points so far. Right: the acquisition function; the brightest spot is where BO evaluates next.
         Colors use log10(f − f* + 1) so that the flat valleys are visible. ${s.acq === "ei" ? "EI is shown on a log scale, because late in a run it is almost zero everywhere except near the best point." : ""}</p>`;
  }

  // ---------------------------------------------------------------- drawing
  function draw() {
    const st = run.steps[s.k], nPts = run.n_init + s.k, n = run.steps.length;
    rangeEl.value = s.k;
    rangeEl.style.setProperty("--p", (s.k / Math.max(1, n - 1)) * 100 + "%");
    page.querySelector("#p-label").innerHTML = `step <b>${s.k + 1}</b> / ${n} · eval ${nPts + 1}`;
    page.querySelectorAll("#ticks i").forEach((t, i) => {
      t.className = i <= s.k ? (run.steps[i].y_next < run.steps[i].y_best ? "better" : "done") : "";
    });
    const improved = st.y_next < st.y_best;
    const bestAfter = Math.min(st.y_best, st.y_next);
    page.querySelector("#kpis").innerHTML = [
      kpi("BO step", `${s.k + 1}<span class="muted" style="font-size:18px"> / ${n}</span>`, `evaluation ${nPts + 1} of ${run.budget}`),
      kpi("Best value so far", fmt(bestAfter, 4), `true minimum ${fmtPlain(run.f_min, 4)}`),
      kpi("Simple regret", fmt(bestAfter - run.f_min, 3), "best so far − true minimum"),
      kpi("This step", improved ? "New best" : "No improvement", `f(next) = ${fmtPlain(st.y_next, 4)}`, improved),
    ].join("");
    run.dim === 1 ? draw1d(st, nPts) : draw2d(st, nPts);
    why(st);
  }

  function draw1d(st, nPts) {
    const x = run.axes[0], band = (k) => [st.mean.map((m, i) => m + k * st.std[i]), st.mean.map((m, i) => m - k * st.std[i])];
    const [up2, lo2] = band(2), [up1, lo1] = band(1);
    const X = run.X.slice(0, nPts).map((p) => p[0]), Y = run.y.slice(0, nPts);
    const k0 = run.n_init;
    const acq = s.acq === "ei" ? st.acq : st.acq.map((v) => -v); // show −LCB so that higher = chosen
    const xn = st.x_next[0], ink = C.ink;
    const fill = (u, l, a) => [
      { x, y: u, mode: "lines", line: { width: 0 }, hoverinfo: "skip" },
      { x, y: l, mode: "lines", line: { width: 0 }, fill: "tonexty", fillcolor: rgba(C.bo_ei, a), hoverinfo: "skip" },
    ];
    const lowAcq = Math.min(...acq), highAcq = Math.max(...acq);
    const data = [
      ...fill(up2, lo2, 0.07), ...fill(up1, lo1, 0.11),
      { x, y: run.true, mode: "lines", line: { color: C.faint, width: 1.5, dash: "4px,4px" }, hoverinfo: "skip" },
      { x, y: st.mean, mode: "lines", line: { color: ink, width: 2.2 }, hovertemplate: "x = %{x:.3f}<br>μ = %{y:.3f}<extra></extra>" },
      { x: X.slice(0, k0), y: Y.slice(0, k0), mode: "markers", marker: { symbol: "square", size: 9, color: "#ffffff", line: { color: ink, width: 1.5 } }, hovertemplate: "start point<br>f = %{y:.3f}<extra></extra>" },
      { x: X.slice(k0), y: Y.slice(k0), mode: "markers", marker: { size: 9, color: ink, line: { color: "#ffffff", width: 1.5 } }, hovertemplate: "BO point<br>f = %{y:.3f}<extra></extra>" },
      { x: [xn], y: [st.y_next], mode: "markers", marker: { symbol: "star", size: 20, color: C.star, line: { color: ink, width: 1.2 } }, hovertemplate: "next point<br>f = %{y:.3f}<extra></extra>" },
      { x, y: acq, xaxis: "x", yaxis: "y2", mode: "lines", line: { color: "#c98410", width: 1.8 }, fill: "tozeroy",
        fillgradient: { type: "vertical", colorscale: [[0, "rgba(232,169,58,0)"], [1, "rgba(232,169,58,0.35)"]] },
        hovertemplate: (s.acq === "ei" ? "EI" : "−LCB") + " = %{y:.3g}<extra></extra>" },
      { x: [xn], y: [highAcq], xaxis: "x", yaxis: "y2", mode: "markers", marker: { size: 8, color: "#c98410", line: { color: "#ffffff", width: 2 } }, hoverinfo: "skip" },
    ];
    chartEl.style.height = "560px"; // the Branin maps are taller on a phone
    const slim = chartEl.clientWidth < 520, left = xn < 0.5; // keep the two labels above the chart apart
    plot(chartEl, data, layout({
      height: 560, margin: { l: 50, r: 14, t: 30, b: 40 }, hovermode: "closest",
      xaxis: axis({ title: { text: "x" }, range: [0, 1], anchor: "y2" }),
      yaxis: axis({ domain: [0.32, 1], title: { text: "f(x)" }, range: [-12, 20] }),
      yaxis2: axis({ domain: [0, 0.22], range: s.acq === "ei" ? [0, highAcq * 1.25 || 1] : [lowAcq, highAcq + (highAcq - lowAcq) * 0.25], showticklabels: false, showgrid: false }),
      shapes: [
        { type: "line", xref: "x", yref: "paper", x0: xn, x1: xn, y0: 0, y1: 1.02, line: { color: C.faint, width: 1, dash: "dot" } },
        { type: "line", xref: "paper", yref: "paper", x0: 0, x1: 1, y0: 0.27, y1: 0.27, line: { color: "#ececee", width: 1 } },
      ],
      annotations: [
        { x: xn, y: 1.02, xref: "x", yref: "paper", yanchor: "bottom", xanchor: xn < 0.15 ? "left" : xn > 0.85 ? "right" : "center", showarrow: false, text: `<span style="color:${C.star}">★</span> next x = ${xn.toFixed(3)}`,
          font: { family: "Geist Mono", size: 10.5, color: C.text } },
        panelLabel(s.acq === "ei" ? "Expected improvement · max = next point" : "−LCB · max = next point", 0.005, 0.25),
        panelLabel(slim ? `GP · ${nPts} points` : `GP posterior after ${nPts} points`, left ? 1 : 0, 1.02, { yanchor: "bottom", xanchor: left ? "right" : "left" }),
      ],
      transition: { duration: 400, easing: "cubic-in-out" },
    }));
  }

  function draw2d(st, nPts) {
    const [g1, g2] = run.axes, n = g1.length;
    const grid = (flat) => Array.from({ length: n }, (_, i) => flat.slice(i * n, (i + 1) * n));
    const zmax = Math.max(...run.true);
    const pts = run.X.slice(0, nPts), k0 = run.n_init, xn = st.x_next, m = "bo_" + s.acq;
    const data = [];
    const heat = (z, xa, scale, extra = {}) => ({ type: "heatmap", x: g1, y: g2, z: grid(z), colorscale: scale, showscale: false, zsmooth: "best", xaxis: xa, yaxis: "y", hoverinfo: "skip", ...extra });
    data.push(heat(run.true, "x", SURFACE_SCALE, { zmin: 0, zmax }));
    data.push(heat(st.mean, "x2", SURFACE_SCALE, { zmin: 0, zmax }));
    data.push({ ...heat(st.acq, "x3", ACQ_SCALE, { zmin: 0, zmax: 1 }) });
    for (const xa of ["x", "x2", "x3"]) {
      data.push({ x: pts.slice(0, k0).map((p) => p[0]), y: pts.slice(0, k0).map((p) => p[1]), xaxis: xa, mode: "markers", hovertemplate: "start point<extra></extra>",
        marker: { symbol: "square", size: 8, color: "#ffffff", line: { color: "#16181d", width: 1.5 } } });
      data.push({ x: pts.slice(k0).map((p) => p[0]), y: pts.slice(k0).map((p) => p[1]), xaxis: xa, mode: "markers", hovertemplate: "BO point<extra></extra>",
        marker: { size: 8, color: C[m], line: { color: "#ffffff", width: 1.5 } } });
      data.push({ x: [xn[0]], y: [xn[1]], xaxis: xa, mode: "markers", hovertemplate: "next point<extra></extra>",
        marker: { symbol: "star", size: 20, color: C.star, line: { color: "#16181d", width: 1.5 } } });
    }
    data.push({ x: run.x_min.map((p) => p[0]), y: run.x_min.map((p) => p[1]), xaxis: "x", mode: "markers", hovertemplate: "global minimum<extra></extra>",
      marker: { symbol: "x-thin", size: 13, line: { color: C.min, width: 2.6 } } });
    threeMaps(chartEl, data, [g1[0], g1[n - 1]], [g2[0], g2[n - 1]],
      ["True function (hidden)", "GP mean μ(x)", s.acq === "ei" ? "Expected Improvement (log)" : "−LCB (amber = chosen)"].map((t) => t.toUpperCase()), 560);
  }

  function why(st) {
    let exploit, explore;
    if (s.acq === "ei") {
      const imp = st.y_best - st.mu_next - s.xi, z = st.sd_next > 0 ? imp / st.sd_next : 0;
      exploit = Math.max(imp * cdf(z), 0); explore = st.sd_next * pdf(z);
    } else { exploit = Math.max(st.y_best - st.mu_next, 0); explore = s.kappa * st.sd_next; }
    const share = exploit + explore > 0 ? explore / (exploit + explore) : 0.5;
    const inside = Math.abs(st.y_next - st.mu_next) <= 2 * st.sd_next;
    const xs = st.x_next.map((v) => v.toFixed(3)).join(", ");
    const text = share > 0.6 ? "Mostly <b>exploration</b>: the score comes from the uncertainty σ more than from a low μ."
      : share < 0.4 ? "Mostly <b>exploitation</b>: the score comes from a low μ more than from the uncertainty σ."
      : "A <b>mix</b> of a low prediction and a large uncertainty.";
    page.querySelector("#why").innerHTML = `
      <div class="card-title">Why this point?</div>
      <div style="font-size:22px;font-weight:700;letter-spacing:-.02em" class="num">x = (${xs})</div>
      <hr class="divider">
      <div class="facts">
        <span class="k">GP prediction μ</span><span class="v">${fmtPlain(st.mu_next, 4)}</span>
        <span class="k">uncertainty σ</span><span class="v">${fmtPlain(st.sd_next, 4)}</span>
        <span class="k">best so far f*</span><span class="v">${fmtPlain(st.y_best, 4)}</span>
        <span class="k">real value f(x)</span><span class="v" style="color:${st.y_next < st.y_best ? C.star : "inherit"}">${fmtPlain(st.y_next, 4)}</span>
      </div>
      <div style="margin-top:20px" class="row small"><span class="muted">Exploit</span><span class="spacer"></span><span class="muted">Explore</span></div>
      <div class="meter" style="margin-top:8px"><i style="width:${(1 - share) * 100}%;background:#16181d"></i><i style="width:${share * 100}%;background:${C.star}"></i></div>
      <p class="note" style="margin:10px 0 0">${text}</p>
      <hr class="divider">
      <p class="note" style="margin:0">The real value was ${inside ? "<b>inside</b>" : "<b>outside</b>"} the GP's 95% band μ ± 2σ${inside ? "." : " — a surprise, and the GP learns from it in the next step."}</p>
      ${st.y_next < st.y_best ? `<div class="callout" style="margin-top:16px;padding:12px 14px"><div>New best value, ${fmtPlain(st.y_best - st.y_next, 3)} lower than before.</div></div>` : ""}`;
  }

  load();
  return () => { stop(); token++; document.removeEventListener("keydown", onKey); };
}

function kpi(k, v, sub, win = false) {
  return `<div class="card kpi${win ? " win" : ""}"><div class="k">${k}${win ? '<span class="badge">new best</span>' : ""}</div><div class="v">${v}</div><div class="s">${sub}</div></div>`;
}
