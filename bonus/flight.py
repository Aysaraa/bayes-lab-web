"""A real-world style use case: tuning a terrain-following drone.

Survey and delivery drones fly low over hills while keeping a fixed height
above the ground. Their height controller has to be tuned, and every test
flight costs battery and time, and a crash into a hillside costs hardware.
Nobody has a formula for "how good is this flight", so the gains are tuned by
experiments. Here each experiment is one simulated test flight over the same
70 m mountain course:

    the drone flies forward at 5 m/s and must stay 1.5 m above the ground,
    over a hill, a steep peak, a valley with a down-gust, a cliff and a mesa.

The controller sees the ground in two ways, like real terrain-following drones:
a rangefinder under the drone and a forward lidar that looks L metres ahead.
It aims for 1.5 m above the highest ground it sees (here and ahead), and a PD
controller turns the height error into motor thrust. Three numbers are tuned:

    x = (log10 Kp, log10 Kd, log10 L)

    Kp  how hard it reacts to a height error   (too low: hits the peak; too high: shakes)
    Kd  how much it damps the motion           (too low: overshoots; too high: noisy, shaky)
    L   how far ahead the lidar looks, metres  (too short: sees the cliff too late;
                                                too long: climbs far too early, flies high)

The simulation is Newton physics with the limits of a real 1 kg drone: thrust
between 0 and 2.2 g, a motor delay of 120 ms, a 60 ms delay and noise on the
height sensor, air drag. The objective is the mean height error in cm, plus a
small penalty for shaky motors, plus 150 for a crash into the ground. The BO
loop and Random Search are the group code.
"""

from functools import lru_cache

import numpy as np

from bonus import paths  # noqa: F401  (puts project_code on sys.path)
from benchmarks.benchmark import Benchmark

BOUNDS = [[-0.7, 1.3], [-0.5, 1.7], [-0.5, 1.0]]   # log10 Kp, log10 Kv, log10 L (L from 0.3 to 10 m)
MAX_CLIMB, MAX_SINK = 3.0, 2.5   # m/s, the climb and sink rate limits of the flight controller
V_FILTER = 0.05                  # s, low-pass filter on the measured climb rate
G, MASS, DRAG = 9.81, 1.0, 0.35
T_MAX = 2.2 * MASS * G
TAU = 0.12                 # motor delay (s)
SPEED = 5.0                # forward speed (m/s)
COURSE = 70.0              # metres
CLEARANCE = 1.5            # wanted height above the ground (m)
DT = 0.01
T_END = COURSE / SPEED
SENSOR_DELAY = 6           # steps (60 ms)
SENSOR_NOISE = 0.02        # m, the same noise in every flight, so a flight is repeatable
JITTER_COST = 0.4          # cm per (N/s) of mean thrust change
CRASH_COST = 150.0
GUST_FORCE = -5.0          # newtons
RES = 0.05                 # terrain table resolution (m)


def _g(x, c, h, w):
    return h * np.exp(-((x - c) / w) ** 2)


def _step(x, c, h, w):
    return h / (1 + np.exp(-(x - c) / w))


def _alps(x):
    return _g(x, 14, 1.6, 3.2) + _g(x, 28, 3.0, 3.0) + _step(x, 47, 2.2, 0.45) - _step(x, 61, 2.2, 1.2) + _g(x, 55, 0.9, 1.0)


def _hills(x):
    return _g(x, 10, 1.3, 4.0) + _g(x, 22, 2.0, 4.5) + _g(x, 35, 1.5, 3.8) + _g(x, 48, 2.5, 4.8) + _g(x, 61, 1.4, 3.6)


def _canyon(x):
    return (2.4 - _step(x, 12, 2.4, 0.35) + _g(x, 22, 1.4, 1.1) + _step(x, 31, 3.0, 0.3)
            - _step(x, 44, 3.0, 0.5) + _g(x, 55, 3.2, 1.4))


