import { endLabels, fmtPlain, C, LABELS, METHODS, api, h, icon, seg, plot, layout, axis, logAxis, loading, loaded, failed, fmt, rgba } from "../core.js";

const TARGET = 0.01;
const STUDY = { xi: "ξ of EI", kappa: "κ of LCB", n_init: "number of start points" };

export async function render(main) {
  const page = h(`<div class="page">
    <div class="page-head">
      <span class="eyebrow">Results · Research</span>
      <h1 class="page-title" style="margin-top:12px">What 30 seeds tell us</h1>
      <p class="lead" style="font-size:16.5px">The results of the main experiments, the paired statistical tests and our sensitivity analysis.
        Every number comes from the CSV files of the pipeline, and you can download them below.</p>
    </div>
    <div class="tabs" role="tablist">
      <button class="on" data-t="main">Main experiments</button>
      <button data-t="sens">Sensitivity analysis</button>
      <button data-t="data">Data</button>
    </div>
    <div id="tab"></div>
  </div>`);
  main.appendChild(page);
  const tab = page.querySelector("#tab");
  const tabs = { main: mainTab, sens: sensTab, data: dataTab };
  page.querySelector(".tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    page.querySelectorAll(".tabs button").forEach((x) => x.classList.toggle("on", x === b));
    tab.innerHTML = ""; tabs[b.dataset.t](tab);
  });
  mainTab(tab);
}

