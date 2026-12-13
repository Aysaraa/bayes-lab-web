import { endLabels, C, LABELS, METHODS, api, h, seg, plot, layout, axis, logAxis, rgba, loading, loaded, failed, countUp, onScreen } from "../core.js";

const ARROW = `<svg class="arrow" viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10M9 4l4 4-4 4"/></svg>`;

export async function render(main) {
  const page = h(`<div class="page">
    <section class="hero">
      <div class="hero-top">
        <div>
          <div class="hero-kicker">CENG327 Scientific Computing · Group 5A</div>
          <h1>Every test flight, paint batch or training run costs something. Spend fewer of them.</h1>
        </div>
        <div class="hero-side">
          <p class="lead">Bayesian Optimization learns from each experiment and picks the next one on purpose.
            Here it tunes a drone, mixes a paint color and trains a model, against Random Search with the same budget.
            Every result comes from our own Python code.</p>
          <div class="actions">
            <a class="btn primary lg" href="#/flight?go">Open the flight simulator ${ARROW}</a>
            <a class="btn lg" href="#/paint?go">Paint lab</a>
          </div>
        </div>
      </div>

      <figure class="hero-flight" id="hf">
        ${["bo", "rs"].map((k) => `<div class="hf-row">
          <div class="hf-label"><span class="hf-name"><i style="background:${k === "bo" ? C.bo_ei : C.random_search}"></i>${k === "bo" ? "Bayesian Optimization" : "Random Search"}</span>
            <span class="hf-count" id="hf-${k}">0 test flights</span></div>
          <div class="hf-canvas"><canvas id="hf-c-${k}" role="img" aria-label="Side view of the 20 test flights of ${k === "bo" ? "Bayesian Optimization" : "Random Search"}"></canvas></div></div>`).join("")}
        <figcaption><span>Alps course · 70 m at 5 m/s · the same 20 test flights for each method. Thin lines are the tries, <b class="x">×</b> is a crash, the bold line is the best setting found.</span>
          <a class="text-link" href="#/flight?go">Run it yourself ${ARROW}</a></figcaption>
      </figure>

      <div class="proof">
        <a href="#/flight?go"><span class="p-k">Flight lab · 30 tunings</span><span class="p-v">5.3 <small>vs</small> 11.7</span><span class="p-t">drones crashed per tuning, BO vs Random Search</span></a>
        <a href="#/paint?go"><span class="p-k">Paint lab · 30 runs</span><span class="p-v">93% <small>vs</small> 30%</span><span class="p-t">of runs end with a color close to the target</span></a>
        <a href="#/research"><span class="p-k">Branin · 30 seeds</span><span class="p-v">28<small>/30</small></span><span class="p-t">seeds where BO-EI ends below Random Search</span></a>
      </div>

    </section>

    <section class="section">
      <div class="sec-head"><span class="sec-n">01 · Use cases</span>
        <h2>Three problems where a test is expensive.</h2>
        <p class="sub">Each lab is a small simulator of a real job. BO and Random Search get the same number of tries, and the lab counts what that saves.</p>
      </div>
      <div class="explore uc">
        ${card("#/flight?go", "Flight lab", "A drone follows the ground over Alps, hills and a canyon. BO tunes its controller in test flights and crashes about half as often.", ART.flight)}
        ${card("#/paint?go", "Paint lab", "A self-driving lab mixes cyan, magenta and yellow. BO reaches the target color in a few batches of paint.", ART.paint)}
        ${card("#/tune", "Tune a real model", "BO picks the hyperparameters of a classifier: 20 trainings instead of a 2304-point grid search.", ART.tune)}
      </div>
    </section>

    <section class="section">
      <div class="sec-head"><span class="sec-n">02 · Results</span>
        <h2>Same budget, very different results.</h2>
        <p class="sub">Every method gets exactly the same number of function evaluations. BO's start points count toward its budget.</p>
      </div>
      <div class="bento">
        <div class="card b-chart">
          <div class="row" style="align-items:flex-start">
            <div><h3>Simple regret over time</h3><div class="small muted">Median of 30 seeds, band = 25th–75th percentile. Lower is better.</div></div>
            <div class="spacer"></div><div id="ov-prob"></div>
          </div>
          <div class="legend" style="margin-top:16px">${METHODS.map((m) => `<span><i class="mk line" style="background:${C[m]}"></i>${LABELS[m]}</span>`).join("")}
            <span><i class="mk dash"></i>target 0.01</span></div>
          <div class="chart" id="ov-chart" style="min-height:400px"></div>
        </div>

        <div class="card b-stat">
          <span class="eyebrow">Hartmann-6 · 6D</span>
          <div class="stat-v num" id="s-h">–<small>/30</small></div>
          <div class="stat-t">seeds where BO-LCB ends below Random Search.</div>
          <div class="stat-viz"><div class="dots" id="d-h"></div></div>
        </div>

        <div class="card b-stat">
          <span class="eyebrow">Median final regret · 6D</span>
          <div class="stat-v num" id="s-r">–</div>
          <div class="stat-t">lower for BO-LCB than for Random Search.</div>
          <div class="stat-viz" id="v-r"></div>
        </div>

        <div class="card b-half">
          <span class="eyebrow">Branin · 2D</span>
          <div class="stat-v num" id="s-b">–<small>/30</small></div>
          <div class="stat-t">seeds where BO-EI ends below Random Search.</div>
          <div class="stat-viz"><div class="dots" id="d-b"></div></div>
        </div>

        <div class="card b-half">
          <span class="eyebrow">Both problems · 60 runs each</span>
          <div class="stat-v num" id="s-z">–<small>/60</small></div>
          <div class="stat-t">Random Search runs that reach a regret below 0.01. Each square is one run.</div>
          <div class="stat-viz" id="v-z"></div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="sec-head"><span class="sec-n">03 · Research questions</span>
        <h2>Three questions, three answers.</h2>
        <p class="sub">The project was built to answer these three questions. Each answer comes from 30 seeds per method and a paired Wilcoxon test.</p>
      </div>
      <div class="rq">
        ${rqCard("RQ1", "With the same budget, does BO find a better value than Random Search, and with fewer evaluations?",
          "Yes.", "BO-EI ends lower than Random Search in 28 of 30 Branin seeds (p = 2.6×10⁻⁷). Random Search never reaches the target 0.01 in any of its 60 runs.",
          "#/battle", "Watch a battle", "yes")}
        ${rqCard("RQ2", "Does the advantage of BO remain when the dimension grows from 2 (Branin) to 6 (Hartmann-6)?",
          "Yes, it grows.", "Median regret of Random Search vs BO: 35× and 19× higher on Branin, but 27× and more than 1000× higher on Hartmann-6.",
          "#/research", "See all 30 seeds", "yes")}
        ${rqCard("RQ3", "How do EI and LCB compare in final quality, speed and stability?",
          "No single winner.", "EI is better on Branin (22/30 seeds, p = 0.02). LCB is better on Hartmann-6 (28/30, p = 4.7×10⁻⁷) but less stable: 7 of 30 LCB runs on Branin end above 0.5.",
          "#/research", "Compare EI and LCB", "mixed")}
      </div>
    </section>

    <section class="section">
      <div class="sec-head"><span class="sec-n">04 · How it works</span>
        <h2>Three steps, repeated until the budget runs out.</h2>
        <p class="sub">A Gaussian Process models what is known, an acquisition function scores every candidate, and only the best one is evaluated. Below is one real run, step by step.</p>
      </div>
      <div class="frame how-frame">
        <div class="frame-inner">
          <div class="frame-bar">
            <span class="frame-title">Inside one run</span><span class="tag">Forrester 1D</span><span class="tag">Expected Improvement</span>
            <span class="live" id="hud">loading run…</span>
          </div>
          <div class="frame-body">
            <div class="hero-canvas" id="hero"><canvas role="img" aria-label="A real BO run: Gaussian Process, uncertainty and Expected Improvement"></canvas></div>
            <div class="readout">
              <div><div class="r-k">Evaluations</div><div class="r-v" id="r-n">–</div>
                <div class="r-bar"><i id="r-bar" style="width:0"></i></div></div>
              <div><div class="r-k">Best value so far</div><div class="r-v" id="r-best">–</div><div class="spark" id="r-spark"></div></div>
              <div><div class="r-k">Uncertainty at next point</div><div class="r-v" id="r-sd">–</div></div>
              <div class="r-legend">
                <span><i class="mk line" style="background:${C.ink}"></i>GP mean μ(x)</span>
                <span><i class="mk" style="background:${rgba(C.bo_ei, 0.2)};border-radius:2px"></i>μ ± 2σ</span>
                <span><i class="mk dash"></i>true f(x), hidden from BO</span>
                <span><i class="mk" style="background:${rgba("#e8a93a", 0.45)};border-radius:2px"></i>Expected Improvement</span>
                <span><i class="mk star"></i>next point</span>
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="how">
        <div class="card"><div class="art">${ART.model}</div><div class="txt">
          <div class="step-n">01</div><h3>Model what we know</h3>
          <p>A Gaussian Process predicts μ(x) and its uncertainty σ(x) everywhere, using only the points seen so far.</p>
          <div class="formula"><i>f</i>(<i>x</i>) ~ GP(0, k(<i>x</i>, <i>x′</i>)), Matérn ν = 2.5</div></div></div>
        <div class="card"><div class="art">${ART.score}</div><div class="txt">
          <div class="step-n">02</div><h3>Score every candidate</h3>
          <p>The acquisition function rewards a low prediction (exploit) and a large uncertainty (explore) in one number.</p>
          <div class="formula">LCB(<i>x</i>) = μ(<i>x</i>) − κ·σ(<i>x</i>)</div></div></div>
        <div class="card"><div class="art">${ART.evaluate}</div><div class="txt">
          <div class="step-n">03</div><h3>Evaluate the best one</h3>
          <p>Only the best scored point is sent to the expensive function. The GP is refitted and the loop starts again.</p>
          <div class="formula"><i>x</i>ₙ₊₁ = argmax α(<i>x</i>)</div></div></div>
      </div>
      <details class="more">
        <summary>Expected Improvement and the exact settings</summary>
        <div class="body">
          <div class="formula" style="margin:0 0 14px;max-width:560px">EI(<i>x</i>) = (<i>f</i>* − μ − ξ)·Φ(<i>z</i>) + σ·φ(<i>z</i>), z = (<i>f</i>* − μ − ξ)/σ</div>
          <p><i>f</i>* is the best value found so far. The code maximizes log EI, which stays accurate when EI becomes extremely small late in a run (Ament et al., 2023).
          BO-EI uses ξ = 0.01 and BO-LCB uses κ = 2. The GP uses a Matérn kernel (ν = 2.5, length scale 1.0) on inputs scaled to [0, 1]<sup>d</sup>.
          The next point is found with 10 000 random candidates and L-BFGS-B started from the best 5.
          Budgets are 50 evaluations on Branin (10 start points) and 100 on Hartmann-6 (12 start points).</p>
        </div>
      </details>
    </section>

    <section class="section">
      <div class="sec-head"><span class="sec-n">05 · Under the hood</span>
        <h2>Five modules, one pipeline.</h2>
        <p class="sub">Each module was written against a shared interface. Every chart on this site calls these exact functions.</p>
      </div>
      <div class="arch" id="arch">
        <div class="arch-flow" role="tablist">${MODULES.map((m, i) => `
          <button class="arch-node" role="tab" data-i="${i}"><span class="arch-k">module ${i + 1}</span><b>${m.title}</b><span class="arch-who">${m.files.join(", ")}</span></button>`).join('<span class="arch-link" aria-hidden="true"><i></i></span>')}
        </div>
        <div class="arch-loop" aria-hidden="true"><span>BO loop · evaluate f → fit GP → pick next x → repeat</span></div>
        <div class="card arch-detail" id="arch-detail"></div>
      </div>
    </section>

    <section class="section">
      <div class="sec-head"><span class="sec-n">06 · Inside the algorithm</span>
        <h2>See why it works.</h2>
        <p class="sub">The same code, slowed down: one run step by step, the two acquisition functions, a 3D surface, and a few ways to race it.</p>
      </div>
      <div class="explore">
        ${card("#/live", "Live GP", "Step through a run and watch the GP and the acquisition function change after every evaluation.", ART.live)}
        ${card("#/acquisition", "EI vs LCB", "Turn ξ and κ and see where each acquisition function would sample next.", ART.acq)}
        ${card("#/landscape", "3D Landscape", "Rotate Branin, see where each method looks, and watch the GP learn the surface in 3D.", ART.landscape)}
        ${card("#/draw", "Draw a function", "Draw any curve with the mouse. Our BO code and Random Search race to find its minimum.", ART.draw)}
        ${card("#/battle", "Battle", "BO-EI, BO-LCB and Random Search with the same seed and budget, replayed side by side.", ART.battle)}
        ${card("#/play", "Human vs AI", "Hunt the hidden minimum yourself, with as many evaluations as BO gets.", ART.play)}
        ${card("#/research", "Research", "All 30 seeds, significance tests, a sensitivity study and the raw data.", ART.research, true)}
      </div>
    </section>

    <section class="section">
      <div class="cta">
        <span class="eyebrow">Human vs AI</span>
        <h2>Think you can find the minimum faster than BO?</h2>
        <p>Pick points on the hidden Branin function yourself. You get exactly as many evaluations as the optimizer.</p>
        <div class="actions"><a class="btn light lg" href="#/play">Start a game ${ARROW}</a><a class="btn lg" href="#/battle">Watch a battle</a></div>
      </div>
    </section>
  </div>`);
  main.appendChild(page);
  const $ = (s) => page.querySelector(s);

  api("/api/headline").then((d) => {
    const nums = [[$("#s-h").firstChild, d.h_lcb_wins, ""], [$("#s-b").firstChild, d.b_ei_wins, ""], [$("#s-r"), Math.round(d.ratio), "×"], [$("#s-z").firstChild, d.rs_hits, ""]];
    const fake = (node) => ({ set textContent(v) { node.textContent = v; } });
    const io = new IntersectionObserver((en) => {
      if (!en.some((e) => e.isIntersecting)) return;
      io.disconnect();
      nums.forEach(([node, v, suf]) => countUp(fake(node), v, { suffix: suf, dur: 1200 }));
    }, { threshold: 0.3 });
    io.observe($(".bento"));
    $("#d-h").innerHTML = Array.from({ length: d.n }, (_, i) => `<i style="${i < d.h_lcb_wins ? `background:${C.bo_lcb}` : ""}"></i>`).join("");
    $("#d-b").innerHTML = Array.from({ length: d.n }, (_, i) => `<i style="${i < d.b_ei_wins ? `background:${C.bo_ei}` : ""}"></i>`).join("");
  });

  const chartEl = $("#ov-chart");
  loading(chartEl, "Loading the 30-seed results…");
  let results;
  const draw = (problem) => {
    const P = results.problems[problem], it = P.iterations, traces = [], last = it[it.length - 1];
    for (const m of METHODS) {
      const d = P.methods[m];
      traces.push({ x: it, y: d.q75, mode: "lines", line: { width: 0, shape: "hv" }, hoverinfo: "skip" });
      traces.push({ x: it, y: d.q25, mode: "lines", line: { width: 0, shape: "hv" }, fill: "tonexty", fillcolor: rgba(C[m], 0.08), hoverinfo: "skip" });
      traces.push({ x: it, y: d.q50, mode: "lines", name: LABELS[m], line: { color: C[m], width: 2, shape: "hv" }, hovertemplate: "%{y:.3g}" });
    }
    const all = METHODS.flatMap((m) => [...P.methods[m].q25, ...P.methods[m].q75]).filter((v) => v > 0);
    const yr = [Math.log10(Math.min(...all, 0.01)) - 0.25, Math.log10(Math.max(...all)) + 0.15];
    const ann = endLabels(chartEl, METHODS.map((m) => ({ x: last, y: P.methods[m].q50.at(-1), color: C[m], text: P.methods[m].q50.at(-1).toPrecision(2) })), yr, { log: true, top: 12, bottom: 42 });
    ann.push({ xref: "paper", x: 1, yref: "y", y: -2, xanchor: "right", yanchor: "bottom", showarrow: false, text: "target 0.01", font: { family: "Geist Mono", size: 10, color: C.muted } });
    plot(chartEl, traces, layout({
      margin: { l: 54, r: 72, t: 12, b: 42 }, hovermode: "x unified",
      xaxis: axis({ title: { text: "function evaluations" }, range: [it[0], last] }),
      yaxis: logAxis("simple regret", { range: yr }),
      shapes: [{ type: "line", xref: "paper", x0: 0, x1: 1, y0: 0.01, y1: 0.01, line: { color: C.faint, width: 1, dash: "dot" } }],
      annotations: ann,
    }));
  };
  api("/api/results").then((r) => {
    results = r; loaded(chartEl);
    seg($("#ov-prob"), [["hartmann6", "Hartmann-6"], ["branin", "Branin"]], "hartmann6", draw);
    draw("hartmann6");
    // final regret bars on a log scale (6D)
    const H = r.problems.hartmann6.methods, lo = -4, hi = 1;
    const pos = (v) => Math.max(4, ((Math.log10(v) - lo) / (hi - lo)) * 100);
    $("#v-r").innerHTML = METHODS.map((m) => `<div class="dots-row"><span>${LABELS[m]}</span>
      <span style="height:6px;border-radius:6px;background:var(--muted-bg);overflow:hidden"><i style="display:block;height:100%;border-radius:6px;width:${pos(H[m].median)}%;background:${C[m]}"></i></span>
      <span class="n">${H[m].median.toPrecision(2)}</span></div>`).join("");
    // runs that reach the target, one square per run
    $("#v-z").innerHTML = METHODS.map((m) => {
      const hits = ["branin", "hartmann6"].flatMap((p) => r.problems[p].methods[m].evals_to_target.map((e) => e != null));
      const n = hits.filter(Boolean).length;
      return `<div class="dots-row"><span>${LABELS[m]}</span><div class="dots" style="gap:2px">${hits.map((x) => `<i style="${x ? `background:${C[m]}` : ""}"></i>`).join("")}</div><span class="n">${n}/60</span></div>`;
    }).join("");
  }).catch((e) => failed(chartEl, e));

  const stop = heroAnimation(page);
  const stopFlight = heroFlight(page);
  const stopArch = architecture(page);
  return () => { stop(); stopArch(); stopFlight(); };
}