# name: (terrain, down-gust zone in metres, landmarks for the page)
COURSES = {
    "alps": (_alps, (34.0, 38.0), [[14, "hill"], [28, "peak"], [36, "valley"], [47, "cliff"], [53.5, "mesa"]]),
    "hills": (_hills, (40.0, 44.0), [[10, "hill"], [22, "hill"], [35, "hill"], [48, "big hill"], [61, "hill"]]),
    "canyon": (_canyon, (18.0, 23.0), [[6, "plateau"], [12, "drop"], [22, "rock"], [31, "wall"], [38, "plateau"], [55, "pinnacle"]]),
}
XS = np.arange(0.0, COURSE + 15.0, RES)
TERRAINS = {name: c[0](XS) for name, c in COURSES.items()}
NOISE = np.random.default_rng(11).normal(0, SENSOR_NOISE, int(T_END / DT) + 2)


def fly(x, course="alps", record=False):
    """One test flight. Returns the cost and, if asked, the height path.

    The controller is cascaded, like on PX4 / ArduPilot flight controllers:
    height error -> wanted climb rate (Kp, limited to the drone's climb and sink rate)
    -> climb rate error -> thrust (Kv).
    """
    kp, kv, look = 10.0 ** np.asarray(x, dtype=float)
    TERRAIN, GUST = TERRAINS[course], COURSES[course][1]
    n_look = max(1, int(look / RES))
    steps = int(T_END / DT)
    z, v, thrust = TERRAIN[0] + CLEARANCE, 0.0, MASS * G
    hist = [z] * (SENSOR_DELAY + 1)
    z_prev, v_est = None, 0.0
    err, jit, n, crashed = 0.0, 0.0, 0, False
    path = []
    for k in range(steps):
        t = k * DT
        px = SPEED * t
        i = int(px / RES)
        z_meas = hist[-SENSOR_DELAY - 1] + NOISE[k]
        v_raw = 0.0 if z_prev is None else (z_meas - z_prev) / DT
        z_prev = z_meas
        v_est += (v_raw - v_est) * DT / V_FILTER              # filtered climb rate
        # what the drone aims for: 1.5 m above the highest ground it sees, here and up to L ahead
        h_seen = TERRAIN[i:i + n_look + 1].max()
        v_ref = min(max(kp * (h_seen + CLEARANCE - z_meas), -MAX_SINK), MAX_CLIMB)
        cmd = min(max(MASS * G + MASS * kv * (v_ref - v_est), 0.0), T_MAX)
        d = (cmd - thrust) * DT / TAU
        thrust += d
        jit += abs(d) / DT
        f_gust = GUST_FORCE if GUST[0] <= px < GUST[1] else 0.0
        a = (thrust + f_gust - DRAG * v * abs(v)) / MASS - G
        v += a * DT
        z += v * DT
        h = TERRAIN[i]
        if record and k % 4 == 0:
            path.append(z)
        if z - h <= 0.05:                     # the skids touch the ground: crash
            crashed = True
            if record:
                path.append(h)
            break
        hist.append(z)
        err += abs((z - h) - CLEARANCE)
        n += 1
    if crashed:
        err += CLEARANCE * (steps - n)        # the rest of the course is not flown
    cost = 100.0 * err / steps + JITTER_COST * jit / max(n, 1) + (CRASH_COST if crashed else 0.0)
    if record:
        return cost, {"z": path, "crashed": crashed, "x_crash": SPEED * n * DT if crashed else None}
    return cost


