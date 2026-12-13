// Shared pieces of the BayesLab front end: colors, data loading, chart theme,
// small UI controls and formatting.

export const C = {
  random_search: "#e8622a",
  bo_ei: "#2a72d4",
  bo_lcb: "#0e9f78",
  star: "#f5b800",
  min: "#d6334a",
  ink: "#0a0a0b",
  text: "#0a0a0b",
  text2: "#3f3f46",
  muted: "#62626b",
  faint: "#a1a1aa",
  grid: "#f0f0f1",
  line: "#e4e4e7",
  bg: "#ffffff",
  surface: "#ffffff",
};
export const LABELS = { random_search: "Random Search", bo_ei: "BO-EI", bo_lcb: "BO-LCB" };
export const METHODS = ["random_search", "bo_ei", "bo_lcb"];
export const PROBLEMS = { branin: "Branin 2D", hartmann6: "Hartmann-6 6D", forrester: "Forrester 1D" };

// function values: one neutral hue, darker = lower f (the minima are the dark valleys)
export const SURFACE_SCALE = [[0, "#2a2e35"], [0.15, "#4d535d"], [0.4, "#9aa0a9"], [0.7, "#dcdfe3"], [1, "#f6f7f8"]];
// acquisition: white (0) to amber (best); amber links it to the yellow "next point" star
export const ACQ_SCALE = [[0, "#ffffff"], [0.4, "#fbe3a4"], [0.8, "#e8a93a"], [1, "#c98410"]];

export function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

