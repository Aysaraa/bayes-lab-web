import { C, LABELS, METHODS, api, h, seg, plot, layout, axis, logAxis, rgba, loading, loaded, failed } from "../core.js";

export async function render(main) {
  const page = h(`<div class="page">
    <section class="intro">
      <div>
        <span class="eyebrow">CENG327 Scientific Computing · Group 5A</span>
        <h1 style="margin-top:14px">Bayesian Optimization,<br>step by step</h1>
        <p class="lead">How do you find the minimum of a function when every evaluation is expensive?
          Bayesian Optimization fits a Gaussian Process to the points it has seen and uses an acquisition function
          to decide where to look next. This lab runs our own implementation, live, on the benchmarks of the project.</p>
        <div class="actions">
          <a class="btn primary lg" href="#/live">Step through a run</a>
          <a class="text-link" href="#/research">Read the results →</a>
        </div>
      </div>
      <aside>
        <p><b>The question.</b> With the same number of function evaluations, does BO find better solutions than Random Search on Branin (2D) and Hartmann-6 (6D)?</p>
        <p><b>The setup.</b> 30 seeds per method, 50 and 100 evaluations, Latin hypercube start points that count toward the budget, paired Wilcoxon tests.</p>
        <p style="margin:0"><b>The short answer.</b> Yes. The gap grows with the dimension.</p>
      </aside>
    </section>

    <figure class="figure">
      <div class="hero-figure" id="hero"><canvas></canvas><div class="hero-hud" id="hud">step –</div></div>
      <figcaption class="caption"><b>Figure 1.</b> A real run of our BO-EI code on the one-dimensional Forrester function, replayed step by step.
        The black line is the GP mean μ(x), the blue band is μ ± 2σ and the dashed line is the true function, which BO never sees.
        The amber curve below is Expected Improvement; its maximum (★) is the next point to evaluate. Squares are the Latin hypercube start points.</figcaption>
    </figure>

    <section class="section">
      <div class="section-head"><h2>The results in four numbers</h2></div>
      <div class="figures-row" id="stats">
        <div><div class="v num" data-k="h">–</div><div class="t">of 30 seeds where BO-LCB ends below Random Search on Hartmann-6</div></div>
        <div><div class="v num" data-k="b">–</div><div class="t">of 30 seeds where BO-EI ends below Random Search on Branin</div></div>
        <div><div class="v num" data-k="r">–</div><div class="t">lower median final regret of BO-LCB compared to Random Search on Hartmann-6</div></div>
        <div><div class="v num" data-k="z">–</div><div class="t" data-k="zt">Random Search runs that reach a regret below 0.01</div></div>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <div><h2>Same budget, different results</h2>
          <p class="sub">Simple regret is the gap between the best value found so far and the true minimum. Lower is better.</p></div>
        <div id="ov-prob"></div>
      </div>
      <figure class="figure">
        <div class="card chart-card">
          <div class="legend" style="padding:0 4px 4px">${METHODS.map((m) => `<span><i class="mk line" style="background:${C[m]}"></i>${LABELS[m]}</span>`).join("")}
            <span><i class="mk dash"></i>target 0.01</span></div>
          <div class="chart" id="ov-chart" style="height:420px"></div>
        </div>
        <figcaption class="caption"><b>Figure 2.</b> Median simple regret over 30 seeds; the shaded band is the 25th–75th percentile.
          BO's start points count toward its budget, so all methods use exactly the same number of evaluations.</figcaption>
      </figure>
    </section>

    <section class="section">
      <div class="section-head"><h2>How it works</h2></div>
      <div class="steps">
        <div><div class="step-n">1</div><h3>Model what we know</h3>
          <p>A Gaussian Process gives a prediction μ(x) and an uncertainty σ(x) everywhere, using only the points evaluated so far.</p>
          <div class="formula"><i>f</i>(<i>x</i>) ~ GP(0, <i>k</i>(<i>x</i>, <i>x′</i>))</div></div>
        <div><div class="step-n">2</div><h3>Score every candidate</h3>
          <p>An acquisition function turns μ and σ into one score. A low prediction (exploitation) or a large uncertainty (exploration) both make a point attractive.</p>
          <div class="formula">LCB(<i>x</i>) = μ(<i>x</i>) − κ σ(<i>x</i>)</div></div>
        <div><div class="step-n">3</div><h3>Evaluate the best one</h3>
          <p>Only the best-scored point is evaluated with the expensive function. The GP is fitted again with the new value, and the loop repeats.</p>
          <div class="formula"><i>x</i><sub><i>n</i>+1</sub> = argmax<sub><i>x</i></sub> α(<i>x</i>)</div></div>
      </div>
      <details class="more" style="margin-top:28px">
        <summary>Expected Improvement and the exact settings</summary>
        <div class="body">
          <div class="formula" style="margin:0 0 14px;max-width:560px">EI(<i>x</i>) = (<i>f</i>* − μ − ξ) Φ(<i>z</i>) + σ φ(<i>z</i>), &nbsp; <i>z</i> = (<i>f</i>* − μ − ξ) / σ</div>
          <p><i>f</i>* is the best value found so far. The code maximizes log EI, which stays accurate when EI becomes extremely small late in a run (Ament et al., 2023).
          BO-EI uses ξ = 0.01 and BO-LCB uses κ = 2. The GP uses a Matérn kernel (ν = 2.5, length scale 1.0) on inputs scaled to [0, 1]<sup>d</sup>.
          The next point is found with 10 000 random candidates and L-BFGS-B started from the best 5.
          Budgets are 50 evaluations on Branin (10 start points) and 100 on Hartmann-6 (12 start points).</p>
        </div>
      </details>
    </section>

    <section class="section">
      <div class="section-head"><h2>In this lab</h2></div>
      <nav class="page-list">
        ${row("#/live", "Live GP", "Step through a BO run and watch the GP and the acquisition function change after every evaluation.")}
        ${row("#/landscape", "3D Landscape", "Rotate the Branin surface and see where BO and Random Search spend their evaluations.")}
        ${row("#/battle", "Battle", "BO-EI, BO-LCB and Random Search with the same seed and budget, replayed side by side.")}
        ${row("#/play", "Human vs AI", "Search the hidden Branin minimum yourself, with as many evaluations as BO gets.")}
        ${row("#/research", "Research", "All 30 seeds, the statistical tests, a sensitivity analysis of ξ, κ and the start points, and the data.")}
      </nav>
    </section>
  </div>`);
  main.appendChild(page);

  api("/api/headline").then((d) => {
    const set = (k, v) => { page.querySelector(`[data-k=${k}]`).textContent = v; };
    set("h", d.h_lcb_wins); set("b", d.b_ei_wins);
    set("r", Math.round(d.ratio).toLocaleString("en-US") + "×");
    set("z", `${d.rs_hits} of ${d.total_runs}`);
    set("zt", `Random Search runs that reach a regret below 0.01. For BO-EI or BO-LCB it is ${d.bo_hits} of ${d.total_runs}.`);
  });

  const chartEl = page.querySelector("#ov-chart");
  loading(chartEl, "Loading the 30-seed results…");
  let results;
  const draw = (problem) => {
    const P = results.problems[problem], it = P.iterations, traces = [], ann = [];
    for (const m of METHODS) {
      const d = P.methods[m];
      traces.push({ x: it, y: d.q75, mode: "lines", line: { width: 0 }, hoverinfo: "skip" });
      traces.push({ x: it, y: d.q25, mode: "lines", line: { width: 0 }, fill: "tonexty", fillcolor: rgba(C[m], 0.1), hoverinfo: "skip" });
      traces.push({ x: it, y: d.q50, mode: "lines", line: { color: C[m], width: 2.2 }, hovertemplate: `${LABELS[m]}: %{y:.3g}<extra></extra>` });
      const yEnd = d.q50[d.q50.length - 1];
      ann.push({ x: it[it.length - 1], y: Math.log10(yEnd), xanchor: "left", xshift: 8, showarrow: false,
        text: `${LABELS[m]} <span style="color:${C.muted}">${yEnd.toPrecision(2)}</span>`, font: { color: C.text, size: 12.5 } });
    }
    plot(chartEl, traces, layout({
      margin: { l: 60, r: 140, t: 8, b: 46 }, hovermode: "x unified",
      xaxis: axis({ title: { text: "number of function evaluations" } }),
      yaxis: logAxis("simple regret (log scale)"),
      shapes: [{ type: "line", xref: "paper", x0: 0, x1: 1, y0: 0.01, y1: 0.01, line: { color: C.faint, width: 1, dash: "dot" } }],
      annotations: ann,
    }));
  };
  api("/api/results").then((r) => {
    results = r; loaded(chartEl);
    seg(page.querySelector("#ov-prob"), [["hartmann6", "Hartmann-6 (6D)"], ["branin", "Branin (2D)"]], "hartmann6", draw);
    draw("hartmann6");
  }).catch((e) => failed(chartEl, e));

  const stop = heroAnimation(page.querySelector("#hero"));
  return () => stop();
}

