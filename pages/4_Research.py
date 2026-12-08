"""Research: the 30-seed experiments, the sensitivity analysis and downloads."""

import os

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from bonus import lab, paths
from bonus.ui import COLORS, INK, LABELS, MUTED, base_layout, setup_page

METHODS = ["random_search", "bo_ei", "bo_lcb"]
ACQ_METHOD = {"ei": "bo_ei", "lcb": "bo_lcb"}
TARGET = 0.01
SENS_DIR = os.path.join(paths.DATA_DIR, "sensitivity")

setup_page("Research", "🧪")
st.title("Research results")


@st.cache_data
def load_main():
    return pd.read_csv(os.path.join(paths.RESULTS_DIR, "all_results.csv"))


@st.cache_data
def load_sensitivity():
    from bonus.sensitivity_plots import final_results
    runs = pd.read_csv(os.path.join(SENS_DIR, "sensitivity_runs.csv"))
    return final_results(runs), pd.read_csv(os.path.join(SENS_DIR, "sensitivity_summary.csv"))


tab_main, tab_sens, tab_dl = st.tabs(["30-seed experiments", "Sensitivity analysis", "Downloads"])

# ===================================================================== main
with tab_main:
    df = load_main()
    problem = st.radio("Problem", ["branin", "hartmann6"], format_func=lab.PROBLEM_LABELS.get,
                       horizontal=True, key="main_problem")
    d = df[df.problem == problem]
    st.markdown("**Convergence** — median simple regret over 30 seeds, band = 25th to 75th percentile.")
    fig = go.Figure()
    for m in METHODS:
        g = d[d.method == m].pivot(index="iteration", columns="run_id", values="simple_regret")
        g = np.maximum(g, 1e-8)
        q25, med, q75 = g.quantile(0.25, axis=1), g.median(axis=1), g.quantile(0.75, axis=1)
        rgb = tuple(int(COLORS[m][i:i + 2], 16) for i in (1, 3, 5))
        fig.add_trace(go.Scatter(x=g.index, y=q75, line=dict(width=0), showlegend=False, hoverinfo="skip"))
        fig.add_trace(go.Scatter(x=g.index, y=q25, fill="tonexty", line=dict(width=0), hoverinfo="skip",
                                 fillcolor=f"rgba({rgb[0]},{rgb[1]},{rgb[2]},0.15)", showlegend=False))
        fig.add_trace(go.Scatter(x=g.index, y=med, name=LABELS[m], line=dict(color=COLORS[m], width=2.5),
                                 hovertemplate="eval %{x}<br>median %{y:.3g}<extra>" + LABELS[m] + "</extra>"))
    fig.add_trace(go.Scatter(x=[None], y=[None], mode="lines", name="target 0.01",
                             line=dict(color=MUTED, dash="dash")))
    fig.add_hline(y=TARGET, line=dict(color=MUTED, dash="dash"))
    fig.update_yaxes(type="log", dtick=1, exponentformat="power", title="simple regret")
    fig.update_xaxes(title="evaluation")
    st.plotly_chart(base_layout(fig, height=420), use_container_width=True)

    st.markdown("**Final regret of every seed** — hover a dot to see the run.")
    last = d[d.iteration == d.iteration.max()]
    fig = go.Figure()
    for i, m in enumerate(METHODS):
        r = last[last.method == m]
        jitter = np.random.default_rng(i).uniform(-0.18, 0.18, len(r))
        fig.add_trace(go.Scatter(x=i + jitter, y=np.maximum(r.simple_regret, 1e-8), mode="markers",
                                 name=LABELS[m], text=r.run_id,
                                 marker=dict(size=9, color=COLORS[m], opacity=0.8,
                                             line=dict(color="white", width=0.8)),
                                 hovertemplate="run %{text}<br>regret %{y:.3g}<extra></extra>"))
        fig.add_trace(go.Scatter(x=[i - 0.3, i + 0.3], y=[np.median(r.simple_regret)] * 2, mode="lines",
                                 line=dict(color=INK, width=3), showlegend=False, hoverinfo="skip"))
    fig.add_hline(y=TARGET, line=dict(color=MUTED, dash="dash"))
    fig.update_xaxes(tickvals=[0, 1, 2], ticktext=[LABELS[m] for m in METHODS])
    fig.update_yaxes(type="log", dtick=1, exponentformat="power", title="final simple regret")
    st.plotly_chart(base_layout(fig, height=380, showlegend=False), use_container_width=True)
    st.caption("Black line = median.")

    c1, c2 = st.columns(2)
    with c1:
        st.markdown("**Summary table**")
        s = pd.read_csv(os.path.join(paths.RESULTS_DIR, "tables", "summary.csv"))
        s = s[s.problem == problem][["method", "final_regret_mean", "final_regret_std",
                                     "final_regret_median", "success_rate"]]
        s["method"] = s["method"].map(LABELS)
        st.dataframe(s.rename(columns={"final_regret_mean": "mean", "final_regret_std": "std",
                                       "final_regret_median": "median", "success_rate": "success"}),
                     hide_index=True, use_container_width=True,
                     column_config={"mean": st.column_config.NumberColumn(format="%.3g"),
                                    "std": st.column_config.NumberColumn(format="%.3g"),
                                    "median": st.column_config.NumberColumn(format="%.3g"),
                                    "success": st.column_config.NumberColumn(format="percent")})
    with c2:
        st.markdown("**Paired Wilcoxon signed-rank test** (same seeds)")
        w = pd.read_csv(os.path.join(paths.RESULTS_DIR, "tables", "wilcoxon.csv"))
        w = w[w.problem == problem].copy()
        w["comparison"] = w.method_a.map(LABELS) + " vs " + w.method_b.map(LABELS)
        st.dataframe(w[["comparison", "p_value", "median_diff"]], hide_index=True,
                     use_container_width=True,
                     column_config={"p_value": st.column_config.NumberColumn("p-value", format="%.2e"),
                                    "median_diff": st.column_config.NumberColumn("median difference",
                                                                                 format="%.3g")})