// ------------------------------------------------------------------ architecture
const MODULES = [
  { title: "Benchmarks & LHS",
    what: "Defines the test problems with their known minimum, and the Latin hypercube design that gives BO its start points.",
    files: ["benchmark.py", "sampling.py"],
    fns: ["get_benchmark(name) → Benchmark", "Benchmark(x) → f(x), .bounds, .f_min", "latin_hypercube(n, bounds, rng)"],
    pages: [["#/landscape", "3D Landscape"], ["#/play", "Human vs AI"]] },
  { title: "Gaussian Process",
    what: "The surrogate model: a zero-mean GP with a Matérn 5/2 kernel, Cholesky solves, scaled inputs and standardized outputs.",
    files: ["gaussian_model.py"],
    fns: ["matern_kernel(A, B, length_scale, nu)", "GaussianProcess(...).fit(X, y)", ".predict(X) → (μ, σ)"],
    pages: [["#/live", "Live GP"], ["#/landscape", "GP learns in 3D"]] },
  { title: "Acquisition & BO loop",
    what: "Scores every candidate from μ and σ (EI, LCB) and runs the loop: fit the GP, maximize the acquisition, evaluate, repeat.",
    files: ["acquisition.py", "bayesian.py", "plots.py"],
    fns: ["expected_improvement(μ, σ, y_best, ξ)", "lower_confidence_bound(μ, σ, κ)", "run_bayesian_optimization(f, bounds, budget, n_init, rng, acq)"],
    pages: [["#/acquisition", "EI vs LCB"], ["#/live", "Live GP"], ["#/draw", "Draw"]] },
  { title: "Random Search & metrics",
    what: "The baseline every result is compared with, plus best-so-far, simple regret and the paired statistical tests.",
    files: ["random_search.py", "metrics.py", "analysis.py"],
    fns: ["random_search(f, bounds, budget, rng)", "simple_regret(y, f_min)", "paired_test(df, problem, a, b, f_min)"],
    pages: [["#/battle", "Battle"], ["#/research", "Research"]] },
  { title: "Experiments & results",
    what: "One place for every setting (budgets, seeds 327 + r, ξ, κ) and the runner that produced the 180 runs behind every result.",
    files: ["config.py", "experiments.py", "main.py"],
    fns: ["make_rng(run_id) → seed 327 + run_id", "run_experiment(problem, method, run_id)", "main --problems --methods --runs"],
    pages: [["#/research", "Research"], ["#/tune", "Tune a model"]] },
];

