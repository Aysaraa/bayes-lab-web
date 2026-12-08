"""Human vs AI: find the minimum of a hidden Branin with the same budget as BO."""

import numpy as np
import pandas as pd
import plotly.graph_objects as go
from plotly.subplots import make_subplots
import streamlit as st

from bonus import lab, ui
from bonus.ui import COLORS, INK, MIN_MARK, MUTED

AI_N_INIT = 3  # Latin hypercube start points of the AI, the rest are BO-EI steps

ui.page_header(
    "Compare · Human vs AI",
    "Can you beat Bayesian Optimization?",
    "The Branin function is <b>hidden</b>. Choose a point, evaluate it and look at the value you get. "
    "You and BO-EI get the <b>same number of evaluations</b>; the lower best value wins.",
)

p = lab.get_problem("branin")
lo, hi = p.bounds[:, 0], p.bounds[:, 1]
state = st.session_state

# ------------------------------------------------------------------ game settings
with st.container(border=True):
    c1, c2, c3 = st.columns([1.6, 1.4, 1], vertical_alignment="bottom")
    tries = c1.segmented_control("Evaluations for each player", [5, 8, 10, 15], default=8, required=True,
                                 key="hva_tries")
    hint = c2.toggle("Hint: show what a GP learns from my points", value=False,
                     help="Fits the same Gaussian Process that BO uses to your own points. "
                          "This is exactly the information the AI uses.")
    new_game = c3.button("New game", icon=":material/restart_alt:", use_container_width=True)

if new_game or "game" not in state or state.game["tries"] != tries:
    game_id = state.game["id"] + 1 if "game" in state else 0
    state.game = {"id": game_id, "tries": tries, "points": []}
game = state.game
pts = game["points"]
done = len(pts) >= tries
human_y = [v for _, _, v in pts]

# the AI is a real BO-EI run with the same budget; its seeds differ from the main experiments
ai = ui.cached_bo("branin", "ei", 100 + game["id"], tries, AI_N_INIT, 0.01, 2.0, None)
ai_best = float(ai["y"].min())


def pips(n_used, n_total):
    cells = "".join(f'<div class="bl-pip{" on" if i < n_used else ""}"></div>' for i in range(n_total))
    return f'<div class="bl-pips">{cells}</div>'


def minima(fig, **where):
    fig.add_trace(go.Scatter(x=p.x_min[:, 0], y=p.x_min[:, 1], mode="markers", name="global minima",
                             marker=dict(symbol="x-thin", size=13, line=dict(color=MIN_MARK, width=2.5)),
                             hovertemplate="global minimum f* = 0.398<extra></extra>",
                             showlegend=where.pop("legend", True)), **where)


