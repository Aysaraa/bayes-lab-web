"""Algorithm Battle: BO-EI, BO-LCB and Random Search with the same seed and budget."""

import time

import numpy as np
import plotly.graph_objects as go
from plotly.subplots import make_subplots
import streamlit as st

from bonus import lab, ui
from bonus.ui import COLORS, INK, LABELS, METHODS, MIN_MARK, MUTED

TARGET = 0.01

ui.page_header(
    "Compare · Algorithm Battle",
    "Three methods, one seed, one budget",
    "All methods get the <b>same random seed</b> and the <b>same number of evaluations</b>. "
    "BO's Latin hypercube start points count toward its budget.",
)

with st.container(border=True):
    c1, c2, c3 = st.columns([1.6, 1, 1.2], vertical_alignment="bottom")
    problem = c1.segmented_control("Problem", ["branin", "hartmann6"], default="branin", required=True,
                                   format_func={"branin": "Branin 2D", "hartmann6": "Hartmann-6 6D"}.get,
                                   key="bat_problem")
    run_id = c2.number_input("Run (seed = 327 + run)", 0, 29, 0, key="bat_run")
    start = c3.button("Start battle", icon=":material/sports_score:", type="primary", use_container_width=True)
    if problem == "hartmann6":
        ui.note("100 evaluations for each method (12 of them are BO start points). The first run needs "
                "about a minute because of the two BO runs; after that the result is cached.")
    else:
        ui.note("50 evaluations for each method (10 of them are BO start points).")

budget = lab.DEFAULT_BUDGET[problem]
n_init = lab.DEFAULT_N_INIT[problem]
p = lab.get_problem(problem)
key = (problem, int(run_id))

if start:
    results = {}
    with st.status("Running the three methods…", expanded=True) as status:
        for m in METHODS:
            st.write(f"{LABELS[m]}…")
            results[m] = (ui.cached_random(problem, int(run_id), budget) if m == "random_search"
                          else ui.cached_bo(problem, m[3:], int(run_id), budget, n_init, 0.01, 2.0, None))
        status.update(label="All three runs are done", state="complete", expanded=False)
    st.session_state.battle = {"key": key, "results": results, "replay": True}

battle = st.session_state.get("battle")
if not battle or battle["key"] != key:
    ui.callout("Choose a problem and a run, then press <b>Start battle</b>. "
               "The race is replayed evaluation by evaluation.")
    ui.footer()
    st.stop()

results = battle["results"]
regret = {m: np.maximum(results[m]["simple_regret"], 1e-8) for m in METHODS}
it = np.arange(1, budget + 1)

score_box = st.empty()
chart_box = st.empty()


def scoreboard(t):
    now = {m: float(regret[m][t - 1]) for m in METHODS}
    leader = min(now, key=now.get)
    items = []
    for m in METHODS:
        hit = np.flatnonzero(regret[m][:t] < TARGET)
        items.append({"label": LABELS[m], "color": COLORS[m], "value": ui.fmt(now[m]),
                      "sub": ("🏆 leading · " if m == leader else "")
                      + (f"target reached at evaluation {hit[0] + 1}" if len(hit) else "target not reached"),
                      "win": m == leader})
    with score_box.container():
        ui.kpis(items)


def race_figure(t):
    fig = go.Figure()
    for m in METHODS:
        fig.add_trace(go.Scatter(x=it[:t], y=regret[m][:t], name=LABELS[m],
                                 line=dict(color=COLORS[m], width=2.6, shape="hv"),
                                 hovertemplate="evaluation %{x}<br>regret %{y:.3g}<extra>" + LABELS[m] + "</extra>"))
        fig.add_trace(go.Scatter(x=[it[t - 1]], y=[regret[m][t - 1]], mode="markers", showlegend=False,
                                 marker=dict(size=9, color=COLORS[m], line=dict(color="white", width=2)),
                                 hoverinfo="skip"))
    fig.add_vrect(x0=0.5, x1=n_init + 0.5, fillcolor=ui.SURFACE_2, line_width=0, layer="below")
    fig.add_annotation(x=(n_init + 1) / 2, y=0.02, yref="paper", text="BO start<br>points", showarrow=False,
                       yanchor="bottom", font=dict(size=11, color=MUTED))
    fig.add_hline(y=TARGET, line=dict(color=MUTED, width=1, dash="dot"))
    fig.add_annotation(x=1, xref="paper", y=np.log10(TARGET), text="target 0.01", showarrow=False,
                       xanchor="right", yshift=9, font=dict(size=11, color=MUTED))
    ymin = min(float(np.min(regret[m])) for m in METHODS)
    ymax = max(float(np.max(regret[m])) for m in METHODS)
    ui.log_axis(fig, "simple regret (log scale)", range=[np.log10(ymin) - 0.3, np.log10(ymax) + 0.3])
    fig.update_xaxes(title="number of function evaluations", range=[0.5, budget + 0.5])
    return ui.style(fig, height=420, hovermode="x unified")


