"""Small helper so the bonus code can import the group code.

The group code uses imports like ``from benchmarks.sampling import ...``,
so we only need to put the project_code folder on sys.path.
"""

import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PROJECT_CODE = os.path.join(ROOT, "project_code")
DATA_DIR = os.path.join(ROOT, "data")
RESULTS_DIR = os.path.join(DATA_DIR, "results")

if PROJECT_CODE not in sys.path:
    sys.path.insert(0, PROJECT_CODE)