function row(href, name, what) {
  return `<a href="${href}"><span class="name">${name}</span><span class="what">${what}</span><span class="arr">→</span></a>`;
}

// ------------------------------------------------------------------ figure 1
// Replays a real BO-EI run on the Forrester function and morphs the GP between steps.
function heroAnimation(box) {
  const canvas = box.querySelector("canvas"), ctx = canvas.getContext("2d"), hud = box.querySelector("#hud");
  let run = null, raf = 0, alive = true, t0 = performance.now();
  const STEP_MS = 2400, MORPH = 900;
  api("/api/bo?problem=forrester&acq=ei&run=0").then((r) => { run = r; t0 = performance.now(); }).catch(() => { hud.textContent = "could not load the run"; });

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), r = box.getBoundingClientRect();
    canvas.width = r.width * dpr; canvas.height = r.height * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const ro = new ResizeObserver(resize); ro.observe(box); resize();
  const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const ease = (k) => 1 - Math.pow(1 - k, 3);
  const font = getComputedStyle(document.body).fontFamily;

  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (!run) return;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    ctx.clearRect(0, 0, W, H);
    const n = run.steps.length, total = n * STEP_MS + 2000;
    const t = (now - t0) % total, k = Math.min(n - 1, Math.floor(t / STEP_MS)), within = t - k * STEP_MS;
    const m = ease(Math.min(1, within / MORPH));
    const prev = run.steps[Math.max(0, k - 1)], cur = run.steps[k];
    const mean = k ? lerp(prev.mean, cur.mean, m) : cur.mean;
    const std = k ? lerp(prev.std, cur.std, m) : cur.std;
    const acq = k ? lerp(prev.acq, cur.acq, m) : cur.acq;
    const xs = run.axes[0];

    const padL = 48, padR = 24, top = 34, plotH = (H - 70) * 0.72, acqTop = top + plotH + 22, acqH = H - acqTop - 30;
    const yLo = -10, yHi = 18;
    const X = (x) => padL + x * (W - padL - padR);
    const Y = (y) => top + (1 - (Math.max(yLo, Math.min(yHi, y)) - yLo) / (yHi - yLo)) * plotH;
    const path = (ys, yf) => { ctx.beginPath(); xs.forEach((x, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, X(x), yf(ys[i]))); };

    // axes and grid
    ctx.font = "11px " + font; ctx.fillStyle = C.faint; ctx.strokeStyle = "#efeee9"; ctx.lineWidth = 1;
    for (const v of [-5, 0, 5, 10, 15]) {
      ctx.beginPath(); ctx.moveTo(padL, Y(v)); ctx.lineTo(W - padR, Y(v)); ctx.stroke();
      ctx.textAlign = "right"; ctx.fillText(String(v), padL - 8, Y(v) + 4);
    }
    ctx.textAlign = "left"; ctx.fillText("f(x)", padL - 30, top - 14);

    // band
    ctx.fillStyle = "rgba(42,114,212,0.13)"; ctx.beginPath();
    xs.forEach((x, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, X(x), Y(mean[i] + 2 * std[i])));
    for (let i = xs.length - 1; i >= 0; i--) ctx.lineTo(X(xs[i]), Y(mean[i] - 2 * std[i]));
    ctx.closePath(); ctx.fill();
    // true function
    ctx.setLineDash([5, 4]); ctx.strokeStyle = "#a4a7ad"; ctx.lineWidth = 1.3; path(run.true, Y); ctx.stroke(); ctx.setLineDash([]);
    // mean
    ctx.strokeStyle = C.ink; ctx.lineWidth = 2; path(mean, Y); ctx.stroke();

    // acquisition
    const amax = Math.max(...acq) || 1, AY = (v) => acqTop + acqH - (v / amax) * acqH;
    ctx.strokeStyle = "#dedcd5"; ctx.beginPath(); ctx.moveTo(padL, acqTop + acqH); ctx.lineTo(W - padR, acqTop + acqH); ctx.stroke();
    ctx.fillStyle = "rgba(232,169,58,0.22)"; ctx.beginPath(); ctx.moveTo(X(xs[0]), acqTop + acqH);
    xs.forEach((x, i) => ctx.lineTo(X(x), AY(acq[i]))); ctx.lineTo(X(xs[xs.length - 1]), acqTop + acqH); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#c98410"; ctx.lineWidth = 1.5; path(acq, AY); ctx.stroke();
    ctx.fillStyle = C.faint; ctx.fillText("EI(x)", padL - 30, acqTop + 12);

    // next point guide
    const xn = cur.x_next[0], show = within > MORPH * 0.6, a = Math.min(1, (within - MORPH * 0.6) / 350);
    if (show) {
      ctx.globalAlpha = a; ctx.setLineDash([2, 3]); ctx.strokeStyle = "#b9b7b0"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X(xn), top); ctx.lineTo(X(xn), acqTop + acqH); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    // points
    const nPts = run.n_init + k;
    for (let i = 0; i < nPts; i++) {
      const x = X(run.X[i][0]), y = Y(run.y[i]);
      if (i < run.n_init) {
        ctx.fillStyle = "#fff"; ctx.strokeStyle = C.ink; ctx.lineWidth = 1.5; ctx.fillRect(x - 4.5, y - 4.5, 9, 9); ctx.strokeRect(x - 4.5, y - 4.5, 9, 9);
      } else {
        ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fillStyle = C.ink; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = "#fff"; ctx.stroke();
      }
    }
    if (show) { ctx.globalAlpha = a; star(ctx, X(xn), Y(cur.y_next), 9); ctx.globalAlpha = 1; }
    hud.textContent = `BO-EI · step ${k + 1} of ${n} · best f = ${Math.min(...run.y.slice(0, nPts)).toFixed(3)}`;
  }
  raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); };
}

function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    (i ? ctx.lineTo : ctx.moveTo).call(ctx, x + rr * Math.cos(a), y + rr * Math.sin(a));
  }
  ctx.closePath(); ctx.fillStyle = C.star; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = C.ink; ctx.stroke();
}
