// Shared pieces of the BayesLab front end: colors, data loading, chart theme,
// small UI controls and formatting.

export const C = {
  random_search: "#f0702e",
  bo_ei: "#4b93f5",
  bo_lcb: "#13b386",
  star: "#ffd23f",
  min: "#ff5a6e",
  text: "#eef1f6",
  text2: "#b6bdca",
  muted: "#7f8898",
  faint: "#59616f",
  grid: "rgba(255,255,255,0.06)",
  line: "rgba(255,255,255,0.12)",
  bg: "#0b0e14",
  surface: "#0f1218",
};
export const LABELS = { random_search: "Random Search", bo_ei: "BO-EI", bo_lcb: "BO-LCB" };
export const METHODS = ["random_search", "bo_ei", "bo_lcb"];
export const PROBLEMS = { branin: "Branin 2D", hartmann6: "Hartmann-6 6D", forrester: "Forrester 1D" };

// function values: brighter = lower (the valleys glow on the dark background)
export const SURFACE_SCALE = [[0, "#eef1f7"], [0.12, "#b9c1d0"], [0.35, "#6c7586"], [0.65, "#2f3542"], [1, "#151922"]];
// acquisition: dark (0) to amber (best)
export const ACQ_SCALE = [[0, "rgba(15,18,24,0)"], [0.35, "rgba(255,176,32,0.25)"], [0.75, "rgba(255,190,70,0.7)"], [1, "#ffd36b"]];

export function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// ---------------------------------------------------------------- data
const cache = new Map();
export function api(path) {
  if (!cache.has(path)) {
    const p = fetch(path).then(async (r) => {
      const body = await r.json();
      if (!r.ok) throw new Error(body.error || r.statusText);
      return body;
    });
    p.catch(() => cache.delete(path)); // allow a retry after an error
    cache.set(path, p);
  }
  return cache.get(path);
}

// ---------------------------------------------------------------- DOM helpers
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export function h(html) {
  const t = document.createElement("template");
  t.innerHTML = html.trim();
  return t.content.firstElementChild;
}
export function swatch(m) { return `<span class="swatch" style="background:${C[m]}"></span>`; }
export function chip(m) { return `<span class="chip">${swatch(m)}${LABELS[m]}</span>`; }

// ---------------------------------------------------------------- formatting
export function fmt(v, digits = 3) {
  if (v === null || v === undefined || Number.isNaN(v)) return "—";
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e5)) {
    const [m, e] = v.toExponential(digits - 1).split("e");
    return `${m}×10<sup>${parseInt(e, 10)}</sup>`;
  }
  return Number(v.toPrecision(digits)).toString();
}
export function fmtPlain(v, digits = 3) {
  if (v === null || v === undefined) return "—";
  const a = Math.abs(v);
  if (a !== 0 && (a < 1e-3 || a >= 1e5)) return v.toExponential(digits - 1);
  return Number(v.toPrecision(digits)).toString();
}
export const median = (a) => { const s = [...a].sort((x, y) => x - y); const n = s.length; return n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2; };

