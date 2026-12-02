/* Codon-frame post: interactive SVG / canvas figures. Data: window.CF (data.js).

   Conventions:
   - codon phase phi = (position - CDS start) mod 3; reading frame d (nt) is coloured by phase d mod 3.
   - encoder depth = embedding, then blocks 1..20.
   - rotation sign: phi0 -> phi1 -> phi2 run counter-clockwise, and +120 deg, drawn counter-clockwise, reads at +1 nt;
     -120 deg at -1 nt.
   - nothing moves until the reader presses play. */
"use strict";
(function () {
  const D = window.CF;
  if (!D) return;
  const SVGNS = "http://www.w3.org/2000/svg";
  const mq = q => (typeof window !== "undefined" && window.matchMedia ? window.matchMedia(q) : { matches: false, addEventListener() {} });

  /* ── helpers ─────────────────────────────────────────────────────────────────────────── */
  function h(tag, attrs, kids) {
    const e = document.createElement(tag);
    for (const k in attrs || {}) {
      const v = attrs[k];
      if (k === "class") e.className = v;
      else if (k === "html") e.innerHTML = v;
      else if (k === "text") e.textContent = v;
      else e.setAttribute(k, v);
    }
    for (const c of kids || []) if (c) e.appendChild(c);
    return e;
  }
  function s(tag, attrs, kids) {
    const e = document.createElementNS(SVGNS, tag);
    for (const k in attrs || {}) {
      if (k === "text") e.textContent = attrs[k];
      else e.setAttribute(k, attrs[k]);
    }
    for (const c of kids || []) if (c) e.appendChild(c);
    return e;
  }
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const fmt = (v, n) => Number(v).toFixed(n === undefined ? 2 : n);
  const sgn = v => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v);
  const mod3 = v => ((v % 3) + 3) % 3;
  const PH = () => [css("--ph0"), css("--ph1"), css("--ph2")];
  const NT = () => [css("--ntA"), css("--ntC"), css("--ntG"), css("--ntU")];
  const frameCol = d => PH()[mod3(d)];
  const frameName = d => (d === 0 ? "frame 0" : sgn(d) + " nt");
  const sc = (d0, d1, r0, r1) => v => r0 + ((v - d0) * (r1 - r0)) / (d1 - d0 || 1);
  const lsc = (d0, d1, r0, r1) => v => r0 + ((Math.log10(Math.max(v, 1e-9)) - Math.log10(d0)) * (r1 - r0)) / (Math.log10(d1) - Math.log10(d0));
  /* blog.css sets `svg text { fill: var(--ink) }`, which beats a fill ATTRIBUTE; an explicit colour goes inline */
  const T = (x, y, text, o) => {
    const e = s("text", Object.assign({ x, y, text }, o || {}));
    if (o && o.fill) e.style.fill = o.fill;
    return e;
  };
  const fitW = (el, min, max) => clamp(Math.floor((el && el.clientWidth) || max), min, max);
  const GAP = 40;
  const cols = el => { const W = Math.floor((el && el.clientWidth) || 1150); return W >= 760 ? Math.floor((W - GAP) / 2) : W; };
  const scrollBox = svg => {
    const vb = (svg.getAttribute("viewBox") || "").split(/\s+/);
    if (vb.length === 4) svg.style.minWidth = vb[2] + "px";
    return h("div", { class: "fig-scroll" }, [svg]);
  };
  const legend = items => h("div", { class: "legend" }, items.map(([sw, text]) => h("span", {}, [sw, document.createTextNode(text)])));
  const swatch = (col, shape) => {
    const g = s("svg", { width: 14, height: 14, viewBox: "0 0 14 14", "aria-hidden": "true" });
    if (shape === "dot") g.appendChild(s("circle", { cx: 7, cy: 7, r: 4.5, fill: col }));
    else if (shape === "line") g.appendChild(s("line", { x1: 1, x2: 13, y1: 7, y2: 7, stroke: col, "stroke-width": 3 }));
    else if (shape === "dash") g.appendChild(s("line", { x1: 1, x2: 13, y1: 7, y2: 7, stroke: col, "stroke-width": 1.6, "stroke-dasharray": "3 2" }));
    else g.appendChild(s("rect", { x: 1, y: 1, width: 12, height: 12, rx: 2, fill: col }));
    return g;
  };

  /* one shared tooltip (.tip from blog.css), placed beside an element on hover / focus / tap */
  let tipEl = null;
  function tipShow(target, html) {
    if (!tipEl) { tipEl = h("div", { class: "tip", role: "tooltip" }); tipEl.hidden = true; document.body.appendChild(tipEl); }
    tipEl.innerHTML = html; tipEl.hidden = false;
    if (!target.getBoundingClientRect || !tipEl.getBoundingClientRect) return;
    const r = target.getBoundingClientRect(), t = tipEl.getBoundingClientRect(), vw = window.innerWidth || 1280;
    tipEl.style.left = clamp(r.left + r.width / 2 - t.width / 2, 8, vw - t.width - 8) + "px";
    tipEl.style.top = (r.top - t.height - 8 < 8 ? r.bottom + 8 : r.top - t.height - 8) + "px";
  }
  function tipHide() { if (tipEl) tipEl.hidden = true; }
  function tipOn(node, html) {
    node.setAttribute("tabindex", "0");
    node.addEventListener("mouseenter", () => tipShow(node, html));
    node.addEventListener("focus", () => tipShow(node, html));
    node.addEventListener("click", () => tipShow(node, html));    /* touch: a tap shows it */
    node.addEventListener("mouseleave", tipHide);
    node.addEventListener("blur", tipHide);
  }
  if (typeof window !== "undefined" && window.addEventListener) window.addEventListener("scroll", tipHide, { passive: true });

  /* quiet axes: a baseline, light horizontal grid, faint tick labels */
  function plot(w, ht, m, o) {
    const g = s("svg", { viewBox: `0 0 ${w} ${ht}`, class: "plot", role: "img" });
    const b = { x0: m.l, x1: w - m.r, y0: ht - m.b, y1: m.t };
    const fa = css("--faint"), rule = css("--rule");
    for (const [v, lab] of o.yt || []) {
      const y = o.sy(v);
      g.appendChild(s("line", { x1: b.x0, x2: b.x1, y1: y, y2: y, stroke: rule }));
      g.appendChild(T(b.x0 - 9, y + 4, lab, { fill: fa, "font-size": 12, "text-anchor": "end" }));
    }
    g.appendChild(s("line", { x1: b.x0, x2: b.x1, y1: b.y0, y2: b.y0, stroke: fa }));
    for (const [v, lab] of o.xt || []) {
      const x = o.sx(v);
      g.appendChild(s("line", { x1: x, x2: x, y1: b.y0, y2: b.y0 + 5, stroke: fa }));
      g.appendChild(T(x, b.y0 + 19, lab, { fill: fa, "font-size": 12, "text-anchor": "middle" }));
    }
    if (o.xlab) g.appendChild(T((b.x0 + b.x1) / 2, ht - 3, o.xlab, { fill: css("--muted"), "font-size": 13, "text-anchor": "middle" }));
    if (o.ylab) g.appendChild(T(b.x0, b.y1 - 12, o.ylab, { fill: css("--muted"), "font-size": 13, "text-anchor": "start" }));
    g.box = b;
    return g;
  }
  function path(xs, ys, sx, sy, col, o) {
    o = o || {};
    let d = "", pen = false;
    for (let i = 0; i < xs.length; i++) {
      const X = sx(xs[i]), Y = sy(ys[i]);
      if (!isFinite(X) || !isFinite(Y)) { pen = false; continue; }
      d += (pen ? "L" : "M") + X.toFixed(1) + " " + Y.toFixed(1) + " ";
      pen = true;
    }
    return s("path", { d, fill: "none", stroke: col, "stroke-width": o.w || 2, "stroke-dasharray": o.dash || "none", "stroke-linejoin": "round", "stroke-linecap": "round", opacity: o.op === undefined ? 1 : o.op });
  }

  /* controls (styles from blog.css: .seg pills, .ctl-label) */
  function seg(label, items, init, onPick) {
    const g = h("div", { class: "grp" });
    if (label) g.appendChild(h("span", { class: "ctl-label", text: label }));
    const wrap = h("div", { class: "seg", role: "group" });
    const bs = items.map(([, lab]) => h("button", { type: "button", html: lab }));
    function mark(v) { items.forEach(([val], i) => bs[i].setAttribute("aria-pressed", String(val === v))); }
    bs.forEach((b, i) => { b.addEventListener("click", () => { mark(items[i][0]); onPick(items[i][0]); }); wrap.appendChild(b); });
    g.appendChild(wrap);
    mark(init);
    g.mark = mark;
    return g;
  }

  /* point clouds: base64 little-endian int16 pairs, SPAN units = cloud radius */
  const _unp = new Map();
  function unpack(b64) {
    let v = _unp.get(b64);
    if (v) return v;
    const bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    v = new Int16Array(u8.buffer);
    _unp.set(b64, v);
    return v;
  }
  function cloud(cv, packed, labs, cl, span) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const W = cv.clientWidth || 320, H = cv.clientHeight || 320;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    const g = cv.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    const P = unpack(packed), n = Math.min(P.length / 2, labs.length);
    const R = Math.min(W, H) / 2 - 6, cx = W / 2, cy = H / 2, k = R / span;
    const r = Math.max(0.8, Math.min(1.5, R / 150));
    const acc = cl.map(() => [0, 0, 0]);
    g.globalAlpha = 0.55;
    for (let i = 0; i < n; i++) {
      const X = cx + P[2 * i] * k, Y = cy - P[2 * i + 1] * k;
      g.fillStyle = cl[labs[i]];
      g.beginPath(); g.arc(X, Y, r, 0, 6.2832); g.fill();
      const a = acc[labs[i]]; a[0] += X; a[1] += Y; a[2]++;
    }
    g.globalAlpha = 1;
    return { R, cx, cy, cen: acc.map(a => (a[2] ? [a[0] / a[2], a[1] / a[2]] : null)) };
  }
  function centroidLabels(svgEl, geo, names, cl) {
    const W = svgEl.clientWidth || 320;
    svgEl.setAttribute("viewBox", `0 0 ${W} ${W}`);
    svgEl.replaceChildren();
    const C = geo.cen.filter(Boolean);
    let dmin = Infinity;
    for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) dmin = Math.min(dmin, Math.hypot(C[i][0] - C[j][0], C[i][1] - C[j][1]));
    if (!(dmin > 0.28 * geo.R)) return;
    geo.cen.forEach((p, i) => {
      if (!p) return;
      const dx = p[0] - geo.cx, dy = p[1] - geo.cy, d = Math.hypot(dx, dy) || 1;
      const x = clamp(p[0] + (dx / d) * 0.3 * geo.R, 14, W - 14), y = clamp(p[1] + (dy / d) * 0.3 * geo.R, 14, W - 8);
      svgEl.appendChild(T(x, y, names[i], { fill: cl[i], "font-size": 14, "font-weight": 700, "text-anchor": "middle", "dominant-baseline": "middle", "paint-order": "stroke", stroke: css("--panel"), "stroke-width": 4 }));
    });
  }

  const FIG = {};

  /* ── Figure 1a · a genomic foundation model: RNA in, a hidden-state matrix out (rows = hidden dimensions,
        columns = nucleotides; real encoder-output values for 12 dimensions, each standardised across tokens) ── */
  function gfmSchematic(W) {
    const ink = css("--ink"), mut = css("--muted"), fa = css("--faint"), rule = css("--rule"), chip = css("--chip");
    const M = D.matrix, seq = M.seq, n = seq.length, nr = M.v.length, x0 = 40, x1 = W - 40, cw = (x1 - x0) / n;
    const g = s("svg", { class: "plot", role: "img", "aria-label": "a genomic foundation model: RNA letters in, a matrix of hidden states out, one column per nucleotide" });
    const colX = i => x0 + (i + 0.5) * cw;
    /* one small arrow per column, the same in and out of the model */
    const arrowDown = (x, y0, y1) => {
      g.appendChild(s("line", { x1: x, x2: x, y1: y0, y2: y1 - 4, stroke: fa, "stroke-width": 1.2 }));
      g.appendChild(s("path", { d: `M${x} ${y1} L${x - 3.2} ${y1 - 5} L${x + 3.2} ${y1 - 5} Z`, fill: fa }));
    };
    for (let i = 0; i < n; i++) g.appendChild(T(colX(i), 26, seq[i], { fill: ink, "font-size": 15, "text-anchor": "middle", "font-family": css("--mono"), "font-weight": 500 }));
    const yS = 52, nl = 5, lh = 13, yS1 = yS + nl * lh - 5;
    for (let i = 0; i < n; i++) arrowDown(colX(i), 33, yS - 3);
    for (let k = 0; k < nl; k++) g.appendChild(s("rect", { x: x0, y: yS + k * lh, width: x1 - x0, height: lh - 5, rx: 4, fill: chip, stroke: rule }));
    g.appendChild(T((x0 + x1) / 2, yS + (nl * lh) / 2 + 4, "genomic foundation model", { fill: mut, "font-size": 13, "text-anchor": "middle", "paint-order": "stroke", stroke: chip, "stroke-width": 6 }));
    /* the output: one block of cells, a neutral grey ramp (the panel colour -> the muted ink, either theme) */
    const yM = yS1 + 20, rh = Math.min(8, Math.max(6, cw * 0.24)), gap = 1;
    for (let i = 0; i < n; i++) arrowDown(colX(i), yS1 + 4, yM - 4);
    g.appendChild(s("rect", { x: x0 - 3, y: yM - 3, width: x1 - x0 + 6, height: nr * rh + 6, rx: 4, fill: "none", stroke: rule }));
    for (let r = 0; r < nr; r++)
      for (let i = 0; i < n; i++)
        g.appendChild(s("rect", { x: x0 + i * cw + gap / 2, y: yM + r * rh + gap / 2, width: cw - gap, height: rh - gap, fill: mut, "fill-opacity": (0.06 + 0.84 * M.v[r][i]).toFixed(3) }));
    const yL = yM + nr * rh + 17;
    for (let i = 0; i < n; i++) g.appendChild(T(colX(i), yL, seq[i], { fill: fa, "font-size": 12, "text-anchor": "middle", "font-family": css("--mono") }));
    g.setAttribute("viewBox", `0 0 ${W} ${yL + 6}`);
    return g;
  }

  /* 1b and 1c share one coordinate frame (the talk's scene units), so their letters sit on the same columns */
  function frameMap(W) {
    const I = D.intro, dx = I.nt_dx, bases = I.utr + I.cds, nU = I.utr.length;
    const xs = bases.split("").map((_, i) => I.x_aug + dx * (i - nU));
    /* the same scene, viewed through a narrower window on phones (4 UTR bases + 5 codons) so the letters stay legible */
    const narrow = W < 500, iL = narrow ? nU - 4 : 0, iR = narrow ? nU + 14 : xs.length - 1;
    const X0 = xs[iL] - 0.5, X1 = xs[iR] + 0.5, k = (W - 8) / (X1 - X0);
    return { I, dx, bases, nU, xs, narrow, iL, iR, X0, X1, k, px: x => 4 + (x - X0) * k };
  }

  /* once rendered (and again when web fonts arrive): the 1c row label's box centred vertically on the digit row */
  function placeRowLabel(root) {
    if (!root || !root.querySelector) return;
    const row = root.querySelector("text.phirow"), phi = root.querySelector("text.phi");
    try {
      const a = row.getBBox(), b = phi.getBBox();
      if (a.height && b.height) row.setAttribute("y", (+row.getAttribute("y") + (b.y + b.height / 2) - (a.y + a.height / 2)).toFixed(2));
    } catch (e) { /* not rendered */ }
  }

  /* ── Figure 1c · codon phase along the same HBB mRNA, across the full width: 1b's letter and box style;
        phi_0/1/2 under each coding base (same x as the base), in its phase colour; UTR bases muted, unlabelled ── */
  function phaseDef(W) {
    const I = D.intro, cod = css("--coding"), non = css("--noncoding"), mut = css("--muted"), ph = PH();
    const narrow = W < 500, nU = narrow ? 3 : 4, nC = narrow ? 4 : 6;          /* desktop: AUG + 5 codons */
    const bases = I.utr.slice(-nU) + I.cds.slice(0, 3 * nC), n = bases.length;
    const L0 = narrow ? 104 : 118, cw = Math.min(30, (W - L0 - 6) / n), bx = i => L0 + (i + 0.5) * cw;
    const fs = Math.max(12, Math.min(16, cw * 0.62)), bh = Math.round(fs * 1.7), yc = bh / 2 + 4, yLab = yc + bh / 2 + fs + 8, H = Math.round(yLab + 8);
    const g = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "plot", role: "img", "aria-label": "codon phase: each coding base labelled phi 0, 1 or 2 by its position within its codon, counted from the start of the coding sequence" });
    for (let c = 0; c < nC; c++)
      g.appendChild(s("rect", { x: L0 + (nU + 3 * c) * cw + 1.5, y: yc - bh / 2, width: 3 * cw - 3, height: bh, rx: 5, fill: cod, "fill-opacity": 0.12, stroke: cod, "stroke-width": 2 }));
    for (let i = 0; i < n; i++) {
      const coding = i >= nU, p = (i - nU + 3 * nU) % 3;
      g.appendChild(T(bx(i), yc + fs * 0.36, bases[i], { fill: coding ? cod : non, "font-size": fs, "text-anchor": "middle", "font-family": css("--mono"), "font-weight": 500, opacity: coding ? 1 : 0.55, class: "nt", "data-i": i }));
      if (!coding) continue;
      /* the phase digit alone, centred on the base's own x, tabular figures in the mono face so every digit has
         the same advance and the row reads at one even pitch */
      g.appendChild(T(bx(i), yLab, String(p), { fill: ph[p], "font-size": fs, "font-weight": 700, "text-anchor": "middle", "font-family": css("--mono"), style: "font-variant-numeric: tabular-nums", class: "phi", "data-i": i }));
    }
    g.appendChild(T(L0 - 12, yLab, "codon phase φ", { fill: mut, "font-size": narrow ? 11.5 : 12, "text-anchor": "end", class: "phirow" }));
    return g;
  }

  /* ── Figure 1b · translation: the ribosome reading codons, the amino acids made so far ─── */
  function translationFrame(W) {
    const F = frameMap(W), { I, dx, bases, nU, xs, iL, iR, X0, X1, k, px } = F;
    const cod = css("--coding"), non = css("--noncoding"), grey = css("--faint");
    const Y0 = I.y_bead + 0.55, Y1 = I.rib.sy - I.rib.sh / 2 - 0.15, H = Math.round((Y0 - Y1) * k) + 8;
    const py = y => 4 + (Y0 - y) * k;
    const g = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "plot", role: "img", "aria-label": "an mRNA being translated: codons read in triplets into amino acids" });
    const xa = I.x_aug - dx / 2;
    g.appendChild(s("line", { x1: px(X0), x2: px(xa), y1: py(I.y_backbone), y2: py(I.y_backbone), stroke: non, "stroke-width": 5, "stroke-linecap": "round" }));
    g.appendChild(s("line", { x1: px(xa), x2: px(X1), y1: py(I.y_backbone), y2: py(I.y_backbone), stroke: cod, "stroke-width": 5, "stroke-linecap": "round" }));
    const cx = [...Array(8)].map((_, c) => I.x_aug + dx * (3 * c + 1));
    const r = I.rib, xr = cx[I.n_slow - 1];
    for (const [hh, yy] of [[r.lh, r.ly], [r.sh, r.sy]])
      g.appendChild(s("rect", { x: px(xr - r.w / 2), y: py(yy + hh / 2), width: r.w * k, height: hh * k, rx: Math.min(0.5, hh / 2) * k, fill: grey, "fill-opacity": 0.18, stroke: grey, "stroke-width": 1.4 }));
    bases.split("").forEach((b, i) => {
      if (i < iL || i > iR) return;
      const c = i < nU ? non : cod;
      g.appendChild(s("line", { x1: px(xs[i]), x2: px(xs[i]), y1: py(I.y_backbone), y2: py(I.y_backbone + 0.13), stroke: c, "stroke-width": 1.6 }));
      g.appendChild(T(px(xs[i]), py(I.y_nt) + 0.11 * k, b, { fill: c, "font-size": Math.max(10, 0.3 * k), "text-anchor": "middle", "font-family": css("--mono"), "font-weight": 500 }));
    });
    const groups = [];
    for (let c = 1; c < I.n_slow; c++) g.appendChild(s("line", { x1: px(cx[c - 1]), x2: px(cx[c]), y1: py(I.y_bead), y2: py(I.y_bead), stroke: css("--bead"), "stroke-width": 3 }));
    for (let c = 0; c < I.n_slow; c++) {
      const box = s("rect", { x: px(cx[c] - (3 * dx - 0.06) / 2), y: py(I.y_nt + 0.31), width: (3 * dx - 0.06) * k, height: 0.62 * k, rx: 0.1 * k, fill: cod, "fill-opacity": 0.12, stroke: cod, "stroke-width": 2 });
      const link = s("line", { x1: px(cx[c]), x2: px(cx[c]), y1: py(I.y_nt + 0.34), y2: py(I.y_bead - 0.3), stroke: grey, "stroke-width": 1.2, "stroke-dasharray": "3 3", opacity: 0.7 });
      /* bead / label colours from --bead / --bead-ink (>= 4.5:1 in both themes) */
      const bead = s("circle", { cx: px(cx[c]), cy: py(I.y_bead), r: 0.27 * k, fill: css("--bead") });
      const fs = Math.max(12, 0.27 * k);
      const lab = T(px(cx[c]), py(I.y_bead) + fs * 0.36, I.protein[c], { fill: css("--bead-ink"), "font-size": fs, "font-weight": 700, "text-anchor": "middle" });
      const grp = s("g", { class: "pick" }, [box, link, bead, lab, s("title", { text: `codon ${I.cds.slice(3 * c, 3 * c + 3)} → ${I.protein[c]}` })]);
      grp.addEventListener("mouseenter", () => { box.setAttribute("fill-opacity", 0.35); box.setAttribute("stroke-width", 3); link.setAttribute("opacity", 1); bead.setAttribute("r", 0.32 * k); });
      grp.addEventListener("mouseleave", () => { box.setAttribute("fill-opacity", 0.12); box.setAttribute("stroke-width", 2); link.setAttribute("opacity", 0.7); bead.setAttribute("r", 0.27 * k); });
      groups.push(grp);
    }
    groups.forEach(gr => g.appendChild(gr));
    return g;
  }
  FIG.opening = (el) => {
    function draw() {
      const W = fitW(el, 300, 700);                          /* a, b, c stacked, each the figure column's width */
      el.replaceChildren(
        h("div", { class: "panel" }, [h("div", { class: "plab", text: "a" }), gfmSchematic(W)]),
        h("div", { class: "panel", style: "margin-top:1.2rem" }, [h("div", { class: "plab", text: "b" }), translationFrame(W),
          legend([[swatch(css("--noncoding"), "line"), "untranslated region"], [swatch(css("--coding"), "line"), "coding sequence"], [swatch(css("--bead"), "dot"), "amino acid"]])]),
        h("div", { class: "panel", style: "margin-top:0.8rem" }, [h("div", { class: "plab", text: "c" }), phaseDef(W)]));
      placeRowLabel(el);
    }
    draw();
    if (typeof document !== "undefined" && document.fonts && document.fonts.ready) document.fonts.ready.then(() => placeRowLabel(el));
    return draw;
  };

  /* ── Figure 2 · the period-3 signal: one gene's norm, the spectrum, and the four models ───── */
  FIG.signal = (el) => {
    const N = D.norm, S = D.spec, F = S.f, j = S.j;
    function panelA(W) {
      const cc = css("--coding"), nc = css("--noncoding"), fa = css("--faint"), ink = css("--ink");
      const lo = Math.min(...N.coding, ...N.intron), hi = Math.max(...N.coding, ...N.intron), pad = 0.1 * (hi - lo);
      const g = s("svg", { viewBox: `0 0 ${W} 300`, class: "plot", role: "img", "aria-label": "per-base norm along a coding exon and an intron" });
      const gx = sc(0, N.n_nt, 4, W - 4);
      g.appendChild(s("line", { x1: 4, x2: W - 4, y1: 18, y2: 18, stroke: fa, "stroke-width": 1.5 }));
      for (const [a, b] of N.ex) g.appendChild(s("rect", { x: gx(a), y: 11, width: Math.max(2, gx(b) - gx(a)), height: 14, fill: cc, rx: 1.5, opacity: 0.85 }));
      for (const [st, col] of [[N.start_coding, cc], [N.start_intron, nc]]) {
        const x = gx(st + N.win / 2);
        g.appendChild(s("path", { d: `M${x} 30 L${x - 5} 38 L${x + 5} 38 Z`, fill: col }));
      }
      const XL = 30;                                        /* traces start right of the shared, rotated y-axis title */
      const tr = (vals, seq, y0, col, name) => {
        const Ht = 100, sy = sc(lo - pad, hi + pad, y0 + Ht, y0), sx = sc(0, vals.length - 1, XL, W - 8);
        for (let i = 0; i < vals.length; i += 3) g.appendChild(s("line", { x1: sx(i), x2: sx(i), y1: y0, y2: y0 + Ht, stroke: css("--rule") }));
        g.appendChild(path(vals.map((_, i) => i), vals, sx, sy, col, { w: 2.2 }));
        g.appendChild(T(XL, y0 - 8, name, { fill: col, "font-size": 13, "font-weight": 600 }));
        /* hover: the base and its norm */
        const cur = s("g", { visibility: "hidden" }), dot = s("circle", { r: 4.5, fill: col }), lab = T(0, 0, "", { fill: ink, "font-size": 12.5, "font-weight": 600 });
        cur.appendChild(dot); cur.appendChild(lab); g.appendChild(cur);
        const hit = s("rect", { x: XL, y: y0, width: W - XL - 8, height: Ht, fill: "transparent", class: "hov" });
        hit.addEventListener("mousemove", e => {
          const bb = g.getBoundingClientRect(), x = ((e.clientX - bb.left) / bb.width) * W;
          const i = clamp(Math.round(((x - XL) / (W - XL - 8)) * (vals.length - 1)), 0, vals.length - 1);
          dot.setAttribute("cx", sx(i)); dot.setAttribute("cy", sy(vals[i]));
          lab.setAttribute("x", clamp(sx(i) + 8, XL, W - 175)); lab.setAttribute("y", y0 + 12);
          lab.textContent = `${seq[i] || ""} · position ${i + 1} · ‖h‖ ${fmt(vals[i], 2)}`;
          cur.setAttribute("visibility", "visible");
        });
        hit.addEventListener("mouseleave", () => cur.setAttribute("visibility", "hidden"));
        g.appendChild(hit);
      };
      tr(N.coding, N.seq_coding, 68, cc, "coding exon");
      tr(N.intron, N.seq_intron, 196, nc, "intron");
      /* one y-axis title shared by both traces, rotated, centred on their combined extent (y 68 to 296) */
      const yc = (68 + 196 + 100) / 2;
      g.appendChild(T(15, yc, "MIMIC embedding norm", { fill: css("--muted"), "font-size": 13, "text-anchor": "middle", transform: `rotate(-90 15 ${yc})`, class: "ytitle" }));
      return g;
    }
    function panelB(W) {
      const top = Math.max(...S.coding, ...S.noncoding);
      const M = { l: 40, r: 14, t: 30, b: 38 }, H = 300;
      const sx = sc(F[0], 0.5, M.l, W - M.r), sy = lsc(0.5, top * 1.5, H - M.b, M.t);
      const g = plot(W, H, M, { sx, sy, xt: [[0.1, "0.1"], [0.2, "0.2"], [1 / 3, "1/3"], [0.5, "0.5"]], yt: [[1, "1"], [10, "10"], [100, "100"]], xlab: "frequency (cycles per nucleotide)", ylab: "relative power" });
      const cc = css("--coding"), nc = css("--noncoding"), ink = css("--ink");
      g.appendChild(path(F, S.noncoding, sx, sy, nc, { w: 1.8 }));
      g.appendChild(path(F, S.coding, sx, sy, cc, { w: 2.2 }));
      g.appendChild(T(sx(1 / 3) - 10, sy(S.coding[j]) + 10, "coding", { fill: cc, "font-size": 13, "font-weight": 600, "text-anchor": "end" }));
      g.appendChild(T(sx(1 / 3) - 12, sy(S.noncoding[j]) + 4, "non-coding", { fill: nc, "font-size": 13, "font-weight": 600, "text-anchor": "end" }));
      const XA = sx(1 / 3) + 20, yc = sy(S.coding[j]), yn = sy(S.noncoding[j]);
      g.appendChild(s("line", { x1: XA, x2: XA, y1: yc + 3, y2: yn - 3, stroke: ink, "stroke-width": 1.3 }));
      for (const y of [yc + 3, yn - 3]) g.appendChild(s("line", { x1: XA - 5, x2: XA + 5, y1: y, y2: y, stroke: ink, "stroke-width": 1.3 }));
      g.appendChild(T(Math.min(XA + 10, W - 58), (yc + yn) / 2 + 7, fmt(S.ratio, 1) + "×", { fill: ink, "font-size": 18, "font-weight": 700, "font-family": css("--display") }));
      return g;
    }
    /* c · each model at its strongest layer, 95% CI; dashed = the raw sequence (3.25x) */
    function panelC() {
      const Pm = D.period3, raw = Pm.raw, rows = Pm.models;
      const M = { l: 92, r: 70, t: 34, b: 40 }, W = fitW(el, 360, 700), RH = 34, H = M.t + RH * rows.length + M.b;
      const sx = lsc(1, 220, M.l, W - M.r), ink = css("--ink"), mut = css("--muted"), fa = css("--faint");
      const g = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "plot", role: "img", "aria-label": "coding versus non-coding period-3 power by model" });
      for (const v of [1, 3, 10, 30, 100]) {
        g.appendChild(s("line", { x1: sx(v), x2: sx(v), y1: M.t - 6, y2: H - M.b, stroke: css("--rule") }));
        g.appendChild(T(sx(v), H - M.b + 19, v + "×", { fill: fa, "font-size": 12, "text-anchor": "middle" }));
      }
      g.appendChild(T((M.l + W - M.r) / 2, H - 3, "coding / non-coding period-3 power", { fill: mut, "font-size": 13, "text-anchor": "middle" }));
      rows.forEach((r, i) => {
        const y = M.t + RH * i + RH / 2, [b, lo, hi] = r.best;
        g.appendChild(T(M.l - 16, y + 5, r.name, { fill: ink, "font-size": 14, "font-weight": 600, "text-anchor": "end" }));
        g.appendChild(s("rect", { x: sx(1), y: y - 9, width: Math.max(1, sx(b) - sx(1)), height: 18, rx: 3, fill: css("--coding"), opacity: 0.85 },
          [s("title", { text: `${r.name}: ${fmt(b, 1)}× [${fmt(lo, 1)}, ${fmt(hi, 1)}]` })]));
        g.appendChild(s("line", { x1: sx(lo), x2: sx(hi), y1: y, y2: y, stroke: ink, "stroke-width": 1.6 }));
        g.appendChild(T(W - M.r + 14, y + 5, fmt(b, 1) + "×", { fill: ink, "font-size": 14, "font-weight": 700 }));
      });
      g.appendChild(s("line", { x1: sx(raw), x2: sx(raw), y1: M.t - 14, y2: H - M.b, stroke: ink, "stroke-width": 1.4, "stroke-dasharray": "4 3" }));
      g.appendChild(T(sx(raw), M.t - 20, `raw sequence ${fmt(raw, 2)}×`, { fill: mut, "font-size": 12.5, "text-anchor": "middle" }));
      return g;
    }
    function draw() {
      /* a and b side by side inside the figure column when it is at least 560px wide; stacked otherwise */
      const W = Math.floor(el.clientWidth || 660), two = W >= 560, cw = two ? Math.floor((W - 24) / 2) : W;
      el.replaceChildren(
        h("div", { style: two ? "display:grid;grid-template-columns:1fr 1fr;gap:24px" : "display:grid;gap:1.2rem" }, [
          h("div", { class: "panel" }, [h("div", { class: "plab", text: "a" }), panelA(cw)]),
          h("div", { class: "panel" }, [h("div", { class: "plab", text: "b" }), panelB(cw)])]),
        h("div", { class: "panel", style: "margin-top:1.4rem" }, [h("div", { class: "plab", text: "c" }), scrollBox(panelC())]));
    }
    draw();
    return draw;
  };

  /* ── Figure 3 · nucleotides -> codon phase: a 2 x 2 of point clouds with an encoder-depth scrubber ───── */
  FIG.quad = (el, ctl, fig) => {
    const Dp = D.depth, NL = Dp.labels.length, PEAK = Dp.labels.indexOf("18");
    const lab = i => (Dp.labels[i] === "emb" ? "embedding" : "block " + Dp.labels[i]);
    let L = PEAK, playing = false, timer = null;
    const PANELS = [["cds", "nt"], ["cds", "phase"], ["nc", "nt"], ["nc", "phase"]];
    const cells = PANELS.map(() => {
      const cv = h("canvas", { "aria-label": "hidden states in their leading plane" }), ov = s("svg", { "aria-hidden": "true" }), eta = h("div", { class: "eta" });
      return { cv, ov, eta, box: h("div", { class: "cloud" }, [cv, ov, eta]) };
    });
    const now = h("span", { class: "now" });
    const range = h("input", { type: "range", id: "cf-depth", min: 0, max: NL - 1, step: 1, value: L, "aria-label": "encoder depth" });
    const btn = h("button", { class: "btn", type: "button", text: "play" });
    el.replaceChildren(
      h("div", { class: "quad" }, [h("div"), h("div", { class: "ch", text: "colored by nucleotide" }), h("div", { class: "ch", text: "colored by codon phase" }),
        h("div", { class: "rh", text: "coding" }), cells[0].box, cells[1].box,
        h("div", { class: "rh", text: "non-coding" }), cells[2].box, cells[3].box]),
      h("div", { class: "depthbar" }, [btn, range, now]));
    function draw() {
      L = clamp(L, 0, NL - 1);
      PANELS.forEach(([row, by], i) => {
        const R = Dp.rows[row], c = cells[i], nt = by === "nt", cl = nt ? NT() : PH();
        const geo = cloud(c.cv, R.frames[L], nt ? R.nt : R.y, cl, Dp.span);
        centroidLabels(c.ov, geo, nt ? ["A", "C", "G", "U"] : ["φ0", "φ1", "φ2"], cl);
        c.eta.innerHTML = `η² <b>${fmt(nt ? R.eta_nt[L] : R.eta_fr[L], 2)}</b>`;
      });
      now.textContent = lab(L);
      range.value = L;
    }
    const stop = () => { playing = false; clearTimeout(timer); btn.textContent = "play"; };
    function play(to) {
      playing = true; btn.textContent = "pause";
      const step = () => { if (!playing) return; if (L >= to) { stop(); return; } L++; draw(); timer = setTimeout(step, 280); };
      timer = setTimeout(step, 120);
    }
    /* play walks to block 18 (the codon-phase peak) and stops there; from 18 or later it restarts at the embedding */
    btn.addEventListener("click", () => { if (playing) { stop(); return; } if (L >= PEAK) { L = 0; draw(); } play(PEAK); });
    range.addEventListener("input", () => { stop(); L = +range.value; draw(); });
    requestAnimationFrame(draw);              /* rests at block 18 until the reader presses play or drags */
    return draw;
  };

  /* ── Figure 4 · the intervention: the encoder with block 17 marked and the decoder beneath; the states extracted
        after block 17 into the codon phase plane (circle 1), rotated (circle 2), and inserted back; then the output
        compared codon by codon on one shared mRNA row: the unrotated reading in grey above it, the rotated below ─── */
  /* Figure 4b · steering success vs the encoder block after which the fitted plane is rotated: the microbial and
     metazoan curves, block 17 (panel a) marked; hover reads a block's values */
  function steerDepth(W) {
    const SD = D.steer_depth, ink = css("--ink"), mut = css("--muted"), fa = css("--faint"), mk = css("--mark");
    const M = { l: 52, r: 74, t: 8, b: 40 }, H = 138, x0 = M.l, x1 = W - M.r, y0 = H - M.b, y1 = M.t;
    const sx = sc(1, 20, x0, x1), sy = sc(0, 1, y0, y1);
    const g = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "plot", role: "img", "aria-label": "steering success by the encoder block after which the rotation is applied" });
    for (const v of [0, 0.5, 1]) {
      g.appendChild(s("line", { x1: x0, x2: x1, y1: sy(v), y2: sy(v), stroke: v ? css("--rule") : fa }));
      g.appendChild(T(x0 - 7, sy(v) + 4, String(v), { fill: fa, "font-size": 12, "text-anchor": "end" }));
    }
    for (const b of [1, 5, 10, 15, 17, 20])
      g.appendChild(T(sx(b), y0 + 15, String(b), { fill: b === 17 ? mk : fa, "font-size": 12, "font-weight": b === 17 ? 700 : 400, "text-anchor": "middle" }));
    g.appendChild(s("line", { x1: sx(17), x2: sx(17), y1: y1, y2: y0, stroke: mk, "stroke-width": 1.6 }));
    g.appendChild(T((x0 + x1) / 2, H - 4, "rotation applied after encoder block", { fill: mut, "font-size": 12.5, "text-anchor": "middle" }));
    const yc = (y0 + y1) / 2;
    g.appendChild(T(16, yc, "steering success", { fill: mut, "font-size": 12, "text-anchor": "middle", transform: `rotate(-90 16 ${yc})` }));
    const curves = [["microbial", SD.mic, ink, 1.8], ["metazoan", SD.mz, mut, 1.6]];
    for (const [name, pts, col, w] of curves) {
      g.appendChild(path(pts.map(p => p[0]), pts.map(p => p[1]), sx, sy, col, { w }));
      for (const [b, v] of pts) g.appendChild(s("circle", { cx: sx(b), cy: sy(v), r: 2.2, fill: col }));
    }
    /* direct labels in the right margin, each at its curve's last value (nothing is drawn there to collide with) */
    const ends = curves.map(([name, pts, col]) => [name, sy(pts[pts.length - 1][1]), col]);   /* microbial stacked on top */
    /* both curves end near 0, so lift the pair clear of the x-axis: lower label sits above the baseline, the other stacked over it */
    ends[1][1] = Math.min(ends[1][1], y0 - 16);
    ends[0][1] = Math.min(ends[0][1], ends[1][1] - 15);
    for (const [name, y, col] of ends) g.appendChild(T(x1 + 10, y + 4, name, { fill: col, "font-size": 12.5, "font-weight": 600 }));
    /* hover: the nearest block, both values */
    const cur = s("g", { visibility: "hidden" }), vl = s("line", { y1: y1, y2: y0, stroke: fa, "stroke-dasharray": "3 3" }), lab = T(0, y1 + 12, "", { fill: ink, "font-size": 12, "font-weight": 600 });
    cur.appendChild(vl); cur.appendChild(lab); g.appendChild(cur);
    const hit = s("rect", { x: x0, y: y1, width: x1 - x0, height: y0 - y1, fill: "transparent", class: "hov" });
    hit.addEventListener("mousemove", e => {
      const bb = g.getBoundingClientRect(), x = ((e.clientX - bb.left) / bb.width) * W, b = clamp(Math.round(1 + ((x - x0) / (x1 - x0)) * 19), 1, 20);
      const v = arr => { const p = arr.find(q => q[0] === b); return p ? fmt(p[1], 2) : "–"; };
      vl.setAttribute("x1", sx(b)); vl.setAttribute("x2", sx(b));
      lab.textContent = `block ${b} · microbial ${v(SD.mic)} · metazoan ${v(SD.mz)}`;
      lab.setAttribute("x", sx(b) > (x0 + x1) / 2 ? sx(b) - 8 : sx(b) + 8); lab.setAttribute("text-anchor", sx(b) > (x0 + x1) / 2 ? "end" : "start");
      cur.setAttribute("visibility", "visible");
    });
    hit.addEventListener("mouseleave", () => cur.setAttribute("visibility", "hidden"));
    g.appendChild(hit);
    return g;
  }

  FIG.steer = (el, ctl) => {
    const X = D.phase, Q = D.rotate;
    const lo = X.at - 3, NB = 27;
    const Pp = unpack(Q.pts), NP = Math.min(Pp.length / 2, Q.y.length);
    const RM = mq("(prefers-reduced-motion: reduce)").matches;
    const now = () => (typeof performance !== "undefined" && performance.now ? performance.now() : Date.now());
    let arm = 120, cur = 120, gen = 0, V = null;            /* arm = target angle, cur = the angle drawn now */
    function head(x, y, ang, col) {           /* a small filled arrowhead whose tip is (x, y), pointing along `ang` */
      const L = 8, Wd = 4.5, c = Math.cos(ang), sn = Math.sin(ang);
      return s("path", { d: `M${x} ${y} L${x - L * c + Wd * sn} ${y - L * sn - Wd * c} L${x - L * c - Wd * sn} ${y - L * sn + Wd * c} Z`, fill: col });
    }
    /* an arrow along straight segments through `pts`; the last point is the arrowhead's tip */
    function arrowPath(g, pts, col, w, role) {
      const n = pts.length, [xb, yb] = pts[n - 1], [xp, yp] = pts[n - 2], ang = Math.atan2(yb - yp, xb - xp);
      const end = [xb - 7 * Math.cos(ang), yb - 7 * Math.sin(ang)];
      const d = pts.slice(0, -1).map((p, i) => (i ? "L" : "M") + p[0] + " " + p[1]).join(" ") + ` L${end[0]} ${end[1]}`;
      g.appendChild(s("path", { d, fill: "none", stroke: col, "stroke-width": w, "stroke-linejoin": "round", "data-role": role, "data-a": pts[0].join(","), "data-b": pts[n - 1].join(",") }));
      g.appendChild(head(xb, yb, ang, col));
    }
    /* the scene for the current size; every arm-dependent element is kept in V and set by update(angle) */
    function draw() {
      const W = fitW(el, 560, 720), ink = css("--ink"), mut = css("--muted"), fa = css("--faint"), mk = css("--mark"), rule = css("--rule"), ph = PH();
      const g = s("svg", { class: "plot", role: "img", "aria-label": "the states after encoder block 17 are extracted, rotated in the codon phase plane and inserted back; the decoder's output before and after" });
      /* encoder, left: 20 slabs, block 17 taller so extract (upper half) and insert (lower half) both meet it */
      const B = Q.block, ex0 = 14, ex1 = Math.round(W * 0.26), yS0 = 30, RH = 9, NBLK = 20, EX = 12;
      const top = b => yS0 + (b - 1) * RH + (b > B ? EX : 0) + 1.5, hgt = b => RH - 3 + (b === B ? EX : 0);
      const yS1 = yS0 + NBLK * RH + EX, y17 = top(B) + hgt(B) / 2, yE = y17 - 4.5, yIn = y17 + 4.5;
      g.appendChild(T((ex0 + ex1) / 2, 18, "MIMIC encoder", { fill: mut, "font-size": 12.5, "text-anchor": "middle" }));
      for (let b = 1; b <= NBLK; b++)
        g.appendChild(s("rect", { x: ex0, y: top(b), width: ex1 - ex0, height: hgt(b), rx: 2, fill: b === B ? mk : css("--chip"), stroke: b === B ? mk : rule, "stroke-width": 1 }, [s("title", { text: `encoder block ${b}` })]));
      const yDec = yS1 + 22;
      g.appendChild(s("line", { x1: (ex0 + ex1) / 2, x2: (ex0 + ex1) / 2, y1: yS1 + 1, y2: yDec, stroke: rule, "stroke-width": 1.4 }));
      g.appendChild(s("rect", { x: ex0, y: yDec, width: ex1 - ex0, height: 32, rx: 8, fill: css("--chip"), stroke: rule }));
      g.appendChild(T((ex0 + ex1) / 2, yDec + 21, "MIMIC decoder", { fill: ink, "font-size": 13, "font-weight": 600, "text-anchor": "middle", "font-family": css("--display") }));
      /* two discs of radius DR on the extract line: circle 1 = the original states, circle 2 = the rotated ones */
      const LEADX = 64, GAPX = 70, DR = Math.min(88, Math.floor((W - ex1 - LEADX - GAPX - 12) / 4)), R = DR - 4, pcy = yE, k = R / Q.span;
      const c1x = ex1 + LEADX + DR, c2x = c1x + 2 * DR + GAPX;
      const yI = pcy + DR + 18, xI = ex1 + 22;               /* the insert elbow: down, left, up, left onto the slab */
      g.setAttribute("data-geo", JSON.stringify({ slab: [ex1, top(B), top(B) + hgt(B)], c1: [c1x, pcy, DR], c2: [c2x, pcy, DR] }));
      const base = (cx, gr, r, op) => {
        for (let i = 0; i < NP; i++) gr.appendChild(s("circle", { cx: cx + Pp[2 * i] * k, cy: pcy - Pp[2 * i + 1] * k, r, fill: ph[Q.y[i]] }));
        if (op !== undefined) gr.setAttribute("opacity", op);
        g.appendChild(gr);
        return gr;
      };
      const cen = [0, 1, 2].map(p => {                       /* each phase's centroid, offset from the disc centre */
        let x = 0, y = 0, n = 0;
        for (let i = 0; i < NP; i++) if (Q.y[i] === p) { x += Pp[2 * i] * k; y += Pp[2 * i + 1] * k; n++; }
        return [x / (n || 1), y / (n || 1)];
      });
      const phiAt = (cx, a, p) => {                         /* label position for phase p after rotating by a (deg) */
        const t = (a * Math.PI) / 180, [x, y] = cen[p], rx = x * Math.cos(t) - y * Math.sin(t), ry = x * Math.sin(t) + y * Math.cos(t);
        const dd = Math.hypot(rx, ry) || 1, o = Math.min(dd + 16, R - 4);
        return [cx + (rx / dd) * o, pcy - (ry / dd) * o + 5];
      };
      const phiLab = p => T(0, 0, "φ" + p, { fill: ph[p], "font-size": 13.5, "font-weight": 700, "text-anchor": "middle", "paint-order": "stroke", stroke: css("--bg"), "stroke-width": 4 });
      for (const cx of [c1x, c2x]) g.appendChild(s("circle", { cx, cy: pcy, r: DR, fill: css("--panel"), stroke: "none" }));
      base(c1x, s("g"), 1.3, 0.75);
      [0, 1, 2].forEach(p => { const l = phiLab(p), [x, y] = phiAt(c1x, 0, p); l.setAttribute("x", x); l.setAttribute("y", y); g.appendChild(l); });
      /* circle 2: the originals faint and desaturated behind; the rotated cloud is the same points under one rotation
         about the disc centre, so animating the angle moves every point along its arc */
      const ghost2 = base(c2x, s("g", { style: "filter: saturate(0.6)" }), 1.5, 0);
      const live2 = base(c2x, s("g", { "data-role": "live2" }), 1.3, 0.75);
      const phi2 = [0, 1, 2].map(p => { const l = phiLab(p); g.appendChild(l); return l; });
      g.appendChild(T(c1x, pcy - DR - 10, "original", { fill: mut, "font-size": 12.5, "text-anchor": "middle" }));
      const t2 = T(c2x, pcy - DR - 10, "", { fill: mut, "font-size": 12.5, "text-anchor": "middle" });
      g.appendChild(t2);
      /* arrows, all endpoints from the constants above: extract (slab -> circle 1), rotate (circle 1 -> circle 2),
         insert (circle 2 -> slab, one elbow under the circles) */
      arrowPath(g, [[ex1, yE], [c1x - DR, pcy]], mut, 1.6, "extract");
      arrowPath(g, [[c1x + DR, pcy], [c2x - DR, pcy]], ink, 2, "rotate");
      arrowPath(g, [[c2x, pcy + DR], [c2x, yI], [xI, yI], [xI, yIn], [ex1, yIn]], mut, 1.6, "insert");
      g.appendChild(T((ex1 + c1x - DR) / 2, pcy - 8, "extract", { fill: mut, "font-size": 12, "text-anchor": "middle" }));
      g.appendChild(T((xI + c2x) / 2, yI + 16, "insert", { fill: mut, "font-size": 12, "text-anchor": "middle" }));
      const rm = c1x + DR + GAPX / 2, glyph = s("g"), ang = T(rm, pcy - 40, "", { fill: ink, "font-size": 13, "font-weight": 700, "text-anchor": "middle" });
      g.appendChild(glyph); g.appendChild(ang);
      /* the output, codon by codon on one mRNA row */
      const L0 = 92, cw = Math.min(24, Math.floor((W - L0 - 64) / NB)), x0 = L0, x1 = x0 + NB * cw;
      const yT = Math.max(yDec + 66, yI + 44), yO = yT, yBr = yT + 16, yN = yT + 40, yR = yT + 82, H = yR + 18;
      g.setAttribute("viewBox", `0 0 ${W} ${H}`);
      const side = (y, t, colr, b) => { const e = T(L0 - 14, y, t, { fill: colr, "font-size": 12.5, "font-weight": b ? 700 : 500, "text-anchor": "end" }); g.appendChild(e); return e; };
      g.appendChild(s("path", { d: `M${(ex0 + ex1) / 2} ${yDec + 32} L${(ex0 + ex1) / 2} ${yT - 18}`, stroke: rule, "stroke-width": 1.4 }));
      const fs = Math.max(12, Math.min(15, cw * 0.62));
      const resid = (dd, y, colr, bold) => {
        const rd = X.reads[String(dd)], st = X.at + rd.start, gr = s("g");     /* -1 nt starts one base EARLIER, +1 nt one later */
        for (let q = 0; q < 7; q++) gr.appendChild(T(x0 + (st - lo + 3 * q + 1.5) * cw, y, D.three[rd.aa1[q]] || rd.aa1[q], { fill: colr, "font-size": fs, "font-weight": bold ? 700 : 500, "text-anchor": "middle", "font-family": css("--mono") }));
        g.appendChild(gr);
        return gr;
      };
      /* unrotated: residues in grey, thin grey brackets over its codons */
      side(yO + 5, "no rotation", fa, false);
      resid(0, yO + 5, fa, false);
      for (let q = 0; q < 7; q++) {
        const a = x0 + (X.at - lo + 3 * q) * cw + 2, b = a + 3 * cw - 4;
        g.appendChild(s("path", { d: `M${a} ${yBr + 6} L${a} ${yBr} L${b} ${yBr} L${b} ${yBr + 6}`, fill: "none", stroke: fa, "stroke-width": 1.2 }));
      }
      /* the shared mRNA row; the rotated reading's codon boxes slide with the angle, one set per frame cross-fading */
      side(yN + 5, "mRNA", mut, false);
      const letters = [];
      for (let i = 0; i < NB; i++) { const e = T(x0 + (i + 0.5) * cw, yN + 5, X.seq[lo + i], { fill: fa, "font-size": fs, "text-anchor": "middle", "font-family": css("--mono") }); g.appendChild(e); letters.push(e); }
      const arms = [-1, 0, 1].map(dd => {
        const col = frameCol(dd), boxes = [];
        for (let q = 0; q < 7; q++) { const r = s("rect", { y: yN - 11, width: 3 * cw - 3, height: 24, rx: 4, fill: col, "fill-opacity": 0.08, stroke: col, "stroke-width": 1.6 }); g.appendChild(r); boxes.push(r); }
        return { dd, boxes, res: resid(dd, yR + 5, col, true) };
      });
      /* one angle label and one frame label for the rotated row, following the angle (never two overlapping) */
      const deg = side(yR + 5, "", ink, true), fname = T(x1 + 10, yR + 5, "", { fill: ink, "font-size": 12.5, "font-weight": 700 });
      g.appendChild(fname);
      g.appendChild(T(x1 + 10, yO + 5, "frame 0", { fill: fa, "font-size": 12.5 }));
      V = { g, live2, ghost2, phi2, phiAt, t2, glyph, ang, rm, pcy, c2x, arms, deg, fname, letters, x0, cw, ink, fa, mut };
      el.replaceChildren(h("div", { class: "panel" }, [h("div", { class: "plab", text: "a" }), scrollBox(g)]),
        h("div", { class: "panel", style: "margin-top:0.6rem" }, [h("div", { class: "plab", text: "b" }), steerDepth(fitW(el, 300, 720))]));
      update(cur);
    }
    /* draw the scene at angle a (deg, continuous): circle 2's rotation, its labels, the turn glyph and the output */
    function update(a) {
      if (!V) return;
      const { g, live2, ghost2, phi2, phiAt, t2, glyph, ang, rm, pcy, c2x, arms, deg, fname, letters, x0, cw, ink, fa } = V;
      const f = Math.min(1, Math.abs(a) / 120), off = a / 120;
      live2.setAttribute("transform", `rotate(${(-a).toFixed(3)} ${c2x} ${pcy})`);
      live2.setAttribute("opacity", (0.75 - 0.07 * f).toFixed(3));
      ghost2.setAttribute("opacity", "0.22");            /* the originals, always there; the rotated cloud uncovers them */
      phi2.forEach((l, p) => { const [x, y] = phiAt(c2x, a, p); l.setAttribute("x", x.toFixed(1)); l.setAttribute("y", y.toFixed(1)); });
      t2.textContent = Math.abs(a) < 0.5 ? "not rotated" : "rotated";
      /* turn glyph: one SVG arc (A command) of radius r0 about (rm, gy), centred on the top, spanning |a| degrees:
         counter-clockwise on screen for +, clockwise for -; a small arrowhead whose base sits on the arc's end,
         pointing along the arc's tangent there */
      const r0 = 12, gy = pcy - 18, span = (Math.abs(a) * Math.PI) / 180, dir = a >= 0 ? 1 : -1;
      const t0 = Math.PI / 2 - (dir * span) / 2, t1 = Math.PI / 2 + (dir * span) / 2;       /* math angles, CCW positive */
      const P = t => [rm + r0 * Math.cos(t), gy - r0 * Math.sin(t)];
      const [sx, sy] = P(t0), [qx, qy] = P(t1);
      /* screen tangent at t1 in the direction of travel: d/dt (cos t, -sin t) = (-sin t, -cos t), times dir */
      const tx = -Math.sin(t1) * dir, ty = -Math.cos(t1) * dir, tAng = Math.atan2(ty, tx), L = 7;
      if (span < (3 * Math.PI) / 180) glyph.replaceChildren();
      else glyph.replaceChildren(
        s("path", { d: `M${sx.toFixed(2)} ${sy.toFixed(2)} A${r0} ${r0} 0 0 ${dir > 0 ? 0 : 1} ${qx.toFixed(2)} ${qy.toFixed(2)}`, fill: "none", stroke: ink, "stroke-width": 2, "stroke-linecap": "round",
                    "data-role": "turn", "data-c": `${rm},${gy},${r0}`, "data-t": `${t0},${t1},${dir}`, "data-tip": `${qx + L * Math.cos(tAng)},${qy + L * Math.sin(tAng)}` }),
        head(qx + L * Math.cos(tAng), qy + L * Math.sin(tAng), tAng, ink));
      ang.textContent = `${sgn(Math.round(a))}°`;
      /* output: every frame's boxes sit at the sliding offset; each frame's boxes / residues / labels weigh in by
         closeness of the offset to that frame (-1, 0, +1 nt) */
      arms.forEach(({ dd, boxes, res }) => {
        const w = Math.max(0, 1 - Math.abs(off - dd)).toFixed(3);
        boxes.forEach((r, q) => { r.setAttribute("x", (x0 + (X.at + off - lo + 3 * q) * cw + 1.5).toFixed(2)); r.setAttribute("opacity", w); });
        res.setAttribute("opacity", w);
      });
      const ro = Math.round(off), rc = frameCol(ro);
      deg.textContent = `${sgn(Math.round(a))}°`; fname.textContent = frameName(ro);
      for (const e of [deg, fname]) { e.setAttribute("fill", rc); e.style.fill = rc; }
      const first = X.at + Math.min(0, ro), last = X.at + Math.max(0, ro) + 21;
      letters.forEach((e, i) => { const p = lo + i, c = p >= first && p < last ? ink : fa; e.setAttribute("fill", c); e.style.fill = c; });
      const settled = a === arm, d = arm === 120 ? 1 : arm === -120 ? -1 : 0;
      g.setAttribute("data-angle", a.toFixed(3));
      if (settled) { g.setAttribute("data-box-start", X.reads[String(d)].start); g.setAttribute("data-pep", X.reads[String(d)].aa1.join("")); }
    }
    /* press: animate the angle (not the positions) from where it is now to the target, ease-in-out; a press
       mid-flight retargets from the current angle; reduced motion = instant */
    function go(target) {
      arm = target;
      const my = ++gen;
      if (RM || typeof requestAnimationFrame === "undefined") { cur = target; update(cur); return; }
      const from = cur, t0 = now(), dur = 600 + 300 * Math.min(1, Math.abs(target - from) / 240);
      const tick = () => {
        if (my !== gen) return;
        const p = Math.min(1, (now() - t0) / dur), e = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
        cur = p < 1 ? from + (target - from) * e : target;
        update(cur);
        if (p < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }
    ctl.appendChild(seg("rotate after block 17", [[-120, "−120°"], [0, "0°"], [120, "+120°"]], arm, go));
    draw();
    return draw;
  };

  /* ── Figure 5 · cohort bars: rows = model + decoder, columns = rotation (none, -120, +120, random plane); each cell
        a 0..1 track filled to the fraction of residues in the reading that rotation predicts, coloured by that frame
        (grey = none of the three, for the random plane); the value shows in the tooltip ─── */
  FIG.cohort = (el) => {
    const G = D.xmodel.groups;
    const COLS = [["no rotation", "frame 0", 0, "z0", 0], ["−120°", "−1 nt", -1, "m1", 2], ["+120°", "+1 nt", 1, "p1", 1], ["random plane", "no frame", null, "nf", 3]];
    const ROWS = [["MIMIC", "MIMIC decoder"], ["MIMIC", "trained decoder"], ["Evo 2", "trained decoder"], ["NTv3", "trained decoder"],
                  ["HyenaDNA", "does not learn"], ["one-hot", "does not learn"]];
    function draw() {
      const W = fitW(el, 520, 720), M = { l: 140, t: 44 }, CW = (W - M.l) / 4, RH = 48, H = M.t + RH * ROWS.length + 4;
      const ink = css("--ink"), fa = css("--faint"), mut = css("--muted"), rule = css("--rule");
      const g = s("svg", { viewBox: `0 0 ${W} ${H}`, class: "plot", role: "img", "aria-label": "fraction of decoded residues in the predicted reading, by model and rotation" });
      COLS.forEach(([t, sub, dd], j) => {
        const cx = M.l + CW * j + CW / 2, col = dd === null ? mut : frameCol(dd);
        g.appendChild(T(cx, 15, t, { fill: col, "font-size": 13.5, "font-weight": 700, "text-anchor": "middle" }));
        g.appendChild(T(cx, 31, sub, { fill: col, "font-size": 12, "text-anchor": "middle" }));
      });
      ROWS.forEach(([model, dec], i) => {
        const y = M.t + RH * i + 16, dead = dec === "does not learn";
        if (i === 1) g.appendChild(s("line", { x1: 8, x2: W, y1: y - 22, y2: y - 22, stroke: rule }));
        g.appendChild(T(M.l - 14, y + 1, model, { fill: ink, "font-size": 13.5, "font-weight": 600, "text-anchor": "end" }));
        g.appendChild(T(M.l - 14, y + 16, dec, { fill: dead ? fa : mut, "font-size": 12, "text-anchor": "end", "font-style": dead ? "italic" : "normal" }));
        COLS.forEach(([arm, frame, dd, key, ai], j) => {
          const cell = G[i].arms[ai].cells[key], v = cell[0], x0 = M.l + CW * j + 10, w = CW - 20, col = dd === null ? fa : frameCol(dd);
          /* no printed values: each cell is a focusable target whose value shows in the page tooltip */
          const ci = cell[1] !== null && cell[2] !== null && cell[1] !== undefined ? ` <span class="m">[${fmt(cell[1], 2)}, ${fmt(cell[2], 2)}]</span>` : "";
          const hit = s("g", { class: "pick", role: "img", "aria-label": `${model}, ${dec}, ${arm}, ${frame}: ${fmt(v, 2)}` }, [
            s("rect", { x: x0 - 4, y: y - 14, width: w + 8, height: 26, fill: "transparent" }),
            s("rect", { x: x0, y: y - 8, width: w, height: 14, rx: 3, fill: rule, opacity: 0.55 }),
            s("rect", { x: x0, y: y - 8, width: Math.max(1.5, v * w), height: 14, rx: 3, fill: col, opacity: dead ? 0.55 : 1 })]);
          tipOn(hit, `<b>${model}</b> <span class="m">· ${dec}</span><br>${arm} <span class="m">· ${frame}</span><br><b>${fmt(v, 2)}</b>${ci}`);
          g.appendChild(hit);
        });
      });
      el.replaceChildren(scrollBox(g));
    }
    draw();
    return draw;
  };

  /* ── mount ─────────────────────────────────────────────────────────────────────────────── */
  const redraws = [];
  for (const el of document.querySelectorAll("[data-fig]")) {
    const fig = el.closest("figure"), ctl = fig.querySelector(".controls") || h("div");
    try { redraws.push(FIG[el.dataset.fig](el, ctl, fig)); }
    catch (e) { el.textContent = "Figure failed to load."; if (window.console) console.error(e); }
  }
  let t = null;
  const again = () => { clearTimeout(t); t = setTimeout(() => redraws.forEach(f => f && f()), 120); };
  window.addEventListener("resize", again);
  mq("(prefers-color-scheme: dark)").addEventListener("change", again);
  if (window.MutationObserver) new MutationObserver(again).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "class"] });
})();
