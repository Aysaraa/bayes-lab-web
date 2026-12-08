"""Live GP: the GP and the acquisition function in every BO iteration."""

import time

import numpy as np
import plotly.graph_objects as go
from plotly.subplots import make_subplots
import streamlit as st

from bonus import lab
from bonus.ui import COLORS, INK, MUTED, base_layout, cached_bo, fmt, log_gap, setup_page

setup_page("Live GP", "📈")
st.title("Live Gaussian Process")
st.markdown("Step through a real BO run. In every iteration the GP is fitted again, "
            "the acquisition function is computed from it and the best point is evaluated.")

# ----------------------------------------------------------------- settings
with st.sidebar:
    st.header("Settings")
    problem = st.radio("Problem", ["forrester", "branin"], format_func=lab.PROBLEM_LABELS.get)
    acq = st.radio("Acquisition", ["ei", "lcb"], format_func=lambda a: "Expected Improvement" if a == "ei" else "Lower Confidence Bound")
    if acq == "ei":
        xi = st.select_slider("ξ (exploration of EI)", [0.0, 0.001, 0.01, 0.1, 1.0], value=0.01)
        kappa = 2.0
    else:
        kappa = st.select_slider("κ (exploration of LCB)", [0.5, 1.0, 2.0, 4.0, 8.0], value=2.0)
        xi = 0.01
    run_id = st.number_input("Run (seed = 327 + run)", 0, 29, 0)
    budget = st.slider("Budget (evaluations)", 8, 30 if problem == "forrester" else 60,
                       lab.DEFAULT_BUDGET[problem])
    n_init = st.slider("Initial LHS points", 2, 15, lab.DEFAULT_N_INIT[problem])
    length_scale = st.select_slider(
        "GP length scale (inputs scaled to [0, 1])", [0.05, 0.1, 0.2, 0.5, 1.0],
        value=0.2 if problem == "forrester" else 1.0)
    st.caption("Branin defaults are the settings of the main experiments "
               "(length scale 1.0). The 1D example uses 0.2: with 1.0 the GP "
               "is too smooth for this wiggly function and σ is almost zero.")

if n_init >= budget:
    st.error("The budget must be larger than the number of initial points.")
    st.stop()

grid_n = 300 if problem == "forrester" else 70
with st.spinner("Running Bayesian Optimization..."):
    run = cached_bo(problem, acq, int(run_id), budget, n_init, xi, kappa, grid_n, length_scale)
frames = run["frames"]
p = lab.get_problem(problem)

# ------------------------------------------------------------- figures


def figure_1d(fr):
    x = run["axes"][0]
    mean, std = fr["mean"], fr["std"]
    fig = make_subplots(rows=2, cols=1, shared_xaxes=True, vertical_spacing=0.08,
                        row_heights=[0.66, 0.34],
                        subplot_titles=("Gaussian Process", "Expected Improvement" if acq == "ei"
                                        else f"Lower bound μ − {kappa:g}σ (minimized)"))
    fig.add_trace(go.Scatter(x=x, y=mean + 2 * std, line=dict(width=0), hoverinfo="skip",
                             showlegend=False), 1, 1)
    fig.add_trace(go.Scatter(x=x, y=mean - 2 * std, fill="tonexty", line=dict(width=0),
                             fillcolor="rgba(37,125,224,0.15)", name="μ ± 2σ", hoverinfo="skip"), 1, 1)
    fig.add_trace(go.Scatter(x=x, y=run["true"], line=dict(color=MUTED, dash="dash", width=1.5),
                             name="true f (hidden from BO)"), 1, 1)
    fig.add_trace(go.Scatter(x=x, y=mean, line=dict(color=COLORS["bo_" + acq], width=2.5),
                             name="GP mean μ"), 1, 1)
    X, y = fr["X"][:, 0], fr["y"]
    fig.add_trace(go.Scatter(x=X[:n_init], y=y[:n_init], mode="markers", name="LHS points",
                             marker=dict(symbol="square", size=10, color="#f47230",
                                         line=dict(color="white", width=1))), 1, 1)
    fig.add_trace(go.Scatter(x=X[n_init:], y=y[n_init:], mode="markers", name="BO points",
                             marker=dict(size=10, color=INK, line=dict(color="white", width=1))), 1, 1)
    fig.add_trace(go.Scatter(x=[fr["x_next"][0]], y=[fr["y_next"]], mode="markers", name="next point",
                             marker=dict(symbol="star", size=18, color="#ffd23f",
                                         line=dict(color=INK, width=1.2))), 1, 1)
    fig.add_trace(go.Scatter(x=x, y=fr["acq"], line=dict(color=COLORS["bo_" + acq], width=2),
                             fill="tozeroy" if acq == "ei" else None,
                             fillcolor="rgba(37,125,224,0.12)", showlegend=False), 2, 1)
    fig.add_vline(x=fr["x_next"][0], line=dict(color=INK, width=1, dash="dot"))
    lo, hi = run["true"].min(), run["true"].max()
    fig.update_yaxes(range=[lo - 0.25 * (hi - lo), hi + 0.15 * (hi - lo)], row=1, col=1)
    fig.update_xaxes(title_text="x", row=2, col=1)
    return base_layout(fig, height=600)