function architecture(page) {
  const root = page.querySelector("#arch"), detail = page.querySelector("#arch-detail");
  const nodes = [...root.querySelectorAll(".arch-node")];
  let cur = 2, timer = null;
  const show = (i) => {
    cur = i;
    nodes.forEach((n, j) => { n.classList.toggle("on", j === i); n.setAttribute("aria-selected", j === i); });
    const m = MODULES[i];
    detail.innerHTML = `<div class="arch-d-main"><div class="arch-k">module ${i + 1} of ${MODULES.length}</div><h3>${m.title}</h3><p>${m.what}</p>
        <div class="arch-pages">${m.pages.map(([h, t]) => `<a class="chip" href="${h}">${t} →</a>`).join("")}</div></div>
      <div class="arch-code"><div class="arch-files">${m.files.map((f) => `<span>${f}</span>`).join("")}</div>
        <pre>${m.fns.map((f) => `<code>${f.replace(/^([a-zA-Z_.]+)/, "<b>$1</b>")}</code>`).join("\n")}</pre></div>`;
  };
  // cycles through the modules until someone clicks one
  const auto = () => { timer = setInterval(() => show((cur + 1) % MODULES.length), 4500); };
  nodes.forEach((n) => n.addEventListener("click", () => { clearInterval(timer); show(Number(n.dataset.i)); }));
  show(cur);
  const io = new IntersectionObserver((en) => { if (en.some((e) => e.isIntersecting)) { io.disconnect(); auto(); } }, { threshold: 0.4 });
  io.observe(root);
  return () => { clearInterval(timer); io.disconnect(); };
}