# ================================================================== playing
if not done:
    left, right = st.columns([2.4, 1], gap="medium")
    with right:
        with st.container(border=True):
            st.html(f'<div class="bl-card-title">Your move</div>{pips(len(pts), tries)}'
                    f'<div class="bl-note">{len(pts)} of {tries} evaluations used</div>')
            x1 = st.slider("x₁", float(lo[0]), float(hi[0]), 2.5, 0.05, key=f"x1_{game['id']}")
            x2 = st.slider("x₂", float(lo[1]), float(hi[1]), 7.5, 0.05, key=f"x2_{game['id']}")
            if st.button("Evaluate f(x₁, x₂)", icon=":material/my_location:", type="primary",
                         use_container_width=True):
                v = float(p(np.array([x1, x2])))
                pts.append((x1, x2, v))
                st.toast(f"f({x1:.2f}, {x2:.2f}) = {v:.3f}", icon=":material/my_location:")
                st.rerun()
            if pts:
                st.html(f'<div class="bl-facts">'
                        f'<span class="k">last value</span><span class="v">{human_y[-1]:.3f}</span>'
                        f'<span class="k">your best</span><span class="v">{min(human_y):.3f}</span>'
                        f'<span class="k">AI best</span><span class="v">hidden</span></div>')
        ui.note("Lower is better. Branin has three minima, each with f = 0.398. "
                "A value below 1 is already very close.")

    fig = go.Figure()
    if hint and len(pts) >= 2:
        n = 60
        g1, g2 = np.linspace(lo[0], hi[0], n), np.linspace(lo[1], hi[1], n)
        A, B = np.meshgrid(g1, g2)
        hx = np.array([[a, b] for a, b, _ in pts])
        mean, _ = lab.gp_on_points("branin", hx, np.array(human_y), np.column_stack([A.ravel(), B.ravel()]))
        fig.add_trace(go.Contour(x=g1, y=g2, z=ui.log_gap(mean, p.f_min).reshape(n, n),
                                 colorscale=ui.SEQ_SCALE, opacity=0.7, showscale=False, ncontours=18,
                                 line=dict(width=0.3, color="rgba(255,255,255,0.4)"), hoverinfo="skip",
                                 name="GP prediction"))
    if pts:
        hx = np.array([[a, b] for a, b, _ in pts])
        best = int(np.argmin(human_y))
        fig.add_trace(go.Scatter(
            x=hx[:, 0], y=hx[:, 1], mode="markers+text", name="your points",
            text=[f"{v:.2f}" for v in human_y], textposition="top center",
            textfont=dict(color=INK, size=12),
            marker=dict(size=[15 if i == best else 11 for i in range(len(pts))],
                        color=[ui.STAR if i == best else INK for i in range(len(pts))],
                        line=dict(color=[INK if i == best else "white" for i in range(len(pts))], width=1.5)),
            customdata=np.arange(1, len(pts) + 1),
            hovertemplate="#%{customdata}: f = %{text}<extra></extra>"))
    fig.add_trace(go.Scatter(x=[x1], y=[x2], mode="markers", name="next point",
                             marker=dict(symbol="cross-thin", size=24, line=dict(color=INK, width=2)),
                             hovertemplate="next point (%{x:.2f}, %{y:.2f})<extra></extra>"))
    fig.add_vline(x=x1, line=dict(color=MUTED, width=1, dash="dot"))
    fig.add_hline(y=x2, line=dict(color=MUTED, width=1, dash="dot"))
    fig.update_xaxes(range=[lo[0] - 0.3, hi[0] + 0.3], title="x₁", zeroline=False)
    fig.update_yaxes(range=[lo[1] - 0.3, hi[1] + 0.3], title="x₂", zeroline=False)
    with left:
        ui.show(ui.style(fig, height=560), key="hva_play")
        if hint and len(pts) >= 2:
            extra = "Gray shading is the GP prediction from your points (darker = lower)."
        elif len(pts) >= 2:
            extra = "Turn on the hint to see what a GP would learn from your points."
        else:
            extra = "Use the sliders on the right to move the cross."
        ui.note("Numbers are the function values of your points; the yellow point is your best one. " + extra)
    ui.footer()
    st.stop()

# ================================================================== result
h = min(human_y)
draw = abs(h - ai_best) < 1e-3
human_wins = h < ai_best and not draw
ui.kpis([
    {"label": "You", "color": INK, "value": ui.fmt(h), "sub": f"best of {tries} evaluations",
     "win": human_wins or draw},
    {"label": "AI (BO-EI)", "color": COLORS["bo_ei"], "value": ui.fmt(ai_best),
     "sub": f"{AI_N_INIT} start points + {tries - AI_N_INIT} BO steps", "win": not human_wins},
    {"label": "True minimum", "color": MIN_MARK, "value": ui.fmt(p.f_min), "sub": "three points have this value"},
])

if draw:
    ui.callout(f"<b>Draw!</b> Both of you found about {h:.3f}. Press <b>New game</b> for a rematch.")
elif human_wins:
    st.balloons()
    ui.callout(f"<b>You win</b> with {h:.3f} against {ai_best:.3f}. With few evaluations a good human "
               "guess can beat BO; with a larger budget BO usually catches up. Try 15 evaluations.")
