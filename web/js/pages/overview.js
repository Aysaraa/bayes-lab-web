import { C, LABELS, METHODS, api, h, icon, seg, countUp, reveal, plot, layout, axis, logAxis, rgba, loading, loaded, failed, chip, fmt } from "../core.js";

export async function render(main) {
  const page = h(`<div class="page">
    <section class="hero">
      <div>
        <span class="pill"><b>CENG327</b> Group 5A · Bayesian Optimization</span>
        <h1>Find the minimum.<br><span class="grad">Spend fewer evaluations.</span></h1>
        <p class="lead">BayesLab shows how Bayesian Optimization searches an expensive black-box function.
          A <b>Gaussian Process</b> learns from every evaluation, and an <b>acquisition function</b> decides where to look next.
          Every chart on this site is computed by our real Python code.</p>
        <div class="cta">
          <a class="btn primary lg" href="#/live">${icon("play")} Watch BO think</a>
          <a class="btn lg" href="#/battle">${icon("flag")} Start a battle</a>
        </div>
      </div>
      <div class="hero-visual" id="hero">
        <canvas></canvas>
        <div class="hero-hud">
          <span class="tag"><span class="dot-live"></span><span id="hud-l">BO-EI · Forrester 1D</span></span>
          <span class="tag num" id="hud-r">step –</span>
        </div>
        <div class="hero-foot">
          <span><i class="mk line" style="background:#8fb8ff"></i>GP mean μ(x)</span>
          <span><i class="mk" style="background:rgba(75,147,245,.35);border-radius:3px"></i>μ ± 2σ</span>
          <span><i class="mk dash"></i>true f (hidden)</span>
          <span><i class="mk line" style="background:#ffb020"></i>Expected Improvement</span>
          <span><i class="mk star"></i>next point</span>
        </div>
      </div>
    </section>

    <section class="section grid g4" id="stats">
      ${stat("h", "seeds where BO-LCB beats Random Search on Hartmann-6 (6D)", C.bo_lcb)}
      ${stat("b", "seeds where BO-EI beats Random Search on Branin (2D)", C.bo_ei)}
      ${stat("r", "lower median regret than Random Search on Hartmann-6 with BO-LCB", "#a99cff")}
      ${stat("z", "Random Search runs that reach regret below 0.01. Bayesian Optimization: 34 of 60", C.random_search)}
    </section>

    <section class="section">
      <div class="section-head reveal">
        <div>
          <span class="eyebrow">Main result · 30 seeds</span>
          <h2 style="margin-top:10px">Same budget. Very different results.</h2>
          <p class="sub">Median simple regret (the gap to the true minimum) over 30 seeds; the band is the 25th–75th percentile.
            Lower is better, and BO's Latin hypercube start points count toward its budget.</p>
        </div>
        <div id="ov-prob"></div>
      </div>
      <div class="card chart-card reveal">
        <div class="legend" style="padding:0 4px 6px">${METHODS.map((m) => `<span><i class="mk line" style="background:${C[m]}"></i>${LABELS[m]}</span>`).join("")}
          <span><i class="mk dash"></i>target 0.01</span></div>
        <div class="chart" id="ov-chart" style="height:440px"></div>
      </div>
    </section>

    <section class="section">
      <div class="section-head reveal"><div>
        <span class="eyebrow">How it works</span>
        <h2 style="margin-top:10px">Three ideas, repeated until the budget is used.</h2>
      </div></div>
      <div class="grid g3 steps">
        ${step("01", "Model what we know", "A Gaussian Process gives a prediction μ(x) and an uncertainty σ(x) for every point, using only the points evaluated so far.", "<i>f</i>(<i>x</i>) ~ GP( 0, <i>k</i>(<i>x</i>, <i>x′</i>) )", 1)}
        ${step("02", "Score every candidate", "An acquisition function turns μ and σ into one score: a low prediction (exploit) or a large uncertainty (explore) both make a point interesting.", "LCB(<i>x</i>) = μ(<i>x</i>) − κ σ(<i>x</i>)", 2)}
        ${step("03", "Evaluate the best one", "Only the best-scored point is evaluated with the expensive function. The GP is fitted again with the new point, and the loop repeats.", "<i>x</i><sub><i>n</i>+1</sub> = argmax<sub><i>x</i></sub> α(<i>x</i>)", 3)}
      </div>
      <details class="more reveal" style="margin-top:16px">
        <summary>Expected Improvement and the exact settings</summary>
        <div class="body">
          <div class="formula" style="margin:0 0 14px">EI(<i>x</i>) = ( <i>f</i>* − μ − ξ ) Φ(<i>z</i>) + σ φ(<i>z</i>), &nbsp; <i>z</i> = ( <i>f</i>* − μ − ξ ) / σ</div>
          <i>f</i>* is the best value found so far. The code maximizes <b>log EI</b>, which stays accurate when EI becomes extremely small late in a run (Ament et al., 2023).
          BO-EI uses ξ = 0.01 and BO-LCB uses κ = 2. The GP uses a Matérn kernel (ν = 2.5, length scale 1.0) on inputs scaled to [0, 1]<sup>d</sup>.
          The best acquisition point is found with 10 000 random candidates and L-BFGS-B started from the best 5.
          Budgets: 50 evaluations on Branin (10 start points) and 100 on Hartmann-6 (12 start points).
        </div>
      </details>
    </section>

    <section class="section">
      <div class="section-head reveal"><div>
        <span class="eyebrow">Explore the lab</span>
        <h2 style="margin-top:10px">See it, race it, play against it.</h2>
      </div></div>
      <div class="grid g5">
        ${card("#/live", "wave", "Live GP", "Step through a real BO run and see the GP, its uncertainty and the acquisition function change.", 0)}
        ${card("#/landscape", "cube", "3D Landscape", "Rotate the Branin surface and follow the path of BO or Random Search.", 1)}
        ${card("#/battle", "flag", "Algorithm Battle", "BO-EI, BO-LCB and Random Search with the same seed and budget.", 2)}
        ${card("#/play", "target", "Human vs AI", "Search a hidden function yourself, with the same number of evaluations as BO.", 3)}
        ${card("#/research", "flask", "Research", "30-seed results, statistical tests, sensitivity analysis and data downloads.", 4)}
      </div>
    </section>
  </div>`);
  main.appendChild(page);
  reveal(page);

  // ---- big numbers
  api("/api/headline").then((d) => {
    const items = { h: [d.h_lcb_wins, `/${d.n}`], b: [d.b_ei_wins, `/${d.n}`], r: [d.ratio, "×"], z: [d.rs_hits, ` of ${d.total_runs}`] };
    const bars = { h: d.h_lcb_wins / d.n, b: d.b_ei_wins / d.n, r: 1, z: d.bo_hits / d.total_runs };
    page.querySelector("#stats").querySelectorAll(".stat").forEach((el) => {
      el.addEventListener("reveal", () => {
        const [v, suf] = items[el.dataset.k];
        countUp(el.querySelector(".v"), v, { suffix: suf });
        el.querySelector(".bar i").style.width = bars[el.dataset.k] * 100 + "%";
      }, { once: true });
    });
    page.querySelector("#stats .stat[data-k=z] .t").textContent =
      `Random Search runs that reach regret below 0.01. Bayesian Optimization: ${d.bo_hits} of ${d.total_runs}.`;
  });

  // ---- main chart
  const chartEl = page.querySelector("#ov-chart");
  loading(chartEl, "Loading the 30-seed results…");
  let results;
  const draw = (problem) => {
    const P = results.problems[problem], it = P.iterations, traces = [], ann = [];
    for (const m of METHODS) {
      const d = P.methods[m];
      traces.push({ x: it, y: d.q75, mode: "lines", line: { width: 0 }, hoverinfo: "skip" });
      traces.push({ x: it, y: d.q25, mode: "lines", line: { width: 0 }, fill: "tonexty", fillcolor: rgba(C[m], 0.13), hoverinfo: "skip" });
      traces.push({ x: it, y: d.q50, mode: "lines", name: LABELS[m], line: { color: C[m], width: 2.6, shape: "spline", smoothing: 0.4 },
        hovertemplate: `${LABELS[m]}: %{y:.3g}<extra></extra>` });
      const yEnd = d.q50[d.q50.length - 1];
      ann.push({ x: it[it.length - 1], y: Math.log10(yEnd), xanchor: "left", xshift: 10, showarrow: false,
        text: `<b>${LABELS[m]}</b>  ${yEnd.toPrecision(2)}`, font: { color: C.text, size: 12.5 } });
    }
    plot(chartEl, traces, layout({
      margin: { l: 60, r: 150, t: 10, b: 48 }, hovermode: "x unified",
      xaxis: axis({ title: { text: "number of function evaluations" } }),
      yaxis: logAxis("simple regret (log scale)"),
      shapes: [{ type: "line", xref: "paper", x0: 0, x1: 1, y0: 0.01, y1: 0.01, line: { color: C.muted, width: 1, dash: "dot" } }],
      annotations: ann,
    }));
  };
  api("/api/results").then((r) => {
    results = r; loaded(chartEl);
    seg(page.querySelector("#ov-prob"), [["hartmann6", "Hartmann-6 · 6D"], ["branin", "Branin · 2D"]], "hartmann6", draw);
    draw("hartmann6");
  }).catch((e) => failed(chartEl, e));

  // ---- hero animation
  const stop = heroAnimation(page.querySelector("#hero"));
  return () => stop();
}