// ---------------------------------------------------------------- icons (simple line icons)
const P = {
  play: '<path d="M7 5v14l12-7z" fill="currentColor" stroke="none"/>',
  pause: '<path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" stroke="none"/>',
  prev: '<path d="M15 6l-6 6 6 6"/>',
  next: '<path d="M9 6l6 6-6 6"/>',
  first: '<path d="M17 6l-6 6 6 6M7 6v12"/>',
  last: '<path d="M7 6l6 6-6 6M17 6v12"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  sliders: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
  chart: '<path d="M4 19V5M4 19h16"/><path d="M7 15c3-1 4-7 7-7s3 4 6 3"/>',
  wave: '<path d="M3 15c3 0 3-8 6-8s3 10 6 10 3-6 6-6"/>',
  mountain: '<path d="M3 19l6-9 4 5 3-3 5 7z"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.8" fill="currentColor"/>',
  flask: '<path d="M9 3h6M10 3v6L4.5 18.5A1.6 1.6 0 0 0 6 21h12a1.6 1.6 0 0 0 1.5-2.5L14 9V3"/><path d="M7 15h10"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h0"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  restart: '<path d="M4 12a8 8 0 1 0 2.5-5.8M4 4v4h4"/>',
  sparkle: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>',
  bolt: '<path d="M13 3L5 13h6l-1 8 8-10h-6z"/>',
  table: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 10h16M10 10v9"/>',
  grid: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
  trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6"/>',
  cube: '<path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/><path d="M12 12l8-4.5M12 12v9M12 12L4 7.5"/>',
};
export function icon(name) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || ""}</svg>`;
}

// ---------------------------------------------------------------- controls
// segmented control: options = [[value, label, swatchColor?], ...]
export function seg(el, options, value, onChange, { multi = false } = {}) {
  el.classList.add("seg");
  if (multi) el.classList.add("multi");
  el.setAttribute("role", multi ? "group" : "radiogroup");
  el.innerHTML = (multi ? "" : '<span class="thumb"></span>') + options.map(([v, label, col]) =>
    `<button type="button" data-v="${v}">${col ? `<span class="swatch" style="background:${col}"></span>` : ""}${label}</button>`).join("");
  let cur = multi ? new Set(value) : value;
  const thumb = el.querySelector(".thumb");
  const paint = () => {
    el.querySelectorAll("button").forEach((b) => {
      const on = multi ? cur.has(b.dataset.v) : b.dataset.v === String(cur);
      b.classList.toggle("on", on);
      b.setAttribute(multi ? "aria-pressed" : "aria-checked", on);
      if (on && thumb) { thumb.style.left = b.offsetLeft + "px"; thumb.style.width = b.offsetWidth + "px"; }
    });
  };
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    if (multi) {
      cur.has(b.dataset.v) ? cur.delete(b.dataset.v) : cur.add(b.dataset.v);
      if (!cur.size) cur.add(b.dataset.v); // keep at least one selected
      paint(); onChange([...cur]);
    } else if (b.dataset.v !== String(cur)) {
      cur = b.dataset.v; paint(); onChange(cur);
    }
  });
  requestAnimationFrame(paint);
  new ResizeObserver(paint).observe(el);
  return { set(v) { cur = multi ? new Set(v) : v; paint(); } };
}

// slider with a value read-out
export function range(el, { label, min, max, step, value, format = (v) => v, onInput, onChange }) {
  el.classList.add("range");
  el.innerHTML = `<div class="range-head"><span class="label">${label}</span><output></output></div>
    <input type="range" min="${min}" max="${max}" step="${step}" value="${value}" aria-label="${label}">`;
  const input = el.querySelector("input"), out = el.querySelector("output");
  const paint = () => {
    out.innerHTML = format(Number(input.value));
    input.style.setProperty("--p", ((input.value - min) / (max - min)) * 100 + "%");
  };
  input.addEventListener("input", () => { paint(); onInput && onInput(Number(input.value)); });
  input.addEventListener("change", () => onChange && onChange(Number(input.value)));
  paint();
  return { input, set(v) { input.value = v; paint(); }, get value() { return Number(input.value); } };
}

export function stepper(el, { min, max, value, onChange }) {
  el.classList.add("stepper");
  el.innerHTML = `<button type="button" aria-label="Previous">−</button><output>${value}</output><button type="button" aria-label="Next">+</button>`;
  let v = value;
  const [dec, inc] = el.querySelectorAll("button"), out = el.querySelector("output");
  const set = (n) => { v = Math.min(max, Math.max(min, n)); out.textContent = v; onChange(v); };
  dec.onclick = () => set(v - 1);
  inc.onclick = () => set(v + 1);
  return { get value() { return v; } };
}

export function popover(el) {
  const btn = el.querySelector("button");
  btn.addEventListener("click", (e) => { e.stopPropagation(); el.classList.toggle("open"); });
  el.querySelector(".pop-panel").addEventListener("click", (e) => e.stopPropagation());
  const close = () => el.classList.remove("open");
  document.addEventListener("click", close);
  return close;
}

export function toast(html, ms = 2600) {
  const el = h(`<div class="toast">${html}</div>`);
  $("#toasts").appendChild(el);
  setTimeout(() => { el.classList.add("out"); setTimeout(() => el.remove(), 300); }, ms);
}

// numbers that count up when they come into view
export function countUp(el, to, { dur = 1400, decimals = 0, suffix = "", prefix = "" } = {}) {
  const start = performance.now();
  const step = (t) => {
    const k = Math.min(1, (t - start) / dur), e = 1 - Math.pow(1 - k, 4);
    el.textContent = prefix + (to * e).toLocaleString("en-US", { maximumFractionDigits: decimals, minimumFractionDigits: decimals }) + suffix;
    if (k < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function reveal(root) {
  const io = new IntersectionObserver((entries) => entries.forEach((en) => {
    if (en.isIntersecting) { en.target.classList.add("in"); en.target.dispatchEvent(new Event("reveal")); io.unobserve(en.target); }
  }), { threshold: 0.15, rootMargin: "0px 0px -40px 0px" });
  $$(".reveal", root).forEach((el) => io.observe(el));
}

export function loading(el, text = "Running the real Python code…") {
  el.classList.add("skeleton");
  el.innerHTML = `<div class="loading-msg"><span><span class="spinner"></span>${text}</span></div>`;
}
export function loaded(el) { el.classList.remove("skeleton"); el.innerHTML = ""; }
export function failed(el, err) {
  el.classList.remove("skeleton");
  el.innerHTML = `<div class="callout">${icon("info")}<div>Could not load the data: ${err.message}. Is <span class="mono">python server.py</span> still running?</div></div>`;
}

// ---------------------------------------------------------------- charts (Plotly)
export function layout(extra = {}) {
  const base = {
    paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)",
    font: { family: getComputedStyle(document.body).fontFamily, size: 12.5, color: C.text2 },
    margin: { l: 58, r: 20, t: 10, b: 46 },
    showlegend: false,
    hoverlabel: { bgcolor: "#1a202b", bordercolor: "rgba(255,255,255,0.14)", font: { color: C.text, size: 13 } },
    xaxis: axis(), yaxis: axis(),
    dragmode: false,
  };
  return deepMerge(base, extra);
}
export function axis(extra = {}) {
  return deepMerge({
    gridcolor: C.grid, zeroline: false, linecolor: "rgba(255,255,255,0.1)", showline: false,
    tickfont: { color: C.muted, size: 12 }, title: { font: { color: C.muted, size: 12.5 }, standoff: 12 },
    ticks: "", automargin: true,
  }, extra);
}
export function logAxis(title, extra = {}) {
  return axis({ type: "log", title: { text: title }, dtick: 1, exponentformat: "power", ...extra });
}
export const CONFIG = { displayModeBar: false, responsive: true, scrollZoom: false };
export const CONFIG_3D = { displaylogo: false, responsive: true, modeBarButtonsToRemove: ["toImage", "resetCameraLastSave3d", "hoverClosest3d", "orbitRotation", "tableRotation"] };

export function plot(el, data, lay, config = CONFIG) {
  return window.Plotly.react(el, data, lay, config);
}
export function whenPlotly() {
  return new Promise((res) => {
    const check = () => (window.Plotly ? res() : setTimeout(check, 30));
    check();
  });
}

function deepMerge(a, b) {
  const out = { ...a };
  for (const [k, v] of Object.entries(b)) {
    out[k] = v && typeof v === "object" && !Array.isArray(v) && a[k] && typeof a[k] === "object" ? deepMerge(a[k], v) : v;
  }
  return out;
}
