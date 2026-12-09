import { C, LABELS, METHODS, api, h, icon, seg, stepper, range, plot, layout, loading, loaded, failed, fmt, rgba, SURFACE_SCALE, CONFIG_3D } from "../core.js";

const CAMERAS = {
  "3d": { eye: { x: 1.5, y: -1.5, z: 1.05 } },
  top: { eye: { x: 0, y: 0, z: 2.4 }, up: { x: 0, y: 1, z: 0 } },
  side: { eye: { x: 0, y: -2.4, z: 0.25 } },
};

export async function render(main) {
  const s = { methods: ["bo_ei", "random_search"], run: 0, view: "3d", log: true, n: 50 };
  const page = h(`<div class="page">
    <div class="page-head">
      <span class="eyebrow">Explore · 3D Landscape</span>
      <h1 class="page-title" style="margin-top:12px">Where does each method <span class="grad">look?</span></h1>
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
        text: text.slice(from, to), hovertemplate: "%{text}<extra></extra>", marker: { symbol, size, color: C[m], opacity: 1 },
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

    const ax = (t) => ({ title: { text: t, font: { color: C.muted, size: 12 } }, backgroundcolor: "rgba(0,0,0,0)", showbackground: true,
      gridcolor: "rgba(255,255,255,0.07)", zerolinecolor: "rgba(255,255,255,0.07)", tickfont: { color: C.muted, size: 10.5 }, showspikes: false });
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
        <div class="row" style="margin-top:10px;gap:6px">${[0, 1, 2].map((i) => `<span style="width:28px;height:6px;border-radius:6px;background:${i < d.visited ? C[d.m] : "rgba(255,255,255,.1)"}"></span>`).join("")}
          <span class="s" style="margin-left:6px">${d.visited} of 3 minima visited</span></div></div>`).join("")
      + `<p class="note">Squares are BO's 10 Latin hypercube start points, circles are the later points and the yellow ball is the best point of each method. “Visited” means at least one evaluation closer than 1.0 to that minimum.</p>
         <div class="callout">${icon("info")}<div>Random Search spreads its points over the whole box. BO moves into a valley quickly and spends most of its budget close to a minimum.</div></div>`;
  }

  load();
  return () => { token++; window.Plotly.purge(chartEl); };
}
