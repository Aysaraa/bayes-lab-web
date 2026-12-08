"""3D Branin surface with the path of a real BO or Random Search run."""

import numpy as np
import plotly.graph_objects as go
import streamlit as st

from bonus import lab, ui
from bonus.ui import COLORS, INK, LABELS, METHODS, MIN_MARK, STAR

ui.page_header(
    "Explore · 3D Landscape",
    "Where does each method look?",
    "Branin has <b>three equally good minima</b> (red diamonds) in long, flat valleys. "
    "Drag to rotate, scroll to zoom, and follow the order in which a method evaluated its points.",
)

with st.container(border=True):
    c1, c2, c3, c4 = st.columns([2.2, 1, 1.4, 1.2], vertical_alignment="bottom")
    shown = c1.segmented_control("Methods", METHODS, selection_mode="multi", default=["bo_ei"],
                                 format_func=LABELS.get, key="land_methods")
    run_id = c2.number_input("Run (seed = 327 + run)", 0, 29, 0, key="land_run")
    view = c3.segmented_control("View", ["3d", "top", "side"], default="3d", required=True,
                                format_func={"3d": "3D", "top": "Top", "side": "Side"}.get, key="land_view")
    log_height = c4.toggle("Log height", value=True, help="Height = log10(f − f* + 1). Branin goes from 0.4 "
                                                          "to about 300; the log makes the valleys visible.")
    show_n = st.slider("Show the first N evaluations", 1, 50, 50, key="land_n")

shown = [m for m in METHODS if m in (shown or [])]
if not shown:
    st.info("Choose at least one method above.")
    st.stop()

p = lab.get_problem("branin")
grid, (g1, g2), true = ui.cached_true_grid("branin", 90)
n = len(g1)

with st.spinner("Running…"):
    runs = {}
    for m in shown:
        runs[m] = (ui.cached_random("branin", int(run_id), 50) if m == "random_search"
                   else ui.cached_bo("branin", m[3:], int(run_id), 50, 10, 0.01, 2.0, None))


def height(v):
    return ui.log_gap(v, p.f_min) if log_height else np.asarray(v)


zs = height(true).reshape(n, n)
lift = 0.025 * (zs.max() - zs.min())  # keeps markers just above the surface

fig = go.Figure()
fig.add_trace(go.Surface(
    x=g1, y=g2, z=zs, colorscale=ui.SEQ_SCALE, opacity=0.95, showscale=False, name="Branin",
    contours=dict(z=dict(show=True, usecolormap=False, color="rgba(255,255,255,0.35)", width=1,
                         start=float(zs.min()), end=float(zs.max()), size=float(zs.max() - zs.min()) / 18)),
    lighting=dict(ambient=0.75, diffuse=0.6, specular=0.05, roughness=0.9),
    hovertemplate="x₁=%{x:.2f}<br>x₂=%{y:.2f}<extra></extra>"))

for m in shown:
    r = runs[m]
    X, y = r["X"][:show_n], r["y"][:show_n]
    k = r["n_init"]
    order = np.arange(1, len(y) + 1)
    fig.add_trace(go.Scatter3d(
        x=X[:, 0], y=X[:, 1], z=height(y) + lift, mode="lines+markers", name=LABELS[m],
        line=dict(color=ui.rgba(COLORS[m], 0.55), width=3),
        marker=dict(size=[6 if i <= k else 4.5 for i in order],
                    symbol=["square" if i <= k else "circle" for i in order],
                    color=COLORS[m], line=dict(color="white", width=1)),
        text=[f"{LABELS[m]} #{i}{' (start point)' if i <= k else ''}<br>f = {v:.3f}" for i, v in zip(order, y)],
        hovertemplate="%{text}<extra></extra>"))
    b = int(np.argmin(y))
    fig.add_trace(go.Scatter3d(x=[X[b, 0]], y=[X[b, 1]], z=[height(y[b]) + 2.5 * lift], mode="markers",
                               name=f"best of {LABELS[m]}", showlegend=False,
                               marker=dict(size=8, color=STAR, line=dict(color=INK, width=2)),
                               hovertemplate=f"best of {LABELS[m]}: f = {y[b]:.4f}<extra></extra>"))

zmin = height(np.full(len(p.x_min), p.f_min))
fig.add_trace(go.Scatter3d(x=p.x_min[:, 0], y=p.x_min[:, 1], z=zmin + lift, mode="markers",
                           name="global minima", marker=dict(symbol="diamond", size=6, color=MIN_MARK),
                           hovertemplate="global minimum f* = 0.398<extra></extra>"))

cameras = {"3d": dict(eye=dict(x=1.45, y=-1.45, z=1.15)),
           "top": dict(eye=dict(x=0, y=0, z=2.3), up=dict(x=0, y=1, z=0)),
           "side": dict(eye=dict(x=0, y=-2.3, z=0.25))}
axis = dict(backgroundcolor="white", gridcolor=ui.GRID, showbackground=True, zerolinecolor=ui.GRID,
            title_font=dict(color=ui.MUTED, size=12))
fig.update_layout(scene=dict(xaxis=dict(title="x₁", **axis), yaxis=dict(title="x₂", **axis),
                             zaxis=dict(title="log10(f − f* + 1)" if log_height else "f(x)", **axis),
                             camera=cameras[view], aspectmode="manual",
                             aspectratio=dict(x=1.25, y=1.25, z=0.65)),
                  uirevision=view)
ui.style(fig, height=640, margin=dict(l=0, r=0, t=30, b=0))

left, right = st.columns([3.1, 1], gap="medium")
with left:
    ui.show(fig, key="land_chart")
with right:
    for m in shown:
        r = runs[m]
        y = r["y"][:show_n]
        X = r["X"][:show_n]
        dist = np.min(np.linalg.norm(p.x_min[:, None, :] - X[None, :, :], axis=2), axis=1)
        near = int(np.sum(dist < 1.0))
        ui.kpis([{"label": LABELS[m], "color": COLORS[m], "value": ui.fmt(y.min() - p.f_min),
                  "sub": f"simple regret after {len(y)} evaluations<br>"
                         f"{near} of 3 minima visited (distance &lt; 1)"}], columns=1)
    ui.note("Squares are the 10 Latin hypercube start points of BO, circles are later points, "
            "the yellow ball is the best point of each method.")
    ui.callout("Random Search spreads its points over the whole box. "
               "BO quickly moves into a valley and spends most of its budget close to a minimum.")

ui.footer()