// ------------------------------------------------------------------ main experiments
async function mainTab(tab) {
  tab.innerHTML = `
    <div class="row" style="margin-bottom:16px"><div id="r-prob"></div><span class="spacer"></span><span class="note">30 seeds per method · same seeds for every method</span></div>
    <div class="grid g3" id="r-kpis" style="margin-bottom:16px"></div>
    <div class="split-wide">
      <div class="card chart-card"><div class="card-title">Convergence <span class="hint">median, band = 25th–75th percentile</span></div><div class="chart" id="r-conv" style="height:400px"></div></div>
      <div class="card chart-card"><div class="card-title">Every seed <span class="hint">final regret of each run, line = median</span></div><div class="chart" id="r-strip" style="height:400px"></div></div>
    </div>
    <div class="section" style="margin-top:56px">
      <div class="section-head"><div><span class="eyebrow">Paired comparison</span><h2 style="margin-top:10px">Is the difference real?</h2>
        <p class="sub">Both methods use the same seed, so the runs can be compared one by one. Wilcoxon signed-rank test on the paired final regrets (Wilcoxon, 1945).</p></div></div>
      <div class="card flush"><table class="table" id="r-tests"></table></div>
    </div>`;
  const conv = tab.querySelector("#r-conv");
  loading(conv, "Loading the results…");
  let R;
  try { R = await api("/api/results"); } catch (e) { return failed(conv, e); }
  loaded(conv);
  const draw = (problem) => {
    const P = R.problems[problem], best = Math.min(...METHODS.map((m) => P.methods[m].median));
    tab.querySelector("#r-kpis").innerHTML = METHODS.map((m) => {
      const d = P.methods[m];
      return `<div class="card kpi${d.median === best ? " win" : ""}"><div class="k"><span class="swatch" style="background:${C[m]}"></span>${LABELS[m]}${d.median === best ? '<span class="badge">lowest</span>' : ""}</div>
        <div class="v">${fmt(d.median, 4)}</div><div class="s">median final regret</div>
        <div class="row" style="margin-top:10px;gap:10px"><span class="mini-bar" style="margin:0"><i style="width:${d.success * 100}%;background:${C[m]}"></i></span>
        <span class="s">${Math.round(d.success * 100)}% of seeds reach the target 0.01</span></div></div>`;
    }).join("");
    const data = [], it = P.iterations, last = it[it.length - 1];
    for (const m of METHODS) {
      const d = P.methods[m];
      data.push({ x: it, y: d.q75, mode: "lines", line: { width: 0, shape: "hv" }, hoverinfo: "skip" });
      data.push({ x: it, y: d.q25, mode: "lines", line: { width: 0, shape: "hv" }, fill: "tonexty", fillcolor: rgba(C[m], 0.08), hoverinfo: "skip" });
      data.push({ x: it, y: d.q50, mode: "lines", name: LABELS[m], line: { color: C[m], width: 2, shape: "hv" }, hovertemplate: "%{y:.3g}" });
    }
    const all = METHODS.flatMap((m) => [...P.methods[m].q25, ...P.methods[m].q75]).filter((v) => v > 0);
    const yr = [Math.log10(Math.min(...all, TARGET)) - 0.25, Math.log10(Math.max(...all)) + 0.15];
    const target = [{ type: "line", xref: "paper", x0: 0, x1: 1, y0: TARGET, y1: TARGET, line: { color: C.faint, width: 1, dash: "dot" } }];
    const labels = endLabels(conv, METHODS.map((m) => ({ x: last, y: P.methods[m].q50.at(-1), color: C[m], text: fmtPlain(P.methods[m].q50.at(-1), 2) })), yr, { log: true });
    plot(conv, data, layout({ hovermode: "x unified", margin: { r: 70 },
      xaxis: axis({ title: { text: "function evaluations" }, range: [it[0], last] }), yaxis: logAxis("simple regret", { range: yr }), shapes: target,
      annotations: [...labels, { xref: "paper", x: 1, y: Math.log10(TARGET), yref: "y", xanchor: "right", yanchor: "bottom", showarrow: false, text: "target 0.01", font: { family: "Geist Mono", size: 10, color: C.muted } }] }));
    const strip = [], boxes = [];
    METHODS.forEach((m, i) => {
      const f = P.methods[m].final, sorted = [...f].sort((a, b) => a - b), q = (p) => sorted[Math.floor(p * (sorted.length - 1))];
      boxes.push({ type: "rect", xref: "x", yref: "y", x0: i - 0.3, x1: i + 0.3, y0: Math.max(q(0.25), 1e-8), y1: q(0.75), fillcolor: rgba(C[m], 0.07), line: { width: 0 }, layer: "below" });
      strip.push({ x: f.map((_, j) => i + (((j * 37) % 30) / 30 - 0.5) * 0.5), y: f.map((v) => Math.max(v, 1e-8)), mode: "markers", customdata: f.map((_, j) => j),
        marker: { size: 7, color: C[m], opacity: 0.9, line: { color: "#ffffff", width: 1 } }, hovertemplate: `<b>${LABELS[m]}</b> · run %{customdata}<br>regret %{y:.3g}<extra></extra>` });
      strip.push({ x: [i - 0.3, i + 0.3], y: [P.methods[m].median, P.methods[m].median], mode: "lines", line: { color: C.ink, width: 2 }, hoverinfo: "skip" });
    });
    plot(tab.querySelector("#r-strip"), strip, layout({ hovermode: "closest", margin: { r: 10 },
      xaxis: axis({ tickvals: [0, 1, 2], ticktext: METHODS.map((m) => LABELS[m]), showgrid: false, range: [-0.6, 2.6], tickfont: { family: "Geist", size: 12, color: C.text2 } }),
      yaxis: logAxis("final simple regret"), shapes: [...boxes, ...target] }));
    tab.querySelector("#r-tests").innerHTML = `<tr><th>Comparison</th><th>Seeds won</th><th class="r">p-value</th><th class="r"><span class="wide">Significant (p &lt; 0.05)</span><span class="narrow">p &lt; .05</span></th></tr>` +
      P.tests.map((t) => `<tr><td><span style="color:${C.text}">${LABELS[t.b]}</span> <span class="muted">vs</span> ${LABELS[t.a]}</td>
        <td><span class="mini-bar"><i style="width:${(t.b_wins / t.n) * 100}%;background:${C[t.b]}"></i></span><span class="wide">${LABELS[t.b]} better in </span><b>${t.b_wins}/${t.n}</b></td>
        <td class="r mono">${t.p.toExponential(2)}</td><td class="r"><span class="sig ${t.p < 0.05 ? "yes" : "no"}">${t.p < 0.05 ? "✓ yes" : "no"}</span></td></tr>`).join("");
  };
  seg(tab.querySelector("#r-prob"), [["branin", "Branin 2D"], ["hartmann6", "Hartmann-6 6D"]], "branin", draw);
  draw("branin");
}

