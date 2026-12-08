"""Shared things for the app pages: colors, cached runs and small plot helpers."""

import numpy as np
import streamlit as st

from bonus import lab

# same colors as the report figures (plots.py)
COLORS = {"random_search": "#f47230", "bo_ei": "#257de0", "bo_lcb": "#00b894"}
LABELS = {"random_search": "Random Search", "bo_ei": "BO-EI", "bo_lcb": "BO-LCB"}
INK = "#191919"
MUTED = "#666666"
GRID = "#e5e5e5"


def setup_page(title, icon="📈"):
    st.set_page_config(page_title=f"{title} · BayesLab", page_icon=icon, layout="wide")
    st.markdown(
        """
        <style>
        .block-container {padding-top: 2rem; max-width: 1300px;}
        [data-testid="stMetricValue"] {font-size: 1.6rem;}
        .small-note {color: #666666; font-size: 0.85rem;}
        </style>
        """,
        unsafe_allow_html=True,
    )


@st.cache_data(show_spinner=False, max_entries=64)
def cached_bo(problem, acquisition, run_id, budget, n_init, xi, kappa, grid_n,
              length_scale=lab.config.GP_LENGTH_SCALE):
    return lab.run_bo(problem, acquisition, run_id, budget, n_init, xi, kappa, grid_n,
                      length_scale)


@st.cache_data(show_spinner=False, max_entries=64)
def cached_random(problem, run_id, budget):
    return lab.run_random(problem, run_id, budget)


@st.cache_data(show_spinner=False)
def cached_true_grid(problem, n):
    p = lab.get_problem(problem)
    grid, axes = lab.grid_for(p, n)
    return grid, axes, lab.true_values(p, grid)


def log_gap(values, f_min):
    """log10(f - f* + 1). Makes the flat valleys of Branin visible."""
    return np.log10(np.maximum(np.asarray(values) - f_min, 0.0) + 1.0)


def base_layout(fig, height=460, **kw):
    fig.update_layout(
        height=height,
        margin=dict(l=10, r=10, t=80, b=10),
        plot_bgcolor="white",
        paper_bgcolor="white",
        font=dict(color=INK, size=13),
        legend=dict(orientation="h", yanchor="bottom", y=1.06, xanchor="left", x=0),
        **kw,
    )
    fig.update_xaxes(gridcolor=GRID, zeroline=False, linecolor="#999999")
    fig.update_yaxes(gridcolor=GRID, zeroline=False, linecolor="#999999")
    return fig


def fmt(v):
    """Short number for metric cards."""
    v = float(v)
    if v == 0:
        return "0"
    if abs(v) < 1e-3 or abs(v) >= 1e4:
        return f"{v:.2e}"
    return f"{v:.4g}"
