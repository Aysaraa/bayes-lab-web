"""3D Branin surface with the path of a real BO or Random Search run."""

import numpy as np
import plotly.graph_objects as go
import streamlit as st

from bonus import lab
from bonus.ui import COLORS, INK, LABELS, base_layout, cached_bo, cached_random, cached_true_grid, fmt, log_gap, setup_page

setup_page("3D Landscape", "🏔️")
st.title("3D Optimization Landscape")
st.markdown("The Branin function has **three global minima** (red diamonds). Rotate the surface "
            "with the mouse and follow the order in which a method evaluated its points.")

with st.sidebar:
    st.header("Settings")
    method = st.radio("Method", ["bo_ei", "bo_lcb", "random_search"], format_func=LABELS.get)
    run_id = st.number_input("Run (seed = 327 + run)", 0, 29, 0)
    log_height = st.toggle("Log height  log10(f − f* + 1)", value=True,
                           help="Branin goes from 0.4 to about 300. With log height the "
                                "valleys with the minima are easier to see.")
    show_n = st.slider("Show first N evaluations", 1, 50, 50)

p = lab.get_problem("branin")
grid, (g1, g2), true = cached_true_grid("branin", 90)
n = len(g1)

with st.spinner("Running..."):
    if method == "random_search":
        run = cached_random("branin", int(run_id), 50)
    else:
        run = cached_bo("branin", method[3:], int(run_id), 50, 10, 0.01, 2.0, None)


def height(v):
    return log_gap(v, p.f_min) if log_height else np.asarray(v)


X = run["X"][:show_n]
y = run["y"][:show_n]
z_points = height(y)
lift = 0.03 * (height(true).max() - height(true).min())  # keep points just above the surface

fig = go.Figure()
fig.add_trace(go.Surface(x=g1, y=g2, z=height(true).reshape(n, n), colorscale="Viridis",
                         opacity=0.88, showscale=False, name="Branin",
                         contours=dict(z=dict(show=True, usecolormap=True, project_z=True, width=1)),
                         hovertemplate="x₁=%{x:.2f}<br>x₂=%{y:.2f}<extra></extra>"))
n_init = run["n_init"]
order = np.arange(1, len(y) + 1)
fig.add_trace(go.Scatter3d(
    x=X[:, 0], y=X[:, 1], z=z_points + lift, mode="lines+markers", name=LABELS[method],
    line=dict(color=COLORS[method], width=4),
    marker=dict(size=[7 if i <= n_init else 5 for i in order],
                symbol=["square" if i <= n_init else "circle" for i in order],
                color=order, colorscale=[[0, "#ffffff"], [1, COLORS[method]]],
                line=dict(color=INK, width=1)),
    text=[f"#{i}{' (LHS)' if i <= n_init else ''}<br>f = {v:.3f}" for i, v in zip(order, y)],
    hovertemplate="%{text}<extra></extra>"))
zmin_true = height(np.full(len(p.x_min), p.f_min))
fig.add_trace(go.Scatter3d(x=p.x_min[:, 0], y=p.x_min[:, 1], z=zmin_true + lift, mode="markers",
                           name="global minima", marker=dict(symbol="diamond", size=6, color="#e8384f")))
best = int(np.argmin(y))
fig.add_trace(go.Scatter3d(x=[X[best, 0]], y=[X[best, 1]], z=[z_points[best] + 2 * lift],
                           mode="markers", name="best found",
                           marker=dict(size=9, color="#ffd23f", line=dict(color=INK, width=2))))
base_layout(fig, height=650)
fig.update_layout(scene=dict(xaxis_title="x₁", yaxis_title="x₂",
                             zaxis_title="log10(f − f* + 1)" if log_height else "f(x)",
                             camera=dict(eye=dict(x=1.5, y=-1.5, z=1.3)),
                             aspectmode="manual", aspectratio=dict(x=1.2, y=1.2, z=0.7)))

left, right = st.columns([3, 1])
left.plotly_chart(fig, use_container_width=True)
with right:
    st.metric("Evaluations shown", f"{len(y)} / 50")
    st.metric("Best value", fmt(y.min()))
    st.metric("Simple regret", fmt(y.min() - p.f_min))
    near = np.min(np.linalg.norm(p.x_min[:, None, :] - X[None, :, :], axis=2), axis=1)
    st.markdown("**Distance of the closest point to each minimum**")
    for (a, b), d in zip(p.x_min, near):
        st.markdown(f"({a:.2f}, {b:.2f}) → {d:.2f}")
    if method != "random_search":
        st.caption("Squares are the 10 LHS start points. After them, the color gets darker with every BO step.")