# ============================================================== sensitivity
with tab_sens:
    st.markdown("One setting is changed at a time, the others stay at the values of the main "
                "experiments (ξ = 0.01, κ = 2, n_init = 10 / 12). **10 seeds** per setting, "
                "the same seeds as the main experiments.")
    final, summary = load_sensitivity()
    c1, c2 = st.columns(2)
    problem = c1.radio("Problem", ["branin", "hartmann6"], format_func=lab.PROBLEM_LABELS.get,
                       horizontal=True, key="sens_problem")
    study = c2.radio("Setting", ["xi", "kappa", "n_init"], horizontal=True,
                     format_func={"xi": "ξ (EI)", "kappa": "κ (LCB)", "n_init": "initial points"}.get)

    s = summary[(summary.problem == problem) & (summary.study == study)]
    fig = go.Figure()
    values = sorted(s.value.unique())
    pos = {v: i for i, v in enumerate(values)}
    for acq in sorted(s.acquisition.unique()):
        m = ACQ_METHOD[acq]
        off = 0 if s.acquisition.nunique() == 1 else (-0.15 if acq == "ei" else 0.15)
        f = final[(final.problem == problem) & (final.acquisition == acq)]
        for v in values:
            if study == "xi":
                runs = f[np.isclose(f.xi, v) & (f.n_init == lab.DEFAULT_N_INIT[problem])]
            elif study == "kappa":
                runs = f[np.isclose(f.kappa, v) & (f.n_init == lab.DEFAULT_N_INIT[problem])]
            else:
                runs = f[(f.n_init == v) & np.isclose(f.xi, 0.01) & np.isclose(f.kappa, 2.0)]
            x = pos[v] + off + np.random.default_rng(int(v * 1000) % 97).uniform(-0.05, 0.05, len(runs))
            fig.add_trace(go.Scatter(x=x, y=np.maximum(runs.final_regret, 1e-8), mode="markers",
                                     marker=dict(size=7, color=COLORS[m], opacity=0.45), showlegend=False,
                                     text=runs.run_id, hovertemplate="run %{text}<br>%{y:.3g}<extra></extra>"))
        row = s[s.acquisition == acq].sort_values("value")
        xs = [pos[v] + off for v in row.value]
        fig.add_trace(go.Scatter(
            x=xs, y=row.median_regret, mode="lines+markers", name=LABELS[m],
            line=dict(color=COLORS[m], width=2),
            marker=dict(size=12, color=COLORS[m], line=dict(color=INK, width=1.2)),
            error_y=dict(type="data", symmetric=False, color=INK, thickness=1.5, width=0,
                         array=row.q75_regret - row.median_regret,
                         arrayminus=row.median_regret - row.q25_regret),
            customdata=np.column_stack([row.success_rate * 100]),
            hovertemplate="median %{y:.3g}<br>success %{customdata[0]:.0f}%<extra>" + LABELS[m] + "</extra>"))
    default = {"xi": 0.01, "kappa": 2.0, "n_init": lab.DEFAULT_N_INIT[problem]}[study]
    if default in pos:
        fig.add_vrect(x0=pos[default] - 0.4, x1=pos[default] + 0.4, fillcolor="#eeeeee",
                      line_width=0, layer="below", annotation_text="main experiments",
                      annotation_position="top")
    fig.add_hline(y=TARGET, line=dict(color=MUTED, dash="dash"))
    fig.update_xaxes(tickvals=list(range(len(values))), ticktext=[f"{v:g}" for v in values],
                     title={"xi": "ξ", "kappa": "κ", "n_init": "initial LHS points"}[study])
    fig.update_yaxes(type="log", dtick=1, exponentformat="power", title="final simple regret")
    st.plotly_chart(base_layout(fig, height=430), use_container_width=True)
    st.caption("Big marker = median, bar = 25th to 75th percentile, small dots = single seeds, "
               "dashed line = target 0.01.")

    show = s[["acquisition", "value", "median_regret", "q25_regret", "q75_regret", "success_rate",
              "median_evals_to_target"]].copy()
    show["acquisition"] = show.acquisition.map(lambda a: LABELS[ACQ_METHOD[a]])
    st.dataframe(show, hide_index=True, use_container_width=True,
                 column_config={"value": st.column_config.NumberColumn(format="%g"),
                                "median_regret": st.column_config.NumberColumn("median", format="%.3g"),
                                "q25_regret": st.column_config.NumberColumn("Q1", format="%.3g"),
                                "q75_regret": st.column_config.NumberColumn("Q3", format="%.3g"),
                                "success_rate": st.column_config.NumberColumn("success", format="percent"),
                                "median_evals_to_target": st.column_config.NumberColumn(
                                    "median evals to target", format="%.0f")})
    st.info("The best setting depends on the problem: Branin likes more exploration "
            "(ξ = 0.1, κ = 8), on Hartmann-6 a large ξ breaks EI and κ = 2–4 works best for LCB. "
            "With 10 seeds these are trends, not final answers.")

# ================================================================ downloads
with tab_dl:
    st.markdown("All data behind this app. The main results come from the group pipeline "
                "(`experiments/main.py`), the sensitivity data from `bonus/sensitivity.py`.")
    files = [
        ("All runs of the main experiments", os.path.join(paths.RESULTS_DIR, "all_results.csv")),
        ("Summary table", os.path.join(paths.RESULTS_DIR, "tables", "summary.csv")),
        ("Wilcoxon tests", os.path.join(paths.RESULTS_DIR, "tables", "wilcoxon.csv")),
        ("Experiment settings (JSON)", os.path.join(paths.RESULTS_DIR, "run_info.json")),
        ("Sensitivity: all runs", os.path.join(SENS_DIR, "sensitivity_runs.csv")),
        ("Sensitivity: summary", os.path.join(SENS_DIR, "sensitivity_summary.csv")),
    ]
    for label, path in files:
        with open(path, "rb") as fh:
            st.download_button(f"⬇ {label} ({os.path.basename(path)})", fh.read(),
                               file_name=os.path.basename(path), key=path)
