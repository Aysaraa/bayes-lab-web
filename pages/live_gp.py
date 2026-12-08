"""Live GP: the GP and the acquisition function in every BO iteration."""

import time

import numpy as np
import plotly.graph_objects as go
from plotly.subplots import make_subplots
import streamlit as st
from scipy.stats import norm

from bonus import lab, ui
from bonus.ui import COLORS, INK, MUTED, STAR, MIN_MARK

ACQ_LINE = "#b7791f"  # amber: same as the acquisition heat map

ui.page_header(
    "Explore · Live GP",
    "Watch Bayesian Optimization think",
    "Every step fits the Gaussian Process again, scores all candidates with the acquisition function "
    "and evaluates only the best one. Step through a real run of our code.",
)

# ------------------------------------------------------------------ controls
with st.container(border=True):
    c1, c2, c3 = st.columns([1.3, 1.5, 1], vertical_alignment="bottom")
    problem = c1.segmented_control("Problem", ["forrester", "branin"], default="forrester", required=True,
                                   format_func={"forrester": "1D example", "branin": "Branin 2D"}.get,
                                   key="gp_problem")
    acq = c2.segmented_control("Acquisition function", ["ei", "lcb"], default="ei", required=True,
                               format_func={"ei": "Expected Improvement", "lcb": "Lower Confidence Bound"}.get,
                               key="gp_acq")
    with c3.popover("Settings", icon=":material/tune:", use_container_width=True):
        if acq == "ei":
            xi = st.select_slider("ξ · exploration of EI", [0.0, 0.001, 0.01, 0.1, 1.0], value=0.01)
            kappa = 2.0
        else:
            kappa = st.select_slider("κ · exploration of LCB", [0.5, 1.0, 2.0, 4.0, 8.0], value=2.0)
            xi = 0.01
        run_id = st.number_input("Run (seed = 327 + run)", 0, 29, 0)
        budget = st.slider("Budget (total evaluations)", 8, 30 if problem == "forrester" else 60,
                           lab.DEFAULT_BUDGET[problem])
        n_init = st.slider("Start points (Latin hypercube)", 2, 15, lab.DEFAULT_N_INIT[problem])
        length_scale = st.select_slider("GP length scale (inputs in [0, 1])", [0.05, 0.1, 0.2, 0.5, 1.0],
                                        value=0.2 if problem == "forrester" else 1.0)
        ui.note("Branin uses the settings of the main experiments (length scale 1.0). "
                "The 1D example uses 0.2: with 1.0 the GP is too smooth for this wiggly function "
                "and σ is almost zero everywhere.")

if n_init >= budget:
    st.error("The budget must be larger than the number of start points.")
    st.stop()

grid_n = 300 if problem == "forrester" else 70
with st.spinner("Running Bayesian Optimization…"):
    run = ui.cached_bo(problem, acq, int(run_id), budget, n_init, xi, kappa, grid_n, length_scale)
frames = run["frames"]
p = lab.get_problem(problem)
method = "bo_" + acq
if not frames:
    st.info("No BO steps: the whole budget was used by the start points.")
    st.stop()

# ------------------------------------------------------------------ player state
n_frames = len(frames)
sig = (problem, acq, xi, kappa, int(run_id), budget, n_init, length_scale)
if st.session_state.get("gp_sig") != sig:
    st.session_state.gp_sig = sig
    st.session_state.gp_k = 1
st.session_state.gp_k = int(np.clip(st.session_state.get("gp_k", 1), 1, n_frames))


def go_to(k):
    st.session_state.gp_k = int(np.clip(k, 1, n_frames))


b = st.columns([0.45, 0.45, 0.8, 0.45, 0.45, 6], vertical_alignment="center", gap="small")
b[0].button("", icon=":material/first_page:", help="First step", on_click=go_to, args=(1,),
            use_container_width=True)
b[1].button("", icon=":material/chevron_left:", help="Previous step",
            on_click=go_to, args=(st.session_state.gp_k - 1,), use_container_width=True)
