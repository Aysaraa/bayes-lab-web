import { C, LABELS, METHODS, api, h, icon, seg, stepper, plot, layout, axis, logAxis, loading, loaded, failed, fmt, chip, SURFACE_SCALE } from "../core.js";

const TARGET = 0.01;

export async function render(main) {
  const s = { problem: "branin", run: 0 };
  const page = h(`<div class="page">
    <div class="page-head">
      <span class="eyebrow">Compare · Algorithm Battle</span>
      <h1 class="page-title" style="margin-top:12px">Three methods. One seed. <span class="grad">One budget.</span></h1>
      <p class="lead" style="font-size:16.5px">BO-EI, BO-LCB and Random Search get the <b>same random seed</b> and the <b>same number of evaluations</b>.
        BO's Latin hypercube start points count toward its budget. The race is replayed evaluation by evaluation.</p>
    </div>
    <div class="card tight" style="margin-bottom:16px">
      <div class="controls">
        <div class="field"><label>Problem</label><div id="b-prob"></div></div>
        <div class="field"><label>Run (seed = 327 + run)</label><div id="b-run"></div></div>
        <div class="spacer"></div>
        <p class="note" id="b-note" style="margin:0;max-width:330px;align-self:center"></p>
        <button class="btn primary lg" id="b-start">${icon("flag")} Start battle</button>
      </div>
    </div>
    <div class="grid g3" id="score" style="margin-bottom:16px"></div>
    <div class="card chart-card">
      <div class="legend" style="padding:0 4px 6px">${METHODS.map((m) => `<span><i class="mk line" style="background:${C[m]}"></i>${LABELS[m]}</span>`).join("")}
        <span><i class="mk" style="background:rgba(255,255,255,.08);border-radius:2px"></i>BO start points</span><span><i class="mk dash"></i>target 0.01</span></div>
      <div class="chart" id="race" style="height:430px"></div>
    </div>
    <div id="verdict" style="margin-top:16px"></div>
    <div id="maps"></div>
  </div>`);
  main.appendChild(page);

  const raceEl = page.querySelector("#race"), startBtn = page.querySelector("#b-start");
  let raf = 0, token = 0;
  const note = () => {
    page.querySelector("#b-note").textContent = s.problem === "hartmann6"
      ? "100 evaluations each, 12 of them BO start points. The first run takes about a minute; after that it is cached."
      : "50 evaluations each, 10 of them BO start points.";
  };
  seg(page.querySelector("#b-prob"), [["branin", "Branin 2D"], ["hartmann6", "Hartmann-6 6D"]], s.problem, (v) => { s.problem = v; note(); idle(); });
  stepper(page.querySelector("#b-run"), { min: 0, max: 29, value: 0, onChange: (v) => { s.run = v; idle(); } });
  note();

  function idle() {
    cancelAnimationFrame(raf); token++;
    page.querySelector("#score").innerHTML = METHODS.map((m) => scoreCard(m, null, "waiting for the start", false)).join("");
    page.querySelector("#verdict").innerHTML = "";
    page.querySelector("#maps").innerHTML = "";
    raceEl.classList.remove("skeleton");
    raceEl.innerHTML = `<div class="loading-msg" style="position:static;height:100%;display:grid"><span>Choose a problem and a run, then press <b>Start battle</b>.</span></div>`;
  }

  startBtn.onclick = async () => {
    const my = ++token;
    cancelAnimationFrame(raf);
    startBtn.disabled = true;
    loading(raceEl, s.problem === "hartmann6" ? "Running three methods on Hartmann-6 with the real code… (up to a minute the first time)" : "Running three methods with the real code…");
    try {
      const d = await api(`/api/battle?problem=${s.problem}&run=${s.run}`);
      if (my !== token) return;
      loaded(raceEl);
      race(d, my);
    } catch (e) { if (my === token) failed(raceEl, e); }
    startBtn.disabled = false;
  };

  function race(d, my) {
    const B = d.budget, it = Array.from({ length: B }, (_, i) => i + 1);
    const all = METHODS.flatMap((m) => d.methods[m].regret);
    const yr = [Math.log10(Math.min(...all)) - 0.35, Math.log10(Math.max(...all)) + 0.35];
    const dur = 4200, t0 = performance.now();
    page.querySelector("#verdict").innerHTML = "";
    page.querySelector("#maps").innerHTML = "";
    const frame = (now) => {
      if (my !== token) return;
      const k = Math.min(1, (now - t0) / dur), t = Math.max(1, Math.round(k * B));
      draw(t);
      if (k < 1) raf = requestAnimationFrame(frame); else finish();
    };
    const draw = (t) => {
      const now = Object.fromEntries(METHODS.map((m) => [m, d.methods[m].regret[t - 1]]));
      const leader = METHODS.reduce((a, b) => (now[b] < now[a] ? b : a));
      page.querySelector("#score").innerHTML = METHODS.map((m) => {
        const hit = d.methods[m].regret.slice(0, t).findIndex((v) => v < TARGET);
        return scoreCard(m, now[m], hit >= 0 ? `target reached at evaluation ${hit + 1}` : "target not reached yet", m === leader);
      }).join("");
      const data = [];
      for (const m of METHODS) {
        const r = d.methods[m].regret;
        data.push({ x: it.slice(0, t), y: r.slice(0, t), mode: "lines", line: { color: C[m], width: 2.6, shape: "hv" },
          hovertemplate: `${LABELS[m]}: %{y:.3g}<extra></extra>` });
        data.push({ x: [t], y: [r[t - 1]], mode: "markers", marker: { size: 11, color: C[m], line: { color: "#0b0e14", width: 2.5 } }, hoverinfo: "skip" });
      }
      plot(raceEl, data, layout({
        hovermode: "x unified", margin: { l: 60, r: 20, t: 10, b: 48 },
        xaxis: axis({ title: { text: "number of function evaluations" }, range: [0.5, B + 0.5] }),
        yaxis: logAxis("simple regret (log scale)", { range: yr }),
        shapes: [
          { type: "rect", xref: "x", yref: "paper", x0: 0.5, x1: d.n_init + 0.5, y0: 0, y1: 1, fillcolor: "rgba(255,255,255,0.045)", line: { width: 0 }, layer: "below" },
          { type: "line", xref: "paper", x0: 0, x1: 1, y0: TARGET, y1: TARGET, line: { color: C.muted, width: 1, dash: "dot" } },
        ],
        annotations: [
          { x: (d.n_init + 1) / 2, y: 0.03, xref: "x", yref: "paper", text: "BO start<br>points", showarrow: false, font: { color: C.muted, size: 11 } },
          { x: 1, xref: "paper", y: -2, text: "target 0.01", showarrow: false, xanchor: "right", yshift: 10, font: { color: C.muted, size: 11 } },
        ],
      }));
    };
    const finish = () => {
      const fin = Object.fromEntries(METHODS.map((m) => [m, d.methods[m].regret[B - 1]]));
      const order = [...METHODS].sort((a, b) => fin[a] - fin[b]), w = order[0], l = order[2];
      page.querySelector("#verdict").innerHTML = `<div class="result-banner">
        <span class="eyebrow">${icon("trophy")} Result of run ${d.run}</span>
        <h2 style="margin-top:12px">${LABELS[w]} wins with a final regret of <span class="grad">${fmt(fin[w], 4)}</span></h2>
        <p class="sub" style="font-size:15.5px">That is <b>${(fin[l] / fin[w]).toLocaleString("en-US", { maximumFractionDigits: 0 })}×</b> lower than ${LABELS[l]}.
          One seed can be lucky or unlucky. The <a href="#/research" style="text-decoration:underline">Research</a> page shows all 30 seeds.</p>
        <div class="row" style="margin-top:16px">${order.map((m, i) => `${chip(m)}<span class="muted small num" style="margin-right:10px">#${i + 1} · ${fmt(fin[m], 3)}</span>`).join("")}</div>
      </div>`;
      if (d.problem === "branin") maps(d);
    };
    requestAnimationFrame(frame);
  }

  async function maps(d) {
    const box = h(`<div class="section" style="margin-top:56px">
      <div class="section-head"><div><span class="eyebrow">Where did each method look?</span>
        <h2 style="margin-top:10px">Random Search spreads out. BO moves into a valley.</h2></div>
        <div class="legend"><span><i class="mk sq"></i>BO start points</span><span><i class="mk dot" style="background:#fff"></i>other evaluations</span><span><i class="mk x"></i>global minima</span><span class="muted">brighter = lower f</span></div></div>
      <div class="card chart-card"><div class="chart" id="maps-chart" style="height:400px"></div></div></div>`);
    page.querySelector("#maps").appendChild(box);
    const surf = await api("/api/surface");
    const [g1, g2] = surf.axes, n = g1.length, grid = Array.from({ length: n }, (_, i) => surf.log.slice(i * n, (i + 1) * n));
    const data = [];
    METHODS.forEach((m, i) => {
      const xa = i ? "x" + (i + 1) : "x", r = d.methods[m], X = r.X, k = r.n_init;
      data.push({ type: "heatmap", x: g1, y: g2, z: grid, colorscale: SURFACE_SCALE, showscale: false, zsmooth: "best", xaxis: xa, hoverinfo: "skip" });
      if (k) data.push({ x: X.slice(0, k).map((p) => p[0]), y: X.slice(0, k).map((p) => p[1]), xaxis: xa, mode: "markers", hovertemplate: "start point<extra></extra>",
        marker: { symbol: "square", size: 8, color: "#0b0e14", line: { color: "#fff", width: 1.5 } } });
      data.push({ x: X.slice(k).map((p) => p[0]), y: X.slice(k).map((p) => p[1]), xaxis: xa, mode: "markers", hovertemplate: "x = (%{x:.2f}, %{y:.2f})<extra></extra>",
        marker: { size: 8, color: C[m], line: { color: "#0b0e14", width: 1.5 } } });
      data.push({ x: surf.x_min.map((p) => p[0]), y: surf.x_min.map((p) => p[1]), xaxis: xa, mode: "markers", hoverinfo: "skip",
        marker: { symbol: "x-thin", size: 12, line: { color: C.min, width: 2.5 } } });
    });
    const ax = (dm) => axis({ domain: dm, range: [g1[0], g1[n - 1]], showgrid: false, title: { text: "x₁" } });
    const t = (x, m) => ({ x, y: 1, xref: "paper", yref: "paper", yanchor: "bottom", showarrow: false, text: `<b>${LABELS[m]}</b>`, font: { color: C[m], size: 13.5 } });
    plot(box.querySelector("#maps-chart"), data, layout({
      margin: { l: 44, r: 8, t: 30, b: 44 }, hovermode: "closest",
      xaxis: ax([0, 0.31]), xaxis2: ax([0.345, 0.655]), xaxis3: ax([0.69, 1]),
      yaxis: axis({ range: [g2[0], g2[n - 1]], showgrid: false, title: { text: "x₂" } }),
      annotations: [t(0.155, METHODS[0]), t(0.5, METHODS[1]), t(0.845, METHODS[2])],
    }));
  }

  idle();
  return () => { token++; cancelAnimationFrame(raf); };
}

function scoreCard(m, v, sub, lead) {
  return `<div class="card kpi${lead ? " win" : ""}">
    <div class="k"><span class="swatch" style="background:${C[m]}"></span>${LABELS[m]}${lead ? '<span class="badge">LEADING</span>' : ""}</div>
    <div class="v">${v === null ? "—" : fmt(v, 4)}</div><div class="s">${v === null ? sub : "simple regret · " + sub}</div></div>`;
}
