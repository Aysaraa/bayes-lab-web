"""BayesLab home page.

Run with:  streamlit run Home.py
"""

import os

import pandas as pd
import streamlit as st

from bonus import paths
from bonus.ui import LABELS, fmt, setup_page

setup_page("Home", "🔬")

st.title("BayesLab")
st.markdown("##### Interactive Bayesian Optimization lab · CENG327 Group 5A")
st.markdown(
    "Bayesian Optimization (BO) looks for the minimum of an expensive black-box "
    "function with as few evaluations as possible. It fits a **Gaussian Process** "
    "to the points it has already seen and uses an **acquisition function** "
    "(EI or LCB) to decide where to look next. Every page of this app runs the "
    "**real code of our project**, not a copy written for the website."
)

c1, c2, c3 = st.columns(3)
with c1:
    st.markdown("**1 · Gaussian Process**")
    st.markdown("A model of *f* that gives a prediction μ(x) and an uncertainty σ(x) everywhere.")
    st.latex(r"f(x) \sim \mathcal{GP}\big(0,\; k_{\text{Matérn }5/2}(x, x')\big)")
with c2:
    st.markdown("**2 · Acquisition function**")
    st.markdown("A cheap score that trades off a low prediction against high uncertainty.")
    st.latex(r"\mathrm{EI}(x)=\mathbb{E}\,[\max(f^{*}-f(x)-\xi,\,0)]")
    st.latex(r"\mathrm{LCB}(x)=\mu(x)-\kappa\,\sigma(x)")
with c3:
    st.markdown("**3 · Loop**")
    st.markdown("Evaluate *f* at the best scored point, add it to the data, fit the GP again, repeat until the budget is used.")
    st.latex(r"x_{n+1}=\arg\max_x\, \alpha(x)")
    st.caption("α = EI, or −LCB for the lower confidence bound")

st.divider()
st.subheader("Main result (30 seeds)")
st.caption("Median final simple regret (lower is better) and share of runs that reach regret < 0.01. "
           "Same budget for every method; the LHS start points count toward the budget.")

summary = pd.read_csv(os.path.join(paths.RESULTS_DIR, "tables", "summary.csv"))
for problem, title in [("branin", "Branin (2D), 50 evaluations"), ("hartmann6", "Hartmann-6 (6D), 100 evaluations")]:
    st.markdown(f"**{title}**")
    cols = st.columns(3)
    rows = summary[summary.problem == problem].set_index("method")
    for col, method in zip(cols, ["random_search", "bo_ei", "bo_lcb"]):
        r = rows.loc[method]
        col.metric(LABELS[method], fmt(r.final_regret_median),
                   f"{r.success_rate:.0%} of runs reach the target",
                   delta_color="off")

st.divider()
st.subheader("Pages")
st.markdown(
    """
| Page | What you can do |
|---|---|
| **Live GP** | Watch the GP and the acquisition function change in every iteration (1D and Branin). |
| **3D Landscape** | Rotate the Branin surface and follow the path of BO or Random Search. |
| **Algorithm Battle** | Run BO-EI, BO-LCB and Random Search with the same seed and budget. |
| **Research** | Results of the 30-seed experiments, the sensitivity analysis and CSV downloads. |
| **Human vs AI** | Try to find the minimum of a hidden function with the same budget as BO. |
"""
)
st.markdown(
    '<p class="small-note">Seeds follow the main experiments: run r uses seed 327 + r. '
    "Code: benchmark and LHS, Gaussian Process, Random Search and "
    "metrics, BO loop, acquisition functions and this app, "
    "experiment pipeline and results.</p>",
    unsafe_allow_html=True,
)
