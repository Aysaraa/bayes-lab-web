"""BayesLab entry point.

Run from the repo root:
    streamlit run app.py
"""

import os

import streamlit as st

from bonus import ui

ROOT = os.path.dirname(os.path.abspath(__file__))

st.set_page_config(
    page_title="BayesLab",
    page_icon=os.path.join(ROOT, "assets", "icon.svg"),
    layout="wide",
    initial_sidebar_state="collapsed",
)
st.logo(os.path.join(ROOT, "assets", "logo.svg"), size="large")
ui.inject_css()

pages = {
    "": [
        st.Page("pages/home.py", title="Overview", icon=":material/home:", default=True),
    ],
    "Explore": [
        st.Page("pages/live_gp.py", title="Live GP", icon=":material/show_chart:", url_path="live-gp"),
        st.Page("pages/landscape.py", title="3D Landscape", icon=":material/landscape:", url_path="landscape"),
    ],
    "Compare": [
        st.Page("pages/battle.py", title="Algorithm Battle", icon=":material/sports_score:", url_path="battle"),
        st.Page("pages/human_vs_ai.py", title="Human vs AI", icon=":material/sports_esports:",
                url_path="human-vs-ai"),
    ],
    "Results": [
        st.Page("pages/research.py", title="Research", icon=":material/science:", url_path="research"),
    ],
}

st.navigation(pages, position="top").run()
