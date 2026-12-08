"""Research: the 30-seed experiments, the sensitivity analysis and downloads."""

import os

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from bonus import lab, paths, ui
from bonus.ui import COLORS, INK, LABELS, METHODS, MUTED

ACQ_METHOD = {"ei": "bo_ei", "lcb": "bo_lcb"}
TARGET = 0.01
SENS_DIR = os.path.join(paths.DATA_DIR, "sensitivity")
PROBLEM_FMT = {"branin": "Branin 2D", "hartmann6": "Hartmann-6 6D"}

ui.page_header(
    "Results · Research",
    "What 30 seeds tell us",
    "The results of the main experiments, the paired statistical tests and the sensitivity analysis. "
    "All numbers come from the CSV files of our pipeline; you can download them at the end.",
)


@st.cache_data
def load_main():
    return pd.read_csv(os.path.join(paths.RESULTS_DIR, "all_results.csv"))


@st.cache_data
def load_sensitivity():
    from bonus.sensitivity_plots import final_results
    runs = pd.read_csv(os.path.join(SENS_DIR, "sensitivity_runs.csv"))
    return final_results(runs), pd.read_csv(os.path.join(SENS_DIR, "sensitivity_summary.csv"))


def target_line(fig):
    fig.add_hline(y=TARGET, line=dict(color=MUTED, width=1, dash="dot"))
    fig.add_annotation(x=1, xref="paper", y=np.log10(TARGET), text="target 0.01", showarrow=False,
                       xanchor="right", yshift=9, font=dict(size=11, color=MUTED))


tab_main, tab_sens, tab_dl = st.tabs([":material/insights: Main experiments",
                                      ":material/tune: Sensitivity analysis",
                                      ":material/download: Data"])

# ===================================================================== main
with tab_main:
    df = load_main()
    problem = st.segmented_control("Problem", ["branin", "hartmann6"], default="branin", required=True,
                                   format_func=PROBLEM_FMT.get, key="res_problem",
                                   label_visibility="collapsed")
    d = df[df.problem == problem]
    last = d[d.iteration == d.iteration.max()]
    fin = last.pivot(index="run_id", columns="method", values="simple_regret")

    items = []
    best_med = min(fin[m].median() for m in METHODS)
    for m in METHODS:
        items.append({"label": LABELS[m], "color": COLORS[m], "value": ui.fmt(fin[m].median()),
                      "sub": f"median final regret · {(fin[m] < TARGET).mean():.0%} reach the target",
                      "win": fin[m].median() == best_med})
    ui.kpis(items)

    c1, c2 = st.columns([1.6, 1], gap="medium")
    with c1:
        ui.section("Convergence", "Median simple regret, band = 25th–75th percentile")
        fig = go.Figure()
        for m in METHODS:
            g = np.maximum(d[d.method == m].pivot(index="iteration", columns="run_id", values="simple_regret"), 1e-8)
            q25, q50, q75 = g.quantile(0.25, axis=1), g.median(axis=1), g.quantile(0.75, axis=1)
            fig.add_trace(go.Scatter(x=g.index, y=q75, line=dict(width=0), showlegend=False, hoverinfo="skip"))
            fig.add_trace(go.Scatter(x=g.index, y=q25, fill="tonexty", fillcolor=ui.rgba(COLORS[m], 0.13),
                                     line=dict(width=0), showlegend=False, hoverinfo="skip"))
            fig.add_trace(go.Scatter(x=g.index, y=q50, name=LABELS[m], line=dict(color=COLORS[m], width=2.5),
                                     hovertemplate="%{y:.3g}"))
        target_line(fig)
        ui.log_axis(fig, "simple regret (log scale)")
        fig.update_xaxes(title="number of function evaluations")
        ui.show(ui.style(fig, height=400, hovermode="x unified"), key="res_conv")
    with c2:
        ui.section("Every seed", "Final regret of each run; line = median")
        fig = go.Figure()
        for i, m in enumerate(METHODS):
            r = fin[m]
            jit = np.random.default_rng(i).uniform(-0.2, 0.2, len(r))
            fig.add_trace(go.Scatter(x=i + jit, y=np.maximum(r, 1e-8), mode="markers", name=LABELS[m],
                                     customdata=r.index, showlegend=False,
                                     marker=dict(size=8, color=COLORS[m], line=dict(color="white", width=1)),
                                     hovertemplate="run %{customdata}<br>regret %{y:.3g}<extra>" + LABELS[m] + "</extra>"))
            fig.add_trace(go.Scatter(x=[i - 0.32, i + 0.32], y=[r.median()] * 2, mode="lines", showlegend=False,
                                     line=dict(color=INK, width=2.5), hoverinfo="skip"))
        target_line(fig)
        fig.update_xaxes(tickvals=[0, 1, 2], ticktext=[LABELS[m] for m in METHODS], showgrid=False)
        ui.log_axis(fig, "final simple regret")
        ui.show(ui.style(fig, height=400), key="res_strip")

    ui.section("Paired comparison", "Both methods use the same seed, so the runs can be compared one by one. A method wins a seed if its final regret is lower.")
    w = pd.read_csv(os.path.join(paths.RESULTS_DIR, "tables", "wilcoxon.csv"))
    w = w[w.problem == problem]
    rows = []
    for _, r in w.iterrows():
        a, b = r.method_a, r.method_b
        win_b = int((fin[b] < fin[a]).sum())
        rows.append({"comparison": f"{LABELS[b]} vs {LABELS[a]}",
                     "wins": f"{LABELS[b]} better in {win_b}/{len(fin)} seeds",
                     "p-value": r.p_value,
                     "significant (p < 0.05)": "yes" if r.p_value < 0.05 else "no"})
    st.dataframe(pd.DataFrame(rows), hide_index=True,
                 column_config={"p-value": st.column_config.NumberColumn(format="%.2e")})
    ui.note("Wilcoxon signed-rank test on the paired final regrets (Wilcoxon, 1945).")