// ------------------------------------------------------------------ sensitivity
async function sensTab(tab) {
  tab.innerHTML = `
    <div class="controls" style="margin-bottom:12px">
      <div class="field"><label>Problem</label><div id="s-prob"></div></div>
      <div class="field"><label>Changed setting</label><div id="s-study"></div></div>
    </div>
    <p class="note" style="margin:0 0 16px">One setting is changed at a time; the others stay at the main settings (ξ = 0.01, κ = 2, 10 / 12 start points).
      10 seeds per setting, the same seeds as the main experiments.</p>
    <div class="card chart-card"><div class="legend" id="s-legend" style="padding:0 4px 6px"></div><div class="chart" id="s-chart" style="height:440px"></div></div>
    <div class="card flush" style="margin-top:16px"><table class="table" id="s-table"></table></div>
    <div class="callout" style="margin-top:16px"><div><b>The best setting depends on the problem.</b> Branin prefers more exploration (ξ = 0.1 for EI, κ = 8 for LCB).
      On Hartmann-6 a large ξ breaks EI, and κ = 2–4 works best for LCB. With 10 seeds per setting these are trends, not final answers.</div></div>`;
  const chart = tab.querySelector("#s-chart");
  loading(chart, "Loading the sensitivity analysis…");
  let S;
  try { S = await api("/api/sensitivity"); } catch (e) { return failed(chart, e); }
  loaded(chart);
  const st = { problem: "branin", study: "xi" };
  const draw = () => {
    const studies = S.studies.filter((x) => x.problem === st.problem && x.study === st.study);
    const values = [...new Set(studies.flatMap((x) => x.rows.map((r) => r.value)))].sort((a, b) => a - b);
    const pos = (v) => values.indexOf(v);
    const def = st.study === "xi" ? 0.01 : st.study === "kappa" ? 2 : S.defaults.n_init[st.problem];
    const data = [];
    studies.forEach((sd, si) => {
      const off = studies.length > 1 ? (si ? 0.14 : -0.14) : 0, col = C[sd.method];
      sd.rows.forEach((r) => {
        data.push({ x: r.runs.map((_, j) => pos(r.value) + off + ((j % 5) - 2) * 0.025), y: r.runs.map((v) => Math.max(v, 1e-8)), mode: "markers",
          marker: { size: 5, color: rgba(col, 0.35) }, hovertemplate: "single seed: %{y:.3g}<extra></extra>" });
      });
      data.push({ x: sd.rows.map((r) => pos(r.value) + off), y: sd.rows.map((r) => r.median), mode: "lines+markers", line: { color: col, width: 2 },
        marker: { size: 10, color: col, line: { color: "#ffffff", width: 2 } },
        error_y: { type: "data", symmetric: false, array: sd.rows.map((r) => r.q75 - r.median), arrayminus: sd.rows.map((r) => r.median - r.q25), color: rgba(col, 0.7), thickness: 1.6, width: 0 },
        customdata: sd.rows.map((r) => Math.round(r.success * 100)), hovertemplate: `${LABELS[sd.method]}<br>median %{y:.3g}<br>%{customdata}% reach the target<extra></extra>` });
    });
    plot(chart, data, layout({
      hovermode: "closest",
      xaxis: axis({ tickvals: values.map((_, i) => i), ticktext: values.map((v) => String(v)), showgrid: false, range: [-0.6, values.length - 0.4],
        title: { text: st.study === "xi" ? "ξ" : st.study === "kappa" ? "κ" : "start points (Latin hypercube)" } }),
      yaxis: logAxis("final simple regret"),
      shapes: [
        { type: "rect", xref: "x", yref: "paper", x0: pos(def) - 0.42, x1: pos(def) + 0.42, y0: 0, y1: 1, fillcolor: "rgba(0,0,0,0.035)", line: { width: 0 }, layer: "below" },
        { type: "line", xref: "paper", x0: 0, x1: 1, y0: TARGET, y1: TARGET, line: { color: C.faint, width: 1, dash: "dot" } },
      ],
      annotations: [{ x: pos(def), y: 1, xref: "x", yref: "paper", yanchor: "top", yshift: -6, showarrow: false, text: "MAIN SETTING", font: { family: "Geist Mono", color: C.muted, size: 10 } }],
    }));
    tab.querySelector("#s-legend").innerHTML = studies.map((x) => `<span><i class="mk dot" style="background:${C[x.method]}"></i>${LABELS[x.method]}</span>`).join("")
      + `<span class="muted">big marker = median · bar = 25th–75th percentile · small dots = single seeds</span>`;
    tab.querySelector("#s-table").innerHTML = `<tr><th>Method</th><th class="r">Value</th><th class="r">Median</th><th class="r">Q1</th><th class="r">Q3</th><th>Reach the target</th><th class="r">Median evals to target</th></tr>` +
      studies.flatMap((x) => x.rows.map((r) => `<tr><td><span class="swatch" style="background:${C[x.method]};display:inline-block;margin-right:8px"></span>${LABELS[x.method]}</td>
        <td class="r">${r.value === def ? `<b>${r.value}</b>` : r.value}</td><td class="r">${fmt(r.median, 3)}</td><td class="r">${fmt(r.q25, 3)}</td><td class="r">${fmt(r.q75, 3)}</td>
        <td><span class="mini-bar"><i style="width:${r.success * 100}%;background:${C[x.method]}"></i></span>${Math.round(r.success * 100)}%</td>
        <td class="r">${r.evals === null ? "—" : Math.round(r.evals)}</td></tr>`)).join("");
  };
  seg(tab.querySelector("#s-prob"), [["branin", "Branin 2D"], ["hartmann6", "Hartmann-6 6D"]], st.problem, (v) => { st.problem = v; draw(); });
  seg(tab.querySelector("#s-study"), Object.entries(STUDY), st.study, (v) => { st.study = v; draw(); });
  draw();
}