// ---------------------------------------------------------------- data
const cache = new Map();
export function api(path) {
  if (!cache.has(path)) {
    const p = fetch(path).then(async (r) => {
      // a proxy in front of the server may answer an error with an HTML page
      const body = await r.json().catch(() => ({ error: `the server answered ${r.status}` }));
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
// common marker styles of the charts
export const MARK = {
  start: { symbol: "square", size: 8, color: "#ffffff", line: { color: "#16181d", width: 1.5 } },
  star: { symbol: "star", size: 19, color: "#f5b800", line: { color: "#16181d", width: 1.2 } },
  min: { symbol: "x-thin", size: 12, line: { color: "#d6334a", width: 2.5 } },
  dot: (color, size = 8) => ({ size, color, line: { color: "#ffffff", width: 1.2 } }),
};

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

// an old Plotly chart must be purged before its DOM is replaced, otherwise
// the next Plotly.react on the same element draws nothing
function purge(el) { if (window.Plotly && el._fullLayout) window.Plotly.purge(el); }

export function loading(el, text = "Running the real Python code…") {
  purge(el);
  el.classList.add("skeleton");
  el.innerHTML = `<div class="loading-msg"><span><span class="spinner"></span>${text}</span></div>`;
}
export function loaded(el) { el.classList.remove("skeleton"); el.innerHTML = ""; }
export function failed(el, err) {
  purge(el);
  el.classList.remove("skeleton");
  el.innerHTML = `<div class="callout">${icon("info")}<div>Could not load the data: ${err.message}. Please try again in a moment.</div></div>`;
}

// ---------------------------------------------------------------- charts (Plotly)
const FONT = '"Geist", ui-sans-serif, system-ui, sans-serif';
const MONO = '"Geist Mono", ui-monospace, SFMono-Regular, monospace';

export function layout(extra = {}) {
  const base = {
    paper_bgcolor: "rgba(0,0,0,0)", plot_bgcolor: "rgba(0,0,0,0)",
    font: { family: FONT, size: 12, color: C.text2 },
    margin: { l: 56, r: 16, t: 10, b: 44 },
    showlegend: false,
    hoverlabel: { bgcolor: "#0a0a0b", bordercolor: "#0a0a0b", font: { family: FONT, color: "#fafafa", size: 12 }, align: "left", namelength: -1 },
    xaxis: axis(), yaxis: axis(),
    dragmode: false,
  };
  const out = deepMerge(base, extra);
  for (const k of Object.keys(out)) {
    // x axes get a thin baseline, y axes stay open; unified hover gets a dotted crosshair
    if (/^xaxis\d*$/.test(k) && out[k].showline === undefined) Object.assign(out[k], { showline: true, linecolor: "#e4e4e7", linewidth: 1 });
    if (/^xaxis\d*$/.test(k) && out.hovermode === "x unified")
      Object.assign(out[k], { showspikes: true, spikemode: "across", spikesnap: "cursor", spikethickness: 1, spikedash: "dot", spikecolor: C.faint });
  }
  return out;
}
export function axis(extra = {}) {
  return deepMerge({
    gridcolor: "#f1f1f3", gridwidth: 1, zeroline: false, showline: undefined,
    tickfont: { family: MONO, color: "#74747d", size: 10.5 },
    title: { font: { family: FONT, color: C.muted, size: 11.5 }, standoff: 10 },
    ticks: "", ticklen: 0, automargin: true,
  }, extra);
}
export function logAxis(title, extra = {}) {
  return axis({ type: "log", title: { text: title }, dtick: 1, exponentformat: "power", ...extra });
}
// small mono label placed inside a plot panel (instead of a rotated axis title)
export function panelLabel(text, x = 0, y = 1, extra = {}) {
  return { xref: "paper", yref: "paper", x, y, xanchor: "left", yanchor: "top", showarrow: false,
    text: text.toUpperCase(), font: { family: MONO, size: 10, color: C.muted }, ...extra };
}
// value labels at the right end of lines; pushed apart so they never overlap.
// items: [{ x, y, color, text }], range: the y range in axis units (log10 for log axes)
export function endLabels(el, items, range, { log = false, top = 10, bottom = 44, gap = 17 } = {}) {
  const H = Math.max(120, (el.clientHeight || 400) - top - bottom);
  const toPx = (v) => (1 - ((log ? Math.log10(v) : v) - range[0]) / (range[1] - range[0])) * H;
  const placed = items.map((it) => ({ ...it, px: toPx(it.y) })).sort((a, b) => a.px - b.px);
  for (let i = 1; i < placed.length; i++) placed[i].want = Math.max(placed[i].px, (placed[i - 1].want ?? placed[i - 1].px) + gap);
  placed[0].want = placed[0].px;
  const over = placed[placed.length - 1].want - H; // pushed out of the bottom: shift the group up
  if (over > 0) placed.forEach((p) => { p.want -= over; });
  return placed.map((p) => ({
    x: p.x, y: log ? Math.log10(p.y) : p.y, xref: "x", yref: "y", xanchor: "left", xshift: 10, yshift: p.px - p.want, showarrow: false,
    text: `<span style="color:${p.color}">●</span> ${p.text}`, font: { family: MONO, size: 11, color: C.text },
  }));
}
// Three maps next to each other; on a phone they are stacked, because three columns would be unreadable.
// `titles` are the labels above the maps, traces of map i use xaxis "x", "x2", "x3".
export function threeMaps(el, data, x, y, titles, height) {
  const narrow = el.clientWidth < 520, font = { family: MONO, color: C.text2, size: 10.5 };
  el.style.height = narrow ? "960px" : height + "px";
  const ax = (domain, extra) => axis({ domain, range: x, showgrid: false, title: { text: "x₁" }, ...extra });
  const ay = (extra) => axis({ range: y, showgrid: false, title: { text: "x₂" }, ...extra });
  const label = (text, px, py) => ({ x: px, y: py, xref: "paper", yref: "paper", text, showarrow: false, yanchor: "bottom", yshift: 4, font });
  const base = { height: narrow ? 960 : height, margin: { l: 44, r: 8, t: 30, b: 44 }, hovermode: "closest" };
  if (!narrow) {
    return plot(el, data, layout({ ...base, xaxis: ax([0, 0.31]), xaxis2: ax([0.345, 0.655]), xaxis3: ax([0.69, 1]), yaxis: ay(),
      annotations: titles.map((t, i) => label(t, [0.155, 0.5, 0.845][i], 1)) }));
  }
  const rows = [[0.71, 1], [0.355, 0.645], [0, 0.29]];
  return plot(el, data.map((d) => ({ ...d, yaxis: (d.xaxis || "x").replace("x", "y") })), layout({ ...base,
    xaxis: ax([0, 1], { anchor: "y", title: { text: "" } }), xaxis2: ax([0, 1], { anchor: "y2", title: { text: "" } }), xaxis3: ax([0, 1], { anchor: "y3" }),
    yaxis: ay({ domain: rows[0] }), yaxis2: ay({ domain: rows[1], anchor: "x2" }), yaxis3: ay({ domain: rows[2], anchor: "x3" }),
    annotations: titles.map((t, i) => label(t, 0.5, rows[i][1])) }));
}
export const CONFIG = { displayModeBar: false, responsive: true, scrollZoom: false };
export const CONFIG_3D = { displaylogo: false, responsive: true, modeBarButtonsToRemove: ["toImage", "resetCameraLastSave3d", "hoverClosest3d", "orbitRotation", "tableRotation"] };

export function plot(el, data, lay, config = CONFIG) {
  // the overview does not wait for Plotly before it renders, so a chart may be asked for a moment early
  if (!window.Plotly) return whenPlotly().then(() => window.Plotly.react(el, data, lay, config));
  return window.Plotly.react(el, data, lay, config);
}
// Tells an animation loop whether its element is on screen, so it can skip drawing frames nobody sees.
export function onScreen(el, margin = "120px") {
  const st = { on: true, stop() { if (io) io.disconnect(); } };
  const io = "IntersectionObserver" in window
    ? new IntersectionObserver((en) => { st.on = en[en.length - 1].isIntersecting; }, { rootMargin: margin }) : null;
  if (io) io.observe(el);
  return st;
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