# ============================================================== sensitivity
with tab_sens:
    final, summary = load_sensitivity()
    c1, c2 = st.columns([1, 1.4])
    problem_s = c1.segmented_control("Problem", ["branin", "hartmann6"], default="branin", required=True,
                                     format_func=PROBLEM_FMT.get, key="sens_problem")
    study = c2.segmented_control("Changed setting", ["xi", "kappa", "n_init"], default="xi", required=True,
                                 format_func={"xi": "ξ of EI", "kappa": "κ of LCB",
                                              "n_init": "number of start points"}.get, key="sens_study")
    ui.note("One setting is changed at a time; the others stay at the main settings (ξ = 0.01, κ = 2, "
            "10 / 12 start points). 10 seeds per setting, the same seeds as the main experiments.")

    s = summary[(summary.problem == problem_s) & (summary.study == study)]
    values = sorted(s.value.unique())
    pos = {v: i for i, v in enumerate(values)}
    fig = go.Figure()
    default = {"xi": 0.01, "kappa": 2.0, "n_init": lab.DEFAULT_N_INIT[problem_s]}[study]
    if default in pos:
        fig.add_vrect(x0=pos[default] - 0.42, x1=pos[default] + 0.42, fillcolor=ui.SURFACE_2, line_width=0,
                      layer="below")
        fig.add_annotation(x=pos[default], y=1, yref="paper", text="main setting", showarrow=False,
                           yanchor="top", font=dict(size=11, color=MUTED))
    for acq in sorted(s.acquisition.unique()):
        m = ACQ_METHOD[acq]
        off = 0 if s.acquisition.nunique() == 1 else (-0.14 if acq == "ei" else 0.14)
        f = final[(final.problem == problem_s) & (final.acquisition == acq)]
        for v in values:
            if study == "xi":
                runs = f[np.isclose(f.xi, v) & (f.n_init == lab.DEFAULT_N_INIT[problem_s])]
            elif study == "kappa":
                runs = f[np.isclose(f.kappa, v) & (f.n_init == lab.DEFAULT_N_INIT[problem_s])]
            else:
                runs = f[(f.n_init == v) & np.isclose(f.xi, 0.01) & np.isclose(f.kappa, 2.0)]
            jit = np.random.default_rng(int(v * 1000) % 97).uniform(-0.05, 0.05, len(runs))
            fig.add_trace(go.Scatter(x=pos[v] + off + jit, y=np.maximum(runs.final_regret, 1e-8), mode="markers",
                                     marker=dict(size=6, color=ui.rgba(COLORS[m], 0.45)), showlegend=False,
                                     customdata=runs.run_id,
                                     hovertemplate="run %{customdata}<br>%{y:.3g}<extra></extra>"))
        row = s[s.acquisition == acq].sort_values("value")
        fig.add_trace(go.Scatter(
            x=[pos[v] + off for v in row.value], y=row.median_regret, mode="lines+markers", name=LABELS[m],
            line=dict(color=COLORS[m], width=2),
            marker=dict(size=11, color=COLORS[m], line=dict(color="white", width=2)),
            error_y=dict(type="data", symmetric=False, color=INK, thickness=1.4, width=0,
                         array=row.q75_regret - row.median_regret,
                         arrayminus=row.median_regret - row.q25_regret),
            customdata=np.column_stack([row.success_rate * 100]),
            hovertemplate="median %{y:.3g}<br>%{customdata[0]:.0f}% reach the target<extra>" + LABELS[m] + "</extra>"))
    target_line(fig)
    fig.update_xaxes(tickvals=list(range(len(values))), ticktext=[f"{v:g}" for v in values], showgrid=False,
                     title={"xi": "ξ", "kappa": "κ", "n_init": "start points (Latin hypercube)"}[study])
    ui.log_axis(fig, "final simple regret (log scale)")
    ui.show(ui.style(fig, height=430), key="sens_chart")
    ui.note("Big marker = median, bar = 25th–75th percentile, small dots = single seeds.")

    show = s[["acquisition", "value", "median_regret", "q25_regret", "q75_regret", "success_rate",
              "median_evals_to_target"]].copy()
    show["acquisition"] = show.acquisition.map(lambda a: LABELS[ACQ_METHOD[a]])
    show["success_rate"] = show.success_rate * 100
    st.dataframe(show, hide_index=True, column_config={
        "acquisition": "method",
        "value": st.column_config.NumberColumn("value", format="%g"),
        "median_regret": st.column_config.NumberColumn("median", format="%.3g"),
        "q25_regret": st.column_config.NumberColumn("Q1", format="%.3g"),
        "q75_regret": st.column_config.NumberColumn("Q3", format="%.3g"),
        "success_rate": st.column_config.ProgressColumn("reach the target", format="%.0f%%", min_value=0,
                                                        max_value=100),
        "median_evals_to_target": st.column_config.NumberColumn("median evaluations to target", format="%.0f")})
    ui.callout("<b>The best setting depends on the problem.</b> Branin prefers more exploration "
               "(ξ = 0.1 for EI, κ = 8 for LCB). On Hartmann-6 a large ξ breaks EI, and κ = 2–4 works best "
               "for LCB. With 10 seeds per setting these are trends, not final answers.")

