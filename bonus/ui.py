"""Design system of the BayesLab app.

All pages use the pieces in this file, so the whole app looks the same:
colors, page header, stat cards, method chips, callouts, the plotly style
and the cached BO runs.
"""

import html

import numpy as np
import plotly.graph_objects as go
import plotly.io as pio
import streamlit as st

from bonus import lab

# ------------------------------------------------------------------ tokens
FONT = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif"
INK = "#16181d"        # main text
INK_2 = "#3d4350"      # secondary text
MUTED = "#6b7280"      # captions, axis titles
LINE = "#e4e7ec"       # borders
GRID = "#eef0f3"       # chart grid (solid hairline)
SURFACE_2 = "#f5f6f8"  # soft background
STAR = "#ffd23f"       # "next point" / "best point" marker
MIN_MARK = "#e8384f"   # known global minima

# method colors: same as the report figures (checked with the CVD validator)
COLORS = {"random_search": "#f47230", "bo_ei": "#257de0", "bo_lcb": "#00b894"}
LABELS = {"random_search": "Random Search", "bo_ei": "BO-EI", "bo_lcb": "BO-LCB"}
METHODS = ["random_search", "bo_ei", "bo_lcb"]


def rgba(hex_color, alpha):
    h = hex_color.lstrip("#")
    r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    return f"rgba({r},{g},{b},{alpha})"


# ------------------------------------------------------------------ CSS
_CSS = f"""
<style>
.block-container {{padding-top: 4.2rem; padding-bottom: 3rem; max-width: 1280px;}}
[data-testid="stDecoration"] {{display: none;}}
h1, h2, h3 {{letter-spacing: -0.015em;}}
.katex {{font-size: 1.04em;}}
.katex-display {{overflow-x: auto; overflow-y: hidden; padding: 2px 0;}}

/* call-to-action links (containers with key cta / cta2) */
.st-key-cta [data-testid="stPageLink"] a {{background: {INK}; border-radius: 999px; padding: 6px 16px 6px 12px;}}
.st-key-cta [data-testid="stPageLink"] a * {{color: #fff !important; font-weight: 600;}}
.st-key-cta2 [data-testid="stPageLink"] a {{border: 1px solid #c9ced6; border-radius: 999px; padding: 5px 16px 5px 12px;
                                          background: #fff;}}
.st-key-cta2 [data-testid="stPageLink"] a * {{font-weight: 600;}}
/* page links inside cards */
.bl-cardlink [data-testid="stPageLink"] p {{font-weight: 700;}}

/* page header */
.bl-eyebrow {{font-size: 0.78rem; font-weight: 650; letter-spacing: 0.08em; text-transform: uppercase;
             color: {MUTED}; margin: 0 0 0.25rem 0;}}
.bl-title {{font-size: 2.15rem; font-weight: 750; line-height: 1.15; color: {INK}; margin: 0;}}
.bl-sub {{font-size: 1.02rem; color: {INK_2}; margin: 0.45rem 0 0 0; max-width: 820px; line-height: 1.55;}}
.bl-header {{margin-bottom: 1.1rem;}}

/* stat cards */
.bl-kpis {{display: grid; gap: 12px; margin: 0.25rem 0 0.5rem 0;}}
.bl-kpi {{border: 1px solid {LINE}; border-radius: 12px; padding: 12px 16px 13px 16px; background: #fff;
          min-width: 0;}}
.bl-kpi-label {{font-size: 0.8rem; color: {MUTED}; display: flex; align-items: center; gap: 7px;
               white-space: nowrap; overflow: hidden; text-overflow: ellipsis;}}
.bl-kpi-value {{font-size: 1.55rem; font-weight: 700; color: {INK}; line-height: 1.25; margin-top: 3px;
               white-space: nowrap; overflow: hidden; text-overflow: ellipsis;}}
.bl-kpi-sub {{font-size: 0.8rem; color: {MUTED}; margin-top: 2px; line-height: 1.35;}}
.bl-kpi.win {{border-color: {INK}; box-shadow: 0 0 0 1px {INK} inset;}}
.bl-dot {{width: 9px; height: 9px; border-radius: 50%; display: inline-block; flex: none;}}

/* hero numbers on the home page */
.bl-hero {{display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin: 0.4rem 0 0.4rem 0;}}
.bl-hero-item {{border-left: 3px solid {INK}; padding: 2px 0 2px 14px;}}
.bl-hero-num {{font-size: 2.1rem; font-weight: 750; color: {INK}; line-height: 1.1;}}
.bl-hero-txt {{font-size: 0.86rem; color: {INK_2}; margin-top: 4px; line-height: 1.4;}}

/* chips, callouts, small text */
.bl-chip {{display: inline-flex; align-items: center; gap: 6px; padding: 2px 10px 2px 8px; border: 1px solid {LINE};
          border-radius: 999px; font-size: 0.82rem; color: {INK}; background: #fff; margin-right: 6px;}}
.bl-callout {{border: 1px solid {LINE}; background: {SURFACE_2}; border-radius: 12px; padding: 12px 16px;
             color: {INK_2}; font-size: 0.92rem; line-height: 1.55;}}
.bl-callout b {{color: {INK};}}
.bl-note {{color: {MUTED}; font-size: 0.82rem; line-height: 1.5;}}
.bl-section {{font-size: 1.15rem; font-weight: 700; color: {INK}; margin: 1.3rem 0 0.15rem 0;}}
.bl-section-sub {{font-size: 0.88rem; color: {MUTED}; margin: 0 0 0.5rem 0;}}
.bl-step {{font-size: 0.75rem; font-weight: 700; color: {MUTED}; letter-spacing: 0.06em; text-transform: uppercase;}}
.bl-card-title {{font-size: 1.02rem; font-weight: 700; color: {INK}; margin: 2px 0 4px 0;}}
.bl-card-text {{font-size: 0.9rem; color: {INK_2}; line-height: 1.5;}}
.bl-footer {{margin-top: 2.5rem; padding-top: 1rem; border-top: 1px solid {LINE}; color: {MUTED}; font-size: 0.8rem;
            line-height: 1.6;}}

/* "why this point" list */
.bl-facts {{display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; font-size: 0.9rem; margin-top: 4px;}}
.bl-facts .k {{color: {MUTED};}}
.bl-facts .v {{color: {INK}; font-weight: 600; text-align: right; font-variant-numeric: tabular-nums;}}

/* bar showing exploration vs exploitation */
.bl-bar {{height: 8px; border-radius: 999px; background: {GRID}; overflow: hidden; display: flex; margin: 6px 0 4px 0;}}

/* game progress */
.bl-pips {{display: flex; gap: 6px; flex-wrap: wrap; margin: 4px 0 2px 0;}}
.bl-pip {{width: 22px; height: 8px; border-radius: 999px; background: {GRID};}}
.bl-pip.on {{background: {INK};}}

@media (max-width: 900px) {{
  .bl-hero {{grid-template-columns: repeat(2, minmax(0, 1fr));}}
  .bl-title {{font-size: 1.7rem;}}
}}
</style>
"""


