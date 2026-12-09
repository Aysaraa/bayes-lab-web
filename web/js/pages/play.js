import { C, api, h, icon, seg, range, plot, layout, axis, loading, loaded, failed, fmt, toast, SURFACE_SCALE } from "../core.js";

const LO = [-5, 0], HI = [10, 15], F_MIN = 0.397887;
// the game survives a page change, like a real app
const game = { id: 0, tries: 8, points: [], hint: false, x: [2.5, 7.5] };

export async function render(main) {
  const page = h(`<div class="page">
    <div class="page-head">
      <span class="eyebrow">Compare · Human vs AI</span>
      <h1 class="page-title" style="margin-top:12px">Can you beat <span class="grad">Bayesian Optimization?</span></h1>
      <p class="lead" style="font-size:16.5px">The Branin function is <b>hidden</b>. Click the map (or use the sliders) to choose a point, evaluate it and look at the value.
        You and BO-EI get the <b>same number of evaluations</b>; the lower best value wins.</p>
    </div>
    <div class="card tight" style="margin-bottom:16px">
      <div class="controls">
        <div class="field"><label>Evaluations for each player</label><div id="g-tries"></div></div>
        <label class="toggle" style="margin-bottom:9px" title="Fits the same Gaussian Process that BO uses to your own points. This is exactly the information the AI has.">
          <input type="checkbox" id="g-hint"><span class="track"></span>Hint: show what a GP learns from my points</label>
        <div class="spacer"></div>
        <button class="btn" id="g-new">${icon("restart")} New game</button>
      </div>
    </div>
    <div id="g-body"></div>
  </div>`);
  main.appendChild(page);
  const body = page.querySelector("#g-body");
  let token = 0;

  seg(page.querySelector("#g-tries"), [5, 8, 10, 15].map((v) => [String(v), String(v)]), String(game.tries), (v) => { game.tries = Number(v); newGame(); });
  const hintBox = page.querySelector("#g-hint");
  hintBox.checked = game.hint;
  hintBox.onchange = () => { game.hint = hintBox.checked; if (game.points.length < game.tries) drawPlay(); };
  page.querySelector("#g-new").onclick = newGame;

  function newGame() { game.id += 1; game.points = []; game.x = [2.5, 7.5]; show(); }
  function show() { game.points.length >= game.tries ? showResult() : showPlay(); }

  // ---------------------------------------------------------------- playing
  let x1Ctl, x2Ctl, chartEl;
  function showPlay() {
    token++;
    body.innerHTML = `<div class="split">
      <div class="card chart-card">
        <div class="legend" style="padding:0 4px 8px"><span><i class="mk dot" style="background:#f4f6fa"></i>your points (value next to it)</span>
          <span><i class="mk star"></i>your best</span><span><i class="mk" style="border:1.5px solid #fff;border-radius:50%;background:transparent"></i>next point</span>
          <span class="muted" id="g-hint-l"></span></div>
        <div class="chart" id="g-chart" style="height:560px;cursor:crosshair"></div>
      </div>
      <div class="stack">
        <div class="card">
          <div class="card-title">${icon("target")} Your move</div>
          <div class="pips" id="g-pips"></div>
          <p class="note" id="g-used" style="margin:8px 0 18px"></p>
          <div id="g-x1"></div><div id="g-x2" style="margin-top:14px"></div>
          <button class="btn primary block lg" id="g-eval" style="margin-top:20px">${icon("target")} Evaluate f(x₁, x₂)</button>
          <p class="note" style="margin:10px 0 0;text-align:center">or press <span class="mono">Enter</span></p>
          <hr class="divider">
          <div class="facts" id="g-facts"></div>
        </div>
        <p class="note">Lower is better. Branin has three minima with f = 0.398; a value below 1 is already very close. The AI is a real BO-EI run that starts with 3 Latin hypercube points.</p>
      </div></div>`;
    chartEl = body.querySelector("#g-chart");
    x1Ctl = range(body.querySelector("#g-x1"), { label: "x₁", min: LO[0], max: HI[0], step: 0.05, value: game.x[0], format: (v) => v.toFixed(2), onInput: (v) => { game.x[0] = v; drawPlay(); } });
    x2Ctl = range(body.querySelector("#g-x2"), { label: "x₂", min: LO[1], max: HI[1], step: 0.05, value: game.x[1], format: (v) => v.toFixed(2), onInput: (v) => { game.x[1] = v; drawPlay(); } });
    body.querySelector("#g-eval").onclick = evaluate;
    drawPlay(true).then(() => chartEl.on && chartEl.on("plotly_click", (e) => {
      const p = e.points && e.points[0];
      if (!p) return;
      game.x = [Math.round(p.x * 20) / 20, Math.round(p.y * 20) / 20];
      x1Ctl.set(game.x[0]); x2Ctl.set(game.x[1]); drawPlay();
    }));
  }

  async function evaluate() {
    const btn = body.querySelector("#g-eval");
    if (!btn || btn.disabled) return;
    btn.disabled = true;
    try {
      const r = await fetch(`/api/eval?x1=${game.x[0]}&x2=${game.x[1]}`).then((x) => x.json());
      const best = game.points.length ? Math.min(...game.points.map((p) => p[2])) : Infinity;
      game.points.push([r.x[0], r.x[1], r.f]);
      toast(`${r.f < best ? `<span style="color:${C.star}">★</span> New best · ` : ""}f(${r.x[0].toFixed(2)}, ${r.x[1].toFixed(2)}) = <b>${r.f.toFixed(3)}</b>`);
      show();
    } catch (e) { toast("Could not evaluate: is the server running?"); btn.disabled = false; }
  }
  const onKey = (e) => { if (e.key === "Enter" && game.points.length < game.tries && !e.target.closest("button")) evaluate(); };
  document.addEventListener("keydown", onKey);

  async function drawPlay(first = false) {
    if (!chartEl || !chartEl.isConnected) return;
    const pts = game.points, n = pts.length;
    body.querySelector("#g-pips").innerHTML = Array.from({ length: game.tries }, (_, i) => `<i class="${i < n ? "on" : ""}"></i>`).join("");
    body.querySelector("#g-used").textContent = `${n} of ${game.tries} evaluations used`;
    const best = n ? Math.min(...pts.map((p) => p[2])) : null;
    body.querySelector("#g-facts").innerHTML = `<span class="k">last value</span><span class="v">${n ? pts[n - 1][2].toFixed(3) : "—"}</span>
      <span class="k">your best</span><span class="v" style="color:${n ? C.star : "inherit"}">${n ? best.toFixed(3) : "—"}</span>
      <span class="k">AI best</span><span class="v muted">hidden</span>`;

    // a fine invisible grid catches the clicks anywhere on the map
    const N = 121, gx = Array.from({ length: N }, (_, i) => LO[0] + (i * (HI[0] - LO[0])) / (N - 1)), gy = Array.from({ length: N }, (_, i) => LO[1] + (i * (HI[1] - LO[1])) / (N - 1));
    const data = [{ type: "heatmap", x: gx, y: gy, z: gy.map(() => gx.map(() => 0)), colorscale: [[0, "rgba(0,0,0,0)"], [1, "rgba(0,0,0,0)"]], showscale: false,
      hovertemplate: "click to choose (%{x:.2f}, %{y:.2f})<extra></extra>" }];
    const hl = body.querySelector("#g-hint-l");
    if (game.hint && n >= 2) {
      hl.textContent = "shading: GP prediction from your points (brighter = lower)";
      const my = token;
      try {
        const hint = await api("/api/hint?pts=" + pts.map((p) => p.map((v) => v.toFixed(4)).join(",")).join(";"));
        if (my !== token || !chartEl.isConnected) return;
        const [a1, a2] = hint.axes, m = a1.length;
        data.unshift({ type: "heatmap", x: a1, y: a2, z: Array.from({ length: m }, (_, i) => hint.mean.slice(i * m, (i + 1) * m)), colorscale: SURFACE_SCALE,
          showscale: false, zsmooth: "best", opacity: 0.9, hoverinfo: "skip" });
      } catch (e) { /* the map still works without the hint */ }
    } else hl.textContent = game.hint ? "the hint needs at least 2 points" : "";
    if (n) {
      const bi = pts.findIndex((p) => p[2] === best);
      data.push({ x: pts.map((p) => p[0]), y: pts.map((p) => p[1]), mode: "markers+text", text: pts.map((p) => p[2].toFixed(2)), textposition: "top center",
        textfont: { color: C.text, size: 12 }, hovertemplate: "f = %{text}<extra></extra>",
        marker: { size: pts.map((_, i) => (i === bi ? 0 : 11)), color: "#f4f6fa", line: { color: "#0b0e14", width: 2 } } });
      data.push({ x: [pts[bi][0]], y: [pts[bi][1]], mode: "markers", hoverinfo: "skip", marker: { symbol: "star", size: 20, color: C.star, line: { color: "#0b0e14", width: 1.5 } } });
    }
    data.push({ x: [game.x[0]], y: [game.x[1]], mode: "markers", hoverinfo: "skip", marker: { symbol: "circle-open", size: 26, color: "#fff", line: { width: 2 } } });
    data.push({ x: [game.x[0]], y: [game.x[1]], mode: "markers", hoverinfo: "skip", marker: { symbol: "cross-thin", size: 14, line: { color: "#fff", width: 1.6 } } });
    plot(chartEl, data, layout({
      margin: { l: 50, r: 14, t: 8, b: 46 }, hovermode: "closest",
      xaxis: axis({ range: [LO[0] - 0.2, HI[0] + 0.2], title: { text: "x₁" } }), yaxis: axis({ range: [LO[1] - 0.2, HI[1] + 0.2], title: { text: "x₂" } }),
      shapes: [
        { type: "line", x0: game.x[0], x1: game.x[0], yref: "paper", y0: 0, y1: 1, line: { color: "rgba(255,255,255,0.25)", width: 1, dash: "dot" } },
        { type: "line", y0: game.x[1], y1: game.x[1], xref: "paper", x0: 0, x1: 1, line: { color: "rgba(255,255,255,0.25)", width: 1, dash: "dot" } },
        { type: "rect", x0: LO[0], x1: HI[0], y0: LO[1], y1: HI[1], line: { color: "rgba(255,255,255,0.12)", width: 1 }, layer: "below" },
      ],
    }));
  }

  // ---------------------------------------------------------------- result
  async function showResult() {
    const my = ++token;
    body.innerHTML = `<div class="chart" id="g-wait" style="height:300px"></div>`;
    const wait = body.querySelector("#g-wait");
    loading(wait, "The AI is playing its turn with the real BO code…");
    let ai, surf;
    try { [ai, surf] = await Promise.all([api(`/api/ai?game=${game.id}&tries=${game.tries}`), api("/api/surface")]); }
    catch (e) { return failed(wait, e); }
    if (my !== token) return;
    const you = Math.min(...game.points.map((p) => p[2])), aiBest = Math.min(...ai.y);
    const draw = Math.abs(you - aiBest) < 1e-3, win = you < aiBest && !draw;
    const title = draw ? "It's a draw." : win ? `You win. <span class="grad">Impressive.</span>` : `The AI wins <span class="grad">this round.</span>`;
    const text = draw ? `Both of you found about ${you.toFixed(3)}.`
      : win ? `You found ${you.toFixed(3)} against ${aiBest.toFixed(3)}. With few evaluations a good human guess can beat BO; with a larger budget BO usually catches up. Try 15 evaluations.`
      : `It found ${aiBest.toFixed(3)} against your ${you.toFixed(3)}. The AI never saw the map: it only used a Gaussian Process and Expected Improvement on its own points.`;
    body.innerHTML = `
      <div class="result-banner">
        <span class="eyebrow">${icon("trophy")} Game ${game.id + 1} · ${game.tries} evaluations each</span>
        <h2 style="margin-top:12px">${title}</h2>
        <p class="sub" style="font-size:15.5px;max-width:760px">${text}</p>
        <div class="row" style="margin-top:20px"><button class="btn primary" id="g-again">${icon("restart")} Play again</button></div>
      </div>
      <div class="grid g3" style="margin-top:16px">
        ${kpi("You", "#f4f6fa", you, `best of ${game.tries} evaluations`, win || draw)}
        ${kpi("AI (BO-EI)", C.bo_ei, aiBest, `${ai.n_init} start points + ${game.tries - ai.n_init} BO steps`, !win)}
        ${kpi("True minimum", C.min, F_MIN, "three points have this value", false)}
      </div>
      <div class="section" style="margin-top:56px">
        <div class="section-head"><div><span class="eyebrow">The reveal</span><h2 style="margin-top:10px">Where did you both look?</h2>
          <p class="sub">Now the real function is shown (brighter = lower). Numbers give the order of the evaluations.</p></div>
          <div class="legend"><span><i class="mk dot" style="background:#f4f6fa"></i>you</span><span><i class="mk sq"></i>AI start points</span>
          <span><i class="mk dot" style="background:${C.bo_ei}"></i>AI BO steps</span><span><i class="mk x"></i>global minima</span></div></div>
        <div class="card chart-card"><div class="chart" id="g-reveal" style="height:520px"></div></div>
      </div>
      <details class="more" style="margin-top:16px"><summary>All evaluations</summary><div class="body"><table class="table" id="g-table"></table></div></details>`;
    body.querySelector("#g-again").onclick = newGame;
    if (win) confetti(body.querySelector(".result-banner"));

    const [g1, g2] = surf.axes, n = g1.length, z = Array.from({ length: n }, (_, i) => surf.log.slice(i * n, (i + 1) * n));
    const P = game.points, k = ai.n_init;
    const data = [];
    for (const xa of ["x", "x2"]) {
      data.push({ type: "heatmap", x: g1, y: g2, z, colorscale: SURFACE_SCALE, showscale: false, zsmooth: "best", xaxis: xa, hoverinfo: "skip" });
      data.push({ x: surf.x_min.map((p) => p[0]), y: surf.x_min.map((p) => p[1]), xaxis: xa, mode: "markers", hoverinfo: "skip", marker: { symbol: "x-thin", size: 13, line: { color: C.min, width: 2.6 } } });
    }
    const lbl = (arr, off = 0) => arr.map((_, i) => String(i + 1 + off));
    data.push({ x: P.map((p) => p[0]), y: P.map((p) => p[1]), mode: "markers+text", text: lbl(P), textposition: "top center", textfont: { color: C.text, size: 11 },
      customdata: P.map((p) => p[2]), hovertemplate: "you #%{text}: f = %{customdata:.3f}<extra></extra>", marker: { size: 10, color: "#f4f6fa", line: { color: "#0b0e14", width: 2 } } });
    data.push({ x: ai.X.slice(0, k).map((p) => p[0]), y: ai.X.slice(0, k).map((p) => p[1]), xaxis: "x2", mode: "markers+text", text: lbl(ai.X.slice(0, k)), textposition: "top center",
      textfont: { color: C.text, size: 11 }, customdata: ai.y.slice(0, k), hovertemplate: "AI #%{text}: f = %{customdata:.3f}<extra></extra>",
      marker: { symbol: "square", size: 9, color: "#0b0e14", line: { color: "#fff", width: 1.5 } } });
    data.push({ x: ai.X.slice(k).map((p) => p[0]), y: ai.X.slice(k).map((p) => p[1]), xaxis: "x2", mode: "markers+text", text: lbl(ai.X.slice(k), k), textposition: "top center",
      textfont: { color: C.text, size: 11 }, customdata: ai.y.slice(k), hovertemplate: "AI #%{text}: f = %{customdata:.3f}<extra></extra>",
      marker: { size: 10, color: C.bo_ei, line: { color: "#0b0e14", width: 2 } } });
    data.forEach((t) => { if (t.mode) t.cliponaxis = false; });
    const ax = (d) => axis({ domain: d, range: [LO[0], HI[0]], showgrid: false, title: { text: "x₁" } });
    const t = (x, s, col) => ({ x, y: 1, xref: "paper", yref: "paper", yanchor: "bottom", showarrow: false, text: `<b>${s}</b>`, font: { color: col, size: 14 } });
    plot(body.querySelector("#g-reveal"), data, layout({
      margin: { l: 46, r: 10, t: 30, b: 44 }, hovermode: "closest",
      xaxis: ax([0, 0.48]), xaxis2: ax([0.52, 1]), yaxis: axis({ range: [LO[1], HI[1]], showgrid: false, title: { text: "x₂" } }),
      annotations: [t(0.24, "You", "#f4f6fa"), t(0.76, "AI (BO-EI)", C.bo_ei)],
    }));
    const rows = Math.max(P.length, ai.y.length);
    body.querySelector("#g-table").innerHTML = `<tr><th>#</th><th class="r">you: f</th><th class="r">AI: f</th><th>AI: how it chose</th></tr>` +
      Array.from({ length: rows }, (_, i) => `<tr><td>${i + 1}</td><td class="r">${P[i] ? P[i][2].toFixed(3) : "—"}</td><td class="r">${ai.y[i] !== undefined ? ai.y[i].toFixed(3) : "—"}</td>
        <td>${i < k ? "Latin hypercube" : "Expected Improvement"}</td></tr>`).join("");
  }

  show();
  return () => { token++; document.removeEventListener("keydown", onKey); };
}

