// Small hash router: each page module exports render(main) and may return a cleanup function.
import { $, $$, whenPlotly } from "./core.js";

const PAGES = {
  "/": () => import("./pages/overview.js"),
  "/live": () => import("./pages/live.js"),
  "/landscape": () => import("./pages/landscape.js"),
  "/battle": () => import("./pages/battle.js"),
  "/play": () => import("./pages/play.js"),
  "/research": () => import("./pages/research.js"),
};
const TITLES = {
  "/": "BayesLab · Bayesian Optimization, step by step",
  "/live": "Live GP · BayesLab",
  "/landscape": "3D Landscape · BayesLab",
  "/battle": "Algorithm Battle · BayesLab",
  "/play": "Human vs AI · BayesLab",
  "/research": "Research · BayesLab",
};

let cleanup = null;
let current = null;

async function show() {
  const path = (location.hash.replace(/^#/, "") || "/").split("?")[0];
  const route = PAGES[path] ? path : "/";
  if (route === current) return;
  current = route;
  if (cleanup) { try { cleanup(); } catch (e) { console.error(e); } cleanup = null; }
  $$(".nav-links a").forEach((a) => a.classList.toggle("active", a.dataset.route === route));
  $("#nav").classList.remove("open");
  document.title = TITLES[route];
  const main = $("#view");
  main.innerHTML = "";
  window.scrollTo({ top: 0, behavior: "instant" });
  await whenPlotly();
  const mod = await PAGES[route]();
  if (current !== route) return; // the user already moved on
  cleanup = (await mod.render(main)) || null;
}

window.addEventListener("hashchange", show);
window.addEventListener("scroll", () => $("#nav").classList.toggle("scrolled", window.scrollY > 8), { passive: true });
$("#burger").addEventListener("click", () => $("#nav").classList.toggle("open"));
show();