def inject_css():
    st.html(_CSS)


# ------------------------------------------------------------------ components

def page_header(eyebrow, title, subtitle=None):
    sub = f'<p class="bl-sub">{subtitle}</p>' if subtitle else ""
    st.html(f'<div class="bl-header"><p class="bl-eyebrow">{html.escape(eyebrow)}</p>'
            f'<p class="bl-title">{html.escape(title)}</p>{sub}</div>')


def section(title, subtitle=None):
    sub = f'<p class="bl-section-sub">{subtitle}</p>' if subtitle else ""
    st.html(f'<p class="bl-section">{html.escape(title)}</p>{sub}')


def kpis(items, columns=None):
    """items: list of dicts with label, value, optional sub, color, win."""
    n = columns or len(items)
    cards = []
    for it in items:
        dot = (f'<span class="bl-dot" style="background:{it["color"]}"></span>'
               if it.get("color") else "")
        sub = f'<div class="bl-kpi-sub">{it["sub"]}</div>' if it.get("sub") else ""
        cls = "bl-kpi win" if it.get("win") else "bl-kpi"
        cards.append(f'<div class="{cls}"><div class="bl-kpi-label">{dot}{html.escape(it["label"])}</div>'
                     f'<div class="bl-kpi-value">{it["value"]}</div>{sub}</div>')
    st.html(f'<div class="bl-kpis" style="grid-template-columns: repeat({n}, minmax(0, 1fr));">'
            + "".join(cards) + "</div>")