function kpi(label, color, v, sub, win) {
  return `<div class="card kpi${win ? " win" : ""}"><div class="k"><span class="swatch" style="background:${color}"></span>${label}${win ? '<span class="badge">WINNER</span>' : ""}</div>
    <div class="v">${fmt(v, 4)}</div><div class="s">${sub}</div></div>`;
}

function confetti(box) {
  const c = document.createElement("canvas");
  c.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  box.appendChild(c);
  const r = box.getBoundingClientRect(), ctx = c.getContext("2d");
  c.width = r.width; c.height = r.height;
  const cols = ["#a99cff", "#6aa8ff", "#3fd6a6", "#ffd23f", "#f0702e"];
  const parts = Array.from({ length: 90 }, () => ({ x: Math.random() * r.width, y: -10 - Math.random() * 80, vx: (Math.random() - 0.5) * 2, vy: 1.5 + Math.random() * 2.5,
    s: 3 + Math.random() * 4, c: cols[(Math.random() * cols.length) | 0], a: Math.random() * 6 }));
  const t0 = performance.now();
  const tick = (t) => {
    ctx.clearRect(0, 0, c.width, c.height);
    parts.forEach((p) => { p.x += p.vx; p.y += p.vy; p.a += 0.1; ctx.fillStyle = p.c; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2); ctx.restore(); });
    if (t - t0 < 3500) requestAnimationFrame(tick); else c.remove();
  };
  requestAnimationFrame(tick);
}
