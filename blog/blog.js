// Shared blog behaviour: contents rail built from <h2 id>, active-section highlight,
// autoplaying <video> that runs only while on screen (and stays still under reduced motion).
(function () {
  "use strict";
  const reduce = (() => { try { return matchMedia("(prefers-reduced-motion: reduce)").matches; } catch (e) { return false; } })();

  function buildToc() {
    const toc = document.querySelector("nav.toc");
    if (!toc) return;
    const heads = Array.from(document.querySelectorAll(".post h2[id]"));
    if (!heads.length) { toc.hidden = true; return; }
    const ol = document.createElement("ol");
    const links = heads.map((h) => {
      const li = document.createElement("li");
      const a = document.createElement("a");
      a.href = "#" + h.id;
      a.textContent = h.dataset.toc || h.textContent;
      li.appendChild(a); ol.appendChild(li);
      return a;
    });
    const title = document.createElement("div");
    title.className = "toc-title"; title.textContent = "Contents";
    toc.replaceChildren(title, ol);
    if (!("IntersectionObserver" in window)) return;
    const seen = new Map();
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => seen.set(e.target, e.boundingClientRect.top));
      let cur = 0;
      heads.forEach((h, i) => { if (h.getBoundingClientRect().top < window.innerHeight * 0.35) cur = i; });
      links.forEach((a, i) => a.classList.toggle("active", i === cur));
    }, { rootMargin: "0px 0px -60% 0px", threshold: [0, 1] });
    heads.forEach((h) => io.observe(h));
  }

  function autoplay() {
    const vids = Array.from(document.querySelectorAll("video[data-autoplay]"));
    vids.forEach((v) => {
      v.muted = true; v.playsInline = true; v.loop = true; v.controls = false;
      v.setAttribute("muted", ""); v.setAttribute("playsinline", "");
    });
    if (reduce) return; // poster frame only
    if (!("IntersectionObserver" in window)) { vids.forEach((v) => v.play().catch(() => {})); return; }
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        const v = e.target;
        if (e.isIntersecting) v.play().catch(() => {}); else v.pause();
      });
    }, { threshold: 0.35 });
    vids.forEach((v) => io.observe(v));
  }

  function ready(fn) { if (document.readyState !== "loading") fn(); else document.addEventListener("DOMContentLoaded", fn); }
  ready(() => { buildToc(); autoplay(); });
})();
