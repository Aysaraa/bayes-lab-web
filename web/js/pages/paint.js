import { C, LABELS, api, h, icon, seg, plot, layout, axis, loading, loaded, failed, CONFIG_3D } from "../core.js";

// Use case: a self-driving lab that mixes paint. Each experiment = one recipe
// of cyan, magenta and yellow pigment in white base paint. BO-EI and Random
// Search try to hit a target color with the same budget and seed.
const KEYS = { bo: "bo_ei", rs: "random_search" };
const PIG = ["Cyan", "Magenta", "Yellow"];

// cost of one experiment in the simulated lab: a 50 ml test batch, and 6 minutes of
// robot time (dose and mix 2 min, dry 3 min, measure 1 min)
const ML = 50, MIN = 6, CLOSE = 5;
const NB = "\u00a0"; // no line break inside "1 h 24 min"
const ml = (n) => (n * ML >= 1000 ? `${(n * ML / 1000).toFixed(2).replace(/\.?0+$/, "")}${NB}L` : `${n * ML}${NB}ml`);
const time = (n) => { const m = n * MIN, h = Math.floor(m / 60); return h ? `${h}${NB}h${m % 60 ? `${NB}${m % 60}${NB}min` : ""}` : `${m}${NB}min`; };

// how a color difference looks to a person (CIE76 Delta E)
function verdict(de) {
  if (de < 2.3) return ["match", "the eye can't tell"];
  if (de < 5) return ["close", "close match"];
  if (de < 10) return ["near", "noticeable"];
  return ["far", "clearly different"];
}

