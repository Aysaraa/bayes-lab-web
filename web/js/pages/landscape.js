import { C, LABELS, METHODS, api, h, icon, seg, stepper, range, plot, layout, loading, loaded, failed, fmt, rgba, SURFACE_SCALE, CONFIG_3D } from "../core.js";

const CAMERAS = {
  "3d": { eye: { x: 1.5, y: -1.5, z: 1.05 }, center: { x: 0, y: 0, z: -0.12 } },
  top: { eye: { x: 0, y: 0, z: 2.4 }, up: { x: 0, y: 1, z: 0 } },
  side: { eye: { x: 0, y: -2.4, z: 0.25 } },
};

export async function render(main) {
  const s = { methods: ["bo_ei", "random_search"], run: 0, view: "3d", log: true, n: 50 };
  const page = h(`<div class="page">
    <div class="page-head">
      <span class="eyebrow">Explore · 3D Landscape</span>
      <h1 class="page-title" style="margin-top:12px">Where does each method look?</h1>
      <p class="lead" style="font-size:16.5px">Branin has <b>three equally good minima</b> in long, flat valleys. Drag to rotate, scroll to zoom,
        and follow the order in which each method evaluated its points.</p>
    </div>
    <div class="card tight" style="margin-bottom:16px">
      <div class="controls">
        <div class="field"><label>Methods</label><div id="l-m"></div></div>
        <div class="field"><label>Run</label><div id="l-run"></div></div>
        <div class="field"><label>Camera</label><div id="l-view"></div></div>
        <label class="toggle" style="margin-bottom:9px" title="Height = log10(f − f* + 1). Branin goes from 0.4 to about 300; the log makes the valleys visible.">
          <input type="checkbox" id="l-log" checked><span class="track"></span>Log height</label>
        <div class="field" style="flex:1;min-width:220px" id="l-n"></div>
      </div>
    </div>
    <div class="split">
      <div class="card flush" style="position:relative">
        <div class="legend" id="l-legend" style="position:absolute;left:18px;top:14px;z-index:2"></div>
        <div class="chart" id="l-chart" style="height:640px"></div>
      </div>
      <div class="stack" id="l-side"></div>
    </div>

    <div class="section" style="margin-top:72px" id="learn">
      <div class="section-head"><div><span class="eyebrow">How BO sees the landscape</span>
        <h2 style="margin-top:10px">Watch the Gaussian Process <span class="serif">learn</span> the surface.</h2>
        <p class="sub">BO never sees the real Branin function. After every evaluation it fits a new GP, and this is the GP's picture of the landscape.
          The color shows the uncertainty σ: <b>blue = unsure</b>, gray = confident. Turn on the true surface to compare.</p></div></div>
      <div class="card tight" style="margin-bottom:16px">
        <div class="player">
          <button class="btn sm primary" id="g-play" style="min-width:92px">${icon("play")} Play</button>
          <div class="timeline"><input type="range" id="g-range" min="0" max="1" value="0" aria-label="BO step"></div>
          <span class="step-label" id="g-label">–</span>
          <label class="toggle" title="The real Branin function as a gray wireframe"><input type="checkbox" id="g-true"><span class="track"></span>True surface</label>
        </div>
      </div>
      <div class="split">
        <div class="card flush" style="position:relative">
          <div class="legend" style="position:absolute;left:18px;top:14px;z-index:2"><span><i class="mk sq"></i>start points</span>
            <span><i class="mk dot" style="background:${C.ink}"></i>BO-EI points</span><span><i class="mk star"></i>next point</span>
            <span><i class="mk" style="background:linear-gradient(90deg,#e4e4e7,${C.bo_ei});border-radius:3px;width:22px"></i>σ low → high</span></div>
          <div class="chart" id="g-chart" style="height:600px"></div>
        </div>
        <div class="stack" id="g-side"></div>
      </div>
    </div>
  </div>`);
  main.appendChild(page);

  const chartEl = page.querySelector("#l-chart");
  let surf = null, bat = null, token = 0;

  seg(page.querySelector("#l-m"), METHODS.map((m) => [m, LABELS[m], C[m]]), s.methods, (v) => { s.methods = v; draw(); }, { multi: true });
  stepper(page.querySelector("#l-run"), { min: 0, max: 29, value: 0, onChange: (v) => { s.run = v; load(); } });
  seg(page.querySelector("#l-view"), [["3d", "3D"], ["top", "Top"], ["side", "Side"]], s.view, (v) => { s.view = v; draw(true); });
  page.querySelector("#l-log").onchange = (e) => { s.log = e.target.checked; draw(); };
  range(page.querySelector("#l-n"), { label: "Show the first N evaluations", min: 1, max: 50, step: 1, value: 50, onInput: (v) => { s.n = v; draw(); } });

  async function load() {
    const my = ++token;
    loading(chartEl, "Running the three methods on Branin…");
    try {
      [surf, bat] = await Promise.all([api("/api/surface"), api(`/api/battle?problem=branin&run=${s.run}`)]);
      if (my !== token) return;
      loaded(chartEl); draw(true);
    } catch (e) { if (my === token) failed(chartEl, e); }
  }

  const height = (v) => (s.log ? Math.log10(Math.max(v - surf.f_min, 0) + 1) : v);

  function draw(newCamera = false) {
    if (!surf || !bat) return;
    const [g1, g2] = surf.axes, n = g1.length;
    const zs = Array.from({ length: n }, (_, i) => surf.f.slice(i * n, (i + 1) * n).map(height));
    const flat = zs.flat(), zmin = Math.min(...flat), zmax = Math.max(...flat), lift = 0.03 * (zmax - zmin);
    const data = [{
      type: "surface", x: g1, y: g2, z: zs, colorscale: [...SURFACE_SCALE], showscale: false, opacity: 0.97,
      lighting: { ambient: 0.7, diffuse: 0.55, specular: 0.15, roughness: 0.75, fresnel: 0.3 },
      lightposition: { x: 100, y: -200, z: 1000 },
      hovertemplate: "x₁ = %{x:.2f}<br>x₂ = %{y:.2f}<extra></extra>",
    }];
    const side = [];
    for (const m of METHODS.filter((x) => s.methods.includes(x))) {
      const r = bat.methods[m], X = r.X.slice(0, s.n), y = r.y.slice(0, s.n), k = r.n_init;
      const idx = X.map((_, i) => i + 1);
      const text = idx.map((i, j) => `${LABELS[m]} #${i}${i <= k ? " (start point)" : ""}<br>f = ${y[j].toFixed(3)}`);
      const z = y.map((v) => height(v) + lift);
      // Random Search has no path (its points do not depend on each other), BO has one
      if (m !== "random_search") {
        data.push({ type: "scatter3d", mode: "lines", x: X.map((p) => p[0]), y: X.map((p) => p[1]), z,
          line: { color: rgba(C[m], 0.55), width: 3 }, hoverinfo: "skip" });
      }
      const part = (from, to, symbol, size) => ({
        type: "scatter3d", mode: "markers", x: X.slice(from, to).map((p) => p[0]), y: X.slice(from, to).map((p) => p[1]), z: z.slice(from, to),
        text: text.slice(from, to), hovertemplate: "%{text}<extra></extra>", marker: { symbol, size, color: C[m], opacity: 1, line: { color: "#ffffff", width: 1 } },
      });
      if (k) data.push(part(0, Math.min(k, X.length), "square", 5));
      if (X.length > k) data.push(part(k, X.length, "circle", 4.5));
      const b = y.indexOf(Math.min(...y));
      data.push({ type: "scatter3d", mode: "markers", x: [X[b][0]], y: [X[b][1]], z: [height(y[b]) + 3 * lift],
        marker: { size: 8, color: C.star }, hovertemplate: `best of ${LABELS[m]}: f = ${y[b].toFixed(4)}<extra></extra>` });
      const visited = surf.x_min.filter((mn) => X.some((p) => Math.hypot(p[0] - mn[0], p[1] - mn[1]) < 1)).length;
      side.push({ m, regret: Math.min(...y) - surf.f_min, visited, used: y.length });
    }
    data.push({ type: "scatter3d", mode: "markers", x: surf.x_min.map((p) => p[0]), y: surf.x_min.map((p) => p[1]),
      z: surf.x_min.map(() => height(surf.f_min) + lift), marker: { symbol: "diamond", size: 6, color: C.min }, hovertemplate: "global minimum f* = 0.398<extra></extra>" });

    const ax = (t) => ({ title: { text: t, font: { color: C.muted, size: 11.5 } }, backgroundcolor: "rgba(0,0,0,0)", showbackground: true,
      gridcolor: "#ececee", zerolinecolor: "#ececee", tickfont: { family: "Geist Mono", color: C.faint, size: 10 }, showspikes: false });
    const lay = layout({
      margin: { l: 0, r: 0, t: 0, b: 0 }, uirevision: s.view,
      scene: { xaxis: ax("x₁"), yaxis: ax("x₂"), zaxis: ax(s.log ? "log10(f − f* + 1)" : "f(x)"),
        aspectmode: "manual", aspectratio: { x: 1.3, y: 1.3, z: 0.62 }, camera: CAMERAS[s.view] },
    });
    if (!newCamera && chartEl.layout && chartEl.layout.scene) lay.scene.camera = chartEl.layout.scene.camera;
    plot(chartEl, data, lay, CONFIG_3D);

    page.querySelector("#l-legend").innerHTML = s.methods.map((m) => `<span><i class="mk dot" style="background:${C[m]}"></i>${LABELS[m]}</span>`).join("")
      + `<span><i class="mk dot" style="background:${C.star}"></i>best point</span><span><i class="mk" style="background:${C.min};transform:rotate(45deg);width:8px;height:8px"></i>global minima</span>`;
    page.querySelector("#l-side").innerHTML = side.map((d) => `<div class="card kpi">
        <div class="k"><span class="swatch" style="background:${C[d.m]}"></span>${LABELS[d.m]}</div>
        <div class="v">${fmt(d.regret, 3)}</div>
        <div class="s">simple regret after ${d.used} evaluations</div>
        <div class="row" style="margin-top:10px;gap:6px">${[0, 1, 2].map((i) => `<span style="width:28px;height:6px;border-radius:6px;background:${i < d.visited ? C[d.m] : "#e6e4de"}"></span>`).join("")}
          <span class="s" style="margin-left:6px">${d.visited} of 3 minima visited</span></div></div>`).join("")
      + `<p class="note">Squares are BO's 10 Latin hypercube start points, circles are the later points and the yellow ball is the best point of each method. “Visited” means at least one evaluation closer than 1.0 to that minimum.</p>
         <div class="callout"><div>Random Search spreads its points over the whole box. BO moves into a valley quickly and spends most of its budget close to a minimum.</div></div>`;
  }

  load();
  const stopLearn = learn(page);
  return () => { token++; stopLearn(); window.Plotly.purge(chartEl); };
}

// ------------------------------------------------------------------ the GP learning the surface
function learn(page) {
  const el = page.querySelector("#g-chart"), rng = page.querySelector("#g-range"), btn = page.querySelector("#g-play");
  const st = { k: 0, timer: null, showTrue: false, alive: true };
  let run = null;
  const io = new IntersectionObserver(async (en) => {
    if (!en[0].isIntersecting) return;
    io.disconnect();
    loading(el, "Running BO-EI on Branin with the real Python code… (about 10 s the first time)");
    try { run = await api("/api/bo?problem=branin&acq=ei&run=0"); } catch (e) { return failed(el, e); }
    if (!st.alive) return;
    loaded(el); rng.max = run.steps.length - 1; draw(true);
  }, { rootMargin: "200px" });
  io.observe(page.querySelector("#learn"));

  const stop = () => { clearInterval(st.timer); st.timer = null; btn.innerHTML = `${icon("play")} Play`; };
  btn.onclick = () => {
    if (!run) return;
    if (st.timer) return stop();
    if (st.k >= run.steps.length - 1) st.k = 0;
    btn.innerHTML = `${icon("pause")} Pause`;
    st.timer = setInterval(() => { if (st.k >= run.steps.length - 1) return stop(); st.k++; draw(); }, 650);
  };
  rng.oninput = () => { if (!run) return; stop(); st.k = Number(rng.value); draw(); };
  page.querySelector("#g-true").onchange = (e) => { st.showTrue = e.target.checked; if (run) draw(); };

  function draw(first = false) {
    const [g1, g2] = run.axes, n = g1.length, step = run.steps[st.k], nPts = run.n_init + st.k;
    const grid = (flat) => Array.from({ length: n }, (_, i) => flat.slice(i * n, (i + 1) * n));
    const zmax = Math.max(...run.true), lift = 0.025 * zmax;
    const sdMax = Math.max(...run.steps[0].std);
    rng.value = st.k; rng.style.setProperty("--p", (st.k / Math.max(1, run.steps.length - 1)) * 100 + "%");
    page.querySelector("#g-label").innerHTML = `step <b>${st.k + 1}</b> / ${run.steps.length} · ${nPts} points`;
    const data = [{
      type: "surface", x: g1, y: g2, z: grid(step.mean), surfacecolor: grid(step.std), cmin: 0, cmax: sdMax,
      colorscale: [[0, "#e4e4e7"], [0.35, "#b9cdea"], [1, C.bo_ei]], showscale: false, opacity: 0.97,
      lighting: { ambient: 0.75, diffuse: 0.5, specular: 0.1, roughness: 0.8 },
      hovertemplate: "x₁ = %{x:.2f}<br>x₂ = %{y:.2f}<extra>GP mean</extra>",
    }];
    if (st.showTrue) {
      const T = grid(run.true);
      data.push({ type: "surface", x: g1, y: g2, z: T, showscale: false, opacity: 0.18, colorscale: [[0, "#0a0a0b"], [1, "#0a0a0b"]], hoverinfo: "skip",
        contours: { x: { show: true, color: "#3f3f46", width: 1 }, y: { show: true, color: "#3f3f46", width: 1 } } });
    }
    const X = run.X.slice(0, nPts), k0 = run.n_init, zOf = (y) => Math.log10(Math.max(y - run.f_min, 0) + 1) + lift;
    const pts = (from, to, marker, label) => ({ type: "scatter3d", mode: "markers", x: X.slice(from, to).map((p) => p[0]), y: X.slice(from, to).map((p) => p[1]),
      z: run.y.slice(from, to).map(zOf), marker, hovertemplate: label + "<extra></extra>" });
    data.push(pts(0, k0, { symbol: "square", size: 4.5, color: "#ffffff", line: { color: C.ink, width: 2 } }, "start point"));
    if (nPts > k0) data.push(pts(k0, nPts, { size: 4, color: C.ink }, "BO point"));
    data.push({ type: "scatter3d", mode: "markers", x: [step.x_next[0]], y: [step.x_next[1]], z: [zOf(step.y_next) + lift], hovertemplate: "next point<extra></extra>",
      marker: { size: 7, color: C.star, line: { color: C.ink, width: 1 } } });
    const ax = (t) => ({ title: { text: t, font: { color: C.muted, size: 11.5 } }, backgroundcolor: "rgba(0,0,0,0)", showbackground: true,
      gridcolor: "#ececee", zerolinecolor: "#ececee", tickfont: { family: "Geist Mono", color: C.faint, size: 10 }, showspikes: false });
    const lay = layout({ margin: { l: 0, r: 0, t: 0, b: 0 }, uirevision: "learn",
      scene: { xaxis: ax("x₁"), yaxis: ax("x₂"), zaxis: { ...ax("GP mean, log10(μ − f* + 1)"), range: [0, zmax * 1.05] },
        aspectmode: "manual", aspectratio: { x: 1.3, y: 1.3, z: 0.62 }, camera: first ? CAMERAS["3d"] : undefined } });
    if (!first) delete lay.scene.camera;
    plot(el, data, lay, CONFIG_3D);

    const meanSd = step.std.reduce((a, b) => a + b, 0) / step.std.length;
    page.querySelector("#g-side").innerHTML = `
      <div class="card kpi"><div class="k">Average uncertainty σ</div><div class="v">${fmt(meanSd, 3)}</div>
        <div class="meter" style="margin-top:8px"><i style="width:${(meanSd / (run.steps[0].std.reduce((a, b) => a + b, 0) / step.std.length)) * 100}%;background:${C.bo_ei}"></i></div>
        <div class="s" style="margin-top:6px">over the whole box, compared with step 1</div></div>
      <div class="card kpi"><div class="k">Best value so far</div><div class="v">${fmt(Math.min(step.y_best, step.y_next), 4)}</div>
        <div class="s">true minimum ${run.f_min.toFixed(4)}</div></div>
      <p class="note">At the start the GP only has the ${run.n_init} Latin hypercube points, so the surface is smooth and blue almost everywhere.
        Every new point removes uncertainty around it. BO puts most of its points into the valleys, so the GP is accurate where it matters and
        stays unsure (blue) in the high corners it never needs.</p>`;
  }
  return () => { st.alive = false; stop(); io.disconnect(); if (el._fullLayout) window.Plotly.purge(el); };
}