def chip(method):
    return (f'<span class="bl-chip"><span class="bl-dot" style="background:{COLORS[method]}"></span>'
            f'{LABELS[method]}</span>')


def callout(text):
    st.html(f'<div class="bl-callout">{text}</div>')


def note(text):
    st.html(f'<p class="bl-note">{text}</p>')


def footer():
    st.html(
        '<div class="bl-footer">BayesLab · CENG327 Scientific Computing · Group 5A. '
        "Every page runs the real project code: benchmark functions and Latin hypercube sampling, "
        "Gaussian Process, Random Search and metrics, "
        "acquisition functions, BO loop and this app, experiment pipeline and results. "
        "Seeds follow the main experiments: run r uses seed 327 + r.</div>"
    )


def fmt(v, digits=4):
    """Short number for cards: 0.0012 -> 1.20e-3 style only when needed."""
    v = float(v)
    if v == 0:
        return "0"
    if abs(v) < 1e-3 or abs(v) >= 1e5:
        m, e = f"{v:.2e}".split("e")
        return f"{m}×10<sup>{int(e)}</sup>"
    return f"{v:.{digits}g}"


def fmt_plain(v, digits=4):
    v = float(v)
    if v != 0 and (abs(v) < 1e-3 or abs(v) >= 1e5):
        return f"{v:.2e}"
    return f"{v:.{digits}g}"


# ------------------------------------------------------------------ plotly style
_template = go.layout.Template()
_template.layout = go.Layout(
    font=dict(family=FONT, size=13, color=INK_2),
    title=dict(font=dict(size=15, color=INK), x=0, xanchor="left"),
    paper_bgcolor="white",
    plot_bgcolor="white",
    colorway=[COLORS[m] for m in METHODS],
    margin=dict(l=8, r=8, t=56, b=8),
    hoverlabel=dict(bgcolor="white", bordercolor=LINE, font=dict(family=FONT, size=12.5, color=INK)),
    legend=dict(orientation="h", yanchor="bottom", y=1.02, xanchor="left", x=0, traceorder="normal",
                font=dict(size=12.5, color=INK_2), bgcolor="rgba(0,0,0,0)", itemclick="toggleothers"),
    xaxis=dict(gridcolor=GRID, linecolor="#c9ced6", zeroline=False, ticks="outside", tickcolor="#c9ced6",
               ticklen=4, title=dict(font=dict(size=12.5, color=MUTED)), automargin=True),
    yaxis=dict(gridcolor=GRID, linecolor="#c9ced6", zeroline=False, ticks="outside", tickcolor="#c9ced6",
               ticklen=4, title=dict(font=dict(size=12.5, color=MUTED)), automargin=True),
)
_template.data.scatter = [go.Scatter(line=dict(width=2))]
pio.templates["bayeslab"] = _template
pio.templates.default = "plotly_white+bayeslab"

_CHART_CONFIG = {
    "displaylogo": False,
    "modeBarButtonsToRemove": ["lasso2d", "select2d", "autoScale2d", "toggleSpikelines"],
    "toImageButtonOptions": {"format": "png", "scale": 2},
}


def style(fig, height=420, **layout):
    fig.update_layout(height=height, **layout)
    return fig


def show(fig, key=None, container=None):
    """Draw a figure with our template (theme=None keeps it)."""
    target = container or st
    return target.plotly_chart(fig, theme=None, key=key, config=_CHART_CONFIG)


def log_axis(fig, title, **kw):
    fig.update_yaxes(type="log", dtick=1, exponentformat="power", title=title, **kw)


# ------------------------------------------------------------------ cached runs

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


# function values: one neutral hue, dark = low f (good), light = high f.
# Neutral on purpose, so the method colors on top of it stay easy to see.
SEQ_SCALE = [[0.0, "#23272f"], [0.2, "#555c69"], [0.5, "#a9b0bb"], [0.8, "#e3e6eb"], [1.0, "#f8f9fb"]]
# acquisition values: white (0) to amber (high). Amber links it to the
# yellow "next point" star, which sits at the maximum.
ACQ_SCALE = [[0.0, "#ffffff"], [0.4, "#fde7a6"], [1.0, "#b7791f"]]