play = b[2].button("Play", icon=":material/play_arrow:", type="primary", use_container_width=True)
b[3].button("", icon=":material/chevron_right:", help="Next step",
            on_click=go_to, args=(st.session_state.gp_k + 1,), use_container_width=True)
b[4].button("", icon=":material/last_page:", help="Last step", on_click=go_to, args=(n_frames,),
            use_container_width=True)
b[5].slider("BO step", 1, n_frames, key="gp_k", label_visibility="collapsed")

kpi_box = st.empty()
left, right = st.columns([3.1, 1], gap="medium")
chart_box = left.empty()
info_box = right.empty()

# ------------------------------------------------------------------ figures


def points(fig, fr, row=None, col=None, show_legend=True):
    """Start points, BO points and the next point, same style in 1D and 2D."""
    X, y = fr["X"], fr["y"]
    two_d = p.dim == 2
    xs = X[:, 0]
    ys = X[:, 1] if two_d else y
    kw = dict(row=row, col=col) if row else {}
    fig.add_trace(go.Scatter(x=xs[:n_init], y=ys[:n_init], mode="markers", name="start points (LHS)",
                             showlegend=show_legend, legendgroup="lhs",
                             marker=dict(symbol="square", size=9, color="white", line=dict(color=INK, width=1.6)),
                             hovertemplate="start point<extra></extra>"), **kw)
    fig.add_trace(go.Scatter(x=xs[n_init:], y=ys[n_init:], mode="markers", name="BO points",
                             showlegend=show_legend, legendgroup="bo",
                             marker=dict(size=9, color=INK, line=dict(color="white", width=1.5)),
                             hovertemplate="BO point<extra></extra>"), **kw)
    nx = fr["x_next"]
    fig.add_trace(go.Scatter(x=[nx[0]], y=[nx[1] if two_d else fr["y_next"]], mode="markers",
                             name="next point", showlegend=show_legend, legendgroup="next",
                             marker=dict(symbol="star", size=19, color=STAR, line=dict(color=INK, width=1.3)),
                             hovertemplate="next point<extra></extra>"), **kw)


def figure_1d(fr):
    x = run["axes"][0]
    mean, std = fr["mean"], fr["std"]
    fig = make_subplots(rows=2, cols=1, shared_xaxes=True, vertical_spacing=0.07, row_heights=[0.68, 0.32])
    fig.add_trace(go.Scatter(x=x, y=mean + 2 * std, line=dict(width=0), hoverinfo="skip", showlegend=False), 1, 1)
    fig.add_trace(go.Scatter(x=x, y=mean - 2 * std, fill="tonexty", fillcolor=ui.rgba(COLORS[method], 0.14),
                             line=dict(width=0), name="uncertainty μ ± 2σ", hoverinfo="skip"), 1, 1)
    fig.add_trace(go.Scatter(x=x, y=run["true"], line=dict(color=MUTED, dash="dash", width=1.6),
                             name="true f (hidden from BO)", hoverinfo="skip"), 1, 1)
    fig.add_trace(go.Scatter(x=x, y=mean, line=dict(color=COLORS[method], width=2.6), name="GP mean μ",
                             hovertemplate="x=%{x:.3f}<br>μ=%{y:.3f}<extra></extra>"), 1, 1)
    points(fig, fr, 1, 1)
    a = fr["acq"]
    fig.add_trace(go.Scatter(x=x, y=a, line=dict(color=ACQ_LINE, width=2.2),
                             fill="tozeroy" if acq == "ei" else None, fillcolor=ui.rgba(ACQ_LINE, 0.15),
                             showlegend=False, hovertemplate="x=%{x:.3f}<br>%{y:.3g}<extra></extra>"), 2, 1)
    nx = fr["x_next"][0]
    fig.add_vline(x=nx, line=dict(color=INK, width=1, dash="dot"))
    lo, hi = run["true"].min(), run["true"].max()
    fig.update_yaxes(range=[lo - 0.3 * (hi - lo), hi + 0.15 * (hi - lo)], title="f(x)", row=1, col=1)
    fig.update_yaxes(title="EI(x)" if acq == "ei" else "μ − κσ", row=2, col=1)
    fig.update_xaxes(title="x", row=2, col=1)
    return ui.style(fig, height=560, margin=dict(l=8, r=8, t=40, b=8))