function rqCard(n, q, a, proof, href, link, kind) {
  return `<div class="card rq-card"><div class="rq-n">${n}</div><p class="rq-q">${q}</p>
    <div class="rq-a"><span class="rq-dot ${kind}"></span>${a}</div><p class="rq-p">${proof}</p>
    <a class="rq-link" href="${href}">${link} <span>→</span></a></div>`;
}

function card(href, name, what, art, wide = false) {
  return `<a href="${href}" class="${wide ? "wide" : ""}"><div class="art">${art}</div>
    <div class="txt"><div class="name">${name}<span class="arr">→</span></div><div class="what">${what}</div></div></a>`;
}

// ------------------------------------------------------------------ hero flight
// The real Alps run (seed 0, 20 test flights each): every try appears as a thin line, then the best one is flown.
function heroFlight(page) {
  const ZMAX = 6.4, PER = 300, DRAW = 700, BEST = 3600, HOLD = 2600;
  const rows = ["bo", "rs"].map((k) => ({ k, cv: page.querySelector(`#hf-c-${k}`), out: page.querySelector(`#hf-${k}`), col: k === "bo" ? C.bo_ei : C.random_search }));
  const still = matchMedia("(prefers-reduced-motion: reduce)").matches, vis = onScreen(page.querySelector("#hf"));
  let d = null, raf = 0, alive = true, t0 = 0, bg = new Map();
  api("/api/flight?course=alps&budget=20&run=0").then((r) => {
    d = r;
    for (const row of rows) {
      row.f = r[row.k];
      row.best = row.f.reduce((b, f, i) => (f.cost < row.f[b].cost ? i : b), 0);
    }
    t0 = performance.now();
  }).catch(() => rows.forEach((r) => (r.out.textContent = "could not load the flights")));

  const size = (cv) => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), W = cv.clientWidth, H = cv.clientHeight;
    if (cv.width !== Math.round(W * dpr) || cv.height !== Math.round(H * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); bg.clear(); }
    const ctx = cv.getContext("2d"); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx, W, H, dpr };
  };
  const scales = (W, H) => ({ X: (x) => (x / d.course.length) * (W - 14), Y: (z) => H - 4 - (z / ZMAX) * (H - 8) });
  const ground = (x) => {
    const c = d.course, i = Math.min(c.x.length - 1, Math.max(0, Math.round(x / (c.x[1] - c.x[0]))));
    return c.h[i];
  };
  function background(W, H, dpr) {
    const key = W + "x" + H;
    if (bg.has(key)) return bg.get(key);
    const off = document.createElement("canvas"); off.width = W * dpr; off.height = H * dpr;
    const g = off.getContext("2d"); g.scale(dpr, dpr);
    const { X, Y } = scales(W, H), c = d.course;
    const fill = g.createLinearGradient(0, Y(3.2), 0, H);
    fill.addColorStop(0, "#dfe4d8"); fill.addColorStop(1, "#f1f3ed");
    g.beginPath(); g.moveTo(0, H);
    c.x.forEach((x, i) => g.lineTo(X(x), Y(c.h[i])));
    g.lineTo(W, H); g.closePath(); g.fillStyle = fill; g.fill();
    g.beginPath(); c.x.forEach((x, i) => (i ? g.lineTo : g.moveTo).call(g, X(x), Y(c.h[i])));
    g.strokeStyle = "#a3ad99"; g.lineWidth = 1; g.stroke();
    g.beginPath(); c.x.forEach((x, i) => (i ? g.lineTo : g.moveTo).call(g, X(x), Y(c.h[i] + c.clearance)));
    g.setLineDash([2, 4]); g.strokeStyle = "rgba(10,10,12,.22)"; g.stroke(); g.setLineDash([]);
    bg.set(key, off);
    return off;
  }
  const line = (ctx, z, X, Y, upto) => {
    const n = Math.max(1, Math.min(z.length, Math.floor(upto)));
    ctx.beginPath();
    for (let i = 0; i < n; i++) (i ? ctx.lineTo : ctx.moveTo).call(ctx, X(i * 0.2), Y(z[i]));
    return n;
  };
  const cross = (ctx, x, y) => {
    ctx.strokeStyle = C.min; ctx.lineWidth = 1.6; ctx.beginPath();
    ctx.moveTo(x - 3.5, y - 3.5); ctx.lineTo(x + 3.5, y + 3.5); ctx.moveTo(x + 3.5, y - 3.5); ctx.lineTo(x - 3.5, y + 3.5); ctx.stroke();
  };
  const drone = (ctx, x, y, ang, now) => {
    ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
    const spin = 0.55 + 0.45 * Math.abs(Math.sin(now / 40));
    ctx.fillStyle = C.ink; ctx.strokeStyle = C.ink; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(-9, 0); ctx.lineTo(9, 0); ctx.stroke();
    ctx.beginPath(); ctx.roundRect(-3.5, -2.5, 7, 5, 1.5); ctx.fill();
    ctx.globalAlpha = 0.85;
    for (const s of [-9, 9]) { ctx.beginPath(); ctx.ellipse(s, -2.6, 5.5 * spin, 1.3, 0, 0, Math.PI * 2); ctx.fill(); }
    ctx.restore();
  };

  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (!d || !vis.on) return;
    const n = rows[0].f.length, ghostEnd = n * PER + DRAW, total = ghostEnd + BEST + HOLD;
    const t = still ? total - 1 : (now - t0) % total;
    for (const row of rows) {
      const { ctx, W, H, dpr } = size(row.cv);
      if (!W) continue;
      const { X, Y } = scales(W, H);
      ctx.clearRect(0, 0, W, H);
      ctx.drawImage(background(W, H, dpr), 0, 0, W, H);
      let started = 0, crashed = 0;
      row.f.forEach((f, i) => {
        const local = t - i * PER;
        if (local < 0) return;
        started++;
        const k = Math.min(1, local / DRAW), upto = k * f.z.length;
        const fade = t > ghostEnd ? 0.16 : (k < 1 ? 0.55 : 0.2);
        ctx.globalAlpha = fade; ctx.strokeStyle = row.col; ctx.lineWidth = 1;
        line(ctx, f.z, X, Y, upto); ctx.stroke(); ctx.globalAlpha = 1;
        if (f.crashed && k >= 1) { crashed++; cross(ctx, X(f.x_crash), Y(ground(f.x_crash))); }
      });
      // the best setting flies the course
      if (t > ghostEnd) {
        const b = row.f[row.best], k = Math.min(1, (t - ghostEnd) / BEST), e = k;
        ctx.strokeStyle = row.col; ctx.lineWidth = 2.2; ctx.lineJoin = "round";
        const m = line(ctx, b.z, X, Y, e * b.z.length); ctx.stroke();
        const i = m - 1, j = Math.max(0, i - 3);
        drone(ctx, X(i * 0.2), Y(b.z[i]) - 6, Math.atan2(Y(b.z[i]) - Y(b.z[j]), X(i * 0.2) - X(j * 0.2)) * 0.35, now);
      }
      row.out.innerHTML = `<b>${started}</b> test flights · <b class="${crashed ? "bad" : ""}">${crashed}</b> crashed`;
    }
  }
  raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); vis.stop(); };
}