def figure_2d(fr):
    g1, g2 = run["axes"]
    n = len(g1)
    fig = make_subplots(rows=1, cols=3, horizontal_spacing=0.06,
                        subplot_titles=("True Branin (hidden from BO)", "GP mean μ",
                                        "Expected Improvement" if acq == "ei" else f"μ − {kappa:g}σ"))
    zt = log_gap(run["true"], p.f_min).reshape(n, n)
    zm = log_gap(fr["mean"], p.f_min).reshape(n, n)
    zmax = float(zt.max())
    for col, z in [(1, zt), (2, zm)]:
        fig.add_trace(go.Contour(x=g1, y=g2, z=z, colorscale="Viridis", zmin=0, zmax=zmax,
                                 ncontours=25, line=dict(width=0.3), showscale=(col == 2),
                                 colorbar=dict(title="f and μ<br>log10(f−f*+1)", x=1.01, len=0.9, thickness=12),
                                 hoverinfo="skip"), 1, col)
    za = fr["acq"].reshape(n, n)
    fig.add_trace(go.Heatmap(x=g1, y=g2, z=za, colorscale="Blues" if acq == "ei" else "Viridis",
                             showscale=False, hoverinfo="skip"), 1, 3)
    X, y = fr["X"], fr["y"]
    for col in [1, 2, 3]:
        fig.add_trace(go.Scatter(x=X[:n_init, 0], y=X[:n_init, 1], mode="markers", name="LHS points",
                                 showlegend=(col == 1),
                                 marker=dict(symbol="square", size=8, color="#f47230",
                                             line=dict(color="white", width=1))), 1, col)
        fig.add_trace(go.Scatter(x=X[n_init:, 0], y=X[n_init:, 1], mode="markers", name="BO points",
                                 showlegend=(col == 1),
                                 marker=dict(size=8, color="white", line=dict(color=INK, width=1.2))), 1, col)
        fig.add_trace(go.Scatter(x=[fr["x_next"][0]], y=[fr["x_next"][1]], mode="markers",
                                 name="next point", showlegend=(col == 1),
                                 marker=dict(symbol="star", size=17, color="#ffd23f",
                                             line=dict(color=INK, width=1.2))), 1, col)
    fig.add_trace(go.Scatter(x=p.x_min[:, 0], y=p.x_min[:, 1], mode="markers", name="global minima",
                             marker=dict(symbol="x", size=10, color="#e8384f")), 1, 1)
    for col in [1, 2, 3]:
        fig.update_xaxes(title_text="x₁", range=[g1[0], g1[-1]], row=1, col=col)
        fig.update_yaxes(range=[g2[0], g2[-1]], row=1, col=col)
    fig.update_yaxes(title_text="x₂", row=1, col=1)
    return base_layout(fig, height=470)


def draw(k, chart_box, info_box):
    fr = frames[k]
    fig = figure_1d(fr) if problem == "forrester" else figure_2d(fr)
    chart_box.plotly_chart(fig, use_container_width=True, key=f"chart_{k}_{time.time()}")
    i = n_init + k  # number of points before this step
    best_before = float(np.min(fr["y"]))
    with info_box.container():
        c = st.columns(4)
        c[0].metric("Evaluation", f"{i + 1} / {budget}")
        c[1].metric("Best value so far", fmt(min(best_before, fr["y_next"])))
        c[2].metric("Simple regret", fmt(min(best_before, fr["y_next"]) - p.f_min))
        c[3].metric("New point value", fmt(fr["y_next"]),
                    "new best" if fr["y_next"] < best_before else "no improvement",
                    delta_color="normal" if fr["y_next"] < best_before else "off")


# ------------------------------------------------------------- controls
if not frames:
    st.info("No BO iterations: the whole budget was used by the initial points.")
    st.stop()

top = st.columns([3, 1])
with top[0]:
    k = st.slider("Iteration", 1, len(frames), 1, key="iter") - 1
with top[1]:
    st.write("")
    play = st.button("▶ Play from here", use_container_width=True)

info_box = st.empty()
chart_box = st.empty()

if play:
    for j in range(k, len(frames)):
        draw(j, chart_box, info_box)
        time.sleep(0.5 if problem == "forrester" else 0.7)
else:
    draw(k, chart_box, info_box)

with st.expander("What am I looking at?", expanded=False):
    st.markdown(
        f"""
- The **GP** only knows the points that were evaluated. Close to these points σ is small,
  far away from them σ is large.
- The **{'Expected Improvement' if acq == 'ei' else 'Lower Confidence Bound'}** is computed from μ and σ.
  {'EI is large where μ is low (exploitation) or σ is large (exploration). ξ adds extra exploration.'
   if acq == 'ei' else 'LCB is low where μ is low or σ is large; a larger κ gives more weight to σ (exploration).'}
- The **star** is the point BO evaluates next: the {'maximum of EI' if acq == 'ei' else 'minimum of the lower bound'}
  (found with 10 000 random candidates and L-BFGS-B, same as in the main experiments).
- Branin colors use log10(f − f* + 1) so that the flat valleys are visible.
"""
    )