# ================================================================ downloads
with tab_dl:
    ui.note("The main results come from the group pipeline (<code>experiments/main.py</code>), "
            "the sensitivity data from <code>bonus/sensitivity.py</code>.")
    files = [
        ("All runs of the main experiments", "one row per evaluation, 180 runs",
         os.path.join(paths.RESULTS_DIR, "all_results.csv")),
        ("Summary table", "final regret statistics", os.path.join(paths.RESULTS_DIR, "tables", "summary.csv")),
        ("Wilcoxon tests", "paired tests between the methods",
         os.path.join(paths.RESULTS_DIR, "tables", "wilcoxon.csv")),
        ("Experiment settings", "seeds, budgets, package versions", os.path.join(paths.RESULTS_DIR, "run_info.json")),
        ("Sensitivity: all runs", "280 runs, 10 seeds per setting",
         os.path.join(SENS_DIR, "sensitivity_runs.csv")),
        ("Sensitivity: summary", "median, quartiles, success rate",
         os.path.join(SENS_DIR, "sensitivity_summary.csv")),
    ]
    cols = st.columns(3, gap="small")
    for i, (label, desc, path) in enumerate(files):
        with cols[i % 3].container(border=True):
            st.html(f'<div class="bl-card-title">{label}</div><div class="bl-note">{desc} · '
                    f'{os.path.getsize(path) / 1024:,.0f} KB</div>')
            with open(path, "rb") as fh:
                st.download_button(os.path.basename(path), fh.read(), file_name=os.path.basename(path),
                                   icon=":material/download:", key=path, use_container_width=True)

ui.footer()