// ------------------------------------------------------------------ hero
// Replays a real BO-EI run on the Forrester function and morphs the GP between steps.
function heroAnimation(page) {
  const box = page.querySelector("#hero"), canvas = box.querySelector("canvas"), ctx = canvas.getContext("2d");
  const hud = page.querySelector("#hud"), rN = page.querySelector("#r-n"), rBar = page.querySelector("#r-bar");
  const rBest = page.querySelector("#r-best"), rSd = page.querySelector("#r-sd");
  let run = null, raf = 0, alive = true, t0 = performance.now(), lastK = -1;
  const vis = onScreen(box);
  const STEP_MS = 2400, MORPH = 900;
  api("/api/bo?problem=forrester&acq=ei&run=0").then((r) => { run = r; t0 = performance.now(); }).catch(() => { hud.textContent = "could not load the run"; });

  const resize = () => {
    const dpr = Math.min(window.devicePixelRatio || 1, 2), r = box.getBoundingClientRect();
    canvas.width = r.width * dpr; canvas.height = r.height * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  const ro = new ResizeObserver(resize); ro.observe(box); resize();
  const lerp = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const ease = (k) => 1 - Math.pow(1 - k, 3);
  const mono = '11px "Geist Mono", ui-monospace, Menlo, monospace';

  function frame(now) {
    if (!alive) return;
    raf = requestAnimationFrame(frame);
    if (!run || !vis.on) return;
    const W = canvas.clientWidth, H = canvas.clientHeight;
    ctx.clearRect(0, 0, W, H);
    const n = run.steps.length, total = n * STEP_MS + 2000;
    const t = Math.max(0, now - t0) % total, k = Math.min(n - 1, Math.floor(t / STEP_MS)), within = t - k * STEP_MS;
    const m = ease(Math.min(1, within / MORPH));
    const prev = run.steps[Math.max(0, k - 1)], cur = run.steps[k];
    const mean = k ? lerp(prev.mean, cur.mean, m) : cur.mean;
    const std = k ? lerp(prev.std, cur.std, m) : cur.std;
    const acq = k ? lerp(prev.acq, cur.acq, m) : cur.acq;
    const xs = run.axes[0];

    const padL = 46, padR = 22, top = 26, plotH = (H - 64) * 0.72, acqTop = top + plotH + 22, acqH = H - acqTop - 22;
    const yLo = -10, yHi = 18;
    const X = (x) => padL + x * (W - padL - padR);
    const Y = (y) => top + (1 - (Math.max(yLo, Math.min(yHi, y)) - yLo) / (yHi - yLo)) * plotH;
    const path = (ys, yf) => { ctx.beginPath(); xs.forEach((x, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, X(x), yf(ys[i]))); };

    ctx.font = mono; ctx.fillStyle = C.faint; ctx.strokeStyle = "#f0f0f1"; ctx.lineWidth = 1;
    for (const v of [-5, 0, 5, 10, 15]) {
      ctx.beginPath(); ctx.moveTo(padL, Y(v)); ctx.lineTo(W - padR, Y(v)); ctx.stroke();
      ctx.textAlign = "right"; ctx.fillText(String(v), padL - 10, Y(v) + 4);
    }
    ctx.fillStyle = "rgba(42,114,212,0.11)"; ctx.beginPath();
    xs.forEach((x, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, X(x), Y(mean[i] + 2 * std[i])));
    for (let i = xs.length - 1; i >= 0; i--) ctx.lineTo(X(xs[i]), Y(mean[i] - 2 * std[i]));
    ctx.closePath(); ctx.fill();
    ctx.setLineDash([4, 4]); ctx.strokeStyle = "#b4b4bb"; ctx.lineWidth = 1.3; path(run.true, Y); ctx.stroke(); ctx.setLineDash([]);
    ctx.strokeStyle = C.ink; ctx.lineWidth = 2; ctx.lineJoin = "round"; path(mean, Y); ctx.stroke();

    const amax = Math.max(...acq) || 1, AY = (v) => acqTop + acqH - (v / amax) * acqH;
    ctx.strokeStyle = "#e4e4e7"; ctx.beginPath(); ctx.moveTo(padL, acqTop + acqH + 0.5); ctx.lineTo(W - padR, acqTop + acqH + 0.5); ctx.stroke();
    const g = ctx.createLinearGradient(0, acqTop, 0, acqTop + acqH);
    g.addColorStop(0, "rgba(232,169,58,0.35)"); g.addColorStop(1, "rgba(232,169,58,0.04)");
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(X(xs[0]), acqTop + acqH);
    xs.forEach((x, i) => ctx.lineTo(X(x), AY(acq[i]))); ctx.lineTo(X(xs[xs.length - 1]), acqTop + acqH); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#c98410"; ctx.lineWidth = 1.5; path(acq, AY); ctx.stroke();
    ctx.fillStyle = C.faint; ctx.textAlign = "right"; ctx.fillText("EI", padL - 10, acqTop + 10);

    const xn = cur.x_next[0], show = within > MORPH * 0.6, a = Math.min(1, (within - MORPH * 0.6) / 350);
    if (show) {
      ctx.globalAlpha = a; ctx.setLineDash([2, 3]); ctx.strokeStyle = "#c4c4cc"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(X(xn), top); ctx.lineTo(X(xn), acqTop + acqH); ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 1;
    }
    const nPts = run.n_init + k;
    for (let i = 0; i < nPts; i++) {
      const x = X(run.X[i][0]), y = Y(run.y[i]);
      if (i < run.n_init) {
        ctx.fillStyle = "#fff"; ctx.strokeStyle = C.ink; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.roundRect(x - 4.5, y - 4.5, 9, 9, 2); ctx.fill(); ctx.stroke();
      } else {
        ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fillStyle = C.ink; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = "#fff"; ctx.stroke();
      }
    }
    if (show) { ctx.globalAlpha = a; star(ctx, X(xn), Y(cur.y_next), 9); ctx.globalAlpha = 1; }

    if (k !== lastK) {
      lastK = k;
      const best = Math.min(...run.y.slice(0, nPts));
      hud.textContent = `step ${k + 1} / ${n}`;
      rN.innerHTML = `${nPts}<small> / ${run.n_init + n}</small>`;
      rBar.style.width = (nPts / (run.n_init + n)) * 100 + "%";
      rBest.textContent = best.toFixed(3);
      rSd.textContent = cur.sd_next != null ? cur.sd_next.toFixed(3) : "–";
      spark(page.querySelector("#r-spark"), run, nPts);
    }
  }
  raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); vis.stop(); };
}

