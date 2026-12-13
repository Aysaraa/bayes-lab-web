import { C, MARK, api, h, range, plot, layout, axis, logAxis, panelLabel, loading, loaded, failed, fmtPlain, rgba } from "../core.js";

// Explore vs exploit: the same GP, scored by EI (with xi) and LCB (with kappa).
// The acquisition values come from the group acquisition.py through /api/acq.
const MAIN = { xi: 0.01, kappa: 2 };

export async function render(main) {
  const s = { step: 6, xiIdx: 2, kappa: 2 };
  const page = h(`<div class="page">
    <div class="page-head">
      <span class="eyebrow">Explore · Acquisition functions</span>
      <h1 class="page-title" style="margin-top:12px">Explore or exploit? <span class="serif">You turn the knob.</span></h1>
      <p class="lead" style="font-size:16.5px">EI and LCB look at the same Gaussian Process, the prediction μ and the uncertainty σ, but they
        price uncertainty differently. <b>ξ</b> and <b>κ</b> set that price. Move them and see where each method would evaluate next.
        The scores are computed by our <span class="mono">acquisition.py</span>.</p>
    </div>

    <div class="card tight" style="margin-bottom:16px">
      <div class="acq-controls">
        <div id="a-step"></div>
        <div id="a-xi" class="acq-ei"></div>
        <div id="a-kappa" class="acq-lcb"></div>
      </div>
    </div>

    <div class="split">
      <div class="card chart-card">
        <div class="legend" style="margin-bottom:6px">
          <span><svg width="18" height="8"><path d="M1 4h16" stroke="${C.ink}" stroke-width="2"/></svg>GP mean μ</span>
          <span><span class="swatch" style="background:${rgba(C.ink, 0.12)}"></span>μ ± 2σ</span>
          <span><svg width="18" height="8"><path d="M1 4h16" stroke="${C.bo_lcb}" stroke-width="2"/></svg>LCB = μ − κσ</span>
          <span><span class="swatch" style="background:${rgba(C.bo_ei, 0.5)}"></span>EI(ξ)</span>
          <span><svg width="18" height="8"><path d="M1 4h16" stroke="#a1a1aa" stroke-width="1.4" stroke-dasharray="3 3"/></svg>true f (hidden)</span>
        </div>
        <div class="chart" id="a-chart" style="height:470px"></div>
      </div>
      <div class="card" id="a-side"></div>
    </div>

    <div class="section" style="margin-top:72px">
      <div class="section-head"><div><span class="eyebrow">From the sensitivity study</span><h2 style="margin-top:10px">What these knobs did in our experiments.</h2>
        <p class="sub">Median final regret over 10 seeds for each setting (the main experiments use ξ = 0.01 and κ = 2).
        The value closest to your slider is marked. No setting is best on both problems, which is RQ3 in one picture.</p></div></div>
      <div class="grid g2">
        <div class="card chart-card"><div class="card-title"><span class="swatch" style="background:${C.bo_ei}"></span>ξ of BO-EI</div><div class="chart" id="a-sxi" style="height:240px"></div></div>
        <div class="card chart-card"><div class="card-title"><span class="swatch" style="background:${C.bo_lcb}"></span>κ of BO-LCB</div><div class="chart" id="a-skappa" style="height:240px"></div></div>
      </div>
      <div class="legend" style="margin-top:10px;justify-content:center">
        <span><svg width="22" height="8"><path d="M1 4h20" stroke="${C.ink}" stroke-width="2"/></svg>Branin (2D)</span>
        <span><svg width="22" height="8"><path d="M1 4h20" stroke="${C.ink}" stroke-width="2" stroke-dasharray="5 3"/></svg>Hartmann-6 (6D)</span>
      </div>
    </div>
  </div>`);
  main.appendChild(page);

  const chart = page.querySelector("#a-chart");
  loading(chart, "Scoring the candidates with acquisition.py…");
  let A, SENS = null, token = 0;
  try { A = await api(`/api/acq?step=${s.step}`); } catch (e) { return failed(chart, e); }
  loaded(chart);

  range(page.querySelector("#a-step"), { label: "Data the GP has seen", min: 0, max: A.n_steps - 1, step: 1, value: s.step,
    format: (v) => `${v + 4} points`, onInput: async (v) => {
      s.step = v; const my = ++token;
      const d = await api(`/api/acq?step=${v}`);
      if (my === token) { A = d; draw(); }
    } });
  range(page.querySelector("#a-xi"), { label: "EI · exploration", min: 0, max: A.xi.length - 1, step: 1, value: s.xiIdx,
    format: (i) => `ξ = ${A.xi[i]}`, onInput: (i) => { s.xiIdx = i; draw(); } });
  range(page.querySelector("#a-kappa"), { label: "LCB · exploration", min: 0, max: 5, step: 0.25, value: s.kappa,
    format: (v) => `κ = ${v.toFixed(2)}`, onInput: (v) => { s.kappa = v; draw(); } });

  const argmax = (a) => a.reduce((b, v, i) => (v > a[b] ? i : b), 0);
  const argmin = (a) => a.reduce((b, v, i) => (v < a[b] ? i : b), 0);

  function draw() {
    const x = A.axes, xi = A.xi[s.xiIdx], kappa = s.kappa;
    const ei = A.ei[String(xi)], lcb = A.lcb[String(kappa)];
    const iE = argmax(ei), iL = argmin(lcb), iMu = argmin(A.mean), iSd = argmax(A.std);
    const up = A.mean.map((m, i) => m + 2 * A.std[i]), lo = A.mean.map((m, i) => m - 2 * A.std[i]);
    const eiMax = Math.max(...ei);
    const flat = eiMax < 1e-9;
    const traces = [
      { x, y: up, mode: "lines", line: { width: 0 }, hoverinfo: "skip", yaxis: "y2" },
      { x, y: lo, mode: "lines", line: { width: 0 }, fill: "tonexty", fillcolor: rgba(C.ink, 0.07), hoverinfo: "skip", yaxis: "y2" },
      { x, y: A.true, mode: "lines", line: { color: "#a1a1aa", width: 1.3, dash: "3px,3px" }, hoverinfo: "skip", yaxis: "y2" },
      { x, y: A.mean, mode: "lines", line: { color: C.ink, width: 2.2 }, hovertemplate: "μ = %{y:.2f}<extra></extra>", yaxis: "y2" },
      { x, y: lcb, mode: "lines", line: { color: C.bo_lcb, width: 2.2 }, hovertemplate: "LCB = %{y:.2f}<extra></extra>", yaxis: "y2" },
      { x: A.X, y: A.y, mode: "markers", marker: { size: 9, color: C.ink, line: { color: "#fff", width: 1.5 } }, hovertemplate: "evaluated · f = %{y:.2f}<extra></extra>", yaxis: "y2" },
      { x: [x[iL]], y: [lcb[iL]], mode: "markers", marker: { size: 13, color: C.bo_lcb, symbol: "diamond", line: { color: "#fff", width: 1.5 } }, hovertemplate: "LCB picks x = %{x:.3f}<extra></extra>", yaxis: "y2" },
      { x, y: ei, mode: "lines", line: { color: C.bo_ei, width: 1.8 }, fill: "tozeroy", fillcolor: rgba(C.bo_ei, 0.12), hovertemplate: "EI = %{y:.3g}<extra></extra>", yaxis: "y" },
      { x: [x[iE]], y: [ei[iE]], mode: "markers", marker: { size: 13, color: C.bo_ei, symbol: "diamond", line: { color: "#fff", width: 1.5 } }, hovertemplate: "EI picks x = %{x:.3f}<extra></extra>", yaxis: "y" },
    ];
    const vline = (xv, color) => ({ type: "line", xref: "x", yref: "paper", x0: xv, x1: xv, y0: 0, y1: 1, line: { color, width: 1.2, dash: "dot" } });
    const all = [...lo, ...up, ...lcb, ...A.true];
    const yr = [Math.min(...all) - 1, Math.max(...all) + 1];
    const slim = chart.clientWidth < 520;
    // the panel titles move to the side where the pick is not
    const side1 = x[iL] < 0.5 ? { x: 1, xanchor: "right" } : {}, side2 = x[iE] < 0.5 ? { x: 1, xanchor: "right" } : {};
    plot(chart, traces, layout({
      margin: { l: 44, r: 12, t: 28, b: 40 }, hovermode: "x unified",
      xaxis: axis({ range: [0, 1], title: { text: "x" }, anchor: "y" }),
      yaxis: axis({ domain: [0, 0.27], showticklabels: false, showgrid: false, range: [0, flat ? 1 : eiMax * 1.25] }),
      yaxis2: axis({ domain: [0.36, 1], range: yr }),
      shapes: [vline(x[iL], C.bo_lcb), vline(x[iE], C.bo_ei),
        { type: "line", xref: "paper", yref: "paper", x0: 0, x1: 1, y0: 0.315, y1: 0.315, line: { color: "#ececee", width: 1 } }],
      annotations: [
        { ...panelLabel("", 0, 1, { yanchor: "bottom", y: 1.01, ...side1 }), text: `GP AFTER ${A.X.length} POINTS${slim ? "" : ` · LCB WITH κ = ${kappa.toFixed(2)}`}` },
        { ...panelLabel("", 0, 0.3, { yanchor: "top", ...side2 }), text: slim ? (flat ? "EI · ALMOST 0" : `EI · ξ = ${xi}`) : `EXPECTED IMPROVEMENT WITH ξ = ${xi}${flat ? " · ALMOST 0 EVERYWHERE" : ""}` },
        { x: x[iL], y: 1.01, xref: "x", yref: "paper", yanchor: "bottom", showarrow: false, text: `◆ LCB ${x[iL].toFixed(2)}`, font: { family: "Geist Mono", size: 10.5, color: C.bo_lcb }, xanchor: x[iL] > 0.85 ? "right" : "left" },
        { x: x[iE], y: 0.3, xref: "x", yref: "paper", yanchor: "top", showarrow: false, text: `◆ EI ${x[iE].toFixed(2)}`, font: { family: "Geist Mono", size: 10.5, color: C.bo_ei }, xanchor: x[iE] > 0.85 ? "right" : "left", xshift: x[iE] > 0.85 ? -4 : 4 },
      ],
    }));
    side(xi, kappa, iE, iL, iMu, iSd);
    if (SENS) sens();
  }

  // where does a pick sit between "lowest prediction" and "largest uncertainty"?
  function lean(i, iMu) {
    const sd = A.std[i] / Math.max(...A.std), near = Math.abs(A.axes[i] - A.axes[iMu]) < 0.04;
    if (near && sd < 0.5) return ["exploit", "next to the lowest prediction", 0.12];
    if (sd > 0.7) return ["explore", "where the GP is least sure", 0.9];
    return ["balance", "a trade-off of low μ and high σ", 0.5];
  }

  function side(xi, kappa, iE, iL, iMu, iSd) {
    const x = A.axes, e = lean(iE, iMu), l = lean(iL, iMu);
    const row = (name, color, i, [tag, why, pos], knob) => `
      <div class="acq-pick">
        <div class="row" style="justify-content:space-between"><span class="k"><span class="swatch" style="background:${color}"></span>${name} <span class="muted mono" style="font-size:12px">${knob}</span></span><span class="pill ${tag}">${tag}</span></div>
        <div class="v mono">x = ${x[i].toFixed(3)}</div>
        <div class="acq-meter"><i style="left:${pos * 100}%;background:${color}"></i></div>
        <div class="row" style="justify-content:space-between;font-size:11.5px;color:var(--faint)"><span>exploit</span><span>explore</span></div>
        <div class="s">${why} · μ = ${fmtPlain(A.mean[i], 3)}, σ = ${fmtPlain(A.std[i], 3)}</div>
      </div>`;
    const gap = Math.abs(x[iE] - x[iL]);
    let msg;
    if (kappa === 0) msg = "With <b>κ = 0</b>, LCB is just μ: it takes the lowest prediction and never looks elsewhere. This is pure exploitation and can get stuck in a local minimum.";
    else if (l[0] === "explore" && e[0] !== "explore") msg = `With <b>κ = ${kappa}</b>, the σ term wins: LCB goes where the GP knows least, while EI stays with the promising region.`;
    else if (e[0] === "explore" && l[0] !== "explore") msg = `With <b>ξ = ${xi}</b>, EI moves to an uncertain region, while LCB stays near the lowest prediction. Raise κ to make LCB follow.`;
    else if (gap < 0.02) msg = "Here EI and LCB agree on the next point. Try the GP slider at 6 or 10 points, or a large κ, to see them split.";
    else msg = `EI and LCB disagree by ${gap.toFixed(2)} in x. Same GP, different price for uncertainty, so a different next experiment.`;
    page.querySelector("#a-side").innerHTML = `
      <div class="card-title" style="margin-bottom:14px">Where would they evaluate next?</div>
      ${row("EI", C.bo_ei, iE, e, `ξ = ${xi}`)}
      ${row("LCB", C.bo_lcb, iL, l, `κ = ${kappa.toFixed(2)}`)}
      <p class="acq-msg">${msg}</p>
      <div class="facts" style="margin-top:14px">
        <span class="k">lowest μ at</span><span class="v">x = ${x[iMu].toFixed(3)}</span>
        <span class="k">largest σ at</span><span class="v">x = ${x[iSd].toFixed(3)}</span>
        <span class="k">best so far f*</span><span class="v">${fmtPlain(A.y_best, 4)}</span>
      </div>`;
  }

  // ------------------------------------------------------------------ sensitivity charts
  function sens() {
    const pick = (study, cur) => {
      const out = [];
      for (const prob of ["branin", "hartmann6"]) {
        const st = SENS.studies.find((t) => t.problem === prob && t.study === study);
        out.push({ prob, rows: st.rows });
      }
      const vals = out[0].rows.map((r) => r.value);
      const lg = (v) => Math.log10(v + 1e-4);
      const near = vals.reduce((b, v, i) => (Math.abs(lg(v) - lg(cur)) < Math.abs(lg(vals[b]) - lg(cur)) ? i : b), 0);
      return { out, vals, near };
    };
    const one = (el, study, cur, color, mainV) => {
      const { out, vals, near } = pick(study, cur);
      const cats = vals.map((v) => String(v));
      const data = out.map(({ prob, rows }) => ({
        x: cats, y: rows.map((r) => r.median), mode: "lines+markers", name: prob,
        line: { color: C.ink, width: 1.8, dash: prob === "branin" ? "solid" : "5px,3px" },
        marker: { size: rows.map((_, i) => (i === near ? 12 : 7)), color: rows.map((_, i) => (i === near ? color : "#ffffff")), line: { color: rows.map((_, i) => (i === near ? "#fff" : C.ink)), width: 1.5 } },
        hovertemplate: `${prob === "branin" ? "Branin" : "Hartmann-6"} · ${study === "xi" ? "ξ" : "κ"} = %{x}<br>median regret %{y:.3g}<extra></extra>`,
      }));
      const mi = vals.findIndex((v) => v === mainV);
      plot(el, data, layout({
        margin: { l: 52, r: 12, t: 20, b: 36 }, hovermode: "closest",
        xaxis: axis({ type: "category", title: { text: study === "xi" ? "ξ" : "κ" }, showgrid: false }),
        yaxis: logAxis("median final regret"),
        shapes: [{ type: "rect", xref: "x", yref: "paper", x0: near - 0.4, x1: near + 0.4, y0: 0, y1: 1, fillcolor: rgba(color, 0.07), line: { width: 0 }, layer: "below" }],
        annotations: mi >= 0 ? [{ x: cats[mi], y: 1, xref: "x", yref: "paper", yanchor: "bottom", showarrow: false, text: "MAIN SETTING", font: { family: "Geist Mono", size: 9.5, color: C.muted } }] : [],
      }));
    };
    one(page.querySelector("#a-sxi"), "xi", A.xi[s.xiIdx], C.bo_ei, MAIN.xi);
    one(page.querySelector("#a-skappa"), "kappa", Math.max(s.kappa, 0.5), C.bo_lcb, MAIN.kappa);
  }

  draw();
  api("/api/sensitivity").then((d) => { SENS = d; sens(); }).catch((e) => failed(page.querySelector("#a-sxi"), e));
  return () => { token++; };
}