function stat(k, text, color) {
  return `<div class="card stat reveal" data-k="${k}"><div class="v num">–</div><div class="t">${text}</div>
    <div class="bar"><i style="background:${color}"></i></div></div>`;
}
function step(n, title, text, formula, d) {
  return `<div class="card reveal d${d}"><div class="step-n">STEP ${n}</div><h3 style="margin-top:10px">${title}</h3>
    <p class="muted" style="margin:10px 0 0;font-size:14.5px">${text}</p><div class="formula">${formula}</div></div>`;
}
function card(href, ic, title, text, d) {
  return `<a class="card link-card reveal d${d}" href="${href}"><span class="icon">${icon(ic)}</span><h3>${title}</h3><p>${text}</p>
    <span class="go">Open ${icon("arrow")}</span></a>`;
}

// ------------------------------------------------------------------ hero canvas
// Plays a real BO-EI run on the 1D Forrester function, smoothly morphing the GP between steps.
function heroAnimation(box) {
  const canvas = box.querySelector("canvas"), ctx = canvas.getContext("2d");
  let run = null, raf = 0, alive = true, t0 = performance.now();
  const STEP_MS = 2300, MORPH = 900;
  api("/api/bo?problem=forrester&acq=ei&run=0").then((r) => { run = r; t0 = performance.now(); }).catch(() => {});

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), r = box.getBoundingClientRect();
    canvas.width = r.width * dpr; canvas.height = r.height * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const ro = new ResizeObserver(resize); ro.observe(box); resize();

  const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const ease = (k) => 1 - Math.pow(1 - k, 3);

  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    const W = canvas.clientWidth, H = canvas.clientHeight;
    ctx.clearRect(0, 0, W, H);
    if (!run) return;
    const n = run.steps.length, total = n * STEP_MS + 2200;
    const t = (now - t0) % total, k = Math.min(n - 1, Math.floor(t / STEP_MS)), within = t - k * STEP_MS;
    const m = ease(Math.min(1, within / MORPH));
    const prev = run.steps[Math.max(0, k - 1)], cur = run.steps[k];
    const mean = k === 0 ? cur.mean : lerp(prev.mean, cur.mean, m);
    const std = k === 0 ? cur.std : lerp(prev.std, cur.std, m);
    const acq = k === 0 ? cur.acq : lerp(prev.acq, cur.acq, m);
    const xs = run.axes[0];

    const padL = 26, padR = 26, top = 70, plotH = H * 0.54, acqTop = top + plotH + 30, acqH = H - acqTop - 64;
    const yLo = -9, yHi = 17;
    const X = (x) => padL + x * (W - padL - padR);
    const Y = (y) => top + (1 - (Math.max(yLo, Math.min(yHi, y)) - yLo) / (yHi - yLo)) * plotH;

    // grid
    ctx.strokeStyle = "rgba(255,255,255,0.045)"; ctx.lineWidth = 1;
    for (let i = 0; i <= 5; i++) { const y = top + (i / 5) * plotH; ctx.beginPath(); ctx.moveTo(padL, y); ctx.lineTo(W - padR, y); ctx.stroke(); }

    // uncertainty band
    const g = ctx.createLinearGradient(0, top, 0, top + plotH);
    g.addColorStop(0, "rgba(139,123,255,0.30)"); g.addColorStop(1, "rgba(75,147,245,0.16)");
    ctx.fillStyle = g; ctx.beginPath();
    xs.forEach((x, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, X(x), Y(mean[i] + 2 * std[i])));
    for (let i = xs.length - 1; i >= 0; i--) ctx.lineTo(X(xs[i]), Y(mean[i] - 2 * std[i]));
    ctx.closePath(); ctx.fill();

    // true function (hidden from BO)
    ctx.setLineDash([4, 5]); ctx.strokeStyle = "rgba(255,255,255,0.28)"; ctx.lineWidth = 1.3; ctx.beginPath();
    xs.forEach((x, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, X(x), Y(run.true[i]))); ctx.stroke(); ctx.setLineDash([]);

    // mean
    const lg = ctx.createLinearGradient(padL, 0, W - padR, 0);
    lg.addColorStop(0, "#b4a9ff"); lg.addColorStop(0.5, "#8fb8ff"); lg.addColorStop(1, "#6fe0bd");
    ctx.save(); ctx.shadowColor = "rgba(143,184,255,0.7)"; ctx.shadowBlur = 14;
    ctx.strokeStyle = lg; ctx.lineWidth = 2.6; ctx.beginPath();
    xs.forEach((x, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, X(x), Y(mean[i]))); ctx.stroke(); ctx.restore();

    // acquisition strip
    const amax = Math.max(...acq) || 1;
    ctx.strokeStyle = "rgba(255,255,255,0.06)"; ctx.beginPath(); ctx.moveTo(padL, acqTop + acqH); ctx.lineTo(W - padR, acqTop + acqH); ctx.stroke();
    const ag = ctx.createLinearGradient(0, acqTop, 0, acqTop + acqH);
    ag.addColorStop(0, "rgba(255,176,32,0.55)"); ag.addColorStop(1, "rgba(255,176,32,0.02)");
    ctx.fillStyle = ag; ctx.beginPath(); ctx.moveTo(X(xs[0]), acqTop + acqH);
    xs.forEach((x, i) => ctx.lineTo(X(x), acqTop + acqH - (acq[i] / amax) * acqH));
    ctx.lineTo(X(xs[xs.length - 1]), acqTop + acqH); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#ffb020"; ctx.lineWidth = 1.6; ctx.beginPath();
    xs.forEach((x, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, X(x), acqTop + acqH - (acq[i] / amax) * acqH)); ctx.stroke();

    // evaluated points
    const nPts = run.n_init + k;
    for (let i = 0; i < nPts; i++) {
      const x = run.X[i][0], y = run.y[i];
      const fresh = i === nPts - 1 && k > 0 ? ease(Math.min(1, within / 500)) : 1;
      ctx.beginPath(); ctx.arc(X(x), Y(y), 4.6 * (0.4 + 0.6 * fresh), 0, Math.PI * 2);
      ctx.fillStyle = "#f4f6fa"; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#0b0e14"; ctx.stroke();
    }

    // next point: dotted guide + pulsing star
    if (within > MORPH * 0.6) {
      const xn = cur.x_next[0], a = Math.min(1, (within - MORPH * 0.6) / 400);
      ctx.globalAlpha = a;
      ctx.setLineDash([2, 4]); ctx.strokeStyle = "rgba(255,210,63,0.55)"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X(xn), top); ctx.lineTo(X(xn), acqTop + acqH); ctx.stroke(); ctx.setLineDash([]);
      const pulse = 1 + 0.12 * Math.sin(now / 180);
      drawStar(ctx, X(xn), Y(cur.y_next), 9 * pulse);
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = "rgba(255,255,255,0.35)"; ctx.font = "11px " + getComputedStyle(document.body).fontFamily;
    ctx.fillText("acquisition", padL, acqTop - 8);

    box.querySelector("#hud-r").textContent = `step ${k + 1} / ${n} · best f = ${Math.min(...run.y.slice(0, nPts)).toFixed(3)}`;
  }
  raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); };
}

function drawStar(ctx, x, y, r) {
  ctx.save(); ctx.shadowColor = "rgba(255,210,63,0.9)"; ctx.shadowBlur = 18; ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    (i ? ctx.lineTo : ctx.moveTo).call(ctx, x + rr * Math.cos(a), y + rr * Math.sin(a));
  }
  ctx.closePath(); ctx.fillStyle = "#ffd23f"; ctx.fill(); ctx.restore();
  ctx.lineWidth = 1.5; ctx.strokeStyle = "#0b0e14"; ctx.stroke();
}