function star(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5, rr = i % 2 ? r * 0.45 : r;
    (i ? ctx.lineTo : ctx.moveTo).call(ctx, x + rr * Math.cos(a), y + rr * Math.sin(a));
  }
  ctx.closePath(); ctx.fillStyle = C.star; ctx.fill(); ctx.lineWidth = 1.2; ctx.strokeStyle = C.ink; ctx.lineJoin = "round"; ctx.stroke();
}

// ------------------------------------------------------------------ small line drawings for the cards
const INK = "#0a0a0b", GRAY = "#d4d4d8";
const S = (body, vb = "0 0 320 150") => `<svg viewBox="${vb}" preserveAspectRatio="xMidYMid meet" fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
const STAR = (x, y, s = 1) => `<path transform="translate(${x} ${y}) scale(${s})" d="M0 -9 l2.6 5.6 6 .6 -4.5 4 1.4 6 -5.5-3.2 -5.5 3.2 1.4-6 -4.5-4 6-.6z" fill="#f5b800" stroke="${INK}" stroke-width="1.1"/>`;
const ART = {
  model: S(`
    <path d="M30 92 C70 40 110 42 150 76 S230 110 290 50 L290 84 C230 140 190 124 150 104 S70 80 30 124 Z" fill="rgba(42,114,212,.12)"/>
    <path d="M30 108 C70 60 110 60 150 90 S230 126 290 67" stroke="${INK}" stroke-width="2"/>
    ${[[70, 77], [150, 90], [230, 111]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="${INK}" stroke="#fff" stroke-width="2"/>`).join("")}`),
  score: S(`
    <line x1="30" y1="120" x2="290" y2="120" stroke="${GRAY}"/>
    <path d="M30 120 C60 118 80 100 100 104 S140 118 160 112 S200 36 215 36 S240 112 260 116 L290 119 L290 120 L30 120 Z" fill="rgba(232,169,58,.22)"/>
    <path d="M30 120 C60 118 80 100 100 104 S140 118 160 112 S200 36 215 36 S240 112 260 116 L290 119" stroke="#c98410" stroke-width="1.8"/>
    <line x1="215" y1="30" x2="215" y2="120" stroke="${INK}" stroke-opacity=".4" stroke-dasharray="2 4"/>
    ${STAR(215, 22)}`),
  evaluate: S(`
    <path d="M30 60 C80 60 100 115 160 115 S250 50 290 70" stroke="#b4b4bb" stroke-width="1.4" stroke-dasharray="4 4"/>
    ${[[60, 63], [110, 101], [205, 100], [262, 64]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="5" fill="${INK}" stroke="#fff" stroke-width="2"/>`).join("")}
    <circle cx="160" cy="115" r="15" fill="rgba(245,184,0,.16)"/>
    ${STAR(160, 116)}`),
  draw: S(`
    <path d="M24 70 C50 40 70 46 92 84 S130 150 160 128 S196 40 226 56 S262 150 290 140 S322 70 340 82" stroke="${INK}" stroke-width="2.2" stroke-linecap="round"/>
    ${[[60, 50], [130, 140], [214, 50], [300, 128]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.5" fill="${C.random_search}" stroke="#fff" stroke-width="2"/>`).join("")}
    ${[[100, 98], [150, 133], [166, 122]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.5" fill="${C.bo_ei}" stroke="#fff" stroke-width="2"/>`).join("")}
    <path d="M318 30 l14 -14 l8 8 l-14 14 z" fill="#fff" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/><path d="M318 30 l-4 12 l12 -4" stroke="${INK}" stroke-width="1.6" stroke-linejoin="round"/>
    ${STAR(150, 152)}`, "0 0 360 180"),
  live: S(`
    <path d="M24 100 C70 40 120 40 170 82 S260 128 340 50 L340 88 C260 150 210 128 170 104 S70 80 24 130 Z" fill="rgba(42,114,212,.10)"/>
    <path d="M24 115 C70 60 120 60 170 93 S260 138 340 68" stroke="${INK}" stroke-width="2"/>
    <line x1="24" y1="168" x2="340" y2="168" stroke="${GRAY}"/>
    <path d="M24 167 L150 165 C180 160 190 132 205 132 S230 160 250 165 L340 167" stroke="#c98410" stroke-width="1.6"/>
    ${[[60, 87], [120, 70], [280, 112]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4.5" fill="${INK}" stroke="#fff" stroke-width="2"/>`).join("")}
    ${STAR(205, 116)}`, "0 0 360 180"),
  battle: S(`
    <rect x="24" y="24" width="64" height="136" fill="rgba(0,0,0,.035)" rx="3"/>
    <line x1="24" y1="160" x2="340" y2="160" stroke="${GRAY}"/>
    <path d="M24 34 H70 V62 H340" stroke="${C.random_search}" stroke-width="2"/>
    <path d="M24 34 H130 V70 H190 V100 H260 V124 H340" stroke="${C.bo_lcb}" stroke-width="2"/>
    <path d="M24 34 H110 V82 H160 V118 H210 V146 H340" stroke="${C.bo_ei}" stroke-width="2"/>`, "0 0 360 180"),
  landscape: S(`
    ${[0, 1, 2, 3, 4].map((i) => `<ellipse cx="100" cy="82" rx="${16 + i * 18}" ry="${8 + i * 10}" transform="rotate(-20 100 82)" stroke="${GRAY}"/>`).join("")}
    ${[0, 1, 2, 3].map((i) => `<ellipse cx="235" cy="78" rx="${12 + i * 16}" ry="${7 + i * 9}" transform="rotate(25 235 78)" stroke="${GRAY}"/>`).join("")}
    ${[[96, 84], [108, 78], [92, 90], [232, 80], [240, 74], [104, 86]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="${C.bo_ei}" stroke="#fff" stroke-width="1.5"/>`).join("")}
    ${[[40, 36], [160, 28], [290, 124], [180, 128], [60, 128], [282, 28]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="${C.random_search}" stroke="#fff" stroke-width="1.5"/>`).join("")}`),
  play: S(`
    ${[60, 100, 140, 180, 220, 260].map((x) => `<line x1="${x}" y1="18" x2="${x}" y2="132" stroke="#ededf0"/>`).join("")}
    ${[40, 75, 110].map((y) => `<line x1="40" y1="${y}" x2="280" y2="${y}" stroke="#ededf0"/>`).join("")}
    <circle cx="190" cy="74" r="16" stroke="${INK}" stroke-width="1.5"/>
    <path d="M190 50 V64 M190 84 V98 M166 74 H180 M200 74 H214" stroke="${INK}" stroke-width="1.5"/>
    ${[[80, 50], [120, 108], [244, 42]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="5" fill="${INK}" stroke="#fff" stroke-width="2"/><text x="${x + 9}" y="${y - 7}" font-size="10" font-family="Geist Mono, monospace" fill="#71717a" stroke="none">${i + 1}</text>`).join("")}`),
  acq: S(`
    <path d="M30 70 C80 30 120 40 160 74 S240 100 290 46" stroke="${INK}" stroke-width="2"/>
    <path d="M30 96 C80 62 120 60 160 92 S240 128 290 82" stroke="${C.bo_lcb}" stroke-width="2"/>
    <path d="M30 140 L120 139 C140 136 150 112 162 112 S184 136 200 139 L290 140 Z" fill="rgba(42,114,212,.14)" stroke="${C.bo_ei}" stroke-width="1.6"/>
    <path d="M226 117 l6 -6 l6 6 l-6 6 z" fill="${C.bo_lcb}" stroke="#fff" stroke-width="1.5"/>
    <path d="M156 106 l6 -6 l6 6 l-6 6 z" fill="${C.bo_ei}" stroke="#fff" stroke-width="1.5"/>`),
  paint: S(`
    ${["#6e5876", "#7c8a63", "#b3884e", "#58628f", "#6a9a8a", "#5d8f5f", "#5b915c", "#59905b"].map((c, i) => `<path transform="translate(${44 + i * 34} ${118 - i * 9})" d="M0 -14 C6 -6 10 -1 10 4 A10 10 0 0 1 -10 4 C-10 -1 -6 -6 0 -14Z" fill="${c}" stroke="#fff" stroke-width="1.5"/>`).join("")}
    ${["#8d5b86", "#5f6b62", "#c46a4f", "#6175a8", "#7b7350", "#a8a455", "#5c5a7a", "#6f8f70"].map((c, i) => `<circle cx="${44 + i * 34}" cy="${158 - (i % 3) * 5}" r="7" fill="${c}" stroke="#fff" stroke-width="1.5"/>`).join("")}
    <circle cx="318" cy="38" r="20" fill="#59905b"/><path d="M318 18 A20 20 0 0 1 318 58" fill="#5b915c"/>
    <text x="318" y="72" text-anchor="middle" font-size="9.5" font-family="Geist Mono, monospace" fill="#71717a" stroke="none">target</text>`, "0 0 360 180"),
  flight: S(`
    <path d="M20 160 L20 150 C60 150 70 112 92 112 S118 150 140 150 C160 150 168 70 186 70 S212 150 232 150 L262 150 C268 150 270 104 276 104 L340 104 L340 160 Z" fill="#c4cfbb" stroke="#7f8b76" stroke-width="1.5"/>
    <path d="M20 128 C60 128 70 90 92 90 S118 128 140 128 C160 128 168 48 186 48 S212 128 232 128 L262 128 C268 128 270 82 276 82 L340 82" stroke="#94a3b8" stroke-width="1.2" stroke-dasharray="3 4"/>
    <path d="M20 128 C55 128 62 104 92 100 S140 118 160 112 C170 104 174 96 180 84" stroke="${C.random_search}" stroke-width="2"/>
    <path d="M176 80 l8 8 m0 -8 l-8 8" stroke="${C.min}" stroke-width="2.2"/>
    <path d="M20 128 C60 126 70 92 92 90 S120 124 140 124 C158 120 166 52 186 50 S214 124 234 126 L258 124 C266 110 270 84 280 82 L322 82" stroke="${C.bo_ei}" stroke-width="2.4"/>
    <g transform="translate(330 76)" fill="${INK}" stroke="${INK}"><path d="M-13 0 H13" stroke-width="2"/><rect x="-5" y="-3" width="10" height="7" stroke="none"/><ellipse cx="-13" cy="-4" rx="7" ry="2" stroke="none"/><ellipse cx="13" cy="-4" rx="7" ry="2" stroke="none"/></g>`, "0 0 360 180"),
  tune: S(`
    <rect x="24" y="22" width="150" height="136" rx="6" fill="#2a2e35"/>
    <ellipse cx="80" cy="74" rx="48" ry="26" fill="#4d535d" transform="rotate(-25 80 74)"/>
    <ellipse cx="80" cy="74" rx="22" ry="11" fill="#9aa0a9" fill-opacity=".25" transform="rotate(-25 80 74)"/>
    ${[[70, 80], [86, 70], [78, 76], [96, 64]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="${C.bo_ei}" stroke="#fff" stroke-width="1.4"/>`).join("")}
    ${[[44, 140], [150, 40], [130, 130], [60, 40]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="${C.random_search}" stroke="#fff" stroke-width="1.4"/>`).join("")}
    ${[[210, 60], [228, 48], [248, 44], [268, 52], [222, 72], [244, 62]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.2" fill="${INK}"/>`).join("")}
    ${[[256, 112], [276, 124], [296, 126], [316, 116], [266, 100], [292, 108]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.2" fill="#fff" stroke="${INK}" stroke-width="1.2"/>`).join("")}
    <path d="M196 120 C230 120 236 82 262 84 S300 80 336 60" stroke="${C.bo_ei}" stroke-width="2.2"/>`, "0 0 360 180"),
  research: S(`
    <line x1="40" y1="132" x2="280" y2="132" stroke="${GRAY}"/>
    ${[[90, C.random_search, 30, 60], [160, C.bo_ei, 70, 104], [230, C.bo_lcb, 92, 118]].map(([x, c, a, b]) => `
      <line x1="${x}" y1="${a - 14}" x2="${x}" y2="${b + 8}" stroke="${c}" stroke-width="1.4"/>
      <rect x="${x - 20}" y="${a}" width="40" height="${b - a}" rx="4" fill="${c}" fill-opacity=".14" stroke="${c}" stroke-width="1.4"/>
      <line x1="${x - 20}" y1="${(a + b) / 2}" x2="${x + 20}" y2="${(a + b) / 2}" stroke="${INK}" stroke-width="2"/>`).join("")}`),
};

// best value so far after every evaluation, the part not reached yet is gray
function spark(el, run, nPts) {
  const total = run.y.length, best = [];
  run.y.forEach((v, i) => best.push(Math.min(v, i ? best[i - 1] : v)));
  const lo = Math.min(...best), hi = Math.max(...best), W = 200, H = 30;
  const P = (i) => `${(i / (total - 1)) * W},${2 + (1 - (best[i] - lo) / (hi - lo || 1)) * (H - 4)}`;
  const line = (a, b) => Array.from({ length: b - a }, (_, j) => (j ? "L" : "M") + P(a + j)).join(" ");
  const last = Math.max(1, nPts - 1);
  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
    <path d="${line(0, total)}" stroke="#e4e4e7" stroke-width="1.5" fill="none" vector-effect="non-scaling-stroke"/>
    <path d="${line(0, nPts)}" stroke="${C.ink}" stroke-width="1.5" fill="none" vector-effect="non-scaling-stroke"/>
    <circle cx="${P(last).split(",")[0]}" cy="${P(last).split(",")[1]}" r="2.5" fill="${C.star}" stroke="${C.ink}" stroke-width="1"/></svg>`;
}