else:
    ui.callout(f"<b>The AI wins</b> with {ai_best:.3f} against your {h:.3f}. The AI never saw the map: "
               "it only used the GP and Expected Improvement on its own points.")

grid, (t1, t2), true = ui.cached_true_grid("branin", 80)
z = ui.log_gap(true, p.f_min).reshape(len(t2), len(t1))
fig = make_subplots(rows=1, cols=2, subplot_titles=("You", "AI (BO-EI)"), horizontal_spacing=0.04,
                    shared_yaxes=True)
for col in (1, 2):
    fig.add_trace(go.Contour(x=t1, y=t2, z=z, colorscale=ui.SEQ_SCALE, showscale=False, ncontours=20,
                             line=dict(width=0.3, color="rgba(255,255,255,0.4)"), opacity=0.75,
                             hoverinfo="skip", showlegend=False), 1, col)
    minima(fig, row=1, col=col, legend=(col == 1))
hx = np.array([[a, b] for a, b, _ in pts])
fig.add_trace(go.Scatter(x=hx[:, 0], y=hx[:, 1], mode="markers+text", name="your points",
                         text=[str(i + 1) for i in range(len(pts))], textposition="top center",
                         textfont=dict(color=INK, size=11),
                         marker=dict(size=10, color=INK, line=dict(color="white", width=1.5)),
                         customdata=human_y, hovertemplate="f = %{customdata:.3f}<extra>you</extra>"), 1, 1)
X, Y = ai["X"], ai["y"]
fig.add_trace(go.Scatter(x=X[:AI_N_INIT, 0], y=X[:AI_N_INIT, 1], mode="markers+text", name="AI start points",
                         text=[str(i + 1) for i in range(AI_N_INIT)], textposition="top center",
                         textfont=dict(color=INK, size=11),
                         marker=dict(symbol="square", size=9, color="white", line=dict(color=INK, width=1.4)),
                         customdata=Y[:AI_N_INIT], hovertemplate="f = %{customdata:.3f}<extra>AI</extra>"), 1, 2)
fig.add_trace(go.Scatter(x=X[AI_N_INIT:, 0], y=X[AI_N_INIT:, 1], mode="markers+text", name="AI BO steps",
                         text=[str(i + 1) for i in range(AI_N_INIT, len(X))], textposition="top center",
                         textfont=dict(color=INK, size=11),
                         marker=dict(size=10, color=COLORS["bo_ei"], line=dict(color="white", width=1.5)),
                         customdata=Y[AI_N_INIT:], hovertemplate="f = %{customdata:.3f}<extra>AI</extra>"), 1, 2)
for col in (1, 2):
    fig.update_xaxes(range=[lo[0], hi[0]], title_text="x₁", row=1, col=col, showgrid=False)
    fig.update_yaxes(range=[lo[1], hi[1]], row=1, col=col, showgrid=False)
fig.update_yaxes(title_text="x₂", row=1, col=1)
fig.update_annotations(font=dict(size=13, color=INK))
ui.section("Where did you both look?", "Now the real function is shown (darker = lower). "
           "Numbers give the order of the evaluations.")
fig.update_traces(cliponaxis=False, selector=dict(type="scatter"))  # points on the border stay visible
ui.show(ui.style(fig, height=520, margin=dict(l=8, r=8, t=96, b=8),
                 legend=dict(y=1.13, yanchor="bottom", x=0, xanchor="left")), key="hva_result")

with st.expander("All evaluations"):
    rows = max(len(pts), len(X))
    table = pd.DataFrame({
        "#": np.arange(1, rows + 1),
        "you: f": human_y + [np.nan] * (rows - len(pts)),
        "AI: f": list(Y) + [np.nan] * (rows - len(Y)),
        "AI: how it chose": ["Latin hypercube" if i < AI_N_INIT else "Expected Improvement" for i in range(rows)],
    })
    st.dataframe(table, hide_index=True, column_config={
        "you: f": st.column_config.NumberColumn(format="%.3f"),
        "AI: f": st.column_config.NumberColumn(format="%.3f")})

ui.footer()
