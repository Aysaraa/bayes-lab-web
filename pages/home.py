"""Overview page: what BO is, the main result and where to go next."""

import os

import numpy as np
import pandas as pd
import plotly.graph_objects as go
import streamlit as st

from bonus import paths, ui
from bonus.ui import COLORS, LABELS, METHODS


@st.cache_data
def load_results():
    return pd.read_csv(os.path.join(paths.RESULTS_DIR, "all_results.csv"))


df = load_results()
last = df[df.iteration == df.groupby("problem").iteration.transform("max")]
final = last.pivot_table(index=["problem", "run_id"], columns="method", values="simple_regret")


def wins(problem, a, b):
    d = final.loc[problem]
    return int((d[a] < d[b]).sum()), len(d)


h_lcb, n = wins("hartmann6", "bo_lcb", "random_search")
b_ei, _ = wins("branin", "bo_ei", "random_search")
med = final.groupby(level=0).median()
ratio = med.loc["hartmann6", "random_search"] / med.loc["hartmann6", "bo_lcb"]
rs_hits = int((final["random_search"] < 0.01).sum())

# ------------------------------------------------------------------ hero
ui.page_header(
    "CENG327 Scientific Computing · Group 5A",
    "Find the minimum with as few evaluations as possible",
    "BayesLab shows how <b>Bayesian Optimization</b> searches an expensive black-box function: "
    "it fits a <b>Gaussian Process</b> to what it has seen and asks an <b>acquisition function</b> "
    "where to look next. Every page runs the real code of our project.",
)

with st.container(horizontal=True, gap="small"):
    with st.container(key="cta", width="content"):
        st.page_link("pages/live_gp.py", label="Watch BO step by step", icon=":material/play_arrow:")
    with st.container(key="cta2", width="content"):
        st.page_link("pages/battle.py", label="Start a battle", icon=":material/sports_score:")

st.html(f"""
<div class="bl-hero">
  <div class="bl-hero-item"><div class="bl-hero-num">{h_lcb}/{n}</div>
    <div class="bl-hero-txt">seeds where BO-LCB beats Random Search on Hartmann-6 (6D)</div></div>
  <div class="bl-hero-item"><div class="bl-hero-num">{b_ei}/{n}</div>
    <div class="bl-hero-txt">seeds where BO-EI beats Random Search on Branin (2D)</div></div>
  <div class="bl-hero-item"><div class="bl-hero-num">{ratio:,.0f}×</div>
    <div class="bl-hero-txt">lower median regret than Random Search on Hartmann-6 (BO-LCB)</div></div>
  <div class="bl-hero-item"><div class="bl-hero-num">{rs_hits} of {2 * n}</div>
    <div class="bl-hero-txt">Random Search runs that reach regret &lt; 0.01 — BO reaches it in many runs</div></div>
</div>
""")

# ------------------------------------------------------------------ main chart
ui.section("Same budget, very different results",
           "Median simple regret over 30 seeds (band = 25th–75th percentile). Lower is better; "
           "the budget includes the start points.")

problem = st.segmented_control("Problem", ["hartmann6", "branin"], default="hartmann6", required=True,
                               format_func={"branin": "Branin · 2D · 50 evaluations",
                                            "hartmann6": "Hartmann-6 · 6D · 100 evaluations"}.get,
                               label_visibility="collapsed", key="home_problem")
d = df[df.problem == problem]
fig = go.Figure()
ends = {}
for m in METHODS:
    g = d[d.method == m].pivot(index="iteration", columns="run_id", values="simple_regret")
    g = np.maximum(g, 1e-8)
    q25, q50, q75 = g.quantile(0.25, axis=1), g.median(axis=1), g.quantile(0.75, axis=1)
    fig.add_trace(go.Scatter(x=g.index, y=q75, line=dict(width=0), showlegend=False, hoverinfo="skip"))
    fig.add_trace(go.Scatter(x=g.index, y=q25, fill="tonexty", fillcolor=ui.rgba(COLORS[m], 0.13),
                             line=dict(width=0), showlegend=False, hoverinfo="skip"))
    fig.add_trace(go.Scatter(x=g.index, y=q50, name=LABELS[m], line=dict(color=COLORS[m], width=2.5),
                             hovertemplate="%{y:.3g}"))
    ends[m] = (g.index[-1], q50.iloc[-1])