// ------------------------------------------------------------------ downloads
async function dataTab(tab) {
  tab.innerHTML = `<p class="note" style="margin:0 0 16px">The main results come from the group pipeline (<span class="mono">main.py</span>), the sensitivity data from <span class="mono">bonus/sensitivity.py</span>.</p>
    <div class="card flush"><table class="table" id="d-files"></table></div>
    <div class="section" style="margin-top:56px"><div class="section-head"><div><span class="eyebrow">Reproducibility</span><h2 style="margin-top:10px">Experiment settings</h2></div></div>
    <div class="card flush"><table class="table" id="d-info"></table></div></div>`;
  const [files, info] = await Promise.all([api("/api/downloads"), api("/api/info").catch(() => null)]);
  tab.querySelector("#d-files").innerHTML = `<tr><th>File</th><th>Contents</th><th class="r">Size</th><th class="r"></th></tr>` +
    files.map((f) => `<tr><td><b style="color:var(--text)">${f.title}</b><div class="mono small muted">${f.name}</div></td><td>${f.text}</td>
      <td class="r">${f.kb.toLocaleString()} KB</td><td class="r"><a class="text-link" href="/files/${f.name}" download>Download</a></td></tr>`).join("");
  if (info) {
    const rows = flatten(info).slice(0, 40);
    tab.querySelector("#d-info").innerHTML = `<tr><th>Setting</th><th>Value</th></tr>` + rows.map(([k, v]) => `<tr><td class="mono">${k}</td><td>${v}</td></tr>`).join("");
  }
}

function flatten(o, pre = "") {
  return Object.entries(o).flatMap(([k, v]) => (v && typeof v === "object" && !Array.isArray(v) ? flatten(v, pre + k + ".") : [[pre + k, Array.isArray(v) ? v.join(", ") : String(v)]]));
}