def figure_2d(fr):
    g1, g2 = run["axes"]
    n = len(g1)
    titles = ("True function (hidden)", "GP mean μ(x)",
              "log Expected Improvement" if acq == "ei" else "μ − κσ (lower = chosen)")
    fig = make_subplots(rows=1, cols=3, horizontal_spacing=0.035, subplot_titles=titles,
                        shared_yaxes=True)
    zt = ui.log_gap(run["true"], p.f_min).reshape(n, n)
    zm = ui.log_gap(fr["mean"], p.f_min).reshape(n, n)
    zmax = float(zt.max())
    for col, z in [(1, zt), (2, zm)]:
        fig.add_trace(go.Contour(x=g1, y=g2, z=z, colorscale=ui.SEQ_SCALE, zmin=0, zmax=zmax, ncontours=22,
                                 line=dict(width=0.4, color="rgba(255,255,255,0.35)"), showscale=False,
                                 hovertemplate="x₁=%{x:.2f}<br>x₂=%{y:.2f}<extra></extra>"), 1, col)
    za = fr["acq"].reshape(n, n)
    scale = ui.ACQ_SCALE if acq == "ei" else ui.ACQ_SCALE[::-1]
    if acq == "lcb":  # low bound = good, so reverse the scale positions
        scale = [[1 - s, c] for s, c in ui.ACQ_SCALE][::-1]
    if acq == "ei":
        # late in a run EI is almost zero except for a tiny peak, so the map uses log10(EI).
        # The color range covers the positive values (at most 40 decades); EI = 0 stays white.
        pos = za[za > 0]
        za = np.log10(np.maximum(za, 1e-300))
        top = float(za.max())
        low = max(float(np.log10(pos.min())) if pos.size else top - 6, top - 40)
        heat = dict(zmin=low, zmax=top, hovertemplate="x₁=%{x:.2f}<br>x₂=%{y:.2f}<br>log10 EI = %{z:.2f}<extra></extra>")
    else:
        heat = dict(hovertemplate="x₁=%{x:.2f}<br>x₂=%{y:.2f}<br>μ − κσ = %{z:.3g}<extra></extra>")
    fig.add_trace(go.Heatmap(x=g1, y=g2, z=za, colorscale=scale, showscale=False, **heat), 1, 3)
    for col in (1, 2, 3):
        points(fig, fr, 1, col, show_legend=(col == 1))
    fig.add_trace(go.Scatter(x=p.x_min[:, 0], y=p.x_min[:, 1], mode="markers", name="global minima",
                             marker=dict(symbol="x-thin", size=12, color=MIN_MARK, line=dict(color=MIN_MARK, width=2.5)),
                             hoverinfo="skip"), 1, 1)
    for col in (1, 2, 3):
        fig.update_xaxes(range=[g1[0], g1[-1]], title="x₁", row=1, col=col, showgrid=False)
        fig.update_yaxes(range=[g2[0], g2[-1]], row=1, col=col, showgrid=False)
    fig.update_yaxes(title="x₂", row=1, col=1)
    fig.update_annotations(font=dict(size=13, color=INK))
    return ui.style(fig, height=470, margin=dict(l=8, r=8, t=70, b=8),
                    legend=dict(y=1.13))


def explore_share(fr):
    """How much of the score of the chosen point comes from uncertainty (rough split)."""
    mu, sd, best = fr["mu_next"], fr["sd_next"], fr["y_best"]
    if acq == "ei":
        imp = best - mu - xi
        z = imp / sd if sd > 0 else 0.0
        exploit = max(imp * norm.cdf(z), 0.0)
        explore = sd * norm.pdf(z)
    else:
        exploit = max(best - mu, 0.0)
        explore = kappa * sd
    total = exploit + explore
    return explore / total if total > 0 else 0.5