def fly_many(X, course="alps"):
    """The same flights as fly(), for many settings at once (one numpy row per drone).

    All drones move at the same speed, so they share the time step and the terrain index;
    only their settings differ. Gives the same costs as fly() and is much faster on a grid.
    """
    kp, kv, look = (10.0 ** np.asarray(X, dtype=float)).T
    TERRAIN, GUST = TERRAINS[course], COURSES[course][1]
    n_look = np.maximum(1, (look / RES).astype(int))
    max_look = int(n_look.max())
    steps, N = int(T_END / DT), len(kp)
    z = np.full(N, TERRAIN[0] + CLEARANCE); v = np.zeros(N); thrust = np.full(N, MASS * G)
    hist = [z.copy()] * (SENSOR_DELAY + 1)
    z_prev, v_est = None, np.zeros(N)
    err, jit, n = np.zeros(N), np.zeros(N), np.zeros(N, dtype=int)
    alive = np.ones(N, dtype=bool)
    with np.errstate(all="ignore"):
        for k in range(steps):
            px = SPEED * (k * DT)
            i = int(px / RES)
            z_meas = hist[-SENSOR_DELAY - 1] + NOISE[k]
            v_raw = np.zeros(N) if z_prev is None else (z_meas - z_prev) / DT
            z_prev = z_meas
            v_est = v_est + (v_raw - v_est) * DT / V_FILTER
            h_seen = np.maximum.accumulate(TERRAIN[i:i + max_look + 1])[np.minimum(n_look, len(TERRAIN) - i - 1)]
            v_ref = np.minimum(np.maximum(kp * (h_seen + CLEARANCE - z_meas), -MAX_SINK), MAX_CLIMB)
            cmd = np.minimum(np.maximum(MASS * G + MASS * kv * (v_ref - v_est), 0.0), T_MAX)
            d = (cmd - thrust) * DT / TAU
            thrust = thrust + d
            jit = np.where(alive, jit + np.abs(d) / DT, jit)
            f_gust = GUST_FORCE if GUST[0] <= px < GUST[1] else 0.0
            a = (thrust + f_gust - DRAG * v * np.abs(v)) / MASS - G
            v = v + a * DT
            z = z + v * DT
            h = TERRAIN[i]
            hit = alive & (z - h <= 0.05)
            alive &= ~hit
            hist.append(z)
            err = np.where(alive, err + np.abs((z - h) - CLEARANCE), err)
            n += alive
            if not alive.any():
                break
    crashed = n < steps
    err = err + np.where(crashed, CLEARANCE * (steps - n), 0.0)
    return 100.0 * err / steps + JITTER_COST * jit / np.maximum(n, 1) + np.where(crashed, CRASH_COST, 0.0)


def objective(x, course="alps"):
    return float(fly(x, course))


@lru_cache(maxsize=3)
def problem(course="alps"):
    """The tuning task on one course as a group Benchmark. f_min from a grid and a local polish."""
    from scipy.optimize import minimize
    f = lambda u: objective(u, course)
    g = [np.linspace(lo, hi, 14) for lo, hi in BOUNDS]
    X = np.array(np.meshgrid(*g, indexing="ij")).reshape(3, -1).T
    c = fly_many(X, course)
    lo, hi = np.array([b[0] for b in BOUNDS]), np.array([b[1] for b in BOUNDS])
    best = None
    for i in np.argsort(c)[:6]:
        r = minimize(lambda u: f(np.clip(u, lo, hi)), X[i], method="Nelder-Mead",
                     options={"xatol": 1e-3, "fatol": 1e-3, "maxiter": 400})
        if best is None or r.fun < best.fun:
            best = r
    xb = np.clip(best.x, lo, hi)
    return Benchmark("flight_" + course, BOUNDS, f(xb), [xb], f)


LENGTH_SCALE = 0.2


@lru_cache(maxsize=3)
def bo_problem(course="alps"):
    """What BO and Random Search see: log(cost - best + 1).

    A crash adds 150 at once; the log keeps that cliff from dominating the GP.
    The order of the flights is the same, so the best flight is the same.
    """
    p = problem(course)
    return Benchmark("flight_" + course, BOUNDS, 0.0, p.x_min,
                     lambda x: float(np.log(objective(x, course) - p.f_min + 1.0)))


def course_info(course="alps"):
    """Terrain and the course facts for the page."""
    xs = np.arange(0.0, COURSE + 0.01, 0.25)
    terrain, gust, marks = COURSES[course]
    return {"name": course, "x": xs.round(2).tolist(), "h": terrain(xs).round(3).tolist(), "length": COURSE,
            "clearance": CLEARANCE, "speed": SPEED, "gust": list(gust), "dt": 4 * DT, "features": marks}
