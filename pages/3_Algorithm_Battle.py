"""Algorithm Battle: BO-EI, BO-LCB and Random Search with the same seed and budget."""

import time

import numpy as np
import plotly.graph_objects as go
from plotly.subplots import make_subplots
import streamlit as st

from bonus import lab
from bonus.ui import (COLORS, INK, LABELS, MUTED, base_layout, cached_bo, cached_random,
                      cached_true_grid, fmt, log_gap, setup_page)

METHODS = ["random_search", "bo_ei", "bo_lcb"]

setup_page("Algorithm Battle", "⚔️")
st.title("Algorithm Battle")
st.markdown("All three methods get the **same seed** and the **same number of evaluations**. "
            "BO starts from LHS points that count toward the budget; Random Search samples uniformly.")

with st.sidebar:
    st.header("Settings")
    problem = st.radio("Problem", ["branin", "hartmann6"], format_func=lab.PROBLEM_LABELS.get)
    run_id = st.number_input("Run (seed = 327 + run)", 0, 29, 0)
    if problem == "hartmann6":
        st.warning("Hartmann-6 takes about a minute (two BO runs with 100 evaluations).")

budget = lab.DEFAULT_BUDGET[problem]
n_init = lab.DEFAULT_N_INIT[problem]
p = lab.get_problem(problem)

if "battle" not in st.session_state:
    st.session_state.battle = None

if st.button("⚔️ Start battle", type="primary"):
    results, times = {}, {}
    with st.status("Running the three methods...", expanded=True) as status:
        for m in METHODS:
            st.write(f"{LABELS[m]}...")
            t0 = time.perf_counter()
            if m == "random_search":
                results[m] = cached_random(problem, int(run_id), budget)
            else:
                results[m] = cached_bo(problem, m[3:], int(run_id), budget, n_init, 0.01, 2.0, None)
            times[m] = time.perf_counter() - t0
        status.update(label="Done", state="complete", expanded=False)
    st.session_state.battle = dict(problem=problem, run_id=int(run_id), results=results, times=times)

battle = st.session_state.battle
if battle is None or battle["problem"] != problem or battle["run_id"] != int(run_id):
    st.info("Press **Start battle** to run the three methods with these settings.")
    st.stop()

results = battle["results"]

# ------------------------------------------------------------- scoreboard
finals = {m: float(results[m]["simple_regret"][-1]) for m in METHODS}
winner = min(finals, key=finals.get)
cols = st.columns(3)
for col, m in zip(cols, METHODS):
    r = results[m]
    hit = np.flatnonzero(r["simple_regret"] < 0.01)
    col.markdown(f"#### {'🏆 ' if m == winner else ''}{LABELS[m]}")
    col.metric("Final simple regret", fmt(finals[m]))
    col.metric("Evaluations to regret < 0.01", str(hit[0] + 1) if len(hit) else "not reached")
    col.caption(f"Wall time on this machine: {battle['times'][m]:.1f} s (cached runs are instant)")

# ------------------------------------------------------------- convergence
fig = go.Figure()
it = np.arange(1, budget + 1)
for m in METHODS:
    fig.add_trace(go.Scatter(x=it, y=np.maximum(results[m]["simple_regret"], 1e-8), name=LABELS[m],
                             line=dict(color=COLORS[m], width=2.5, shape="hv"),
                             hovertemplate="eval %{x}<br>regret %{y:.3g}<extra>" + LABELS[m] + "</extra>"))
fig.add_vline(x=n_init + 0.5, line=dict(color=MUTED, dash="dot"),
              annotation_text="end of LHS start", annotation_position="top right")
fig.add_trace(go.Scatter(x=[None], y=[None], mode="lines", name="target 0.01",
                         line=dict(color=MUTED, dash="dash")))
fig.add_hline(y=0.01, line=dict(color=MUTED, dash="dash"))
fig.update_yaxes(type="log", dtick=1, exponentformat="power", title="simple regret (best so far − f*)")
fig.update_xaxes(title="evaluation")
st.plotly_chart(base_layout(fig, height=420, hovermode="x unified"), use_container_width=True)

# ------------------------------------------------------------- where they looked
if problem == "branin":
    st.subheader("Where did each method look?")
    grid, (g1, g2), true = cached_true_grid("branin", 80)
    z = log_gap(true, p.f_min).reshape(len(g2), len(g1))
    fig2 = make_subplots(rows=1, cols=3, subplot_titles=[LABELS[m] for m in METHODS],
                         horizontal_spacing=0.04)
    for c, m in enumerate(METHODS, start=1):
        X = results[m]["X"]
        k = results[m]["n_init"]
        fig2.add_trace(go.Contour(x=g1, y=g2, z=z, colorscale="Greys", reversescale=True, showscale=False,
                                  ncontours=20, line=dict(width=0.3), opacity=0.55, hoverinfo="skip"), 1, c)
        if k:
            fig2.add_trace(go.Scatter(x=X[:k, 0], y=X[:k, 1], mode="markers", name="LHS start",
                                      showlegend=(c == 2),
                                      marker=dict(symbol="square", size=8, color="white",
                                                  line=dict(color=INK, width=1.2))), 1, c)
        fig2.add_trace(go.Scatter(x=X[k:, 0], y=X[k:, 1], mode="markers", showlegend=False,
                                  marker=dict(size=8, color=COLORS[m], line=dict(color="white", width=0.8)),
                                  hovertemplate="x=(%{x:.2f}, %{y:.2f})<extra></extra>"), 1, c)
        fig2.add_trace(go.Scatter(x=p.x_min[:, 0], y=p.x_min[:, 1], mode="markers", name="global minima",
                                  showlegend=(c == 1),
                                  marker=dict(symbol="x", size=11, color="#e8384f")), 1, c)
        fig2.update_xaxes(title_text="x₁", row=1, col=c)
    fig2.update_yaxes(title_text="x₂", row=1, col=1)
    st.plotly_chart(base_layout(fig2, height=430), use_container_width=True)
    st.caption("BO puts most of its points close to the minima; Random Search spreads them over the whole box.")

st.info("One seed can be lucky or unlucky. The **Research** page shows the same comparison over 30 seeds.")