# direct labels at the end of each line (the legend stays for color-blind readers)
for m, (x, y) in ends.items():
    fig.add_annotation(x=x, y=np.log10(y), text=f"<b>{LABELS[m]}</b> {y:.2g}",
                       showarrow=False, xanchor="left", xshift=8, font=dict(size=12, color=ui.INK))
fig.add_hline(y=0.01, line=dict(color=ui.MUTED, width=1, dash="dot"))
fig.add_annotation(x=1, xref="paper", y=-2, text="target 0.01", showarrow=False, xanchor="right",
                   yshift=9, font=dict(size=11, color=ui.MUTED))
ui.log_axis(fig, "simple regret (log scale)")
fig.update_xaxes(title="number of function evaluations")
ui.style(fig, height=430, hovermode="x unified", margin=dict(l=8, r=150, t=40, b=8))
ui.show(fig, key="home_chart")

# ------------------------------------------------------------------ how it works
ui.section("How Bayesian Optimization works", "Three ideas, repeated until the budget is used.")
cols = st.columns(3, gap="medium")
steps = [
    ("Step 1", "Model what we know",
     "A Gaussian Process gives a prediction μ(x) and an uncertainty σ(x) for every point, "
     "using only the points evaluated so far.",
     r"f(x)\sim\mathcal{GP}\big(0,\,k(x,x')\big)"),
    ("Step 2", "Score every candidate",
     "An acquisition function turns μ and σ into one number: a low prediction (exploit) or "
     "a high uncertainty (explore) both give a high score.",
     r"\mathrm{LCB}(x)=\mu(x)-\kappa\,\sigma(x)"),
    ("Step 3", "Evaluate the best one",
     "Only the best scored point is evaluated with the expensive function. "
     "Then the GP is fitted again with the new point.",
     r"x_{n+1}=\arg\max_x\ \alpha(x)"),
]
for col, (k, title, text, formula) in zip(cols, steps):
    with col.container(border=True, height="stretch"):
        st.html(f'<div class="bl-step">{k}</div><div class="bl-card-title">{title}</div>'
                f'<div class="bl-card-text">{text}</div>')
        st.latex(formula)

with st.expander("Expected Improvement and the exact settings"):
    st.markdown("**Expected Improvement** (BO-EI, ξ = 0.01), with f* the best value found so far:")
    st.latex(r"\mathrm{EI}(x)=\big(f^{*}-\mu(x)-\xi\big)\,\Phi(z)+\sigma(x)\,\varphi(z),\qquad "
             r"z=\frac{f^{*}-\mu(x)-\xi}{\sigma(x)}")
    st.markdown("The code maximizes **log EI**, which stays accurate when EI becomes extremely small late "
                "in a run (Ament et al., 2023). **Lower Confidence Bound** uses κ = 2. The GP uses a Matérn "
                "kernel (ν = 2.5, length scale 1.0) on inputs scaled to [0, 1]ᵈ. The best acquisition point "
                "is found with 10 000 random candidates and L-BFGS-B started from the best 5.")

# ------------------------------------------------------------------ pages
ui.section("Explore the lab")
cards = [
    ("pages/live_gp.py", ":material/show_chart:", "Live GP",
     "Step through a real BO run and see the GP, its uncertainty and the acquisition function change."),
    ("pages/landscape.py", ":material/landscape:", "3D Landscape",
     "Rotate the Branin surface and follow the path of BO or Random Search."),
    ("pages/battle.py", ":material/sports_score:", "Algorithm Battle",
     "BO-EI, BO-LCB and Random Search with the same seed and the same budget."),
    ("pages/human_vs_ai.py", ":material/sports_esports:", "Human vs AI",
     "Search a hidden function yourself, with the same number of evaluations as BO."),
    ("pages/research.py", ":material/science:", "Research",
     "30-seed results, statistical tests, sensitivity analysis and CSV downloads."),
]
cols = st.columns(len(cards), gap="small")
for col, (page, icon, title, text) in zip(cols, cards):
    with col.container(border=True, height="stretch"):
        st.page_link(page, label=title, icon=icon)
        st.html(f'<div class="bl-card-text">{text}</div>')

ui.footer()
