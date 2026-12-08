"""Human vs AI: find the minimum of a hidden Branin with the same budget as BO."""

import numpy as np
import plotly.graph_objects as go
from plotly.subplots import make_subplots
import streamlit as st

from bonus import lab
from bonus.ui import COLORS, INK, MUTED, base_layout, cached_bo, cached_true_grid, fmt, log_gap, setup_page

setup_page("Human vs AI", "🎯")
st.title("Human vs AI")
st.markdown("The Branin function is **hidden**. Pick a point with the sliders and evaluate it. "
            "You and Bayesian Optimization (BO-EI) get the **same number of evaluations**. "
            "Whoever finds the lower value wins.")

p = lab.get_problem("branin")
lo, hi = p.bounds[:, 0], p.bounds[:, 1]

with st.sidebar:
    st.header("Game")
    tries = st.slider("Evaluations for each player", 5, 15, 8)
    hint = st.toggle("Hint: show what a GP learns from my points", value=False,
                     help="Fits the same Gaussian Process that BO uses to your own points.")
    new_game = st.button("New game", use_container_width=True)

state = st.session_state
if new_game or "game" not in state or state.game["tries"] != tries:
    game_id = state.game["id"] + 1 if "game" in state else 0
    state.game = {"id": game_id, "tries": tries, "points": []}
game = state.game
pts = game["points"]
done = len(pts) >= tries

# the AI: a real BO run with the same budget (3 LHS points + BO steps)
ai_seed = 100 + game["id"]  # different from the seeds of the main experiments
ai = cached_bo("branin", "ei", ai_seed, tries, 3, 0.01, 2.0, None)

# ------------------------------------------------------------- scoreboard
human_y = [v for _, _, v in pts]
c = st.columns(3)
c[0].metric("Evaluations used", f"{len(pts)} / {tries}")
c[1].metric("Your best value", fmt(min(human_y)) if human_y else "—")
c[2].metric("AI best value", fmt(ai["y"].min()) if done else "hidden until you finish")

# ------------------------------------------------------------- map
grid_n = 60
g1 = np.linspace(lo[0], hi[0], grid_n)
g2 = np.linspace(lo[1], hi[1], grid_n)
A, B = np.meshgrid(g1, g2)

if done:
    fig = make_subplots(rows=1, cols=2, subplot_titles=("You", "AI (BO-EI)"), horizontal_spacing=0.06)
    grid, (t1, t2), true = cached_true_grid("branin", 80)
    z = log_gap(true, p.f_min).reshape(len(t2), len(t1))
    for col in (1, 2):
        fig.add_trace(go.Contour(x=t1, y=t2, z=z, colorscale="Viridis", showscale=False, ncontours=25,
                                 line=dict(width=0.3), hoverinfo="skip"), 1, col)
        fig.add_trace(go.Scatter(x=p.x_min[:, 0], y=p.x_min[:, 1], mode="markers", name="global minima",
                                 showlegend=(col == 1), marker=dict(symbol="x", size=12, color="#e8384f")), 1, col)
    hx = np.array([[a, b] for a, b, _ in pts])
    fig.add_trace(go.Scatter(x=hx[:, 0], y=hx[:, 1], mode="markers+text", name="your points",
                             text=[str(i + 1) for i in range(len(pts))], textposition="top center",
                             textfont=dict(color="white"),
                             marker=dict(size=11, color="#f47230", line=dict(color="white", width=1))), 1, 1)
    X = ai["X"]
    fig.add_trace(go.Scatter(x=X[:, 0], y=X[:, 1], mode="markers+text", name="AI points",
                             text=[str(i + 1) for i in range(len(X))], textposition="top center",
                             textfont=dict(color="white"),
                             marker=dict(size=11, color=COLORS["bo_ei"], line=dict(color="white", width=1))), 1, 2)
    for col in (1, 2):
        fig.update_xaxes(range=[lo[0], hi[0]], title_text="x₁", row=1, col=col)
        fig.update_yaxes(range=[lo[1], hi[1]], row=1, col=col)
    st.plotly_chart(base_layout(fig, height=520), use_container_width=True)

    h, a = min(human_y), float(ai["y"].min())
    if abs(h - a) < 1e-3:
        st.success(f"Draw! Both found about {fmt(h)} (the minimum is {fmt(p.f_min)}).")
    elif h < a:
        st.balloons()
        st.success(f"You win: {fmt(h)} vs {fmt(a)}. The minimum is {fmt(p.f_min)}.")
    else:
        st.error(f"The AI wins: {fmt(a)} vs your {fmt(h)}. The minimum is {fmt(p.f_min)}.")
    st.markdown(
        f"The AI started with **3 Latin hypercube points** and then used the GP and Expected "
        f"Improvement for the other {tries - 3} points. It never saw the map above. "
        "Press **New game** to play again with a different AI start."
    )
else:
    left, right = st.columns([3, 1])
    with right:
        st.markdown("**Choose your next point**")
        x1 = st.slider("x₁", float(lo[0]), float(hi[0]), 2.5, 0.05, key=f"x1_{game['id']}")
        x2 = st.slider("x₂", float(lo[1]), float(hi[1]), 7.5, 0.05, key=f"x2_{game['id']}")
        if st.button("🎯 Evaluate f(x₁, x₂)", type="primary", use_container_width=True):
            x = np.array([x1, x2])
            pts.append((x1, x2, p(x)))
            st.rerun()
        if pts:
            st.markdown("**Your evaluations**")
            st.dataframe({"x₁": [a for a, _, _ in pts], "x₂": [b for _, b, _ in pts],
                          "f": human_y}, hide_index=True, use_container_width=True)

    fig = go.Figure()
    if hint and len(pts) >= 2:
        hx = np.array([[a, b] for a, b, _ in pts])
        grid = np.column_stack([A.ravel(), B.ravel()])
        mean, _ = lab.gp_on_points("branin", hx, np.array(human_y), grid)
        fig.add_trace(go.Contour(x=g1, y=g2, z=log_gap(mean, p.f_min).reshape(grid_n, grid_n),
                                 colorscale="Viridis", opacity=0.6, showscale=False, ncontours=20,
                                 line=dict(width=0.3), hoverinfo="skip"))
    if pts:
        hx = np.array([[a, b] for a, b, _ in pts])
        fig.add_trace(go.Scatter(x=hx[:, 0], y=hx[:, 1], mode="markers+text", name="your points",
                                 text=[f"{v:.2f}" for v in human_y], textposition="top center",
                                 marker=dict(size=13, color="#f47230", line=dict(color=INK, width=1)),
                                 textfont=dict(color=INK, size=13), hoverinfo="skip"))
    # preview of the point chosen with the sliders
    fig.add_trace(go.Scatter(x=[x1], y=[x2], mode="markers", name="next point",
                             marker=dict(symbol="cross-thin", size=22, line=dict(color=INK, width=2))))
    fig.add_vline(x=x1, line=dict(color=MUTED, width=1, dash="dot"))
    fig.add_hline(y=x2, line=dict(color=MUTED, width=1, dash="dot"))
    fig.update_xaxes(range=[lo[0] - 0.3, hi[0] + 0.3], title="x₁")
    fig.update_yaxes(range=[lo[1] - 0.3, hi[1] + 0.3], title="x₂")
    left.plotly_chart(base_layout(fig, height=540), use_container_width=True)
    left.caption("Numbers next to your points are the function values (lower is better). "
                 + ("Colors: the GP prediction from your points (darker = lower)."
                    if hint and len(pts) >= 2 else ""))