export async function render(main) {
  const s = { target: "#59905b", name: "Sage", budget: 25, run: 0, n: 0, timer: null };
  const page = h(`<div class="page paint-page">
    <div class="page-head">
      <span class="eyebrow">Use case · Self-driving lab</span>
      <h1 class="page-title" style="margin-top:12px">Mix any color in <span class="serif">a few experiments.</span></h1>
      <p class="lead" style="font-size:16.5px">A robot lab can run one recipe at a time, and every try costs paint and time.
        <b>BO</b> picks each next recipe, <b>Random Search</b> guesses. Same pigments, same number of experiments.</p>
    </div>

    <div class="paint-stage card">
      <aside class="paint-side">
        <div class="paint-target"><div class="paint-target-swatch" id="p-swatch"></div>
          <div><div class="k">Target</div><div class="paint-target-name" id="p-name"></div><div class="mono muted" id="p-hex" style="font-size:12px"></div></div></div>
        <div class="field"><label>Pick a target</label><div class="paint-presets" id="p-presets"></div>
          <div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap">
            <button class="btn sm" id="p-random">${icon("sparkle")} Random</button>
            <label class="btn sm paint-picker">Any color<input type="color" id="p-pick" value="#855680" aria-label="Pick any target color"></label>
          </div></div>
        <div class="field"><label>Experiments</label><div id="p-budget"></div></div>
        <button class="btn primary lg block" id="p-run" data-go>${icon("play")} Run the lab</button>
        <div class="paint-cost">One experiment = <b>${ML} ml</b> of paint + <b>${MIN} min</b> of robot time</div>
        <div class="paint-pigments" id="p-pigments"></div>
      </aside>
      <div class="paint-benches">
        ${["bo", "rs"].map((k) => `<div class="bench" id="b-${k}">
          <div class="bench-head">
            <span class="k"><span class="swatch" style="background:${C[KEYS[k]]}"></span>${LABELS[KEYS[k]]}</span>
            <span class="hint mono" id="b-${k}-count"></span>
          </div>
          <div class="bench-body">
            <div class="bench-best"><div class="mixsplit" id="b-${k}-split"><i></i><i></i></div>
              <div><div class="bench-de" id="b-${k}-de">—</div><div class="pill" id="b-${k}-pill">waiting</div></div></div>
            <div class="drops" id="b-${k}-drops"></div>
          </div>
          <div class="recipe" id="b-${k}-recipe"></div>
        </div>`).join("")}
      </div>
    </div>

    <div class="card verdict" id="p-verdict" hidden></div>

    <div class="grid g2" style="margin-top:16px">
      <div class="card chart-card"><div class="card-title">How close after each experiment <span class="hint">best ΔE so far · lower is better</span></div>
        <div class="chart" id="p-curve" style="height:330px"></div></div>
      <div class="card chart-card"><div class="card-title">Recipe space <span class="hint">each dot is one experiment, colored by the paint it made · drag to rotate</span></div>
        <div class="chart" id="p-cube" style="height:330px"></div></div>
    </div>

    <div class="card luck" style="margin-top:16px">
      <div><div class="card-title" style="margin:0">One run can be lucky.</div>
        <p class="note" style="margin:4px 0 0">Run the same target 30 times with 30 seeds, like the main experiments.</p></div>
      <div class="luck-out" id="p-luck"></div>
      <button class="btn" id="p-repeat">${icon("restart")} Repeat 30 times</button>
    </div>

    <details class="more" style="margin-top:16px">
      <summary>Is this real?</summary>
      <div class="body">
        <p>Autonomous ("self-driving") labs use Bayesian Optimization in exactly this way: a robot runs an experiment, the result is measured,
          and BO chooses the next one. Mixing pigments to match a target color is one of the classic demos of such labs.</p>
        <p>We have no robot, so the paint is simulated with the Kubelka–Munk model, the standard model for opaque paint: three pigments
          (cyan, magenta, yellow, 0–1 units each) in one unit of white base. The objective is the color difference ΔE (CIE76, in CIELAB) to the target;
          a ΔE below 2.3 is about the smallest difference a person can see. Some targets from "Any color" cannot be mixed exactly from three pigments;
          then the page shows the best possible ΔE.</p>
        <p>The costs are an assumption for a small robot lab: one experiment uses a ${ML} ml test batch and ${MIN} minutes (dose and mix, dry, measure).
          "Saved" compares the first experiment that reaches a close match (ΔE &lt; ${CLOSE}).</p>
        <p>The BO loop (EI, 4 Latin hypercube start recipes), the GP and Random Search are the group code, unchanged; only the objective is new
          (<span class="mono">bonus/paint.py</span>).</p>
      </div>
    </details>
  </div>`);
  main.appendChild(page);

  const $ = (q) => page.querySelector(q);
  const runBtn = $("#p-run"), curve = $("#p-curve"), cube = $("#p-cube");
  let P, D = null, token = 0;
  try { P = await api("/api/paint_presets"); } catch (e) { return failed(curve, e); }

  $("#p-presets").innerHTML = P.presets.map((p) => `<button class="dot-btn" data-hex="${p.hex}" data-name="${p.name}" title="${p.name}" style="background:${p.hex}" aria-label="${p.name}"></button>`).join("");
  $("#p-pigments").innerHTML = `<span>white base</span><i style="background:${P.white}"></i>` +
    P.pigments.map((c, i) => `<span>+ ${PIG[i].toLowerCase()}</span><i style="background:${c}"></i>`).join("");
  const setTarget = (hex, name) => {
    s.target = hex.toLowerCase(); s.name = name;
    $("#p-swatch").style.background = s.target; $("#p-name").textContent = name; $("#p-hex").textContent = s.target;
    page.querySelectorAll(".dot-btn").forEach((b) => b.classList.toggle("on", b.dataset.hex === s.target));
    $("#p-pick").value = s.target;
    idle();
  };
  page.querySelectorAll(".dot-btn").forEach((b) => (b.onclick = () => setTarget(b.dataset.hex, b.dataset.name)));
  $("#p-random").onclick = () => setTarget(P.random[Math.floor(Math.random() * P.random.length)], "Random color");
  $("#p-pick").oninput = (e) => setTarget(e.target.value, "Your color");
  seg($("#p-budget"), [["15", "15"], ["25", "25"], ["40", "40"]], String(s.budget), (v) => { s.budget = Number(v); idle(); });

  $("#p-repeat").onclick = async () => {
    const out = $("#p-luck"), btn = $("#p-repeat"), key = s.target + s.budget;
    btn.disabled = true;
    out.innerHTML = '<span class="note"><span class="spinner"></span> 60 runs of the real code, about 20 seconds…</span>';
    try {
      const S = await api(`/api/paint_summary?target=${encodeURIComponent(s.target)}&budget=${s.budget}`);
      if (key !== s.target + s.budget) return;
      const pct = (v) => Math.round(v * 100) + "%";
      out.innerHTML = `<div class="luck-big">${S.bo_wins}<span>/${S.n}</span></div>
        <div class="luck-txt"><b>BO-EI</b> mixed the closer color in ${S.bo_wins} of ${S.n} seeds (Wilcoxon p = ${S.p.toExponential(1)}).<br>
        Median ΔE <b>${S.bo.median.toFixed(1)}</b> vs ${S.rs.median.toFixed(1)} · close match (ΔE &lt; 5) in <b>${pct(S.bo.close)}</b> vs ${pct(S.rs.close)} of runs.</div>
        <div class="luck-dots">${S.bo.final.map((v, i) => `<i class="${v < S.rs.final[i] ? "w" : ""}" title="seed ${i}: BO ${v.toFixed(1)} · RS ${S.rs.final[i].toFixed(1)}"></i>`).join("")}</div>`;
    } catch (e) { out.innerHTML = `<span class="note">Could not run: ${e.message}</span>`; }
    btn.disabled = false;
  };

  function idle() {
    stop(); token++; D = null;
    $("#p-luck").innerHTML = "";
    $("#p-verdict").hidden = true;
    for (const k of ["bo", "rs"]) {
      $(`#b-${k}-drops`).innerHTML = Array.from({ length: s.budget }, () => "<i></i>").join("");
      $(`#b-${k}-de`).textContent = "—"; $(`#b-${k}-pill`).className = "pill"; $(`#b-${k}-pill`).textContent = "waiting";
      $(`#b-${k}-count`).textContent = `0 / ${s.budget}`; $(`#b-${k}-recipe`).innerHTML = "";
      const [a, b] = $(`#b-${k}-split`).children; a.style.background = s.target; b.style.background = "#f4f4f5";
    }
    [curve, cube].forEach((el) => { if (el._fullLayout) window.Plotly.purge(el); el.innerHTML = '<div class="draw-wait"><p>Press <b>Run the lab</b>.</p></div>'; });
  }

  runBtn.onclick = async () => {
    stop(); const my = ++token;
    runBtn.disabled = true;
    loading(curve, "Mixing paint with the real BO code…");
    try {
      const d = await api(`/api/paint?target=${encodeURIComponent(s.target)}&budget=${s.budget}&run=${s.run}`);
      if (my !== token) return;
      D = d; loaded(curve);
      if (cube._fullLayout) window.Plotly.purge(cube); // a stale chart would make Plotly.react draw nothing
      cube.innerHTML = "";
      s.n = 0; s.run = (s.run + 1) % 30; // the next run uses another seed
      for (const k of ["bo", "rs"]) $(`#b-${k}-drops`).innerHTML = Array.from({ length: D.budget }, () => "<i></i>").join("");
      s.timer = setInterval(() => { if (s.n >= D.budget) return stop(); s.n++; step(); }, D.budget > 30 ? 260 : 380);
    } catch (e) { if (my === token) failed(curve, e); }
    runBtn.disabled = false;
  };
  function stop() { clearInterval(s.timer); s.timer = null; }

  function step() {
    const n = s.n;
    for (const k of ["bo", "rs"]) {
      const r = D[k], drops = $(`#b-${k}-drops`).children;
      let b = 0; for (let i = 1; i < n; i++) if (r.de[i] < r.de[b]) b = i;
      const i = n - 1, el = drops[i];
      el.style.background = r.hex[i]; el.className = "on" + (k === "bo" && i < D.n_init ? " start" : "");
      el.title = `experiment ${i + 1} · ΔE ${r.de[i].toFixed(1)}`;
      [...drops].forEach((d, j) => d.classList.toggle("best", j === b));
      const [v, label] = verdict(r.de[b]);
      $(`#b-${k}-de`).innerHTML = `ΔE ${r.de[b].toFixed(1)}`;
      const pill = $(`#b-${k}-pill`); pill.className = `pill ${v}`; pill.textContent = label;
      $(`#b-${k}-split`).children[1].style.background = r.hex[b];
      $(`#b-${k}-count`).textContent = `${n} / ${D.budget} · ${ml(n)} · ${time(n)}`;
      $(`#b-${k}-recipe`).innerHTML = r.X[b].map((a, j) => `<span><i style="background:${P.pigments[j]};width:${Math.max(a * 100, 2)}%"></i></span><em>${PIG[j][0]} ${a.toFixed(2)}</em>`).join("");
    }
    const done = n >= D.budget;
    if (done) {
      const bb = Math.min(...D.bo.de), rb = Math.min(...D.rs.de), w = bb < rb ? "bo" : "rs";
      $(`#b-${w}`).classList.add("won");
      setTimeout(() => $(`#b-${w}`).classList.remove("won"), 2400);
      showVerdict();
    }
    drawCurve(n); drawCube(n);
  }

  // the end of a run: which color is closer, and what each method spent to get a close match
  function showVerdict() {
    const B = D.budget, best = (k) => { const r = D[k]; let b = 0; r.de.forEach((v, i) => { if (v < r.de[b]) b = i; }); return b; };
    const ib = best("bo"), ir = best("rs"), db = D.bo.de[ib], dr = D.rs.de[ir];
    const first = (k) => { const i = D[k].de.findIndex((v) => v < CLOSE); return i < 0 ? null : i + 1; };
    const fb = first("bo"), fr = first("rs");
    const boWins = db < dr;
    const head = boWins ? `<b>BO-EI</b> mixed the closer color` : `<b>Random Search</b> got lucky this time`;
    const ratio = Math.max(db, dr) / Math.max(Math.min(db, dr), 0.05);
    const cell = (k, f) => f ? `after <b>${f}</b> experiments<span>${ml(f)} · ${time(f)}</span>` : `not in ${B} experiments<span>${ml(B)} · ${time(B)} spent</span>`;
    let save;
    if (fb && (!fr || fr > fb)) {
      const n = (fr || B) - fb, atLeast = fr ? "" : "at least ";
      save = `BO saved ${atLeast}<b>${n} experiments</b>: ${ml(n)} of paint and ${time(n)} of lab time.`;
    } else if (fr && (!fb || fb > fr)) {
      save = `This time Random Search was faster by ${(fb || B) - fr} experiments. One run can be lucky: press <b>Repeat 30 times</b> below.`;
    } else if (fb && fr) save = "Both reached a close match after the same number of experiments.";
    else save = `Neither reached a close match in ${B} experiments. Try 40 experiments${D.f_min > 3 ? ", or a target these three pigments can mix" : ""}.`;
    const sw = (c, l, sub) => `<div class="v-sw"><i style="background:${c}"></i><b>${l}</b><span>${sub}</span></div>`;
    const el = $("#p-verdict");
    el.innerHTML = `
      <div class="v-swatches">${sw(D.target, "Target", s.name)}${sw(D.bo.hex[ib], "BO-EI", `ΔE ${db.toFixed(1)}`)}${sw(D.rs.hex[ir], "Random", `ΔE ${dr.toFixed(1)}`)}</div>
      <div class="v-main"><div class="eyebrow">Result after ${B} experiments</div>
        <h3>${head}${ratio >= 1.3 ? `, <span class="serif">${ratio.toFixed(1)}× closer.</span>` : "."}</h3>
        <p>BO: ${verdict(db)[1]} (ΔE ${db.toFixed(1)}) · Random Search: ${verdict(dr)[1]} (ΔE ${dr.toFixed(1)})</p></div>
      <div class="v-cost">
        <div class="v-row v-headrow"><span>First close match (ΔE &lt; ${CLOSE})</span></div>
        <div class="v-row"><span class="k"><span class="swatch" style="background:${C.bo_ei}"></span>BO-EI</span><span class="v">${cell("bo", fb)}</span></div>
        <div class="v-row"><span class="k"><span class="swatch" style="background:${C.random_search}"></span>Random</span><span class="v">${cell("rs", fr)}</span></div>
        <p class="v-save">${save}</p>
      </div>`;
    el.hidden = false;
  }

  function drawCurve(n) {
    const it = Array.from({ length: D.budget }, (_, i) => i + 1), traces = [];
    const best = (a) => a.map((_, i) => Math.min(...a.slice(0, i + 1)));
    const top = Math.log10(Math.max(...D.rs.de, ...D.bo.de, 20) * 1.25), bottom = Math.log10(Math.min(0.5, ...D.bo.de, ...D.rs.de) * 0.8);
    for (const k of ["rs", "bo"]) {
      const b = best(D[k].de).slice(0, n);
      traces.push({ x: it.slice(0, n), y: b, mode: "lines", line: { color: C[KEYS[k]], width: 2.2, shape: "hv" }, name: LABELS[KEYS[k]], hovertemplate: "ΔE %{y:.1f}<extra>" + LABELS[KEYS[k]] + "</extra>" });
      traces.push({ x: it.slice(0, n), y: D[k].de.slice(0, n), mode: "markers", marker: { size: 7, color: D[k].hex.slice(0, n), line: { color: C[KEYS[k]], width: 1.5 } }, hovertemplate: "experiment %{x}<br>ΔE %{y:.1f}<extra></extra>" });
    }
    const band = (y0, y1, c) => ({ type: "rect", xref: "paper", x0: 0, x1: 1, yref: "y", y0, y1, fillcolor: c, line: { width: 0 }, layer: "below" });
    const lab = (y, t) => ({ xref: "paper", x: 0.01, y, yref: "y", xanchor: "left", yanchor: "bottom", showarrow: false, text: t, font: { family: "Geist Mono", size: 10, color: C.muted } });
    plot(curve, traces, layout({
      margin: { l: 44, r: 12, t: 8, b: 40 }, hovermode: "closest",
      xaxis: axis({ title: { text: "experiment" }, range: [0.5, D.budget + 0.5] }),
      yaxis: axis({ title: { text: "ΔE to the target" }, type: "log", range: [bottom, top], tickvals: [0.5, 1, 2.3, 5, 10, 20, 50], ticktext: ["0.5", "1", "2.3", "5", "10", "20", "50"] }),
      shapes: [band(0.01, D.jnd, "rgba(14,159,120,0.09)"), band(D.jnd, 5, "rgba(14,159,120,0.04)"),
        ...(D.f_min > 0.5 ? [{ type: "line", xref: "paper", x0: 0, x1: 1, y0: D.f_min, y1: D.f_min, line: { color: C.faint, width: 1, dash: "dot" } }] : [])],
      annotations: [{ ...lab(D.jnd, "EYE CAN'T TELL"), yanchor: "top", y: Math.log10(D.jnd) }, { ...lab(5, "CLOSE MATCH"), yanchor: "top", y: Math.log10(5) }, ...(D.f_min > 0.5 ? [{ ...lab(D.f_min, "BEST POSSIBLE"), y: Math.log10(D.f_min) }] : [])],
    }));
  }

  function drawCube(n) {
    const traces = [];
    for (const k of ["rs", "bo"]) {
      const X = D[k].X.slice(0, n);
      traces.push({ type: "scatter3d", mode: "markers", x: X.map((p) => p[0]), y: X.map((p) => p[1]), z: X.map((p) => p[2]),
        marker: { size: 6, color: D[k].hex.slice(0, n), line: { color: C[KEYS[k]], width: 3 }, opacity: 1 },
        hovertemplate: `${LABELS[KEYS[k]]}<br>C %{x:.2f} · M %{y:.2f} · Y %{z:.2f}<extra></extra>` });
    }
    const bx = D.best.x;
    traces.push({ type: "scatter3d", mode: "markers", x: [bx[0]], y: [bx[1]], z: [bx[2]], marker: { size: 9, symbol: "diamond", color: D.target, line: { color: C.ink, width: 2 } },
      hovertemplate: "recipe of the target<extra></extra>" });
    const ax = (t) => ({ title: { text: t, font: { size: 11, color: C.muted } }, range: [0, 1], tickfont: { size: 9, color: C.faint }, gridcolor: "#ececee", zeroline: false, backgroundcolor: "#fcfcfc", showbackground: true, nticks: 3 });
    window.Plotly.react(cube, traces, {
      paper_bgcolor: "rgba(0,0,0,0)", margin: { l: 0, r: 0, t: 0, b: 0 }, showlegend: false,
      font: { family: "Geist, sans-serif" },
      hoverlabel: { bgcolor: "#0a0a0b", font: { color: "#fafafa", family: "Geist, sans-serif" } },
      scene: { xaxis: ax("cyan"), yaxis: ax("magenta"), zaxis: ax("yellow"), aspectmode: "cube", camera: { eye: { x: 1.65, y: 1.45, z: 0.95 }, center: { x: 0, y: 0, z: -0.1 } } },
      uirevision: "keep",
    }, { ...CONFIG_3D, displayModeBar: false });
  }

  setTarget(s.target, s.name);
  return () => { stop(); token++; };
}