if battle.get("replay"):
    battle["replay"] = False
    for t in list(range(1, budget + 1, max(1, budget // 50))) + [budget]:
        scoreboard(t)
        ui.show(race_figure(t), key=f"race_{t}_{time.time_ns()}", container=chart_box)
        time.sleep(0.05)
else:
    scoreboard(budget)
    ui.show(race_figure(budget), key="race_final", container=chart_box)

finals = {m: float(regret[m][-1]) for m in METHODS}
winner = min(finals, key=finals.get)
loser = max(finals, key=finals.get)
ui.callout(f"{ui.chip(winner)} wins this run with a final regret of <b>{ui.fmt(finals[winner])}</b> — "
           f"{finals[loser] / finals[winner]:,.0f}× lower than {LABELS[loser]}. "
           "One seed can be lucky or unlucky: the <b>Research</b> page shows all 30 seeds.")

# ------------------------------------------------------------------ where they looked
if problem == "branin":
    ui.section("Where did each method look?",
               "White squares: BO start points. Colored dots: the other evaluations. Red crosses: the three minima.")
    grid, (g1, g2), true = ui.cached_true_grid("branin", 80)
    z = ui.log_gap(true, p.f_min).reshape(len(g2), len(g1))
    fig2 = make_subplots(rows=1, cols=3, subplot_titles=[LABELS[m] for m in METHODS],
                         horizontal_spacing=0.03, shared_yaxes=True)
    for c, m in enumerate(METHODS, start=1):
        X = results[m]["X"]
        k = results[m]["n_init"]
        fig2.add_trace(go.Contour(x=g1, y=g2, z=z, colorscale=ui.SEQ_SCALE, showscale=False, ncontours=20,
                                  line=dict(width=0.3, color="rgba(255,255,255,0.4)"), opacity=0.75,
                                  hoverinfo="skip"), 1, c)
        if k:
            fig2.add_trace(go.Scatter(x=X[:k, 0], y=X[:k, 1], mode="markers", name="start points",
                                      showlegend=False, marker=dict(symbol="square", size=8, color="white",
                                                                    line=dict(color=INK, width=1.4)),
                                      hovertemplate="start point<extra></extra>"), 1, c)
        fig2.add_trace(go.Scatter(x=X[k:, 0], y=X[k:, 1], mode="markers", showlegend=False,
                                  marker=dict(size=8, color=COLORS[m], line=dict(color="white", width=1)),
                                  hovertemplate="x = (%{x:.2f}, %{y:.2f})<extra></extra>"), 1, c)
        fig2.add_trace(go.Scatter(x=p.x_min[:, 0], y=p.x_min[:, 1], mode="markers", showlegend=False,
                                  marker=dict(symbol="x-thin", size=12, line=dict(color=MIN_MARK, width=2.5)),
                                  hoverinfo="skip"), 1, c)
        fig2.update_xaxes(title_text="x₁", row=1, col=c, showgrid=False, range=[g1[0], g1[-1]])
        fig2.update_yaxes(row=1, col=c, showgrid=False, range=[g2[0], g2[-1]])
    fig2.update_yaxes(title_text="x₂", row=1, col=1)
    fig2.update_annotations(font=dict(size=13, color=INK))
    ui.show(ui.style(fig2, height=400, margin=dict(l=8, r=8, t=40, b=8)), key="bat_maps")

ui.footer()
