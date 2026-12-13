// Small hash router: each page module exports render(main) and may return a cleanup function.
import { $, $$, whenPlotly } from "./core.js";

const PAGES = {
  "/": () => import("./pages/overview.js"),
  "/live": () => import("./pages/live.js"),
  "/landscape": () => import("./pages/landscape.js"),
  "/acquisition": () => import("./pages/acquisition.js"),
  "/draw": () => import("./pages/draw.js"),
  "/tune": () => import("./pages/tune.js"),
  "/paint": () => import("./pages/paint.js"),
  "/flight": () => import("./pages/flight.js"),
  "/battle": () => import("./pages/battle.js"),
  "/play": () => import("./pages/play.js"),
  "/research": () => import("./pages/research.js"),
};
const TITLES = {
  "/": "BayesLab · Bayesian Optimization, step by step",
  "/live": "Live GP · BayesLab",
  "/landscape": "3D Landscape · BayesLab",
  "/acquisition": "EI vs LCB · BayesLab",
  "/draw": "Draw a function · BayesLab",
  "/tune": "Tune a real model · BayesLab",
  "/paint": "Paint lab · BayesLab",
  "/flight": "Flight lab · BayesLab",
  "/battle": "Algorithm Battle · BayesLab",
  "/play": "Human vs AI · BayesLab",
  "/research": "Research · BayesLab",
};

let cleanup = null;
let current = null;

async function show() {
  const path = (location.hash.replace(/^#/, "") || "/").split("?")[0];
  const route = PAGES[path] ? path : "/";
  if (route === current) return go();
  current = route;
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  $$(".nav [data-route]").forEach((a) => a.classList.toggle("active", a.dataset.route === route));
  $$(".nav [data-routes]").forEach((b) => b.classList.toggle("active", b.dataset.routes.split(" ").includes(route)));
  closeMenus();
  mobileMenu(false);
  document.title = TITLES[route];
  const main = $("#view");
  main.innerHTML = "";
  window.scrollTo({ top: 0, behavior: "instant" });
  // only the overview can draw before Plotly (4.8 MB) is ready; the other pages call it directly
  if (route !== "/") await whenPlotly();
  const mod = await PAGES[route]();
  if (current !== route) return; // the user already moved on
  cleanup = (await mod.render(main)) || null;
  enhance(main);
  go();
}

// Links like #/flight?go open the lab, scroll to the simulator and start it.
// The ?go is then dropped from the address, so a reload does not start it again
// and the same link works a second time.
function go() {
  if (!location.hash.includes("?go")) return;
  history.replaceState(null, "", location.hash.split("?")[0]);
  const stage = $(".paint-stage", $("#view")), btn = $("[data-go]", $("#view"));
  if (!stage || !btn) return;
  stage.classList.remove("rv");
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  window.scrollTo({ top: stage.getBoundingClientRect().top + scrollY - $(".nav").offsetHeight - 16, behavior: reduce ? "instant" : "smooth" });
  if (!btn.disabled) btn.click();
}

// Fade sections in as they scroll into view, and give cards a soft light that follows the pointer.
const REVEAL = ".page-head, .hero > *, .section > .center-head, .section > .sec-head, .how-frame, .section > .section-head, .bento > *, .rq > *, .how > *, .explore > *, .cta, .page > .card:not(.verdict):not(.transfer), .page > .grid > *, .page > .split > *, .page > .split-wide > *, .page > .tune-grid > *, .page > .paint-stage";
const io = "IntersectionObserver" in window ? new IntersectionObserver((entries) => entries.forEach((en) => {
  if (!en.isIntersecting) return;
  const el = en.target; el.classList.add("in"); io.unobserve(el);
  // drop the helper classes afterwards, so hover transitions of the element work as normal
  setTimeout(() => { el.classList.remove("rv", "in"); el.style.transitionDelay = ""; }, 1300);
}), { threshold: 0.08, rootMargin: "0px 0px -40px 0px" }) : null;
function enhance(root) {
  if (!io || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const seen = new Map();
  $$(REVEAL, root).forEach((el) => {
    const i = seen.get(el.parentNode) || 0; seen.set(el.parentNode, i + 1);
    el.classList.add("rv"); el.style.transitionDelay = Math.min(i, 6) * 70 + "ms";
    io.observe(el);
  });
  $$(".explore > a, .bento > .card, .how > .card, .rq > .card", root).forEach((el) => el.classList.add("spot"));
}
document.addEventListener("pointermove", (e) => {
  const el = e.target.closest && e.target.closest(".spot");
  if (!el) return;
  const r = el.getBoundingClientRect();
  el.style.setProperty("--mx", e.clientX - r.left + "px"); el.style.setProperty("--my", e.clientY - r.top + "px");
}, { passive: true });

window.addEventListener("hashchange", show);
window.addEventListener("scroll", () => $("#nav").classList.toggle("scrolled", window.scrollY > 8), { passive: true });
function mobileMenu(open) {
  $("#nav").classList.toggle("open", open);
  $("#burger").setAttribute("aria-expanded", String(open));
  $("#burger").setAttribute("aria-label", open ? "Close menu" : "Open menu");
}
$("#burger").addEventListener("click", () => mobileMenu(!$("#nav").classList.contains("open")));

// dropdowns open on hover with a mouse; a click (or tap) toggles them too
function closeMenus(except) {
  $$(".nav-group").forEach((g) => { if (g !== except) { g.classList.remove("open"); g.querySelector(".nav-top").setAttribute("aria-expanded", "false"); } });
}
$$(".nav-group > .nav-top").forEach((b) => b.addEventListener("click", () => {
  const g = b.parentNode, open = !g.classList.contains("open");
  closeMenus(g); g.classList.toggle("open", open); b.setAttribute("aria-expanded", String(open));
}));
$$(".nav-menu a").forEach((a) => a.addEventListener("click", () => { closeMenus(); a.blur(); }));
document.addEventListener("click", (e) => { if (!e.target.closest(".nav-group")) closeMenus(); if (!e.target.closest("#nav")) mobileMenu(false); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeMenus(); document.activeElement?.blur(); mobileMenu(false); } });
show();