def draw(k):
    fr = frames[k - 1]
    fig = figure_1d(fr) if p.dim == 1 else figure_2d(fr)
    ui.show(fig, key=f"gp_{k}_{time.time_ns()}", container=chart_box)
    evals = n_init + k
    best = min(float(np.min(fr["y"])), fr["y_next"])
    improved = fr["y_next"] < float(np.min(fr["y"]))
    with kpi_box.container():
        ui.kpis([
            {"label": "BO step", "value": f"{k} / {n_frames}", "sub": f"evaluation {evals} of {budget}"},
            {"label": "Best value so far", "value": ui.fmt(best), "sub": f"true minimum {ui.fmt(p.f_min)}"},
            {"label": "Simple regret", "value": ui.fmt(best - p.f_min), "sub": "best so far − true minimum"},
            {"label": "This step", "value": "new best ✓" if improved else "no improvement",
             "sub": f"f(next) = {ui.fmt(fr['y_next'])}"},
        ])
    mu, sd = fr["mu_next"], fr["sd_next"]
    inside = abs(fr["y_next"] - mu) <= 2 * sd
    share = explore_share(fr)
    xn = ", ".join(f"{v:.3f}" for v in fr["x_next"])
    with info_box.container(border=True):
        st.html(f"""
<div class="bl-step">Why this point?</div>
<div class="bl-card-title">x = ({xn})</div>
<div class="bl-facts">
  <span class="k">GP prediction μ</span><span class="v">{ui.fmt_plain(mu)}</span>
  <span class="k">uncertainty σ</span><span class="v">{ui.fmt_plain(sd)}</span>
  <span class="k">best so far</span><span class="v">{ui.fmt_plain(fr['y_best'])}</span>
  <span class="k">real value f(x)</span><span class="v">{ui.fmt_plain(fr['y_next'])}</span>
</div>
<div style="margin-top:12px" class="bl-kpi-label">Exploit ← → Explore</div>
<div class="bl-bar"><div style="width:{(1 - share) * 100:.0f}%;background:{INK}"></div>
<div style="width:{share * 100:.0f}%;background:{STAR}"></div></div>
<div class="bl-note">{'Mostly <b>exploration</b>: the score comes from the uncertainty σ more than from a low μ.' if share > 0.6 else
 ('Mostly <b>exploitation</b>: the score comes from a low μ more than from the uncertainty σ.' if share < 0.4 else
  'A <b>mix</b> of a low prediction and high uncertainty.')}</div>
<div class="bl-note" style="margin-top:8px">The real value was {'<b>inside</b>' if inside else '<b>outside</b>'}
the GP's 95% band μ ± 2σ{'.' if inside else ' — the model learns from this surprise.'}</div>
""")


if play:
    for k in range(st.session_state.gp_k, n_frames + 1):
        draw(k)
        time.sleep(0.55 if p.dim == 1 else 0.8)
else:
    draw(st.session_state.gp_k)

with st.expander("How to read this page"):
    st.markdown(
        f"""
- **Black circles** are points BO chose; **white squares** are the {n_init} Latin hypercube start points;
  the **yellow star** is the point evaluated in this step.
- The GP only knows the evaluated points. Close to them σ is small; far away σ grows.
- {'**Expected Improvement** is large where μ is low (exploitation) or σ is large (exploration); ξ adds extra exploration.'
   if acq == 'ei' else '**LCB** = μ − κσ is low where μ is low or σ is large; a larger κ gives more weight to σ (exploration).'}
- The next point is found like in the main experiments: 10 000 random candidates and L-BFGS-B from the best 5.
- The exploit/explore bar is a rough split of the score of the chosen point into its
  "low prediction" part and its "uncertainty" part.
- Branin colors use log10(f − f* + 1): dark = low values; the red crosses are the three global minima.
"""
    )

ui.footer()
