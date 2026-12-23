/* ═══════════════════════════════════════════════════════════
   PredictView — Market Microstructure & Quant Research Desk
   Vanilla JS · GSAP ScrollTrigger · Plotly · KaTeX · Canvas
   ═══════════════════════════════════════════════════════════ */
document.documentElement.classList.add("js-ready");

const state = {
    DATA: null,
    EDGE: null,
    activeAnalysis: 0,
    learnStates: {},
    chartDataCache: {},
    currentPlatform: "all",
    filteredAnalyses: [],
    simInputs: {},
    CPP: null,
    ARCHIVE_CHARTS: {},
    heroSeries: null,
    marqueeTween: null,
    mm: null,
    revealTriggers: [],
};

const COLORS = {
    accent: "#7fd8b0", accentBright: "#a6ecd0", neutral: "#a8b2b6",
    ink: "#eceae2", ink2: "#bfc3be", muted: "#848c8b", dim: "#5b6362",
    neg: "#e2737d",
};
const PLOTLY_LAYOUT = {
    paper_bgcolor: "rgba(0,0,0,0)",
    plot_bgcolor: "rgba(7,9,10,0.5)",
    font: { family: "Geist Mono, monospace", color: COLORS.muted, size: 10 },
    margin: { l: 52, r: 22, t: 38, b: 44 },
    hovermode: "closest",
    xaxis: {
        gridcolor: "rgba(232,230,222,0.045)", zerolinecolor: "rgba(232,230,222,0.14)",
        linecolor: "rgba(232,230,222,0.09)", ticks: "outside", tickcolor: "rgba(232,230,222,0.09)",
        showspikes: true, spikecolor: "rgba(127,216,176,0.28)", spikethickness: 1, spikedash: "dot",
    },
    yaxis: {
        gridcolor: "rgba(232,230,222,0.045)", zerolinecolor: "rgba(232,230,222,0.14)",
        linecolor: "rgba(232,230,222,0.09)", ticks: "outside", tickcolor: "rgba(232,230,222,0.09)",
        showspikes: true, spikecolor: "rgba(127,216,176,0.28)", spikethickness: 1, spikedash: "dot",
    },
    hoverlabel: {
        bgcolor: "#111415", bordercolor: "rgba(127,216,176,0.35)",
        font: { color: COLORS.ink, size: 11, family: "Geist Mono, monospace" },
    },
    modebar: { bgcolor: "transparent", color: "#5b6362", activecolor: COLORS.accent },
    legend: { orientation: "h", x: 0, y: 1.06, yanchor: "bottom", font: { size: 9, color: COLORS.muted } },
};
const PLOTLY_CONFIG = {
    responsive: true, displaylogo: false,
    modeBarButtonsToRemove: ["lasso2d", "select2d", "autoScale2d", "resetScale2d"],
};
const C = {
    accent: COLORS.accent, green: COLORS.accent, red: COLORS.neg,
    amber: "#c4bfb0", blue: COLORS.neutral, neutral: COLORS.dim,
};
const COMPONENT_NAMES = ["Market", "Ridge logit", "GBDT", "MLP"];
const COMPONENT_KEYS = ["market", "logistic", "gbdt", "mlp"];

const MODEL_TEX = {
    market: String.raw`p_{\mathrm{mkt}}=\pi_t`,
    logistic: String.raw`\operatorname{logit} p=\operatorname{logit}\pi+\beta^\top z(x)`,
    gbdt: String.raw`F_M=\operatorname{logit}\pi+\nu\sum_{m=1}^{M}h_m(x)`,
    mlp: String.raw`\operatorname{logit}p=\operatorname{logit}\pi+\mathrm{MLP}(z)`,
    ensemble: String.raw`p=\sigma\!\left(\tau\operatorname{logit}\big(\textstyle\sum_k w_k f_k\big)\right)`,
};
const MODEL_FALLBACK = {
    market: "p_mkt = π_t  (efficient-market prior)",
    logistic: "logit p = logit π + βᵀ z(x)",
    gbdt: "F_M = logit π + ν Σ h_m(x)",
    mlp: "logit p = logit π + MLP(z)",
    ensemble: "p = σ(τ · logit(Σ wₖ fₖ))",
};

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const num = (v, d = 2) => Number(v).toFixed(d);
const pct = (v, d = 1, signed = false) => {
    const n = Number(v) * 100;
    return `${signed && n > 0 ? "+" : ""}${n.toFixed(d)}%`;
};
const cents = (v, d = 1) => `${(Number(v) * 100).toFixed(d)}¢`;
const shortDate = (s) => (s ? String(s).slice(2) : "—");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[c]));
const edgeTitle = () => ({});
const archiveTitle = (text) => ({
    text, font: { family: "Geist, sans-serif", size: 14, color: COLORS.ink2 },
    x: 0.02, xanchor: "left",
});

function texHTML(tex, display = false, fallback = "") {
    if (window.katex) {
        try {
            return katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: "ignore" });
        } catch (err) { /* readable fallback */ }
    }
    return `<code class="math-fallback">${esc(fallback || tex)}</code>`;
}

function hydrateMath(root = document) {
    $$("[data-tex]", root).forEach(el => {
        if (el.dataset.rendered) return;
        el.innerHTML = texHTML(el.dataset.tex, el.dataset.display !== "inline", el.dataset.fallback || "");
        el.dataset.rendered = "1";
    });
}

// ── Init ───────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", boot);

async function boot() {
    if (window.gsap && window.ScrollTrigger) {
        gsap.registerPlugin(ScrollTrigger);
        gsap.defaults({ ease: "power3.out" });
    }
    setupNavScroll();
    setupMobileNav();
    setupPlatformSwitcher();
    setupChromeMotion();
    setupMarquee();
    bindAnalysisNavOnce();
    bindKeyboardNav();
    hydrateMath();

    const chartFiles = [
        "4_maker_vs_taker.json", "5_trade_size_distribution.json",
        "7_calibration_surface.json", "8_monte_carlo_kelly.json",
        "10_whale_tracker.json", "12_spread_liquidity.json",
    ];
    const getJson = (url) => fetch(url).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); });
    const results = await Promise.allSettled([
        getJson("/api/data"), getJson("/api/edge"), getJson("/api/cpp-assessment"),
        ...chartFiles.map(f => getJson(`/api/chart-data/${f}`)),
    ]);
    const dataRes = results[0], edgeRes = results[1], cppRes = results[2];
    chartFiles.forEach((f, i) => {
        if (results[i + 3].status === "fulfilled") {
            state.ARCHIVE_CHARTS[f.replace(".json", "")] = results[i + 3].value;
            state.chartDataCache[f] = results[i + 3].value;
        }
    });

    if (dataRes.status === "fulfilled") {
        state.DATA = dataRes.value;
        applyPlatform("all");
    } else {
        console.error("Failed to load microstructure archive:", dataRes.reason);
        $("#hero-badge-text").textContent = "ARCHIVE LINK UNAVAILABLE";
        $("#hero-subtitle").textContent = "Could not load the original twelve studies. Verify /api/data and reload.";
        $("#analysis-nav").innerHTML = "";
        $("#analysis-detail").innerHTML = `<div class="loading-block">Archive unavailable — check /api/data</div>`;
    }

    if (edgeRes.status === "fulfilled") {
        state.EDGE = edgeRes.value;
        populateHeroConsole(state.EDGE);
        renderEdge(state.EDGE);
        renderAlgorithmPanels(state.EDGE);
        initHeroCanvas(state.EDGE);
        setupMotionEngine();
    } else {
        console.error("Failed to load alpha artifact:", edgeRes.reason);
        $("#edge-root").innerHTML = `<div class="loading-block">Alpha artifact unavailable — rebuild with <code>python scripts/build_edge.py --refresh</code></div>`;
        $("#provenance-root").innerHTML = `<div class="loading-block">Provenance unavailable</div>`;
    }
    state.CPP = cppRes.status === "fulfilled" ? cppRes.value : null;
    renderAtlas(state.EDGE, state.CPP);
    setupReveals();
    if (window.ScrollTrigger) ScrollTrigger.refresh();
}

// ═══════════════════════════════════════════════════════════
//  MOTION ENGINE — GSAP, micro-physics, scroll choreography
// ═══════════════════════════════════════════════════════════
function setupNavScroll() {
    const nav = $("#navbar");
    const bar = $("#scroll-progress");
    let ticking = false;
    function update() {
        nav.classList.toggle("scrolled", window.scrollY > 24);
        const max = document.documentElement.scrollHeight - window.innerHeight;
        bar.style.width = `${max > 0 ? Math.min(100, window.scrollY / max * 100) : 0}%`;
        ticking = false;
    }
    window.addEventListener("scroll", () => {
        if (!ticking) { requestAnimationFrame(update); ticking = true; }
    }, { passive: true });
    update();
}

function setupMobileNav() {
    const btn = $("#nav-toggle");
    const overlay = $("#nav-overlay");
    const links = $$(".nav-overlay-inner a", overlay);
    const setOpen = (open) => {
        overlay.classList.toggle("open", open);
        overlay.setAttribute("aria-hidden", String(!open));
        btn.setAttribute("aria-expanded", String(open));
        document.body.style.overflow = open ? "hidden" : "";
        if (open && window.gsap && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
            gsap.fromTo(links, { y: 26, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: 0.06, duration: 0.5, ease: "power3.out" });
        }
    };
    btn.addEventListener("click", () => setOpen(!overlay.classList.contains("open")));
    overlay.addEventListener("click", e => { if (e.target.closest("a") || e.target === overlay) setOpen(false); });
    document.addEventListener("keydown", e => { if (e.key === "Escape" && overlay.classList.contains("open")) setOpen(false); });
}

function setupPlatformSwitcher() {
    const container = $("#platform-switcher");
    container.addEventListener("click", e => {
        const btn = e.target.closest(".platform-btn");
        if (!btn || btn.classList.contains("active")) return;
        $$(".platform-btn", container).forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        slideNavGlider(btn);
        applyPlatform(btn.dataset.platform);
    });
    requestAnimationFrame(() => slideNavGlider($(".platform-btn.active", container)));
    window.addEventListener("resize", () => slideNavGlider($(".platform-btn.active", container)));
}

function slideNavGlider(btn) {
    const glider = $("#switcher-glider");
    if (!glider || !btn) return;
    const container = $("#platform-switcher");
    const x = btn.offsetLeft - 3;
    const w = btn.offsetWidth;
    if (window.gsap) gsap.to(glider, { x, width: w, duration: 0.45, ease: "power3.out", overwrite: true });
    else { glider.style.transform = `translateX(${x}px)`; glider.style.width = `${w}px`; }
}

function splitWords(root) {
    if (root.dataset.split) return;
    const words = root.textContent.trim().split(/\s+/);
    root.innerHTML = words.map(w => `<span class="split-word">${esc(w)}</span>`).join(" ");
    root.dataset.split = "1";
}

function scramble(el, finalText) {
    if (!el || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        if (el) el.textContent = finalText;
        return;
    }
    const chars = "01Σπ∆≡≤≥.,;:+-";
    let step = 0;
    const total = 16;
    const timer = setInterval(() => {
        step++;
        const reveal = Math.floor((step / total) * finalText.length);
        el.textContent = finalText.split("").map((c, i) => {
            if (c === " " || i < reveal) return c;
            return chars[Math.floor(Math.random() * chars.length)];
        }).join("");
        if (step >= total) { clearInterval(timer); el.textContent = finalText; }
    }, 32);
}

function setupChromeMotion() {
    // Hero headline mask reveal
    const lines = $$(".hero-title .line-inner");
    if (window.gsap && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
        gsap.fromTo(lines, { yPercent: 112 }, { yPercent: 0, duration: 0.95, stagger: 0.11, ease: "power4.out", delay: 0.1 });
        gsap.fromTo(".hero-badge, .hero-kicker, .hero-subtitle, .hero-lexicon, .hero-cta, .hero-hint, .console-shell",
            { y: 20, autoAlpha: 0 }, { y: 0, autoAlpha: 1, stagger: 0.07, duration: 0.75, ease: "power3.out", delay: 0.2 });
    }
    $$("[data-scramble]").forEach(el => scramble(el, el.dataset.scramble));
    $$(".split-words").forEach(splitWords);

    if (!window.gsap || matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Cursor-following light (quickTo, no per-frame tween allocation)
    const light = $("#cursor-light");
    if (light && !matchMedia("(pointer: coarse)").matches) {
        const xTo = gsap.quickTo(light, "x", { duration: 0.6, ease: "power3" });
        const yTo = gsap.quickTo(light, "y", { duration: 0.6, ease: "power3" });
        document.addEventListener("mousemove", e => {
            xTo(e.clientX); yTo(e.clientY);
            gsap.to(light, { opacity: 1, duration: 0.4, overwrite: "auto" });
        }, { passive: true });
    }

    // Magnetic buttons
    $$("[data-magnetic]").forEach(btn => {
        const xTo = gsap.quickTo(btn, "x", { duration: 0.45, ease: "power3" });
        const yTo = gsap.quickTo(btn, "y", { duration: 0.45, ease: "power3" });
        btn.addEventListener("mousemove", e => {
            const r = btn.getBoundingClientRect();
            xTo((e.clientX - (r.left + r.width / 2)) * 0.22);
            yTo((e.clientY - (r.top + r.height / 2)) * 0.28);
        });
        btn.addEventListener("mouseleave", () => { xTo(0); yTo(0); });
    });

    // Spotlight border light + hero parallax tilt
    document.addEventListener("pointermove", e => {
        const card = e.target.closest(".spotlight");
        if (card) {
            const r = card.getBoundingClientRect();
            card.style.setProperty("--mx", `${e.clientX - r.left}px`);
            card.style.setProperty("--my", `${e.clientY - r.top}px`);
        }
    }, { passive: true });
}

function setupMarquee() {
    const track = $("#logo-marquee");
    if (!track || !window.gsap || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    state.marqueeTween = gsap.to(track, { xPercent: -50, duration: 38, ease: "none", repeat: -1 });
    const band = $(".marquee-band");
    band.addEventListener("mouseenter", () => gsap.to(state.marqueeTween, { timeScale: -1.5, duration: 0.6 }));
    band.addEventListener("mouseleave", () => gsap.to(state.marqueeTween, { timeScale: 1, duration: 0.6 }));
    ScrollTrigger.create({
        trigger: document.body, start: 0, end: "max",
        onUpdate: self => {
            const v = Math.min(4, Math.abs(self.getVelocity()) / 520);
            gsap.to(state.marqueeTween, { timeScale: self.direction < 0 ? -(1 + v) : (1 + v), duration: 0.25, overwrite: true });
        },
        onScrubComplete: () => gsap.to(state.marqueeTween, { timeScale: 1, duration: 0.5 }),
    });
}

function setupReveals() {
    const els = $$("[data-reveal]");
    if (!window.gsap || !window.ScrollTrigger || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        els.forEach(el => el.classList.add("is-visible"));
        return;
    }
    ScrollTrigger.batch(els, {
        start: "top 88%", once: true, interval: 0.08, batchMax: 8,
        onEnter: batch => gsap.to(batch, {
            opacity: 1, y: 0, duration: 0.7, stagger: 0.07, ease: "power3.out",
            onStart: () => batch.forEach(el => el.classList.add("is-visible")),
            clearProps: "transform",
        }),
    });
}

function setupCountUps(root) {
    const nodes = $$("[data-count]", root);
    if (!window.gsap || !window.ScrollTrigger || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    nodes.forEach(el => {
        const target = Number(el.dataset.count);
        const digits = Number(el.dataset.digits || 2);
        const prefix = el.dataset.prefix || "";
        const suffix = el.dataset.suffix || "";
        const proxy = { v: 0 };
        gsap.to(proxy, {
            v: target, duration: 1.25, ease: "power3.out",
            scrollTrigger: { trigger: el, start: "top 90%", once: true },
            onUpdate: () => { el.textContent = `${prefix}${proxy.v.toFixed(digits)}${suffix}`; },
            onComplete: () => { el.textContent = `${prefix}${target.toFixed(digits)}${suffix}`; },
        });
    });
}

function setupMotionEngine() {
    const railLinks = $$(".attention-rail a[data-spy]");
    const navLinks = $$(".nav-links a[data-nav]");
    if (!window.gsap || !window.ScrollTrigger) {
        setupReveals();
        if ("IntersectionObserver" in window) {
            const io = new IntersectionObserver(entries => {
                entries.forEach(e => {
                    if (!e.isIntersecting) return;
                    railLinks.forEach(a => a.classList.toggle("active", a.dataset.spy === e.target.id));
                    navLinks.forEach(a => a.classList.toggle("active", a.dataset.nav === e.target.id));
                });
            }, { rootMargin: "-40% 0px -50% 0px" });
            ["edge", "atlas", "algorithms", "methodology", "provenance", "analyses"].forEach(id => {
                const el = document.getElementById(id); if (el) io.observe(el);
            });
        }
        return;
    }
    setupCountUps($("#edge-root"));
    setupCountUps($(".algo-track"));

    // Pinned horizontal algorithm walkthrough (desktop only, auto-reverted on mobile)
    const track = $("#algo-track");
    const pin = $("#algo-pin");
    const bar = $("#algo-progress-bar");
    const label = $("#algo-progress-label");
    const railItems = $$("#algo-rail span");
    const cards = $$(".algo-card", track);
    state.mm = gsap.matchMedia();
    state.mm.add("(min-width: 761px) and (prefers-reduced-motion: no-preference)", () => {
        const distance = () => Math.max(0, track.scrollWidth - window.innerWidth + 96);
        const tween = gsap.to(track, {
            x: () => -distance(),
            ease: "none",
            scrollTrigger: {
                trigger: pin, start: "top top",
                end: () => `+=${Math.max(distance() * 1.2, 1200)}`,
                pin: true, scrub: 1, invalidateOnRefresh: true,
                onUpdate: self => {
                    const p = self.progress;
                    bar.style.width = `${(p * 100).toFixed(1)}%`;
                    const idx = Math.min(cards.length, Math.floor(p * cards.length) + 1);
                    label.textContent = `${String(idx).padStart(2, "0")} / ${String(cards.length).padStart(2, "0")}`;
                    railItems.forEach((s, i) => s.classList.toggle("active", i <= idx - 1));
                },
            },
        });
        return () => tween.kill();
    });

    // Tracing beam: stroke draws along scroll, head follows path tangent
    const path = $("#beam-path");
    const draw = $("#beam-draw");
    const head = $("#beam-head");
    if (path && draw && head) {
        const len = path.getTotalLength();
        draw.style.strokeDasharray = `${len}`;
        draw.style.strokeDashoffset = `${len}`;
        gsap.to(draw, {
            strokeDashoffset: 0, ease: "none",
            scrollTrigger: { trigger: "#beam-section", start: "top 70%", end: "bottom 75%", scrub: 0.6 },
            onUpdate: function () {
                const pt = path.getPointAtLength(len * this.progress());
                head.setAttribute("cx", pt.x);
                head.setAttribute("cy", pt.y);
            },
        });
    }

    // Split-word section headings
    $$(".section-title.split-words").forEach(title => {
        const words = $$(".split-word", title);
        if (!words.length) return;
        gsap.from(words, {
            yPercent: 105, autoAlpha: 0, stagger: 0.055, duration: 0.8, ease: "power3.out",
            scrollTrigger: { trigger: title, start: "top 88%", once: true },
        });
    });

    // Scramble section eyebrows when entering view
    $$(".eyebrow[data-scramble]").forEach(el => {
        ScrollTrigger.create({
            trigger: el, start: "top 90%", once: true,
            onEnter: () => scramble(el, el.dataset.scramble),
        });
    });

    // Active nav link + right-edge attention guide via ScrollTrigger
    ["edge", "atlas", "algorithms", "methodology", "provenance", "analyses"].forEach(id => {
        const el = document.getElementById(id);
        if (!el) return;
        ScrollTrigger.create({
            trigger: el, start: "top 45%", end: "bottom 45%",
            onToggle: self => {
                if (self.isActive) {
                    navLinks.forEach(a => a.classList.toggle("active", a.dataset.nav === id));
                    railLinks.forEach(a => a.classList.toggle("active", a.dataset.spy === id));
                }
            },
        });
    });
}

// ── Hero console (Liveline-inspired real-data tape) ───────
function heroSeriesFromEdge(E) {
    const eq = E.backtest.equity_curve;
    const hz = E.horizon_term_structure;
    const folds = E.fold_strategy;
    return {
        TAPE: {
            label: "TAPE", sub: "compounded bankroll · start 1.000", fmt: v => v.toFixed(3),
            values: eq.map(p => p.equity), ref: 1.0, meta: eq,
            tag: i => `T${i + 1} · ${pct(eq[i].pnl, 2, true)}`,
        },
        EDGE: {
            label: "EDGE", sub: "mean model − market edge by horizon (pp)", fmt: v => `${v.toFixed(2)}pp`,
            values: hz.map(h => h.avg_edge * 100), ref: 0, meta: hz,
            tag: i => `${hz[i].horizon}d · n=${hz[i].n}`,
        },
        SKILL: {
            label: "SKILL", sub: "Brier skill by horizon vs market prior (%)", fmt: v => `${v >= 0 ? "+" : ""}${v.toFixed(2)}%`,
            values: hz.map(h => h.brier_skill * 100), ref: 0, meta: hz,
            tag: i => `${hz[i].horizon}d · AUC ${num(hz[i].auc, 3)}`,
        },
        FOLDS: {
            label: "FOLDS", sub: "per-fold realized strategy return (%)", fmt: v => `${v >= 0 ? "+" : ""}${v.toFixed(1)}%`,
            values: folds.map(f => f.total_return * 100), ref: 0, meta: folds,
            tag: i => `${folds[i].fold} · ${folds[i].n_trades} trades`,
        },
    };
}

function initHeroCanvas(E) {
    const canvas = $("#hero-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const series = heroSeriesFromEdge(E);
    state.heroSeries = series;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const windowsEl = $("#console-windows");
    let active = "TAPE";
    let target = series.TAPE.values.slice();
    let display = target.slice();
    let hoverIndex = -1;
    let w = 0, h = 0, dpr = 1, visible = true, raf = 0, phase = 0;
    const flows = E.backtest.signal_tape.slice(0, 8);

    windowsEl.innerHTML = Object.keys(series).map(k =>
        `<button class="console-win${k === "TAPE" ? " active" : ""}" type="button" data-series="${k}">${k}</button>`
    ).join("");
    windowsEl.addEventListener("click", e => {
        const b = e.target.closest(".console-win");
        if (!b || b.dataset.series === active) return;
        $$(".console-win", windowsEl).forEach(x => x.classList.remove("active"));
        b.classList.add("active");
        active = b.dataset.series;
        target = series[active].values.slice();
        $("#console-overlay-sub").textContent = series[active].sub;
        if (display.length !== target.length) display = target.slice();
    });

    const pad = () => ({ l: 16, r: 18, t: 82, b: 26 });
    function resize() {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        w = rect.width; h = rect.height;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (reduce) draw();
    }
    function xy(i, val, lo, hi) {
        const P = pad();
        const xCount = Math.max(display.length - 1, 1);
        const span = Math.max(hi - lo, 0.05);
        return [P.l + (i / xCount) * (w - P.l - P.r), h - P.b - ((val - lo) / span) * (h - P.t - P.b)];
    }
    function draw() {
        if (!w || !h || !display.length) return;
        const S = series[active];
        const lo = Math.min(...display, S.ref) - Math.max((Math.max(...display) - Math.min(...display)) * 0.12, 0.02);
        const hi = Math.max(...display, S.ref) + Math.max((Math.max(...display) - Math.min(...display)) * 0.12, 0.02);
        const P = pad();
        ctx.clearRect(0, 0, w, h);

        // faint grid + ticks
        ctx.strokeStyle = "rgba(232,230,222,0.05)";
        ctx.lineWidth = 1;
        for (let k = 0; k <= 4; k++) {
            const y = P.t + (k / 4) * (h - P.t - P.b);
            ctx.beginPath(); ctx.moveTo(P.l, y); ctx.lineTo(w - P.r, y); ctx.stroke();
        }
        ctx.font = "8px 'Geist Mono', monospace";
        ctx.fillStyle = "rgba(132,140,139,0.65)";
        [0, 0.5, 1].forEach(k => {
            const v = hi - k * (hi - lo);
            ctx.fillText(S.fmt(v), P.l + 2, P.t + k * (h - P.t - P.b) - 4);
        });

        // reference line
        const [, refY] = xy(0, S.ref, lo, hi);
        ctx.strokeStyle = "rgba(232,230,222,0.16)";
        ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.moveTo(P.l, refY); ctx.lineTo(w - P.r, refY); ctx.stroke();
        ctx.setLineDash([]);

        // area + line
        ctx.beginPath();
        display.forEach((v, i) => { const [x, y] = xy(i, v, lo, hi); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
        const grad = ctx.createLinearGradient(0, P.t, 0, h - P.b);
        grad.addColorStop(0, "rgba(127,216,176,0.22)");
        grad.addColorStop(1, "rgba(127,216,176,0)");
        const lastX = xy(display.length - 1, display[display.length - 1], lo, hi)[0];
        ctx.lineTo(lastX, h - P.b);
        ctx.lineTo(P.l, h - P.b);
        ctx.closePath();
        ctx.fillStyle = grad; ctx.fill();

        ctx.beginPath();
        display.forEach((v, i) => { const [x, y] = xy(i, v, lo, hi); if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
        ctx.strokeStyle = COLORS.accentBright;
        ctx.lineWidth = 2;
        ctx.shadowColor = "rgba(127,216,176,0.35)";
        ctx.shadowBlur = 10;
        ctx.stroke();
        ctx.shadowBlur = 0;

        // floating orderbook-like flow labels derived from real signals
        flows.forEach((f, i) => {
            const t = ((phase / 9000 + i / flows.length) % 1);
            const fx = P.l + ((i * 137) % Math.max(1, Math.floor(w - P.l - P.r - 100)));
            const fy = h - P.b - t * (h - P.t - P.b);
            ctx.globalAlpha = Math.sin(t * Math.PI) * 0.55;
            ctx.fillStyle = f.win ? COLORS.accent : COLORS.neg;
            ctx.font = "8px 'Geist Mono', monospace";
            ctx.fillText(`${f.side} ${cents(f.market_price, 0)} · ${cents(f.edge, 1)}`, fx, fy);
        });
        ctx.globalAlpha = 1;

        // live endpoint dot + momentum arrow
        const [lx, ly] = xy(display.length - 1, display[display.length - 1], lo, hi);
        ctx.fillStyle = COLORS.accentBright;
        ctx.beginPath(); ctx.arc(lx, ly, 3.2, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = "rgba(166,236,208,0.45)";
        ctx.beginPath(); ctx.arc(lx, ly, 6 + 2 * Math.sin(phase / 220), 0, Math.PI * 2); ctx.stroke();
        const prev = display[Math.max(0, display.length - 2)];
        const momentum = display[display.length - 1] - prev;
        const arrow = momentum > 1e-6 ? "↗ UP" : momentum < -1e-6 ? "↘ DOWN" : "→ FLAT";
        const mEl = $("#console-momentum");
        mEl.textContent = arrow;
        mEl.style.color = momentum >= 0 ? COLORS.accentBright : COLORS.neg;

        // overlay value (direct DOM update, no re-render)
        $("#console-overlay-value").textContent = S.fmt(display[display.length - 1]);

        // crosshair scrub
        const cross = $("#console-crosshair");
        if (hoverIndex >= 0 && hoverIndex < display.length) {
            const [hx, hy] = xy(hoverIndex, display[hoverIndex], lo, hi);
            cross.style.opacity = "1";
            cross.style.transform = `translateX(${hx}px)`;
            cross.firstElementChild.textContent = `T${hoverIndex + 1} · ${S.fmt(display[hoverIndex])}`;
            cross.firstElementChild.style.top = `${hy - P.t}px`;
            ctx.fillStyle = COLORS.accentBright;
            ctx.beginPath(); ctx.arc(hx, hy, 3.5, 0, Math.PI * 2); ctx.fill();
        } else {
            cross.style.opacity = "0";
        }
    }
    function loop(time) {
        if (!visible) { raf = 0; return; }
        phase = time;
        for (let i = 0; i < display.length; i++) {
            const goal = target[Math.min(i, target.length - 1)];
            display[i] += (goal - display[i]) * 0.08;
        }
        draw();
        raf = requestAnimationFrame(loop);
    }
    canvas.parentElement.addEventListener("mousemove", e => {
        const P = pad();
        const rel = clamp((e.clientX - canvas.getBoundingClientRect().left - P.l) / Math.max(1, w - P.l - P.r), 0, 1);
        hoverIndex = Math.round(rel * (display.length - 1));
        if (reduce) draw();
    });
    canvas.parentElement.addEventListener("mouseleave", () => { hoverIndex = -1; if (reduce) draw(); });
    resize();
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(resize).observe(canvas);
    else window.addEventListener("resize", resize);
    if ("IntersectionObserver" in window) {
        new IntersectionObserver(entries => {
            visible = entries[0].isIntersecting;
            if (visible && !raf && !reduce) raf = requestAnimationFrame(loop);
        }, { threshold: 0.01 }).observe(canvas);
    }
    if (!reduce) raf = requestAnimationFrame(loop);
}

// ── Hero & platform population ────────────────────────────
function applyPlatform(platform) {
    state.currentPlatform = platform;
    document.body.setAttribute("data-platform", platform);
    if (!state.DATA) return;
    state.filteredAnalyses = state.DATA.analyses.filter(a =>
        platform === "all" || a.platform === platform || a.platform === "both"
    );
    const pData = (state.DATA.platforms && state.DATA.platforms[platform])
        || { hero: state.DATA.hero, stats_bar: state.DATA.stats_bar };
    renderHero(pData.hero);
    renderStatsBar(pData.stats_bar);
    renderAnalysisNav();
    updateSectionHeader();
    updateFooter();
    if (state.filteredAnalyses.length) showAnalysis(0, false);
    else $("#analysis-detail").innerHTML = `<div class="loading-block">No analyses for this platform.</div>`;
}

function renderHero(hero) {
    const h = hero || state.DATA.hero;
    const badge = $("#hero-badge-text");
    badge.dataset.scramble = h.badge.toUpperCase();
    scramble(badge, h.badge.toUpperCase());
    $("#hero-subtitle").textContent = h.subtitle;
}

function renderStatsBar(statsBar) {
    const stats = statsBar || state.DATA.stats_bar;
    $("#stats-row").innerHTML = stats.map(s =>
        `<div class="stat-card"><div class="stat-label">${esc(s.label)}</div><div class="stat-value color-${esc(s.color)}">${esc(s.value)}</div><div class="stat-sub">${esc(s.sub)}</div></div>`
    ).join("");
}

function updateSectionHeader() {
    const eyebrow = $("#section-eyebrow");
    const title = $("#section-title");
    if (!eyebrow || !title) return;
    const labels = {
        all: "MICROSTRUCTURE ARCHIVE", kalshi: "KALSHI EXCHANGE", polymarket: "POLYMARKET ON-CHAIN",
    };
    eyebrow.textContent = labels[state.currentPlatform] || labels.all;
    title.textContent = `${state.filteredAnalyses.length} Field Studies`;
}

function updateFooter() {
    const texts = { all: "476M+ trades", kalshi: "72M+ Kalshi trades", polymarket: "404M+ Polymarket trades" };
    $("#footer-trades").textContent = texts[state.currentPlatform] || texts.all;
}

function populateHeroConsole(E) {
    const h = E.headline, m = E.meta;
    $("#console-skill").textContent = pct(h.brier_skill, 2, true);
    $("#console-sharpe").textContent = num(h.sharpe, 2);
    $("#console-ece").textContent = pct(h.ece_model, 1);
    $("#console-oos").textContent = m.n_oos_observations.toLocaleString();
    $("#console-run").textContent = `n=${m.n_oos_markets} markets · ${m.n_folds} folds`;
    $("#dataset-window").textContent = `${E.provenance?.filters?.kept || m.n_markets} resolved markets · ${m.date_start} → ${m.date_end}`;
    $("#edge-meta").innerHTML = `Generated ${esc(m.generated_at_utc)} · ${m.pipeline_seconds}s build<br>${m.n_markets} markets · ${m.n_observations.toLocaleString()} snapshots · ${m.n_oos_observations.toLocaleString()} OOS obs`;
    $("#prov-meta").textContent = `Fetched ${E.provenance?.fetched_at_utc || "—"} · artifact ${m.generated_at_utc}`;
    $("#nav-overlay-meta").textContent = `${m.n_markets} resolved markets · ${m.n_observations.toLocaleString()} point-in-time snapshots`;
    $("#footer-generated").textContent = `Artifact ${m.generated_at_utc}`;
}

// ═══════════════════════════════════════════════════════════
//  01 · ALPHA ENGINE
// ═══════════════════════════════════════════════════════════
function telItem(label, value, sub, accent = false, count = null, digits = 2, suffix = "", signed = false) {
    const prefix = signed && count > 0 ? "+" : "";
    const attrs = count !== null ? ` data-count="${count}" data-digits="${digits}" data-suffix="${suffix}" data-prefix="${prefix}"` : "";
    return `<div class="tel-item"><span class="tel-label">${esc(label)}</span><strong class="tel-value${accent ? " accent" : ""}"${attrs}>${esc(value)}</strong><span class="tel-sub">${sub}</span></div>`;
}

function overallAnalysisHTML(E) {
    const h = E.headline, s = E.backtest.summary, fc = E.backtest.fold_consistency;
    const b10 = E.edge_map.find(b => b.bucket === "10–25¢") || E.edge_map[1] || {};
    const b0 = E.edge_map.find(b => b.bucket === "0–10¢") || E.edge_map[0] || {};
    const z14 = E.horizon_term_structure.find(x => x.horizon === 14) || E.horizon_term_structure[1] || {};
    const z30 = E.horizon_term_structure.find(x => x.horizon === 30) || E.horizon_term_structure[0] || {};
    const z1 = E.horizon_term_structure.find(x => x.horizon === 1) || E.horizon_term_structure[4] || {};
    const verdict = (label, val) => `<li><span>${esc(label)}</span><strong>${esc(val)}</strong></li>`;
    return `<div class="panel overall-panel spotlight" data-reveal>
        <div class="panel-head">
            <div><div class="panel-kicker">OVERALL ANALYSIS · ONE GRAPH</div><h3 class="panel-title">From calibrated probability to compounded P&amp;L</h3></div>
            <span class="tag accent">OUT-OF-SAMPLE · 4 FOLDS</span>
        </div>
        <div class="overall-layout">
            <div class="overall-chart-wrap"><div id="overall-analysis-chart"></div></div>
            <div class="overall-verdict">
                <span class="verdict-kicker">VERDICT</span>
                <h4 class="verdict-title">Calibrated edge survives market friction.</h4>
                <ul class="verdict-list">
                    ${verdict("Brier skill vs π", pct(h.brier_skill, 2, true))}
                    ${verdict("Log-loss skill", pct(h.log_loss_skill, 2, true))}
                    ${verdict("ECE", `${pct(h.ece_market, 1)} → ${pct(h.ece_model, 1)}`)}
                    ${verdict("Compounded return", pct(h.total_return, 1, true))}
                    ${verdict("Sharpe / Max DD", `${num(h.sharpe, 2)} / ${pct(h.max_drawdown, 1)}`)}
                    ${verdict("DSR · p-value", `${num(h.dsr, 3)} · ${num(h.bootstrap_p, 3)}`)}
                    ${verdict("Fold consistency", `${fc.folds_positive} / ${fc.folds_traded} positive`)}
                </ul>
                <p class="verdict-summary">Underpriced calm longshots and overpriced favorites leave a persistent residual that ridge + GBDT capture after 1.0¢ friction.</p>
                <div class="verdict-tags"><span class="tag accent">${s.n_trades} trades</span><span class="tag">¼ Kelly</span></div>
            </div>
        </div>
        <div class="findings-row">
            <div class="finding"><span>10–25¢ bucket</span><strong>${num(b10.market_implied, 1)}% → ${num(b10.win_rate, 1)}%</strong><p>Model ${num(b10.model_prob, 1)}% · +${num(b10.avg_edge, 2)}pp</p></div>
            <div class="finding"><span>0–10¢ tail</span><strong>${num(b0.market_implied, 1)}% → ${num(b0.win_rate, 1)}%</strong><p>Longshot bias · +${num(b0.avg_edge, 2)}pp</p></div>
            <div class="finding"><span>14d horizon</span><strong>${pct(z14.brier_skill, 2, true)}</strong><p>Peak skill · 30d edge +${(z30.avg_edge * 100).toFixed(2)}pp</p></div>
            <div class="finding"><span>1d horizon</span><strong>${pct(z1.brier_skill, 2, true)}</strong><p>Decay into resolution · +${(z1.avg_edge * 100).toFixed(2)}pp</p></div>
        </div>
    </div>`;
}



function renderEdge(E) {
    const h = E.headline, m = E.meta, cfg = m.config;
    const s = E.backtest.summary, bt = E.backtest;

    const scoreboard = `<div class="telemetry-rail">
        ${telItem("Brier skill", pct(h.brier_skill, 2, true), `market ${num(h.brier_market, 4)} → model ${num(h.brier_model, 4)}`, true, h.brier_skill * 100, 2, "%", true)}
        ${telItem("Log-loss skill", pct(h.log_loss_skill, 2, true), `proper scoring rule · ${num(h.log_loss_model, 4)}`, true, h.log_loss_skill * 100, 2, "%", true)}
        ${telItem("ECE · 12 bins", pct(h.ece_model, 1), `from ${pct(h.ece_market, 1)} · −${num(h.ece_reduction * 100, 1)}%`, false)}
        ${telItem("OOS Sharpe", num(h.sharpe, 2), `${h.n_trades} trades · ${num(s.years, 1)}y`, true, h.sharpe, 2)}
        ${telItem("Compounded return", pct(h.total_return, 1, true), `MaxDD ${pct(h.max_drawdown, 1)} · PF ${num(s.profit_factor, 2)}`, false, h.total_return * 100, 1, "%", true)}
        ${telItem("Deflated Sharpe", num(h.dsr, 3), `${bt.dsr.n_trials} sweep trials`, true, h.dsr, 3)}
        ${telItem("Bootstrap p", num(h.bootstrap_p, 3), `95% CI [${pct(h.bootstrap_ci[0], 0)}, ${pct(h.bootstrap_ci[1], 0)}]`, false)}
        ${telItem("Coverage", String(m.n_markets), `${m.n_observations.toLocaleString()} snapshots`, false)}
    </div>`;

    // Asymmetric bento: market prior + ridge / GBDT + MLP / deployed stack
    const baseWeights = {
        market: cfg.ensemble_weights[0], logistic: cfg.ensemble_weights[1],
        gbdt: cfg.ensemble_weights[2], mlp: cfg.ensemble_weights[3],
    };
    const schemas = {
        market: `<svg class="tile-svg" viewBox="0 0 120 72" fill="none"><path d="M8 58 C 34 58, 40 14, 62 14 S 90 50, 112 14" stroke="currentColor" stroke-width="1.5" class="flow-line"/><circle cx="62" cy="14" r="3" fill="currentColor" class="pulse-node"/><path d="M8 64H112" stroke="rgba(232,230,222,0.15)"/></svg>`,
        logistic: `<svg class="tile-svg" viewBox="0 0 120 72" fill="none"><path d="M8 60 L112 12" stroke="rgba(232,230,222,0.22)" stroke-dasharray="3 3"/><path d="M10 52 C 38 46, 60 34, 110 20" stroke="currentColor" stroke-width="1.6"/><circle cx="58" cy="35" r="3" fill="currentColor" class="pulse-node"/><text x="8" y="68" fill="rgba(132,140,139,0.7)" font-size="7" font-family="monospace">β → 0</text></svg>`,
        gbdt: `<svg class="tile-svg" viewBox="0 0 120 72" fill="none"><path d="M60 8 L30 30 M60 8 L90 30 M30 30 L18 52 M30 30 L42 52 M90 30 L78 52 M90 30 L102 52" stroke="currentColor" stroke-width="1.2" class="flow-line"/><circle cx="60" cy="8" r="3" fill="currentColor" class="pulse-node"/><circle cx="30" cy="30" r="2.5" fill="currentColor"/><circle cx="90" cy="30" r="2.5" fill="currentColor"/></svg>`,
        mlp: `<svg class="tile-svg" viewBox="0 0 120 72" fill="none"><path d="M12 18 L48 10 M12 18 L48 34 M12 54 L48 34 M12 54 L48 58 M48 10 L84 22 M48 34 L84 22 M48 34 L84 50 M48 58 L84 50 M84 22 L110 36 M84 50 L110 36" stroke="rgba(127,216,176,0.45)" stroke-width="1"/><circle cx="12" cy="18" r="2.5" fill="currentColor"/><circle cx="12" cy="54" r="2.5" fill="currentColor"/><circle cx="48" cy="10" r="3" fill="currentColor" class="pulse-node"/><circle cx="48" cy="34" r="3" fill="currentColor"/><circle cx="48" cy="58" r="3" fill="currentColor"/><circle cx="84" cy="22" r="3" fill="currentColor"/><circle cx="84" cy="50" r="3" fill="currentColor"/><circle cx="110" cy="36" r="3.5" fill="currentColor" class="pulse-node"/></svg>`,
    };
    const M = E.inference.model;
    const topBeta = M.logistic.coef.map((c, i) => ({ n: M.feature_names[i], c: Number(c) }))
        .sort((a, b) => Math.abs(b.c) - Math.abs(a.c)).slice(0, 4)
        .map(d => `${d.n} ${d.c >= 0 ? "+" : ""}${d.c.toFixed(4)}`).join(" · ");
    const triad = {
        market: {
            algo: "Efficient-market martingale prior — raw YES midquote πₜ, zero fitted parameters.",
            learned: `No coefficients · ${m.n_markets} markets, ${m.n_observations.toLocaleString()} PIT snapshots, ${m.n_oos_observations.toLocaleString()} OOS obs.`,
            outcome: `<strong>Brier ${num(E.models.market.brier, 4)} · AUC ${num(E.models.market.auc, 3)} · ECE ${num(E.models.market.ece, 3)}</strong> — the benchmark every learner must beat.`,
        },
        logistic: {
            algo: "Market-anchored L2 logistic: logit πₜ + βᵀz(x), damped Newton / IRLS, λ = 5.",
            learned: `14 β + β₀ ${M.logistic.intercept.toFixed(3)} · largest |β|: ${topBeta}.`,
            outcome: `<strong>Brier ${num(E.models.logistic.brier, 4)} (${pct(1 - E.models.logistic.brier / E.models.market.brier, 2, true)}) · ECE ${num(E.models.logistic.ece, 3)}</strong> — best single model; shrinks extremes, lifts longshots. 40% stack weight.`,
        },
        gbdt: {
            algo: "Second-order gradient boosting: 38 depth-2 trees on g = y − p, h = p(1 − p), ν = 0.055.",
            learned: `Tree 1: price ≤ 0.165 → range_14d ≤ 0.035 gives +1.902 Δlogit (calm longshots) vs −0.134; price > 0.165 → +0.270 vs −0.195 (favorites down).`,
            outcome: `<strong>Brier ${num(E.models.gbdt.brier, 4)} · ECE ${num(E.models.gbdt.ece, 3)}</strong> — captures longshot × volatility regimes linear β misses. 30% stack weight.`,
        },
        mlp: {
            algo: "14→8→4→1 tanh residual MLP, Adam 120 epochs, L2 6e-3, zero-init head.",
            learned: `w₃ = [${M.mlp.w3.map(v => v.toFixed(3)).join(", ")}], b₃ = ${M.mlp.b3.toFixed(3)} · best-loss checkpoint.`,
            outcome: `<strong>Brier ${num(E.models.mlp.brier, 4)} · AUC ${num(E.models.mlp.auc, 3)}</strong> — smooth interactions lose to ridge + GBDT: <strong>0% stack weight</strong> on inner OOF.`,
        },
        ensemble: {
            algo: "Simplex stacker + shrunk temperature: σ(τ · logit(Σ wₖ fₖ)), w_market ≥ 30%, penalty 0.01.",
            learned: `w = [${M.weights.map(w => pct(w, 0)).join(", ")}] (market / ridge / GBDT / MLP), τ = ${M.temperature.toFixed(4)} from 3 expanding inner OOF folds.`,
            outcome: `<strong>Brier skill ${pct(h.brier_skill, 2, true)} · LogLoss skill ${pct(h.log_loss_skill, 2, true)} · ECE ${pct(h.ece_market, 1)} → ${pct(h.ece_model, 1)}</strong> — ${pct(h.total_return, 1, true)} OOS, Sharpe ${num(h.sharpe, 2)}, MaxDD ${pct(h.max_drawdown, 1)}, DSR ${num(h.dsr, 3)}, ${E.backtest.fold_consistency.folds_positive}/4 folds positive after 1.0¢ friction.`,
        },
    };
    const triadHTML = (key, extra = "") => `<div class="triad">
        <div class="triad-block"><span class="triad-label">ALGO</span><p>${triad[key].algo}</p></div>
        <div class="triad-block"><span class="triad-label">LEARNED</span><p>${triad[key].learned}</p></div>
        <div class="triad-block outcome"><span class="triad-label">OUTCOME</span><p>${triad[key].outcome}</p></div>
        ${extra}
    </div>`;
    const params = {
        market: ["14 features", "5 horizons", "logit prior"],
        logistic: ["λ = 5.0", "IRLS / Newton", "anchored"],
        gbdt: ["38 trees", "depth 2", "ν 0.055", "L2 4"],
        mlp: ["14→8→4→1", "tanh", "Adam lr .008", "L2 6e-3"],
    };
    const metricsHTML = (key) => {
        const mm = E.models[key];
        return `<div class="tile-metrics">
            <div><span>Brier</span><strong>${num(mm.brier, 4)}</strong></div>
            <div><span>LogLoss</span><strong>${num(mm.log_loss, 4)}</strong></div>
            <div><span>AUC</span><strong>${num(mm.auc, 3)}</strong></div>
            <div><span>ECE</span><strong>${num(mm.ece, 3)}</strong></div>
        </div>`;
    };
    const tile = (key, span, idx) => `<article class="model-tile spotlight span-${span}" data-reveal>
        <div class="tile-top"><div class="tile-id"><b>M${idx}</b>${esc(key)}</div><span class="tag${key === "market" ? " accent" : ""}">stack ${pct(baseWeights[key] || 0, 0)}</span></div>
        <h4 class="tile-name">${esc(E.models[key].name)}</h4>
        <div class="tile-formula" data-display="inline" data-tex="${esc(MODEL_TEX[key])}" data-fallback="${esc(MODEL_FALLBACK[key])}"></div>
        <div class="tile-main">
            ${triadHTML(key)}
            ${schemas[key]}
        </div>
        ${metricsHTML(key)}
        <div class="spec-params">${params[key].map(p => `<span>${p}</span>`).join("")}</div>
    </article>`;

    const registry = `<div class="panel spotlight" data-reveal>
        <div class="panel-head">
            <div><div class="panel-kicker">ALGORITHMS ON DATA · ALGO / LEARNED / OUTCOME</div><h3 class="panel-title">Every model, its learned parameters and its result</h3></div>
            <span class="tag accent">${m.n_oos_observations.toLocaleString()} OOS OBS</span>
        </div>
        <div class="bento-grid">
            ${tile("market", 5, 0)}
            ${tile("logistic", 7, 1)}
            ${tile("gbdt", 7, 2)}
            ${tile("mlp", 5, 3)}
            <article class="model-tile spotlight span-12" data-reveal>
                <div class="tile-top"><div class="tile-id"><b>M4</b>ensemble</div><span class="tag accent">DEPLOYED META-LEARNER</span></div>
                <h4 class="tile-name">${esc(E.models.ensemble.name)}</h4>
                <div class="tile-formula" data-display="inline" data-tex="${esc(MODEL_TEX.ensemble)}" data-fallback="${esc(MODEL_FALLBACK.ensemble)}"></div>
                <div class="stack-composition">
                    ${cfg.ensemble_weights.map((w, i) => `<div class="stack-item">
                        <div class="stack-item-head"><span>${COMPONENT_NAMES[i]}</span><strong>${pct(w, 0)}</strong></div>
                        <div class="stack-bar"><span style="transform:scaleX(${w.toFixed(4)})"></span></div>
                    </div>`).join("")}
                </div>
                ${triadHTML("ensemble")}
                ${metricsHTML("ensemble")}
            </article>
        </div>
    </div>`;

    const edgeRows = E.edge_map.map(b => `<tr>
        <td class="bucket-name">${esc(b.bucket)}</td>
        <td class="num txt-muted">${b.n}</td>
        <td class="num">${num(b.market_implied, 1)}%</td>
        <td class="num">${num(b.win_rate, 1)}%</td>
        <td class="num">${num(b.model_prob, 1)}%</td>
        <td class="num"><span class="edge-pill ${b.avg_edge > 0 ? "up" : "down"}">${b.avg_edge > 0 ? "+" : ""}${num(b.avg_edge, 2)}pp</span></td>
    </tr>`).join("");

    const calibration = `<div class="split-grid">
        <div class="panel spotlight" data-reveal>
            <div class="panel-head"><div><div class="panel-kicker">RELIABILITY · PROPER SCORING RULES</div><h3 class="panel-title">Out-of-sample calibration curve</h3></div><span class="tag accent">ECE ${num(h.ece_market, 3)} → ${num(h.ece_model, 3)}</span></div>
            <div class="chart-box"><div id="edge-calibration-chart" class="plotly-chart"></div></div>
            <div class="panel-foot"><span>Wilson 95% · 10 deciles</span><span>skill ${pct(h.brier_skill, 2, true)}</span></div>
        </div>
        <div class="stack-col">
            <div class="panel spotlight" data-reveal>
                <div class="panel-head"><div><div class="panel-kicker">PRICE-BUCKET ALPHA</div><h3 class="panel-title">Longshot / favorite edge map</h3></div><span class="tag">${E.edge_map.length} buckets</span></div>
                <div class="table-wrap"><table class="data-table compact">
                    <thead><tr><th>Bucket</th><th class="num">n</th><th class="num">Mkt</th><th class="num">Win</th><th class="num">Model</th><th class="num">Edge</th></tr></thead>
                    <tbody>${edgeRows}</tbody>
                </table></div>
            </div>
            <div class="panel spotlight" data-reveal>
                <div class="panel-head"><div><div class="panel-kicker">SIGNAL DISTRIBUTION</div><h3 class="panel-title">Model − market probability edge</h3></div><span class="tag">OOS markets</span></div>
                <div class="chart-box small"><div id="edge-hist-chart" class="plotly-chart"></div></div>
            </div>
        </div>
    </div>`;

    const foldRows = E.fold_metrics.map(fm => `<tr>
        <td class="bucket-name">${fm.label}</td>
        <td><div class="window-cell"><span class="window-main">${shortDate(fm.date_start)}</span><span class="window-sub">→ ${shortDate(fm.date_end)}</span></div></td>
        <td class="num txt-muted">${fm.test_obs}</td>
        <td class="num">${num(fm.market_brier, 4)}→${num(fm.model_brier, 4)}</td>
        <td class="num ${fm.brier_skill >= 0 ? "pos" : "neg"}">${pct(fm.brier_skill, 2, true)}</td>
        <td class="num">${num(fm.auc, 3)}</td>
        <td><span class="mini-stack" title="Market / Ridge / GBDT / MLP: ${fm.weights.map(w => pct(w, 0)).join(" / ")}">
            ${fm.weights.map((w, i) => `<span class="w-${COMPONENT_KEYS[i]}" style="width:${(w * 100).toFixed(1)}%"></span>`).join("")}
        </span></td>
    </tr>`).join("");
    const foldChips = E.fold_strategy.map(f => `<span class="fold-chip${f.total_return < 0 ? " loss" : ""}" title="Sharpe ${num(f.sharpe, 2)} · hit ${pct(f.hit_rate, 1)} · ${f.n_trades} trades">
        F${f.fold} <strong>${pct(f.total_return, 1, true)}</strong> <span>${f.n_trades}t</span>
    </span>`).join("");
    const fc = E.fold_consistency;
    const walkforward = `<div class="split-grid wf-grid">
        <div class="panel spotlight" data-reveal>
            <div class="panel-head"><div><div class="panel-kicker">EXPANDING-WINDOW AUDIT</div><h3 class="panel-title">Brier skill by chronological fold</h3></div><span class="tag ${fc.consistency >= 0.75 ? "accent" : "neg"}">${fc.folds_positive}/${fc.folds_traded} positive</span></div>
            <div class="chart-box medium"><div id="edge-fold-chart" class="plotly-chart"></div></div>
            <div class="panel-foot"><span>${m.n_folds} chronological folds</span></div>
        </div>
        <div class="panel spotlight" data-reveal>
            <div class="panel-head"><div><div class="panel-kicker">FOLD LEDGER</div><h3 class="panel-title">Walk-forward diagnostics</h3></div><span class="tag">stack weights: M / R / G / N</span></div>
            <div class="table-wrap"><table class="data-table compact">
                <thead><tr><th>Fold</th><th>Window</th><th class="num">Obs</th><th class="num">Brier m→m</th><th class="num">Skill</th><th class="num">AUC</th><th>Stack</th></tr></thead>
                <tbody>${foldRows}</tbody>
            </table></div>
            <div class="fold-chip-row">${foldChips}<span class="consistency-badge">${Math.round(fc.consistency * 100)}% fold consistency</span></div>
        </div>
    </div>`;

    const stripItems = [
        ["Trades", String(s.n_trades)], ["Hit rate", pct(s.hit_rate, 1)],
        ["Avg net edge", pct(s.avg_edge, 2)], ["Profit factor", num(s.profit_factor, 2)],
        ["Sharpe", num(s.sharpe, 2)], ["Sortino", num(s.sortino, 2)],
        ["CAGR", pct(s.cagr, 1)], ["Max DD", pct(s.max_drawdown, 1)],
    ].map(([label, val]) => `<div class="stat-strip-item"><span>${label}</span><strong>${val}</strong></div>`).join("");
    const boot = bt.bootstrap;
    const backtest = `<div class="panel spotlight" data-reveal>
        <div class="panel-head"><div><div class="panel-kicker">EXECUTION SIMULATION · ORDER-FLOW FRICTION</div><h3 class="panel-title">Compounded equity &amp; underwater drawdown</h3></div><span class="tag accent">${s.n_trades} TRADES · ¼ KELLY · ${pct(cfg.max_stake, 0)} CAP</span></div>
        <div class="chart-box tall"><div id="edge-equity-chart" class="plotly-chart"></div></div>
        <div class="stat-strip">${stripItems}</div>
    </div>
    <div class="tri-grid">
        <div class="panel spotlight" data-reveal><div class="panel-head"><div><div class="panel-kicker">THRESHOLD SWEEP</div><h3 class="panel-title">Edge cutoff sensitivity</h3></div></div><div class="chart-box tri"><div id="edge-sweep-chart" class="plotly-chart"></div></div><div class="panel-foot"><span>Deployed ${cents(cfg.min_edge, 1)}</span><span>Return / Sharpe</span></div></div>
        <div class="panel spotlight" data-reveal><div class="panel-head"><div><div class="panel-kicker">RISK SIZING</div><h3 class="panel-title">Fractional Kelly curve</h3></div></div><div class="chart-box tri"><div id="edge-kelly-chart" class="plotly-chart"></div></div><div class="panel-foot"><span>Deployed ¼ Kelly</span><span>Return / drawdown</span></div></div>
        <div class="panel spotlight" data-reveal><div class="panel-head"><div><div class="panel-kicker">BOOTSTRAP</div><h3 class="panel-title">2,000-draw trade ROI</h3></div></div><div class="chart-box tri"><div id="edge-bootstrap-chart" class="plotly-chart"></div></div><div class="panel-foot"><span>95% CI [${pct(boot.mean_roi_ci[0], 1)}, ${pct(boot.mean_roi_ci[1], 1)}]</span><span>p = ${num(boot.p_value_mean, 3)}</span></div></div>
    </div>
    <div class="panel spotlight" data-reveal>
        <div class="panel-head"><div><div class="panel-kicker">REALISED SIGNAL TAPE</div><h3 class="panel-title">Highest-conviction out-of-sample executions</h3></div><span class="tag">${bt.signal_tape.length} signals · spread + slippage included</span></div>
        <div class="tape-wrap"><table class="data-table compact tape-table">
            <thead><tr><th>Date</th><th>Market</th><th>Category</th><th>Side</th><th class="num">Price</th><th class="num">Fair</th><th class="num">Net edge</th><th class="num">Stake</th><th>Result</th></tr></thead>
            <tbody>${bt.signal_tape.map(t => `<tr>
                <td class="date-cell">${esc(t.date)}</td>
                <td><div class="question-cell" title="${esc(t.question)}">${esc(t.question)}</div></td>
                <td class="cat-tag">${esc(t.category)}</td>
                <td><span class="side-chip ${t.side === "YES" ? "side-yes" : "side-no"}">${t.side}</span></td>
                <td class="num">${cents(t.market_price, 1)}</td>
                <td class="num">${pct(t.fair_prob, 1)}</td>
                <td class="num ${t.edge >= 0 ? "pos" : "neg"}">${pct(t.edge, 1, true)}</td>
                <td class="num txt-muted">${pct(t.stake, 2)}</td>
                <td><span class="outcome${t.win ? "" : " loss"}"><i></i>${t.win ? "WIN" : "LOSS"}</span></td>
            </tr>`).join("")}</tbody>
        </table></div>
    </div>`;

    const catRows = E.category_performance.map(c => `<tr>
        <td class="bucket-name">${esc(c.category)}</td>
        <td class="num txt-muted">${c.n_markets}</td>
        <td class="num">${pct(c.avg_price, 1)}</td>
        <td class="num">${pct(c.win_rate, 1)}</td>
        <td class="num ${c.brier_skill >= 0 ? "pos" : "neg"}">${pct(c.brier_skill, 2, true)}</td>
        <td class="num">${pct(c.avg_edge, 2, true)}</td>
        <td class="num txt-muted">${c.strategy_trades}</td>
        <td class="num ${c.strategy_return >= 0 ? "pos" : "neg"}">${pct(c.strategy_return, 1, true)}</td>
        <td class="num">${pct(c.strategy_hit_rate, 1)}</td>
    </tr>`).join("");
    const diagnostics = `<div class="diag-grid">
        <div class="panel spotlight" data-reveal><div class="panel-head"><div><div class="panel-kicker">TEMPORAL DECAY</div><h3 class="panel-title">Horizon term structure</h3></div><span class="tag">30d → 1d</span></div><div class="chart-box medium"><div id="edge-horizon-chart" class="plotly-chart"></div></div></div>
        <div class="panel spotlight" data-reveal><div class="panel-head"><div><div class="panel-kicker">FEATURE ATTRIBUTION</div><h3 class="panel-title">Composite importance</h3></div><span class="tag">${m.n_features} features</span></div><div class="chart-box medium"><div id="edge-feature-chart" class="plotly-chart"></div></div></div>
    </div>
    <div class="panel spotlight" data-reveal>
        <div class="panel-head"><div><div class="panel-kicker">CROSS-SECTIONAL SLICES</div><h3 class="panel-title">Calibration &amp; execution by market class</h3></div><span class="tag">OOS deduplicated markets</span></div>
        <div class="table-wrap"><table class="data-table compact">
            <thead><tr><th>Category</th><th class="num">Markets</th><th class="num">Avg price</th><th class="num">Win rate</th><th class="num">Brier skill</th><th class="num">Avg edge</th><th class="num">Trades</th><th class="num">Strategy return</th><th class="num">Hit rate</th></tr></thead>
            <tbody>${catRows}</tbody>
        </table></div>
    </div>`;

    $("#edge-root").innerHTML = [
        scoreboard, registry, overallAnalysisHTML(E), simulatorHTML(E),
        calibration, walkforward, backtest, diagnostics,
    ].join("");
    $("#provenance-root").innerHTML = provenanceHTML(E);
    hydrateMath($("#edge-root"));
    renderEdgeCharts(E);
    setupSimulator(E);
    setupChartAffordances();
    setupCopyButton();
}

// ═══════════════════════════════════════════════════════════
//  02 · PINNED HORIZONTAL ALGORITHM WALKTHROUGH
// ═══════════════════════════════════════════════════════════
// ═══════════════════════════════════════════════════════════
//  02 · ALGORITHM ATLAS (all codebase models + C++ PAVA)
// ═══════════════════════════════════════════════════════════
function atlasTriad(algo, learned, outcome) {
    return `<div class="triad">
        <div class="triad-block"><span class="triad-label">ALGO</span><p>${algo}</p></div>
        <div class="triad-block"><span class="triad-label">LEARNED</span><p>${learned}</p></div>
        <div class="triad-block outcome"><span class="triad-label">OUTCOME</span><p>${outcome}</p></div>
    </div>`;
}

function renderAtlas(E, CPP) {
    const C8 = state.ARCHIVE_CHARTS["8_monte_carlo_kelly"] || {};
    const C5 = state.ARCHIVE_CHARTS["5_trade_size_distribution"] || {};
    const C10 = state.ARCHIVE_CHARTS["10_whale_tracker"] || {};
    const C4 = state.ARCHIVE_CHARTS["4_maker_vs_taker"] || {};
    const C12 = state.ARCHIVE_CHARTS["12_spread_liquidity"] || {};
    const mc = C8.stats || {};

    const cards = [];
    if (CPP) {
        const lo = CPP.bins.find(b => b.bin === "0–10%") || CPP.bins[0] || {};
        const hi = CPP.bins.find(b => b.bin === "80–90%") || CPP.bins[8] || {};
        cards.push(`<article class="atlas-card featured spotlight" data-reveal>
            <div class="atlas-card-head"><h4>C++17 PAVA Isotonic Calibration Audit</h4><span class="tag accent">quant/cpp/isotonic_pava.cpp</span></div>
            ${atlasTriad(
                `min Σ(fᵢ − yᵢ)² subject to f₁ ≤ … ≤ fₙ · Pool Adjacent Violators, compiled with clang++ -O3 on ${CPP.n_obs.toLocaleString()} OOS predictions.`,
                `${CPP.n_pools} monotone pools after ${CPP.n_merges} merges · 0–10% lifted ${pct(lo.raw, 1)} → ${pct(lo.iso, 1)} (realised ${pct(lo.realised, 1)}); 80–90% compressed ${pct(hi.raw, 1)} → ${pct(hi.iso, 1)} (realised ${pct(hi.realised, 1)}).`,
                `<strong>Brier ${num(CPP.brier_raw, 4)} → ${num(CPP.brier_iso, 4)} (${pct(CPP.brier_skill_vs_market, 2, true)} vs market) · ECE ${num(CPP.ece_raw, 3)} → ${num(CPP.ece_iso, 3)} · LogLoss ${num(CPP.logloss_raw, 3)} → ${num(CPP.logloss_iso, 3)}</strong>. Post-hoc calibration diagnostic; nested-fold validation before deployment.`
            )}
            <div class="atlas-cpp-chart"><div id="cpp-calibration-chart"></div></div>
        </article>`);
    }

    cards.push(`<article class="atlas-card spotlight" data-reveal>
        <div class="atlas-card-head"><h4>Monte Carlo Kelly Sizing</h4><span>rookie_analysis.py:605</span></div>
        ${atlasTriad(
            "5,000 bootstrap paths × 200 trades at 5% stake; 30-point Kelly sweep with median / P5 / P95 returns and drawdown distribution.",
            `${(mc.n_trades || 0).toLocaleString()} longshot trades (5–15¢): win ${num(mc.win_rate_pct, 2)}% vs implied ${num(mc.implied_prob_pct, 2)}% → ${num(mc.win_rate_pct - mc.implied_prob_pct, 2)}pp bias; avg return ${num(mc.avg_return_pct, 2)}%.`,
            `<strong>Median return ${num((C8.kelly_median_return || [])[0], 2)}% even at 1% Kelly</strong> — naive longshot betting loses; motivates the market-anchored residual ensemble.`
        )}
    </article>`);

    cards.push(`<article class="atlas-card spotlight" data-reveal>
        <div class="atlas-card-head"><h4>Lorenz / Gini Concentration</h4><span>whale_tracker.py:33 · rookie_analysis.py:420</span></div>
        ${atlasTriad(
            "Gini = (2Σ i·vᵢ − (n+1)Σvᵢ)/(nΣvᵢ) with cumulative volume Lorenz curve and top-address shares.",
            `${(C10.total_traders || 0).toLocaleString()} addresses · top 100 = ${num(C10.top100_pct, 1)}% of $${((C10.total_volume_m || 0) / 1000).toFixed(1)}B volume; top ${num(C5.top_pct_half_volume, 1)}% of Kalshi trades = 50% of volume.`,
            `<strong>Gini ${num(C10.gini, 4)} · top 1% = ${num(C10.top1_pct, 1)}% of volume</strong> — quote quality is set by a tiny liquidity-provider cohort.`
        )}
    </article>`);

    const takerMin = Math.min(...(C4.taker_excess || [0]));
    cards.push(`<article class="atlas-card spotlight" data-reveal>
        <div class="atlas-card-head"><h4>Calibration Surface &amp; Maker–Taker Decomposition</h4><span>rookie_analysis.py:267, 506</span></div>
        ${atlasTriad(
            "7 price buckets × 7 time-to-close buckets mispricing matrix plus maker vs taker excess return (realised − implied) by price level.",
            `Taker excess negative across the price ladder (1¢: ${num((C4.taker_excess || [0])[0], 2)}pp, trough ${num(takerMin, 2)}pp); maker mirror positive up to ${num(Math.max(...(C4.maker_excess || [0])), 2)}pp.`,
            `<strong>−143M taker P&amp;L vs +144M maker P&amp;L</strong> — persistent longshot overpricing is a structural liquidity transfer, not forecasting skill.`
        )}
    </article>`);

    const volY = C12.vol_y || [];
    cards.push(`<article class="atlas-card spotlight" data-reveal>
        <div class="atlas-card-head"><h4>Spread &amp; Liquidity Elasticity</h4><span>analyses/spread_liquidity.py</span></div>
        ${atlasTriad(
            "Quoted spread regression against log volume, time-to-close and mid-price smile over 334,066 Kalshi markets.",
            `Spread falls ${num(volY[0], 1)}¢ → ${num(volY[volY.length - 1], 1)}¢ across volume terciles; peaks 64.0¢ in the 1–3d bucket. Mean ${num(C12.avg_spread, 1)}¢, median ${num(C12.median_spread, 1)}¢.`,
            `<strong>Friction is regime-dependent</strong> — justifies half-spread + 0.5¢ slippage and the 3¢ minimum edge filter in the alpha engine.`
        )}
    </article>`);

    $("#atlas-root").innerHTML = `<div class="panel spotlight" data-reveal>
        <div class="panel-head">
            <div><div class="panel-kicker">CODEBASE MODEL REGISTRY · UNIFIED FORMAT</div><h3 class="panel-title">Every algorithm: what it is, what it learned, what it produced</h3></div>
            <span class="tag accent">${cards.length} ALGORITHMS</span>
        </div>
        <div class="atlas-grid">${cards.join("")}</div>
    </div>`;
    if (CPP) renderCppChart(CPP);
    setupChartAffordances();
    setupReveals();
}

function renderCppChart(CPP) {
    const bins = CPP.bins || [];
    const x = bins.map(b => b.bin);
    plot("cpp-calibration-chart", [
        { x, y: bins.map(b => b.raw), mode: "lines+markers", name: "Ensemble raw", line: { color: COLORS.neutral, width: 1.4, dash: "dot" }, marker: { size: 5 } },
        { x, y: bins.map(b => b.iso), mode: "lines+markers", name: "C++ PAVA isotonic", line: { color: COLORS.accentBright, width: 2 }, marker: { size: 6 } },
        { x, y: bins.map(b => b.realised), mode: "markers", name: "Realised", marker: { color: COLORS.accent, size: 7, symbol: "diamond" } },
    ], {
        title: edgeTitle(), height: 155, margin: { l: 40, r: 12, t: 32, b: 32 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "prob", range: [0, 1], tickformat: ".0%" },
        legend: { orientation: "h", x: 0, y: 1.08, yanchor: "bottom", font: { size: 8, color: COLORS.muted } },
    });
}

function algoSchematic(kind) {
    const svgs = {
        prior: `<svg viewBox="0 0 260 200" fill="none"><path d="M12 150 C 60 150, 76 42, 130 42 S 200 140, 248 52" stroke="currentColor" stroke-width="1.8" class="flow-line"/><path d="M12 170H248M12 170V20" stroke="rgba(232,230,222,0.14)"/><circle cx="130" cy="42" r="4" fill="currentColor" class="pulse-node"/><text x="18" y="30" fill="rgba(132,140,139,0.8)" font-size="9" font-family="monospace">πₜ = YES midquote</text><text x="154" y="184" fill="rgba(132,140,139,0.8)" font-size="9" font-family="monospace">resolution y ∈ {0,1}</text></svg>`,
        ridge: `<svg viewBox="0 0 260 200" fill="none"><path d="M20 160L240 40" stroke="rgba(232,230,222,0.2)" stroke-dasharray="4 4"/><path d="M20 140 C 80 132, 140 98, 240 62" stroke="currentColor" stroke-width="1.8"/><path d="M20 120 C 90 118, 160 104, 240 88" stroke="rgba(166,236,208,0.35)" stroke-width="1.2"/><circle cx="140" cy="100" r="4" fill="currentColor" class="pulse-node"/><text x="20" y="28" fill="rgba(132,140,139,0.8)" font-size="9" font-family="monospace">logit π + βᵀz  →  β shrinking to 0</text><text x="20" y="182" fill="rgba(132,140,139,0.8)" font-size="9" font-family="monospace">H = XᵀWX/N + λI  ·  Newton step</text></svg>`,
        gbdt: `<svg viewBox="0 0 260 200" fill="none"><path d="M130 24 L68 66 M130 24 L192 66 M68 66 L38 112 M68 66 L98 112 M192 66 L162 112 M192 66 L222 112" stroke="currentColor" stroke-width="1.3" class="flow-line"/><circle cx="130" cy="24" r="4" fill="currentColor" class="pulse-node"/><circle cx="68" cy="66" r="3.5" fill="currentColor"/><circle cx="192" cy="66" r="3.5" fill="currentColor"/><rect x="20" y="136" width="52" height="22" rx="3" stroke="rgba(232,230,222,0.25)"/><rect x="94" y="136" width="52" height="22" rx="3" stroke="rgba(232,230,222,0.25)"/><rect x="168" y="136" width="52" height="22" rx="3" stroke="rgba(232,230,222,0.25)"/><text x="26" y="150" fill="currentColor" font-size="8" font-family="monospace">w₁</text><text x="100" y="150" fill="currentColor" font-size="8" font-family="monospace">w₂</text><text x="174" y="150" fill="currentColor" font-size="8" font-family="monospace">w₃</text><text x="20" y="184" fill="rgba(132,140,139,0.8)" font-size="9" font-family="monospace">Fₘ = Fₘ₋₁ + ν·hₘ(x)  ·  g = y − p</text></svg>`,
        mlp: `<svg viewBox="0 0 260 200" fill="none"><path d="M22 46 L96 28 M22 46 L96 96 M22 154 L96 96 M22 154 L96 164 M96 28 L172 62 M96 96 L172 62 M96 96 L172 138 M96 164 L172 138 M172 62 L238 100 M172 138 L238 100" stroke="rgba(127,216,176,0.42)" stroke-width="1"/><circle cx="22" cy="46" r="4" fill="currentColor"/><circle cx="22" cy="154" r="4" fill="currentColor"/><circle cx="96" cy="28" r="4.5" fill="currentColor" class="pulse-node"/><circle cx="96" cy="96" r="4.5" fill="currentColor"/><circle cx="96" cy="164" r="4.5" fill="currentColor"/><circle cx="172" cy="62" r="4.5" fill="currentColor"/><circle cx="172" cy="138" r="4.5" fill="currentColor"/><circle cx="238" cy="100" r="5.5" fill="currentColor" class="pulse-node"/><text x="18" y="20" fill="rgba(132,140,139,0.8)" font-size="9" font-family="monospace">z(x)  14</text><text x="82" y="186" fill="rgba(132,140,139,0.8)" font-size="9" font-family="monospace">tanh 8</text><text x="156" y="186" fill="rgba(132,140,139,0.8)" font-size="9" font-family="monospace">tanh 4</text><text x="212" y="186" fill="rgba(132,140,139,0.8)" font-size="9" font-family="monospace">+logit π</text></svg>`,
        stack: `<svg viewBox="0 0 260 200" fill="none"><rect x="14" y="22" width="54" height="28" rx="3" stroke="currentColor"/><rect x="14" y="62" width="54" height="28" rx="3" stroke="rgba(232,230,222,0.3)"/><rect x="14" y="102" width="54" height="28" rx="3" stroke="rgba(232,230,222,0.3)"/><rect x="14" y="142" width="54" height="28" rx="3" stroke="rgba(232,230,222,0.3)"/><path d="M68 36 C 110 36, 110 100, 154 100 M68 76 C 110 76, 110 100, 154 100 M68 116 C 110 116, 110 100, 154 100 M68 156 C 110 156, 110 100, 154 100" stroke="currentColor" stroke-width="1.1" class="flow-line"/><rect x="154" y="80" width="44" height="40" rx="4" stroke="currentColor"/><path d="M198 100 H244" stroke="currentColor" stroke-width="1.5"/><circle cx="244" cy="100" r="4" fill="currentColor" class="pulse-node"/><text x="20" y="40" fill="currentColor" font-size="8" font-family="monospace">π</text><text x="20" y="80" fill="rgba(232,230,222,0.7)" font-size="8" font-family="monospace">logit</text><text x="20" y="120" fill="rgba(232,230,222,0.7)" font-size="8" font-family="monospace">GBDT</text><text x="20" y="160" fill="rgba(232,230,222,0.7)" font-size="8" font-family="monospace">MLP</text><text x="160" y="104" fill="currentColor" font-size="9" font-family="monospace">Σ w·f</text></svg>`,
        exec: `<svg viewBox="0 0 260 200" fill="none"><path d="M14 154 L64 132 L112 142 L160 88 L210 96 L246 42" stroke="currentColor" stroke-width="1.8"/><path d="M14 166 H246" stroke="rgba(232,230,222,0.14)"/><path d="M112 142 L112 166 M160 88 L160 166" stroke="rgba(226,115,125,0.45)" stroke-dasharray="3 3"/><circle cx="246" cy="42" r="4" fill="currentColor" class="pulse-node"/><text x="14" y="28" fill="rgba(132,140,139,0.8)" font-size="9" font-family="monospace">Wₜ = Π (1 + sₜ rₜ)  ·  Kelly f* = e/(1−c)</text><text x="14" y="186" fill="rgba(132,140,139,0.8)" font-size="9" font-family="monospace">c = π + ½ spread + slippage</text></svg>`,
    };
    return svgs[kind] || svgs.prior;
}

function renderAlgorithmPanels(E) {
    const cfg = E.meta.config, h = E.headline, M = E.inference.model;
    const panels = [
        {
            tag: "MICROSTRUCTURE PRIOR", title: "Efficient-market log-odds anchor",
            tex: String.raw`\pi_t=\text{YES midquote},\qquad z_0=\operatorname{logit}\pi_t=\ln\frac{\pi_t}{1-\pi_t}`,
            fallback: "π_t = YES midquote; z_0 = logit π_t = ln(π_t / (1 − π_t))",
            algo: "Raw YES midquote πₜ converted to log-odds — the martingale benchmark embedding order flow, inventory and adverse selection.",
            learned: `No fitted parameters · ${E.meta.n_markets} markets, ${E.meta.n_observations.toLocaleString()} point-in-time snapshots, ${E.meta.n_oos_observations.toLocaleString()} OOS obs.`,
            outcome: `<strong>Brier ${num(E.models.market.brier, 4)} · AUC ${num(E.models.market.auc, 3)} · ECE ${num(E.models.market.ece, 3)}</strong> — every learner must beat this null.`,
            params: ["5 horizons", "14 features", "no look-ahead"],
            svg: "prior",
        },
        {
            tag: "LINEAR RESIDUAL · IRLS", title: "Market-anchored ridge logit",
            tex: String.raw`\operatorname{logit}p_\beta(x)=\operatorname{logit}\pi_t+\beta_0+\beta^\top z(x),\quad \min_\beta \mathcal{L}(\beta)+\tfrac{\lambda}{2}\|\beta\|_2^2`,
            fallback: "logit p_β(x) = logit π_t + β₀ + βᵀz(x); minimising BCE + (λ/2)‖β‖²",
            algo: "L2-penalised logistic correction solved by damped Newton / IRLS; ridge shrinks β toward zero, i.e. toward the market prior.",
            learned: `14 β + β₀ = ${M.logistic.intercept.toFixed(3)} · largest: price ${M.logistic.coef[0].toFixed(4)}, logit_price ${M.logistic.coef[1].toFixed(4)}, price_curvature ${M.logistic.coef[2].toFixed(4)}, momentum_7d ${M.logistic.coef[5].toFixed(4)}, longshot_flag ${M.logistic.coef[10].toFixed(4)}.`,
            outcome: `<strong>Brier ${num(E.models.logistic.brier, 4)} (${pct(1 - E.models.logistic.brier / E.models.market.brier, 2, true)}) · ECE ${num(E.models.logistic.ece, 3)}</strong> — best single model, 40% stack weight.`,
            params: [`λ = ${num(cfg.logistic_lambda, 1)}`, "Newton / IRLS", "anchored"],
            svg: "ridge",
        },
        {
            tag: "FUNCTIONAL GRADIENT DESCENT", title: "Residual gradient-boosted trees",
            tex: String.raw`F_0=\operatorname{logit}\pi_t,\quad F_m=F_{m-1}+\nu h_m(x),\quad w_j^\star=-\frac{\sum_{i\in j}g_i}{\sum_{i\in j}h_i+\lambda_2}`,
            fallback: "F₀ = logit π_t; F_m = Fₘ₋₁ + ν hₘ(x); w*_j = −Σgᵢ / (Σhᵢ + λ₂)",
            algo: "38 depth-2 trees fit second-order logistic gradients g = y − p, h = p(1 − p) on quantile thresholds, ν = 0.055.",
            learned: `Tree 1: price ≤ ${M.gbdt.trees[0].t} → range_14d ≤ ${M.gbdt.trees[0].l.t} gives ${M.gbdt.trees[0].l.r.v.toFixed(3)} Δlogit (calm longshots) vs ${M.gbdt.trees[0].l.l.v.toFixed(3)}; favorites branch ${M.gbdt.trees[0].r.l.v.toFixed(3)} / ${M.gbdt.trees[0].r.r.v.toFixed(3)}.`,
            outcome: `<strong>Brier ${num(E.models.gbdt.brier, 4)} · ECE ${num(E.models.gbdt.ece, 3)}</strong> — learns longshot × volatility regimes; 30% stack weight.`,
            params: [`${cfg.gbdt_trees} trees`, `depth ${cfg.gbdt_depth}`, `ν ${cfg.gbdt_learning_rate}`, "L2 4"],
            svg: "gbdt",
        },
        {
            tag: "BACKPROPAGATION · ADAM", title: "Residual deep MLP (8→4→1)",
            tex: String.raw`\operatorname{logit}p=\operatorname{logit}\pi_t+W_3^\top\tanh\!\big(W_2^\top\tanh(W_1^\top z+b_1)+b_2\big)+b_3`,
            fallback: "logit p = logit π_t + W₃ᵀ tanh(W₂ᵀ tanh(W₁ᵀ z + b₁) + b₂) + b₃",
            algo: "Compact tanh residual network on standardised z(x), zero-init output head, Adam backprop, L2 6e-3, 120 epochs.",
            learned: `Output head w₃ = [${M.mlp.w3.map(v => v.toFixed(3)).join(", ")}], b₃ = ${M.mlp.b3.toFixed(3)} · best-loss checkpoint retained.`,
            outcome: `<strong>Brier ${num(E.models.mlp.brier, 4)} · AUC ${num(E.models.mlp.auc, 3)}</strong> — smooth interactions lose to ridge + GBDT: 0% stack weight on inner OOF.`,
            params: [`${cfg.mlp_hidden.join(" → ")}`, "tanh", "Adam lr .008", "L2 6e-3"],
            svg: "mlp",
        },
        {
            tag: "STOCHASTIC SIMPLEX STACKING", title: "Anchored meta-learner & temperature",
            tex: String.raw`\bar p=\sum_{k=1}^{4} w_k f_k,\quad w\in\Delta^4,\ w_{\mathrm{mkt}}\ge 0.30,\qquad p=\sigma(\tau\,\operatorname{logit}\bar p)`,
            fallback: "p̄ = Σ wₖ fₖ; w ∈ Δ⁴, w_mkt ≥ 0.30; p = σ(τ · logit p̄)",
            algo: "Simplex-constrained weights learned on 3 expanding inner OOF folds (min log-loss + 0.01 Σwᵢ²), plus shrunk temperature τ.",
            learned: `w = [${M.weights.map(w => pct(w, 0)).join(", ")}] (market / ridge / GBDT / MLP), τ = ${M.temperature.toFixed(4)}.`,
            outcome: `<strong>Brier skill ${pct(h.brier_skill, 2, true)} · LogLoss skill ${pct(h.log_loss_skill, 2, true)} · ECE ${pct(h.ece_market, 1)} → ${pct(h.ece_model, 1)}</strong> — the deployed probability engine.`,
            params: ["simplex Δ⁴", "inner OOF", `τ ${num(cfg.temperature, 3)}`],
            svg: "stack",
        },
        {
            tag: "PORTFOLIO CONSTRUCTION", title: "Execution, Kelly & statistical audit",
            tex: String.raw`e=p_{\mathrm{fair}}-c,\quad f^\star=\frac{e}{1-c},\quad s=\min\!\big(0.05,\tfrac14 f^\star\big)`,
            fallback: "e = p_fair − c; f* = e/(1−c); s = min(0.05, ¼ f*)",
            algo: "One executable decision per market, after half-spread + 0.5¢ slippage; quarter-Kelly capped at 5% of bankroll.",
            learned: `${h.n_trades} trades above ${cents(cfg.min_edge, 1)} edge · avg net edge ${pct(E.backtest.summary.avg_edge, 2)} · avg stake ${pct(E.backtest.summary.avg_stake, 2)} · ${num(E.backtest.dsr.n_trials, 0)} sweep trials.`,
            outcome: `<strong>${pct(h.total_return, 1, true)} OOS · Sharpe ${num(h.sharpe, 2)} · MaxDD ${pct(h.max_drawdown, 1)} · DSR ${num(h.dsr, 3)} · bootstrap p ${num(h.bootstrap_p, 3)}</strong> · ${E.backtest.fold_consistency.folds_positive}/4 folds positive.`,
            params: ["3¢ min edge", "¼ Kelly", "5% cap", "1.0¢ friction"],
            svg: "exec",
        },
    ];
    const track = $("#algo-track");
    track.innerHTML = panels.map((p, i) => `<article class="algo-card spotlight">
        <div>
            <div class="algo-card-head"><span class="algo-card-num">0${i + 1}</span><span class="algo-card-tag">${esc(p.tag)}</span></div>
            <h3>${esc(p.title)}</h3>
            <div class="algo-formula" data-tex="${esc(p.tex)}" data-fallback="${esc(p.fallback)}"></div>
            <div class="algo-triad">
                <div class="triad-block"><span class="triad-label">ALGO</span><p>${esc(p.algo)}</p></div>
                <div class="triad-block"><span class="triad-label">LEARNED</span><p>${esc(p.learned)}</p></div>
                <div class="triad-block outcome"><span class="triad-label">OUTCOME</span><p>${p.outcome}</p></div>
            </div>
            <div class="spec-params">${p.params.map(x => `<span>${esc(x)}</span>`).join("")}</div>
        </div>
        <div class="algo-schema">${algoSchematic(p.svg)}</div>
    </article>`).join("");
    $("#algo-rail").innerHTML = panels.map((_, i) => `<span${i === 0 ? " class=\"active\"" : ""}></span>`).join("");
    hydrateMath(track);
}

// ═══════════════════════════════════════════════════════════
//  EDGE CHARTS
// ═══════════════════════════════════════════════════════════
function plot(id, traces, layout) {
    const el = document.getElementById(id);
    if (!el || typeof Plotly === "undefined") return;
    try {
        Plotly.react(el, traces, { ...PLOTLY_LAYOUT, ...layout }, PLOTLY_CONFIG);
    } catch (err) {
        console.error(`Chart ${id} failed:`, err);
        el.innerHTML = `<div class="chart-loading">Chart unavailable</div>`;
    }
}

function renderOverallChart(E) {
    const rM = E.reliability.market, rE = E.reliability.ensemble;
    const fm = E.fold_metrics, eq = E.backtest.equity_curve;
    const traces = [
        { x: [0, 1], y: [0, 1], mode: "lines", line: { color: COLORS.dim, dash: "dash", width: 1 }, xaxis: "x", yaxis: "y", hoverinfo: "skip" },
        {
            x: rM.map(d => d.x), y: rM.map(d => d.y), mode: "lines+markers", name: "Market prior",
            line: { color: COLORS.neutral, width: 1.4, dash: "dot" }, marker: { color: COLORS.neutral, size: 5 },
            hovertemplate: "Market %{x:.1%} → %{y:.1%}<extra></extra>", xaxis: "x", yaxis: "y",
        },
        {
            x: rE.map(d => d.x), y: rE.map(d => d.y), mode: "markers", name: "Ensemble",
            error_y: { type: "data", symmetric: false, array: rE.map(d => d.hi - d.y), arrayminus: rE.map(d => d.y - d.lo), color: "rgba(127,216,176,0.4)", thickness: 1.2, width: 3 },
            marker: { color: COLORS.accentBright, size: 8 },
            hovertemplate: "Ensemble %{x:.1%} → %{y:.1%}<extra></extra>", xaxis: "x", yaxis: "y",
        },
        {
            type: "bar", x: fm.map(f => f.label), y: fm.map(f => f.brier_skill * 100),
            marker: { color: fm.map(f => (f.brier_skill >= 0 ? COLORS.accent : COLORS.neg)), opacity: 0.85 },
            text: fm.map(f => `${f.brier_skill >= 0 ? "+" : ""}${(f.brier_skill * 100).toFixed(2)}%`),
            textposition: "outside", textfont: { family: "Geist Mono, monospace", size: 9, color: COLORS.ink2 },
            hovertemplate: "Fold %{x}: skill %{y:+.2f}%<extra></extra>", xaxis: "x2", yaxis: "y2",
        },
        {
            x: eq.map((_, i) => i), y: eq.map(p => p.equity), mode: "lines", name: "Equity",
            line: { color: COLORS.accentBright, width: 2 }, fill: "tozeroy", fillcolor: "rgba(127,216,176,0.05)",
            hovertemplate: "T%{x} · equity %{y:.3f}<extra></extra>", xaxis: "x3", yaxis: "y3",
        },
        {
            x: eq.map((_, i) => i), y: eq.map(p => p.drawdown * 100), mode: "lines", name: "Drawdown",
            line: { color: COLORS.neg, width: 1.2 }, fill: "tozeroy", fillcolor: "rgba(226,115,125,0.06)",
            hovertemplate: "T%{x} · DD %{y:.1f}%<extra></extra>", xaxis: "x3", yaxis: "y4",
        },
    ];
    const ax = (extra) => ({ ...PLOTLY_LAYOUT.xaxis, ...extra });
    const ay = (extra) => ({ ...PLOTLY_LAYOUT.yaxis, ...extra });
    const layout = {
        ...PLOTLY_LAYOUT,
        showlegend: false,
        height: 470,
        margin: { l: 48, r: 48, t: 34, b: 30 },
        xaxis: ax({ domain: [0, 1], anchor: "y", range: [0, 1], tickformat: ".0%", showticklabels: false }),
        yaxis: ay({ domain: [0.68, 1], anchor: "x", range: [0, 1], tickformat: ".0%", title: { text: "realised", standoff: 6 } }),
        xaxis2: ax({ domain: [0, 1], anchor: "y2", showticklabels: false }),
        yaxis2: ay({ domain: [0.36, 0.62], anchor: "x2", ticksuffix: "%", range: [-1.6, 2.9], title: { text: "skill", standoff: 6 } }),
        xaxis3: ax({ domain: [0, 1], anchor: "y3", showticklabels: false }),
        yaxis3: ay({ domain: [0, 0.28], anchor: "x3", title: { text: "equity", standoff: 6 } }),
        yaxis4: ay({ domain: [0, 0.28], anchor: "x3", overlaying: "y3", side: "right", showgrid: false, ticksuffix: "%", title: { text: "DD", standoff: 6 } }),
        shapes: [
            { type: "line", x0: -0.5, x1: fm.length - 0.5, y0: 0, y1: 0, xref: "x2", yref: "y2", line: { color: "rgba(232,230,222,0.2)", width: 1 } },
            { type: "line", x0: 0, x1: 1, xref: "paper", y0: 1, y1: 1, yref: "y3", line: { color: "rgba(232,230,222,0.16)", dash: "dash", width: 1 } },
        ],
        annotations: [
            { x: 0, y: 0.99, xref: "paper", yref: "paper", text: "CALIBRATION · MARKET vs ENSEMBLE", showarrow: false, xanchor: "left", yanchor: "top", font: { family: "Geist Mono, monospace", size: 8, color: COLORS.dim } },
            { x: 0, y: 0.64, xref: "paper", yref: "paper", text: "BRIER SKILL BY FOLD", showarrow: false, xanchor: "left", font: { family: "Geist Mono, monospace", size: 8, color: COLORS.dim } },
            { x: 0, y: 0.30, xref: "paper", yref: "paper", text: "COMPOUNDED EQUITY / DRAWDOWN", showarrow: false, xanchor: "left", font: { family: "Geist Mono, monospace", size: 8, color: COLORS.dim } },
        ],
    };
    plot("overall-analysis-chart", traces, layout);
}

function setupChartAffordances() {
    $$(".chart-box, .overall-chart-wrap, .atlas-cpp-chart, .console-screen").forEach(box => {
        if (box.querySelector(".chart-reticle")) return;
        const r = document.createElement("span");
        r.className = "chart-reticle";
        r.setAttribute("aria-hidden", "true");
        box.appendChild(r);
        const mark = () => box.classList.add("interacted");
        box.addEventListener("pointerenter", mark, { once: true });
        box.addEventListener("pointermove", mark, { once: true, passive: true });
    });
}

function renderEdgeCharts(E) {
    renderOverallChart(E);
    const cfg = E.meta.config, bt = E.backtest;
    const rM = E.reliability.market, rE = E.reliability.ensemble;
    plot("edge-calibration-chart", [
        { x: [0, 1], y: [0, 1], mode: "lines", name: "Perfect calibration", line: { color: COLORS.dim, dash: "dash", width: 1 }, hoverinfo: "skip" },
        {
            x: rM.map(d => d.x), y: rM.map(d => d.y), mode: "lines+markers", name: "Market prior",
            line: { color: COLORS.neutral, width: 1.6, dash: "dot" }, marker: { color: COLORS.neutral, size: 6 },
            hovertemplate: "Market %{x:.1%} → observed %{y:.1%}<br>n=%{customdata}<extra></extra>", customdata: rM.map(d => d.n),
        },
        {
            x: rE.map(d => d.x), y: rE.map(d => d.y), mode: "markers", name: "Ensemble · Wilson 95%",
            error_y: { type: "data", symmetric: false, array: rE.map(d => d.hi - d.y), arrayminus: rE.map(d => d.y - d.lo), color: "rgba(127,216,176,0.45)", thickness: 1.5, width: 4 },
            marker: { color: COLORS.accentBright, size: 9, line: { color: "#070909", width: 1 } },
            hovertemplate: "Ensemble %{x:.1%} → observed %{y:.1%}<br>n=%{customdata}<extra></extra>", customdata: rE.map(d => d.n),
        },
    ], {
        title: edgeTitle(), height: 380, margin: { l: 52, r: 22, t: 42, b: 46 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Predicted probability", range: [0, 1], tickformat: ".0%" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Realised frequency", range: [0, 1], tickformat: ".0%" },
        legend: { orientation: "h", x: 0, y: 1.06, yanchor: "bottom", font: { size: 9, color: COLORS.muted } },
    });

    const eh = E.edge_histogram;
    plot("edge-hist-chart", [{
        type: "bar", x: eh.centers.map(c => c * 100), y: eh.counts, width: 1.8,
        marker: { color: eh.centers.map(c => (c >= 0 ? COLORS.accent : COLORS.neg)), opacity: 0.82 },
        hovertemplate: "Edge %{x:+.1f}¢<br>Markets %{y}<extra></extra>",
    }], {
        title: edgeTitle(), height: 176, margin: { l: 36, r: 12, t: 34, b: 32 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, ticksuffix: "¢", dtick: 10 },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Count" },
        showlegend: false,
        shapes: [{ type: "line", x0: 0, x1: 0, y0: 0, y1: 1, yref: "paper", line: { color: COLORS.dim, width: 1 } }],
    });

    const fm = E.fold_metrics;
    plot("edge-fold-chart", [{
        type: "bar", x: fm.map(f => f.label), y: fm.map(f => f.brier_skill * 100),
        marker: { color: fm.map(f => (f.brier_skill >= 0 ? COLORS.accent : COLORS.neg)), opacity: 0.85 },
        text: fm.map(f => `${f.brier_skill >= 0 ? "+" : ""}${(f.brier_skill * 100).toFixed(2)}%`),
        textposition: "outside", textfont: { family: "Geist Mono, monospace", size: 9, color: COLORS.ink2 },
        hovertemplate: "%{x}<br>Brier skill %{y:+.2f}%<br>Market %{customdata[0]:.4f} → Model %{customdata[1]:.4f}<extra></extra>",
        customdata: fm.map(f => [f.market_brier, f.model_brier]),
    }], {
        title: edgeTitle(), height: 320, margin: { l: 50, r: 16, t: 38, b: 42 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Chronological fold" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Skill vs market (%)", ticksuffix: "%" },
        showlegend: false,
        shapes: [{ type: "line", x0: -0.5, x1: fm.length - 0.5, y0: 0, y1: 0, line: { color: "rgba(232,230,222,0.2)", width: 1 } }],
    });

    const eq = bt.equity_curve;
    plot("edge-equity-chart", [
        {
            x: eq.map((_, i) => i), y: eq.map(p => p.equity), mode: "lines", name: "Equity (start = 1.0)",
            line: { color: COLORS.accentBright, width: 2.2 }, fill: "tozeroy", fillcolor: "rgba(127,216,176,0.08)",
            hovertemplate: "Trade %{x}<br>Equity %{y:.3f}<extra></extra>", yaxis: "y",
        },
        {
            x: eq.map((_, i) => i), y: eq.map(p => p.drawdown * 100), mode: "lines", name: "Drawdown (%)",
            line: { color: COLORS.neg, width: 1.4 }, fill: "tozeroy", fillcolor: "rgba(226,115,125,0.12)",
            hovertemplate: "Trade %{x}<br>Drawdown %{y:.1f}%<extra></extra>", yaxis: "y2",
        },
    ], {
        title: edgeTitle(), height: 400, margin: { l: 56, r: 56, t: 40, b: 44 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Executed trade index", domain: [0, 1], anchor: "y" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Equity (×)", domain: [0.34, 1], anchor: "x", rangemode: "tozero" },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Drawdown (%)", domain: [0, 0.24], anchor: "x", ticksuffix: "%" },
        shapes: [{ type: "line", x0: 0, x1: 1, xref: "paper", y0: 1, y1: 1, yref: "y", line: { color: "rgba(232,230,222,0.18)", dash: "dash", width: 1 } }],
    });

    const sw = bt.sweep;
    plot("edge-sweep-chart", [
        {
            type: "bar", x: sw.map(d => d.min_edge * 100), y: sw.map(d => d.total_return * 100),
            name: "Return (%)", marker: { color: "rgba(127,216,176,0.55)" },
            hovertemplate: "Min edge %{x:.0f}¢<br>Return %{y:+.1f}%<br>%{customdata} trades<extra></extra>",
            customdata: sw.map(d => d.n_trades), yaxis: "y",
        },
        {
            type: "scatter", mode: "lines+markers", x: sw.map(d => d.min_edge * 100), y: sw.map(d => d.sharpe),
            name: "Sharpe", line: { color: COLORS.ink2, width: 1.8 }, marker: { color: COLORS.ink2, size: 5 },
            hovertemplate: "Min edge %{x:.0f}¢<br>Sharpe %{y:.2f}<extra></extra>", yaxis: "y2",
        },
    ], {
        title: edgeTitle(), height: 220, margin: { l: 44, r: 42, t: 36, b: 40 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Min edge (¢)", tickvals: sw.map(d => d.min_edge * 100) },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Return (%)", ticksuffix: "%" },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Sharpe", overlaying: "y", side: "right", showgrid: false },
        shapes: [{ type: "line", x0: cfg.min_edge * 100, x1: cfg.min_edge * 100, y0: 0, y1: 1, yref: "paper", line: { color: COLORS.accentBright, dash: "dash", width: 1 } }],
    });

    const kc = bt.kelly_curve;
    plot("edge-kelly-chart", [
        {
            type: "scatter", mode: "lines+markers", x: kc.map(d => d.kelly_fraction * 100), y: kc.map(d => d.total_return * 100),
            name: "Return (%)", line: { color: COLORS.accentBright, width: 2 }, marker: { size: 6, color: COLORS.accentBright },
            hovertemplate: "Kelly %{x:.0f}%<br>Return %{y:+.1f}%<extra></extra>", yaxis: "y",
        },
        {
            type: "scatter", mode: "lines+markers", x: kc.map(d => d.kelly_fraction * 100), y: kc.map(d => d.max_drawdown * 100),
            name: "Max DD (%)", line: { color: COLORS.neg, width: 1.6, dash: "dot" }, marker: { size: 5, color: COLORS.neg },
            hovertemplate: "Kelly %{x:.0f}%<br>Max DD %{y:.1f}%<extra></extra>", yaxis: "y2",
        },
    ], {
        title: edgeTitle(), height: 220, margin: { l: 44, r: 42, t: 36, b: 40 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Kelly fraction (%)", ticksuffix: "%" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Return (%)", ticksuffix: "%" },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Max DD (%)", overlaying: "y", side: "right", showgrid: false, ticksuffix: "%" },
        shapes: [{ type: "line", x0: cfg.kelly_fraction * 100, x1: cfg.kelly_fraction * 100, y0: 0, y1: 1, yref: "paper", line: { color: COLORS.accentBright, dash: "dash", width: 1 } }],
    });

    const boot = bt.bootstrap;
    plot("edge-bootstrap-chart", [{
        type: "bar", x: boot.hist.centers.map(c => c * 100), y: boot.hist.counts, width: 6,
        marker: { color: boot.hist.centers.map(c => (c >= 0 ? COLORS.accent : COLORS.neg)), opacity: 0.82 },
        hovertemplate: "Trade ROI %{x:+.1f}%<br>Draws %{y}<extra></extra>",
    }], {
        title: edgeTitle(), height: 220, margin: { l: 42, r: 14, t: 36, b: 40 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Trade ROI (%)", ticksuffix: "%" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Draws" },
        showlegend: false,
        shapes: [{ type: "line", x0: 0, x1: 0, y0: 0, y1: 1, yref: "paper", line: { color: COLORS.dim, width: 1 } }],
    });

    const hz = E.horizon_term_structure;
    plot("edge-horizon-chart", [
        {
            type: "scatter", mode: "lines+markers", x: hz.map(d => `${d.horizon}d`), y: hz.map(d => d.brier_skill * 100),
            name: "Brier skill (%)", line: { color: COLORS.accentBright, width: 2 }, marker: { size: 7, color: COLORS.accentBright },
            hovertemplate: "%{x} before close<br>Skill %{y:+.2f}%<br>Market %{customdata[0]:.4f} → Model %{customdata[1]:.4f}<extra></extra>",
            customdata: hz.map(d => [d.market_brier, d.model_brier]), yaxis: "y",
        },
        {
            type: "bar", x: hz.map(d => `${d.horizon}d`), y: hz.map(d => d.avg_edge * 100),
            name: "Avg edge (pp)", marker: { color: "rgba(127,216,176,0.28)" },
            hovertemplate: "%{x} before close<br>Avg edge %{y:+.2f}pp<extra></extra>", yaxis: "y2",
        },
    ], {
        title: edgeTitle(), height: 320, margin: { l: 50, r: 48, t: 38, b: 42 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Horizon before resolution" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Brier skill (%)", ticksuffix: "%" },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Avg edge (pp)", overlaying: "y", side: "right", showgrid: false, ticksuffix: "pp" },
        shapes: [{ type: "line", x0: -0.5, x1: hz.length - 0.5, y0: 0, y1: 0, line: { color: "rgba(232,230,222,0.2)", width: 1 } }],
    });

    const fi = E.feature_importance.slice(0, 10).slice().reverse();
    plot("edge-feature-chart", [{
        type: "bar", orientation: "h", y: fi.map(f => f.label), x: fi.map(f => f.importance * 100),
        marker: { color: fi.map((_, i) => (i >= fi.length - 3 ? COLORS.accentBright : "rgba(127,216,176,0.5)")) },
        text: fi.map(f => `${(f.importance * 100).toFixed(1)}%`), textposition: "outside",
        textfont: { family: "Geist Mono, monospace", size: 9, color: COLORS.muted },
        hovertemplate: "%{y}<br>Composite importance %{x:.1f}%<br>logistic %{customdata[0]:.1%} · GBDT %{customdata[1]:.1%} · MLP %{customdata[2]:.1%}<extra></extra>",
        customdata: fi.map(f => [f.logistic_abs, f.gbdt_gain, f.mlp_norm]),
    }], {
        title: edgeTitle(), height: 320, margin: { l: 185, r: 46, t: 38, b: 42 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Attribution share (%)", ticksuffix: "%" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, automargin: true, tickfont: { size: 10, color: COLORS.ink2 } },
        showlegend: false,
    });
}

// ═══════════════════════════════════════════════════════════
//  LIVE EDGE SIMULATOR (exact exported ensemble inference)
// ═══════════════════════════════════════════════════════════
function sigmoid(z) {
    const x = clamp(z, -60, 60);
    return x >= 0 ? 1 / (1 + Math.exp(-x)) : Math.exp(x) / (1 + Math.exp(x));
}
function logit(p) {
    const c = clamp(p, 1e-7, 1 - 1e-7);
    return Math.log(c / (1 - c));
}
function marketLogit(price) {
    const c = clamp(price, 0.002, 0.998);
    return Math.log(c / (1 - c));
}
function simSpecs(def) {
    return [
        { key: "price", id: "sim-price", label: "Market implied price πₜ", min: 0.01, max: 0.99, step: 0.005, value: def.price, fmt: v => `${(v * 100).toFixed(1)}¢` },
        { key: "days", id: "sim-days", label: "Days to resolution", min: 0.25, max: 60, step: 0.25, value: def.days_to_close, fmt: v => `${v.toFixed(v < 10 ? 2 : 1)}d` },
        { key: "momentum_7d", id: "sim-mom7", label: "7-day momentum Δ₇π", min: -0.35, max: 0.35, step: 0.005, value: def.momentum_7d, fmt: v => `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}¢` },
        { key: "momentum_30d", id: "sim-mom30", label: "30-day momentum Δ₃₀π", min: -0.5, max: 0.5, step: 0.005, value: def.momentum_30d, fmt: v => `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}¢` },
        { key: "volatility_14d", id: "sim-vol", label: "14-day realised σ(Δπ)", min: 0, max: 0.12, step: 0.001, value: def.volatility_14d, fmt: v => v.toFixed(3) },
        { key: "range_14d", id: "sim-range", label: "14-day price range R₁₄", min: 0, max: 0.6, step: 0.005, value: def.range_14d, fmt: v => `${(v * 100).toFixed(1)}¢` },
    ];
}
function simulatorHTML(E) {
    const specs = simSpecs(E.inference.defaults);
    return `<div class="sim-shell spotlight" data-reveal><div class="sim-panel">
        <div class="panel-head">
            <div><div class="panel-kicker">INTERACTIVE · EXACT EXPORTED ENSEMBLE</div><h3 class="panel-title">Live edge simulator</h3></div>
            <span class="tag accent"><span class="live-dot"></span>LIVE MODEL · LOCAL INFERENCE</span>
        </div>
        <div class="sim-grid">
            <div class="sim-controls">
                <div class="sim-presets">
                    <button class="sim-preset" type="button" data-preset="longshot">Longshot 8¢</button>
                    <button class="sim-preset" type="button" data-preset="coinflip">Coin flip 50¢</button>
                    <button class="sim-preset" type="button" data-preset="favorite">Favorite 92¢</button>
                    <button class="sim-preset" type="button" data-preset="surge">Momentum surge</button>
                    <button class="sim-preset active" type="button" data-preset="reset">Reset</button>
                </div>
                ${specs.map(s => `<div class="sim-control">
                    <div class="sim-control-head"><label for="${s.id}">${esc(s.label)}</label><output id="${s.id}-out" for="${s.id}">${s.fmt(s.value)}</output></div>
                    <input class="sim-range" type="range" id="${s.id}" data-key="${s.key}" min="${s.min}" max="${s.max}" step="${s.step}" value="${s.value}">
                </div>`).join("")}
                <div class="sim-control-note">Six inputs reconstruct the full 14-feature point-in-time basis.</div>
            </div>
            <div class="sim-result" aria-live="polite">
                <div class="sim-verdict"><span class="sim-badge" id="sim-verdict-badge">Evaluating</span><span class="sim-verdict-note" id="sim-verdict-note"></span></div>
                <div class="sim-probs">
                    <div class="sim-prob"><span>Market implied</span><strong id="sim-market-prob">—</strong></div>
                    <div class="sim-arrow">→</div>
                    <div class="sim-prob model"><span>Model fair value</span><strong id="sim-model-prob">—</strong></div>
                    <div class="sim-prob edge" id="sim-edge-box"><span>Probability edge</span><strong id="sim-prob-edge">—</strong></div>
                </div>
                <div class="prob-track"><div class="prob-fill" id="sim-prob-fill"></div><span class="prob-mark market" id="sim-marker-market"></span><span class="prob-mark model" id="sim-marker-model"></span></div>
                <div class="prob-legend"><span><i class="dot market"></i>Market prior</span><span><i class="dot model"></i>Stacked ensemble</span></div>
                <div class="sim-plan">
                    <div class="sim-plan-item"><span>Direction</span><strong id="sim-side">—</strong></div>
                    <div class="sim-plan-item"><span>All-in cost</span><strong id="sim-cost">—</strong></div>
                    <div class="sim-plan-item"><span>Net edge</span><strong id="sim-net-edge">—</strong></div>
                    <div class="sim-plan-item"><span>Suggested stake</span><strong id="sim-stake">—</strong></div>
                </div>
                <div class="sim-components"><div class="sim-components-head">COMPONENT BREAKDOWN · PROBABILITY / STACK WEIGHT</div><div id="sim-components-rows"></div></div>
                <div class="sim-foot" id="sim-foot"></div>
            </div>
        </div>
    </div></div>`;
}

function computeSimFeatures(inputs) {
    const price = clamp(Number(inputs.price), 0.001, 0.999);
    const days = Math.max(0.25, Number(inputs.days));
    const m7 = Number(inputs.momentum_7d || 0);
    const m30 = Number(inputs.momentum_30d || 0);
    const vol = clamp(Number(inputs.volatility_14d || 0), 0, 0.5);
    const rng = clamp(Number(inputs.range_14d || 0), 0, 1);
    const logitPrice = marketLogit(price);
    const logDays = Math.log1p(days);
    const longshot = price < 0.10 ? 1 : 0;
    const favorite = price > 0.90 ? 1 : 0;
    return {
        price,
        logit_price: logitPrice,
        price_curvature: (price - 0.5) ** 2,
        abs_deviation: Math.abs(price - 0.5),
        log_days: logDays,
        momentum_7d: m7,
        momentum_30d: m30,
        volatility_14d: vol,
        range_14d: rng,
        velocity_7d: m7 / 7.0,
        longshot_flag: longshot,
        favorite_flag: favorite,
        price_x_logdays: logitPrice * logDays,
        momentum_x_longshot: m7 * longshot,
    };
}
function evalTree(node, X) {
    while (!("v" in node)) node = X[node.f] <= node.t ? node.l : node.r;
    return Number(node.v);
}
function computeModelProbs(model, features) {
    const X = model.feature_names.map(n => Number(features[n] ?? 0));
    const offset = marketLogit(X[0]);
    const z = X.map((v, i) => (v - model.logistic.mean[i]) / model.logistic.std[i]);
    let linLogit = offset + model.logistic.intercept;
    for (let i = 0; i < z.length; i++) linLogit += z[i] * model.logistic.coef[i];
    const pLogistic = sigmoid(linLogit);

    let F = offset;
    const gb = model.gbdt;
    for (const tree of gb.trees) F += gb.learning_rate * evalTree(tree, X);
    const pGbdt = sigmoid(F);

    const ml = model.mlp;
    const a1 = ml.b1.map((b, j) => {
        let acc = b;
        for (let i = 0; i < z.length; i++) acc += z[i] * ml.w1[i][j];
        return Math.tanh(acc);
    });
    const a2 = ml.b2.map((b, j) => {
        let acc = b;
        for (let i = 0; i < a1.length; i++) acc += a1[i] * ml.w2[i][j];
        return Math.tanh(acc);
    });
    let nnLogit = offset + ml.b3;
    for (let j = 0; j < a2.length; j++) nnLogit += a2[j] * ml.w3[j];
    const pMlp = sigmoid(nnLogit);

    const comps = [clamp(X[0], 0.001, 0.999), pLogistic, pGbdt, pMlp];
    let raw = 0;
    for (let k = 0; k < comps.length; k++) raw += (model.weights[k] || 0) * comps[k];
    const prob = sigmoid(model.temperature * logit(raw));
    return { comps, raw, prob, marketProb: X[0] };
}
function evaluateTrade(price, modelProb, cfg) {
    const halfCost = 0.01 / 2 + cfg.slippage;
    const edgeYes = modelProb - price;
    if (price < 0.03 || price > 0.97 || Math.abs(edgeYes) < cfg.min_edge) {
        return { tradable: false, reason: `Below ${cents(cfg.min_edge, 1)} model edge or outside executable price band` };
    }
    const side = edgeYes > 0 ? "YES" : "NO";
    const cost = side === "YES" ? price + halfCost : (1 - price) + halfCost;
    const fair = side === "YES" ? modelProb : 1 - modelProb;
    const netEdge = fair - cost;
    if (cost >= 0.98 || cost <= 0.005 || netEdge <= 0) {
        return { tradable: false, reason: "Net edge does not survive 1¢ spread + slippage", side, cost, netEdge };
    }
    const kellyFull = netEdge / Math.max(1 - cost, 1e-6);
    const stake = Math.min(cfg.max_stake, Math.max(0, cfg.kelly_fraction * kellyFull));
    return { tradable: true, side, cost, fair, netEdge, kellyFull, stake, roe: fair / cost - 1 };
}
function setupSimulator(E) {
    const specs = simSpecs(E.inference.defaults);
    const model = E.inference.model;
    const cfg = E.meta.config;
    state.simInputs = Object.fromEntries(specs.map(s => [s.key, s.value]));
    function syncSlider(s) {
        const el = document.getElementById(s.id);
        const out = document.getElementById(`${s.id}-out`);
        const val = Number(el.value);
        el.style.setProperty("--fill", `${((val - s.min) / (s.max - s.min) * 100).toFixed(2)}%`);
        out.textContent = s.fmt(val);
    }
    function update() {
        const features = computeSimFeatures(state.simInputs);
        const res = computeModelProbs(model, features);
        const trade = evaluateTrade(features.price, res.prob, cfg);
        const edgeYes = res.prob - features.price;
        $("#sim-market-prob").textContent = pct(features.price, 1);
        $("#sim-model-prob").textContent = pct(res.prob, 1);
        $("#sim-prob-edge").textContent = `${edgeYes >= 0 ? "+" : ""}${(edgeYes * 100).toFixed(2)}pp`;
        $("#sim-edge-box").classList.toggle("negative", edgeYes < 0);
        $("#sim-prob-fill").style.width = `${(res.prob * 100).toFixed(2)}%`;
        $("#sim-marker-market").style.left = `${(features.price * 100).toFixed(2)}%`;
        $("#sim-marker-model").style.left = `${(res.prob * 100).toFixed(2)}%`;
        const badge = $("#sim-verdict-badge");
        if (trade.tradable) {
            badge.className = `sim-badge ${trade.side === "YES" ? "yes" : "no"}`;
            badge.textContent = `${trade.side} EDGE`;
            $("#sim-verdict-note").textContent = `Net edge ${cents(trade.netEdge, 2)} after 1.0¢ friction · full Kelly ${pct(trade.kellyFull, 1)} · expected ROE ${pct(trade.roe, 1, true)}`;
        } else {
            badge.className = "sim-badge";
            badge.textContent = "NO EXECUTABLE SIGNAL";
            $("#sim-verdict-note").textContent = trade.reason;
        }
        $("#sim-side").textContent = trade.tradable ? trade.side : "—";
        $("#sim-cost").textContent = trade.tradable ? cents(trade.cost, 2) : "—";
        $("#sim-net-edge").textContent = trade.tradable ? cents(trade.netEdge, 2) : "—";
        $("#sim-stake").textContent = trade.tradable ? pct(trade.stake, 2) : "0.00%";
        $("#sim-components-rows").innerHTML = res.comps.map((p, i) => `<div class="sim-comp-row">
            <span class="sim-comp-name">${COMPONENT_NAMES[i]}</span>
            <span class="sim-comp-bar"><span style="width:${(p * 100).toFixed(1)}%;--o:${(0.4 + 0.6 * model.weights[i]).toFixed(2)}"></span></span>
            <span class="sim-comp-val">${pct(p, 1)}</span>
            <span class="sim-comp-wt">${pct(model.weights[i], 0)}</span>
        </div>`).join("");
        $("#sim-foot").textContent = `τ = ${num(model.temperature, 4)} · ${model.gbdt.trees.length} GBDT trees · MLP ${model.mlp.hidden.join("→")} · deployed on ${E.meta.n_observations.toLocaleString()} PIT snapshots · research simulation, not investment advice`;
    }
    specs.forEach(s => {
        const el = document.getElementById(s.id);
        el.addEventListener("input", () => {
            state.simInputs[s.key] = Number(el.value);
            $$(".sim-preset").forEach(b => b.classList.remove("active"));
            syncSlider(s); update();
        });
        syncSlider(s);
    });
    const presets = {
        longshot: { price: 0.08, days: 14, momentum_7d: 0.03, momentum_30d: 0.05, volatility_14d: 0.02, range_14d: 0.06 },
        coinflip: { price: 0.50, days: 7, momentum_7d: 0, momentum_30d: 0, volatility_14d: 0.035, range_14d: 0.10 },
        favorite: { price: 0.92, days: 7, momentum_7d: -0.02, momentum_30d: -0.03, volatility_14d: 0.02, range_14d: 0.05 },
        surge: { price: 0.22, days: 3, momentum_7d: 0.11, momentum_30d: 0.18, volatility_14d: 0.05, range_14d: 0.18 },
        reset: Object.fromEntries(specs.map(s => [s.key, s.value])),
    };
    $$(".sim-preset").forEach(btn => {
        btn.addEventListener("click", () => {
            const vals = presets[btn.dataset.preset];
            if (!vals) return;
            $$(".sim-preset").forEach(b => b.classList.toggle("active", b === btn));
            specs.forEach(s => {
                const el = document.getElementById(s.id);
                el.value = vals[s.key];
                state.simInputs[s.key] = Number(vals[s.key]);
                syncSlider(s);
            });
            update();
        });
    });
    update();
}

// ── Provenance ────────────────────────────────────────────
function provenanceHTML(E) {
    const p = E.provenance, d = E.dataset, m = E.meta, cfg = m.config, f = p.filters;
    const sources = p.sources.map(s => `<div class="source-card">
        <div class="source-name">${esc(s.name)}<span class="source-badge">Public · no key</span></div>
        <div class="source-endpoint">${esc(s.endpoint)}</div>
        <div class="source-use">${esc(s.use)}</div>
    </div>`).join("");
    const defItems = pairs => pairs.map(([k, v]) => `<div class="def-item"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join("");
    return `<div class="prov-grid">
        <div class="panel spotlight" data-reveal>
            <div class="panel-head"><div><div class="panel-kicker">PUBLIC ENDPOINTS</div><h3 class="panel-title">Data sources &amp; panel size</h3></div><span class="tag accent">UNAUTHENTICATED</span></div>
            ${sources}
            <div class="dataset-strip">
                <div class="dataset-stat"><span>Kept markets</span><strong>${d.n_markets_raw}</strong></div>
                <div class="dataset-stat"><span>Panel markets</span><strong>${d.n_markets}</strong></div>
                <div class="dataset-stat"><span>PIT snapshots</span><strong>${d.n_observations.toLocaleString()}</strong></div>
                <div class="dataset-stat"><span>Snapshots / market</span><strong>${d.n_snapshots_per_market}</strong></div>
            </div>
        </div>
        <div class="panel spotlight" data-reveal>
            <div class="panel-head"><div><div class="panel-kicker">UNIVERSE &amp; ESTIMATOR</div><h3 class="panel-title">Filters &amp; configuration</h3></div><span class="tag">${m.date_start} → ${m.date_end}</span></div>
            <dl class="def-grid">${defItems([
                ["Closed markets", String(f.closed)], ["Binary outcomes", (f.binary_outcomes || []).join(" / ")],
                ["Min volume", `$${Number(f.min_volume_usd).toLocaleString()}`], ["Min history", `${f.history_min_points} daily points`],
                ["Eligible universe", String(f.eligible_universe)], ["Requested", String(f.requested)],
                ["Price histories kept", String(f.kept)], ["Fetch errors", String(f.errors)],
            ])}</dl>
            <dl class="def-grid one-col">${defItems([
                ["Stack weights · M / Ridge / GBDT / MLP", cfg.ensemble_weights.map(w => pct(w, 0)).join(" / ")],
                ["Temperature τ", num(cfg.temperature, 5)],
                ["Ridge λ", num(cfg.logistic_lambda, 1)],
                ["GBDT", `${cfg.gbdt_trees} trees · depth ${cfg.gbdt_depth} · lr ${cfg.gbdt_learning_rate}`],
                ["MLP hidden", cfg.mlp_hidden.join(" → ")],
                ["Execution", `${cents(cfg.min_edge)} min edge · ${pct(cfg.kelly_fraction, 0)} Kelly · ${pct(cfg.max_stake, 0)} cap · ${cents(cfg.slippage, 1)} slippage`],
                ["Out-of-sample", `${m.n_oos_markets} markets · ${m.n_oos_observations.toLocaleString()} snapshots · ${m.n_folds} folds`],
                ["Fetched / built", `${p.fetched_at_utc} / ${m.generated_at_utc} (${m.pipeline_seconds}s)`],
            ])}</dl>
        </div>
    </div>
    <div class="panel spotlight" data-reveal>
        <div class="panel-head"><div><div class="panel-kicker">REPRODUCIBLE RESEARCH</div><h3 class="panel-title">Rebuild the artifact locally</h3></div><span class="tag accent">DETERMINISTIC JSON</span></div>
        <div class="repro-body">
            <div class="code-block"><pre><span class="prompt">$</span>python scripts/build_edge.py --refresh --limit 900
<span class="prompt">$</span>python app.py   <span class="txt-dim"># http://localhost:5050</span></pre>
                <button class="copy-btn" id="copy-repro-btn" type="button">Copy</button>
            </div>
            <p class="prov-note"><strong>Integrity.</strong> Public endpoints → <code>static/data/edge.json</code>; original 12 studies and chart artifacts untouched. Research simulation, not investment advice.</p>
        </div>
    </div>`;
}
function setupCopyButton() {
    const btn = $("#copy-repro-btn");
    if (!btn) return;
    btn.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText("python scripts/build_edge.py --refresh --limit 900\npython app.py");
            btn.textContent = "Copied";
        } catch (err) { btn.textContent = "Copy failed"; }
        setTimeout(() => { btn.textContent = "Copy"; }, 1800);
    });
}

// ═══════════════════════════════════════════════════════════
//  ORIGINAL 12 ANALYSES — RENDERERS & CONTENT PRESERVED
// ═══════════════════════════════════════════════════════════
function bindAnalysisNavOnce() {
    $("#analysis-nav").addEventListener("click", e => {
        const item = e.target.closest(".analysis-nav-item");
        if (item) showAnalysis(parseInt(item.dataset.index, 10), true);
    });
}
function renderAnalysisNav() {
    const container = $("#analysis-nav");
    const tagLabels = { kalshi: "Kalshi", polymarket: "Poly", both: "Both" };
    container.innerHTML = state.filteredAnalyses.map((a, i) => {
        const showTag = state.currentPlatform === "all";
        return `<a class="analysis-nav-item${i === 0 ? " active" : ""}" id="nav-${i}" data-index="${i}">
            <span class="analysis-nav-num">${String(a.id).padStart(2, "0")}</span>
            <div class="analysis-nav-text"><h4>${a.title}</h4><span>${a.nav_subtitle}</span></div>
            ${showTag ? `<span class="analysis-platform-tag tag-${a.platform}">${tagLabels[a.platform]}</span>` : ""}
        </a>`;
    }).join("");
}
function showAnalysis(index, scroll = true) {
    const detail = $("#analysis-detail");
    const a = state.filteredAnalyses[index];
    if (!a) return;
    state.activeAnalysis = index;
    $$(".analysis-nav-item").forEach((el, i) => el.classList.toggle("active", i === index));
    const render = async () => {
        detail.innerHTML = buildAnalysisHTML(a);
        detail.classList.remove("fading");
        setupLearnToggle(a.id);
        await renderPlotlyChart(a);
        if (window.ScrollTrigger) ScrollTrigger.refresh();
    };
    if (scroll) {
        detail.classList.add("fading");
        setTimeout(render, 180);
        setTimeout(() => detail.scrollIntoView({ behavior: "smooth", block: "start" }), 220);
    } else render();
}
async function fetchChartData(chartPng) {
    const jsonName = chartPng.replace(".png", ".json");
    if (state.chartDataCache[jsonName]) return state.chartDataCache[jsonName];
    const res = await fetch(`/api/chart-data/${jsonName}`);
    const data = await res.json();
    state.chartDataCache[jsonName] = data;
    return data;
}
async function renderPlotlyChart(analysis) {
    const el = document.getElementById(`plotly-chart-${analysis.id}`);
    if (!el) return;
    el.innerHTML = '<div class="chart-loading">Loading interactive chart…</div>';
    try {
        const d = await fetchChartData(analysis.chart);
        const renderers = {
            1: renderChart1, 2: renderChart2, 3: renderChart3, 4: renderChart4,
            5: renderChart5, 6: renderChart6, 7: renderChart7, 8: renderChart8,
            9: renderChart9, 10: renderChart10, 11: renderChart11, 12: renderChart12,
        };
        if (renderers[analysis.id]) {
            await renderers[analysis.id](el, d);
            await Plotly.relayout(el, {
                "margin.t": 70, "legend.orientation": "h", "legend.x": 0,
                "legend.xanchor": "left", "legend.y": 1.02, "legend.yanchor": "bottom",
            });
        }
    } catch (err) {
        console.error("Chart render failed:", err);
        el.innerHTML = `<img class="chart-img loaded" src="/charts/${analysis.chart}" alt="${analysis.title}" style="max-width:100%;border-radius:6px">`;
    }
}

async function renderChart1(el, d) {
    const traces = [
        { x: d.months, y: d.trades_millions, type: "bar", name: "Trades (M)", marker: { color: C.blue, opacity: 0.85 }, yaxis: "y", hovertemplate: "%{x|%b %Y}<br>%{y:.1f}M trades<extra></extra>" },
        { x: d.months, y: d.contracts_millions, type: "bar", name: "Contracts (M)", marker: { color: C.green, opacity: 0.85 }, yaxis: "y2", hovertemplate: "%{x|%b %Y}<br>%{y:.0f}M contracts<extra></extra>" },
    ];
    const layout = { ...PLOTLY_LAYOUT, title: archiveTitle("Monthly Trading Activity on Kalshi"), barmode: "group",
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Trades (millions)", domain: [0.55, 1] },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Contracts (millions)", domain: [0, 0.42] },
        xaxis: { ...PLOTLY_LAYOUT.xaxis }, showlegend: true, legend: { x: 0, y: 1.12, orientation: "h", font: { size: 10 } } };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}
async function renderChart2(el, d) {
    const maxTrades = Math.max(...d.total_trades);
    const sizes = d.total_trades.map(t => Math.max(6, (t / maxTrades) * 28));
    const traces = [
        { x: [0, 100], y: [0, 100], mode: "lines", name: "Perfect Calibration", line: { color: C.amber, dash: "dash", width: 2 }, hoverinfo: "skip" },
        { x: d.price, y: d.win_rate, mode: "markers", name: "Actual", marker: { color: C.blue, size: sizes, opacity: 0.8, line: { color: "rgba(255,255,255,0.3)", width: 0.5 } },
          hovertemplate: "Price: %{x}¢<br>Win rate: %{y:.1f}%<br>Trades: %{customdata:,}<extra></extra>", customdata: d.total_trades },
    ];
    const layout = { ...PLOTLY_LAYOUT, title: archiveTitle("Market Calibration: Do Prices Match Reality?"),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Contract Price (¢ = implied probability %)", range: [0, 100] },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Actual Win Rate (%)", range: [0, 100], scaleanchor: "x" },
        shapes: [{ type: "rect", x0: 0, x1: 15, y0: 0, y1: 100, fillcolor: "rgba(226,115,125,0.06)", line: { width: 0 }, layer: "below" }],
        annotations: [{ x: 7.5, y: 95, text: "Longshot<br>Zone", showarrow: false, font: { size: 11, color: C.red }, opacity: 0.7 }],
        showlegend: true, legend: { x: 0.02, y: 0.98, font: { size: 10 } } };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}
async function renderChart3(el, d) {
    const labels = d.price.map(p => p + "¢");
    const evColors = d.ev_per_dollar.map(ev => ev < 1 ? C.red : C.green);
    const traces = [
        { x: labels, y: d.implied_prob, type: "bar", name: "Implied Prob (%)", marker: { color: C.blue, opacity: 0.85 }, hovertemplate: "%{x}: %{y:.1f}% implied<extra></extra>" },
        { x: labels, y: d.actual_win_rate, type: "bar", name: "Actual Win Rate (%)", marker: { color: C.amber, opacity: 0.85 }, hovertemplate: "%{x}: %{y:.1f}% actual<extra></extra>" },
        { x: labels, y: d.ev_per_dollar, type: "bar", name: "EV per $1", marker: { color: evColors }, yaxis: "y2", hovertemplate: "%{x}: $%{y:.2f} per $1 bet<extra></extra>", visible: "legendonly" },
    ];
    const layout = { ...PLOTLY_LAYOUT, title: archiveTitle("Longshot Bias: Cheap Contracts Are Overpriced"), barmode: "group",
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Contract Price" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Probability (%)" },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "EV per $1", overlaying: "y", side: "right", showgrid: false },
        showlegend: true, legend: { x: 0, y: 1.12, orientation: "h", font: { size: 10 } } };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}
async function renderChart4(el, d) {
    const traces = [
        { x: d.price, y: d.taker_excess, type: "scatter", mode: "lines", name: "Taker Excess Return", line: { color: C.red, width: 2 }, fill: "tozeroy", fillcolor: "rgba(226,115,125,0.10)", hovertemplate: "Price: %{x}¢<br>Taker: %{y:+.2f}pp<extra></extra>" },
        { x: d.price, y: d.maker_excess, type: "scatter", mode: "lines", name: "Maker Excess Return", line: { color: C.green, width: 2 }, fill: "tozeroy", fillcolor: "rgba(127,216,176,0.10)", hovertemplate: "Price: %{x}¢<br>Maker: %{y:+.2f}pp<extra></extra>" },
        { x: d.price, y: d.taker_pnl, type: "bar", name: "Taker P&L", marker: { color: C.red, opacity: 0.5 }, yaxis: "y2", visible: "legendonly", hovertemplate: "Price: %{x}¢<br>Taker P&L: %{y:,.0f}<extra></extra>" },
        { x: d.price, y: d.maker_pnl, type: "bar", name: "Maker P&L", marker: { color: C.green, opacity: 0.5 }, yaxis: "y2", visible: "legendonly", hovertemplate: "Price: %{x}¢<br>Maker P&L: %{y:,.0f}<extra></extra>" },
    ];
    const layout = { ...PLOTLY_LAYOUT, title: archiveTitle("Maker vs Taker: Excess Returns by Price"),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Contract Price (¢)", range: [1, 99] },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Excess Return (pp)" },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "P&L (contracts)", overlaying: "y", side: "right", showgrid: false },
        showlegend: true, legend: { x: 0, y: 1.15, orientation: "h", font: { size: 10 } },
        shapes: [{ type: "line", x0: 1, x1: 99, y0: 0, y1: 0, line: { color: "rgba(255,255,255,0.2)", width: 1 } }] };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}
async function renderChart5(el, d) {
    const barX = [], barY = [];
    for (let i = 0; i < d.hist_counts.length; i++) { barX.push((d.hist_bin_edges[i] + d.hist_bin_edges[i + 1]) / 2); barY.push(d.hist_counts[i]); }
    const traces = [
        { x: barX, y: barY, type: "bar", name: "Trade Count", marker: { color: C.blue, opacity: 0.8 },
          hovertemplate: "Size: %{x:.0f} contracts<br>Count: %{y:,}<extra></extra>", xaxis: "x", yaxis: "y" },
        { x: d.lorenz_pct_trades, y: d.lorenz_pct_volume, type: "scatter", mode: "lines", name: "Volume Concentration", line: { color: C.green, width: 2.5 },
          hovertemplate: "Bottom %{x:.0f}% of trades<br>= %{y:.1f}% of volume<extra></extra>", xaxis: "x2", yaxis: "y2" },
        { x: [0, 100], y: [0, 100], type: "scatter", mode: "lines", name: "Equal Distribution", line: { color: C.neutral, dash: "dash", width: 1 },
          hoverinfo: "skip", xaxis: "x2", yaxis: "y2", showlegend: false },
    ];
    const layout = { ...PLOTLY_LAYOUT, grid: { rows: 1, columns: 2, pattern: "independent" }, title: archiveTitle("Trade Size Distribution"),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Trade Size (contracts)", type: "log", domain: [0, 0.46] },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Frequency", type: "log" },
        xaxis2: { ...PLOTLY_LAYOUT.xaxis, title: "% of Trades (smallest→largest)", domain: [0.54, 1] },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "% of Total Volume", anchor: "x2" },
        showlegend: true, legend: { x: 0, y: 1.12, orientation: "h", font: { size: 10 } },
        annotations: [{ x: 100 - d.top_pct_half_volume, y: 50, xref: "x2", yref: "y2", text: `Top ${d.top_pct_half_volume}% = 50% vol`, showarrow: true, arrowhead: 2, arrowcolor: C.amber, font: { color: C.amber, size: 11 }, ax: -60, ay: -40 }] };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}
async function renderChart6(el, d) {
    const barColors = d.excess_return.map(r => r < 0 ? C.red : C.green);
    const traces = [
        { x: d.hour, y: d.total_contracts_millions, type: "bar", name: "Volume (M)", marker: { color: C.neutral, opacity: 0.15 }, yaxis: "y2", hovertemplate: "Hour %{x}:00 UTC<br>Volume: %{y:.1f}M contracts<extra></extra>" },
        { x: d.hour, y: d.excess_return, type: "bar", name: "Taker Excess Return", marker: { color: barColors }, hovertemplate: "Hour %{x}:00 UTC<br>Excess: %{y:+.3f}pp<extra></extra>" },
    ];
    const layout = { ...PLOTLY_LAYOUT, title: archiveTitle("Taker Excess Return & Volume by Hour (UTC)"),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Hour (UTC)", dtick: 1, range: [-0.5, 23.5], tickvals: Array.from({ length: 24 }, (_, i) => i), ticktext: Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")) },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Excess Return (pp)" },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Volume (M contracts)", overlaying: "y", side: "right", showgrid: false },
        barmode: "overlay", showlegend: true, legend: { x: 0, y: 1.12, orientation: "h", font: { size: 10 } },
        shapes: [{ type: "line", x0: -0.5, x1: 23.5, y0: 0, y1: 0, line: { color: "rgba(255,255,255,0.2)", width: 1 } }] };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}
async function renderChart7(el, d) {
    const traces = [{
        z: d.mispricing, x: d.time_bins, y: d.price_bins, type: "heatmap",
        colorscale: [[0, "#e2737d"], [0.5, "#0b0d0e"], [1, "#7fd8b0"]],
        zmid: 0, zmin: -Math.max(...d.mispricing.flat().filter(v => v !== null).map(Math.abs)),
        zmax: Math.max(...d.mispricing.flat().filter(v => v !== null).map(Math.abs)),
        hovertemplate: "Price: %{y}<br>Time: %{x}<br>Mispricing: %{z:+.1f}pp<extra></extra>",
        colorbar: { title: { text: "Mispricing (pp)", side: "right" }, ticksuffix: "pp", len: 0.9 },
    }];
    const annotations = [];
    d.mispricing.forEach((row, i) => row.forEach((val, j) => {
        if (val !== null) annotations.push({ x: d.time_bins[j], y: d.price_bins[i], text: (val >= 0 ? "+" : "") + val.toFixed(1), showarrow: false, font: { size: 10, color: Math.abs(val) > 3 ? "#fff" : "#aaa", weight: "bold" } });
    }));
    const layout = { ...PLOTLY_LAYOUT, title: archiveTitle("Calibration Surface: Where & When Markets Are Wrong"),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Time to Market Close" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Price Bucket" }, annotations };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}
async function renderChart8(el, d) {
    const posReturns = d.final_returns.filter(r => r >= 0), negReturns = d.final_returns.filter(r => r < 0);
    const traces = [
        { x: d.drawdowns, type: "histogram", nbinsx: 50, marker: { color: C.red, opacity: 0.8 }, name: "Max Drawdown", xaxis: "x", yaxis: "y", hovertemplate: "Drawdown: %{x:.1f}%<br>Count: %{y}<extra></extra>" },
        { x: posReturns, type: "histogram", nbinsx: 40, marker: { color: C.green, opacity: 0.8 }, name: `Profitable (${(posReturns.length / d.final_returns.length * 100).toFixed(0)}%)`, xaxis: "x2", yaxis: "y2", hovertemplate: "Return: %{x:.1f}%<br>Count: %{y}<extra></extra>" },
        { x: negReturns, type: "histogram", nbinsx: 40, marker: { color: C.red, opacity: 0.8 }, name: `Losing (${(negReturns.length / d.final_returns.length * 100).toFixed(0)}%)`, xaxis: "x2", yaxis: "y2", hovertemplate: "Return: %{x:.1f}%<br>Count: %{y}<extra></extra>" },
        { x: d.kelly_fractions, y: d.kelly_median_return, type: "scatter", mode: "lines", name: "Median Return", line: { color: C.blue, width: 2 }, xaxis: "x4", yaxis: "y4", hovertemplate: "Kelly: %{x:.1f}%<br>Median: %{y:+.1f}%<extra></extra>" },
        { x: [...d.kelly_fractions, ...d.kelly_fractions.slice().reverse()], y: [...d.kelly_p95_return, ...d.kelly_p5_return.slice().reverse()], type: "scatter", fill: "toself", fillcolor: "rgba(168,178,182,0.15)", line: { width: 0 }, name: "5th–95th pctl", xaxis: "x4", yaxis: "y4", hoverinfo: "skip" },
    ];
    d.equity_curves.forEach(curve => traces.push({
        x: Array.from({ length: curve.length }, (_, j) => j), y: curve, type: "scatter", mode: "lines",
        line: { color: curve[curve.length - 1] > 1 ? C.green : C.red, width: 0.8 }, opacity: 0.2,
        xaxis: "x3", yaxis: "y3", showlegend: false, hoverinfo: "skip",
    }));
    const layout = { ...PLOTLY_LAYOUT, title: archiveTitle("Monte Carlo Risk Sizing (5–15¢ Longshot Signal)"),
        margin: { l: 56, r: 56, t: 50, b: 48 }, grid: { rows: 2, columns: 2, pattern: "independent", xgap: 0.08, ygap: 0.1 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Max Drawdown (%)", domain: [0, 0.46] }, yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Frequency", domain: [0.55, 1] },
        xaxis2: { ...PLOTLY_LAYOUT.xaxis, title: "Total Return (%)", domain: [0.54, 1] }, yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Frequency", domain: [0.55, 1], anchor: "x2" },
        xaxis3: { ...PLOTLY_LAYOUT.xaxis, title: "Trade #", domain: [0, 0.46] }, yaxis3: { ...PLOTLY_LAYOUT.yaxis, title: "Portfolio Value ($)", domain: [0, 0.42] },
        xaxis4: { ...PLOTLY_LAYOUT.xaxis, title: "Kelly Fraction (%)", domain: [0.54, 1] }, yaxis4: { ...PLOTLY_LAYOUT.yaxis, title: "Total Return (%)", domain: [0, 0.42], anchor: "x4" },
        showlegend: true, legend: { x: 0, y: 1.15, orientation: "h", font: { size: 10 } }, height: 700,
        shapes: [
            { type: "line", x0: 0, x1: 200, y0: 1, y1: 1, xref: "x3", yref: "y3", line: { color: "rgba(255,255,255,0.15)", dash: "dash", width: 1 } },
            { type: "line", x0: 0, x1: 30, y0: 0, y1: 0, xref: "x4", yref: "y4", line: { color: "rgba(255,255,255,0.15)", dash: "dash", width: 1 } },
        ] };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}
async function renderChart9(el, d) {
    const traces = [
        { x: d.kalshi_months, y: d.kalshi_trades_m, type: "bar", name: "Kalshi", marker: { color: C.blue, opacity: 0.85 }, hovertemplate: "%{x|%b %Y}<br>%{y:.2f}M trades<extra>Kalshi</extra>", xaxis: "x", yaxis: "y" },
        { x: d.poly_months, y: d.poly_trades_m, type: "bar", name: "Polymarket", marker: { color: C.green, opacity: 0.85 }, hovertemplate: "%{x|%b %Y}<br>%{y:.2f}M trades<extra>Poly</extra>", xaxis: "x", yaxis: "y" },
        { x: d.kalshi_months, y: d.kalshi_cum_m, type: "scatter", mode: "lines", name: "Kalshi Cumulative", line: { color: C.blue, width: 2.5 }, fill: "tozeroy", fillcolor: "rgba(168,178,182,0.1)", hovertemplate: "%{x|%b %Y}<br>%{y:.1f}M cumulative<extra>Kalshi</extra>", xaxis: "x2", yaxis: "y2" },
        { x: d.poly_months, y: d.poly_cum_m, type: "scatter", mode: "lines", name: "Polymarket Cumulative", line: { color: C.green, width: 2.5 }, fill: "tozeroy", fillcolor: "rgba(127,216,176,0.1)", hovertemplate: "%{x|%b %Y}<br>%{y:.1f}M cumulative<extra>Poly</extra>", xaxis: "x2", yaxis: "y2" },
    ];
    const layout = { ...PLOTLY_LAYOUT, title: archiveTitle("Kalshi vs Polymarket: Monthly Trade Count"),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, domain: [0, 1] }, yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Trades (millions)", domain: [0.55, 1] },
        xaxis2: { ...PLOTLY_LAYOUT.xaxis, domain: [0, 1], anchor: "y2" }, yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Cumulative Trades (M)", domain: [0, 0.42], anchor: "x2" },
        barmode: "group", showlegend: true, legend: { x: 0, y: 1.12, orientation: "h", font: { size: 10 } }, height: 650 };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}
async function renderChart10(el, d) {
    const shortAddr = d.top20_addresses.map(a => "..." + a.slice(-6));
    const traces = [
        { y: shortAddr, x: d.top20_volume_m, type: "bar", orientation: "h", name: "Top 20 Volume ($M)", marker: { color: C.green, opacity: 0.85 }, hovertemplate: "%{y}<br>$%{x:.1f}M USDC<br>%{customdata:,} trades<extra></extra>", customdata: d.top20_trades, xaxis: "x", yaxis: "y" },
        { x: d.lorenz_x, y: d.lorenz_y, type: "scatter", mode: "lines", name: "Lorenz Curve", line: { color: C.green, width: 2.5 }, fill: "tozeroy", fillcolor: "rgba(127,216,176,0.1)", hovertemplate: "Bottom %{x:.1f}% of traders<br>= %{y:.1f}% of volume<extra></extra>", xaxis: "x2", yaxis: "y2" },
        { x: [0, 100], y: [0, 100], type: "scatter", mode: "lines", line: { color: C.neutral, dash: "dash", width: 1 }, hoverinfo: "skip", xaxis: "x2", yaxis: "y2", showlegend: false },
        { x: d.bins_labels, y: d.bins_counts, type: "bar", name: "Addresses", marker: { color: C.amber, opacity: 0.85 }, hovertemplate: "%{x} trades<br>%{y:,} addresses<extra></extra>", xaxis: "x3", yaxis: "y3" },
        { values: [d.top100_pct, Math.max(0, d.top10_pct - d.top100_pct), Math.max(0, 100 - d.top10_pct)], labels: ["Top 100", "Top 10% (excl.)", "Remaining"], type: "pie", marker: { colors: [C.red, C.amber, C.neutral] }, textinfo: "label+percent", textfont: { color: "#e0e0e0", size: 11 }, hovertemplate: "%{label}<br>%{percent}<extra></extra>", domain: { x: [0.55, 1], y: [0, 0.42] }, showlegend: false },
    ];
    const layout = { ...PLOTLY_LAYOUT, title: archiveTitle(`Polymarket Whale Tracker (Gini: ${d.gini})`),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Volume ($M USDC)", domain: [0, 0.45] },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, domain: [0.55, 1], automargin: true, tickfont: { size: 8, family: "Geist Mono, monospace" } },
        xaxis2: { ...PLOTLY_LAYOUT.xaxis, title: "% of Traders", domain: [0.55, 1] }, yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "% of Volume", domain: [0.55, 1], anchor: "x2" },
        xaxis3: { ...PLOTLY_LAYOUT.xaxis, title: "Trades per Address", domain: [0, 0.45] }, yaxis3: { ...PLOTLY_LAYOUT.yaxis, title: "Addresses (log)", type: "log", domain: [0, 0.42] },
        showlegend: true, legend: { x: 0, y: 1.12, orientation: "h", font: { size: 10 } }, height: 700,
        annotations: [{ x: 50, y: 2, xref: "x2", yref: "y2", text: `Gini = ${d.gini}`, showarrow: false, font: { color: C.red, size: 13 } }] };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}
async function renderChart11(el, d) {
    const traces = [{ y: d.categories, x: d.total_volume_m, type: "bar", orientation: "h", name: "Volume (M)", marker: { color: d.categories.map(c => d.cat_colors[c] || C.neutral), opacity: 0.85 }, hovertemplate: "%{y}<br>%{x:.1f}M volume<extra></extra>", xaxis: "x", yaxis: "y" }];
    Object.keys(d.monthly_stacks).forEach(cat => traces.push({
        x: d.monthly_months, y: d.monthly_stacks[cat], type: "scatter", mode: "lines", stackgroup: "one", name: cat,
        line: { color: d.cat_colors[cat] || C.neutral, width: 0.5 }, fillcolor: (d.cat_colors[cat] || C.neutral) + "b3",
        hovertemplate: `%{x|%b %Y}<br>${cat}: %{y:,} markets<extra></extra>`, xaxis: "x2", yaxis: "y2",
    }));
    const layout = { ...PLOTLY_LAYOUT, title: archiveTitle("Kalshi Market Categories"),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Total Volume (M contracts)", domain: [0, 0.42] }, yaxis: { ...PLOTLY_LAYOUT.yaxis, domain: [0, 1], automargin: true },
        xaxis2: { ...PLOTLY_LAYOUT.xaxis, domain: [0.52, 1] }, yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Markets Created", domain: [0, 1], anchor: "x2" },
        showlegend: true, legend: { x: 0.52, y: 1.12, orientation: "h", font: { size: 10 } } };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}
async function renderChart12(el, d) {
    const barX = [];
    for (let i = 0; i < d.hist_counts.length; i++) barX.push((d.hist_edges[i] + d.hist_edges[i + 1]) / 2);
    const traces = [
        { x: barX, y: d.hist_counts, type: "bar", name: "Spread Dist", marker: { color: C.blue, opacity: 0.8 }, hovertemplate: "Spread: %{x:.0f}¢<br>Count: %{y:,}<extra></extra>", xaxis: "x", yaxis: "y" },
        { x: d.vol_x, y: d.vol_y, type: "scatter", mode: "lines+markers", name: "Spread vs Volume", marker: { color: C.blue, size: 8 }, line: { color: C.blue, width: 2 }, hovertemplate: "Avg Vol: %{x:,.0f}<br>Avg Spread: %{y:.1f}¢<extra></extra>", xaxis: "x2", yaxis: "y2" },
        { x: d.time_labels, y: d.time_spread, type: "bar", name: "Spread vs Time", marker: { color: C.amber, opacity: 0.85 }, hovertemplate: "%{x}<br>Avg Spread: %{y:.1f}¢<br>%{customdata:,} markets<extra></extra>", customdata: d.time_counts, xaxis: "x3", yaxis: "y3" },
        { x: d.price_x, y: d.price_y, type: "scatter", mode: "lines+markers", name: "Liquidity Smile", marker: { color: C.green, size: 6 }, line: { color: C.green, width: 2 }, hovertemplate: "Mid: %{x}¢<br>Avg Spread: %{y:.1f}¢<extra></extra>", xaxis: "x4", yaxis: "y4" },
    ];
    const layout = { ...PLOTLY_LAYOUT, title: archiveTitle("Kalshi Spread & Liquidity Analysis"),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Bid-Ask Spread (¢)", domain: [0, 0.46] }, yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Markets", domain: [0.55, 1] },
        xaxis2: { ...PLOTLY_LAYOUT.xaxis, title: "Volume (log)", type: "log", domain: [0.56, 1] }, yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Avg Spread (¢)", domain: [0.55, 1], anchor: "x2" },
        xaxis3: { ...PLOTLY_LAYOUT.xaxis, title: "Time to Close", domain: [0, 0.46] }, yaxis3: { ...PLOTLY_LAYOUT.yaxis, title: "Avg Spread (¢)", domain: [0, 0.42] },
        xaxis4: { ...PLOTLY_LAYOUT.xaxis, title: "Mid Price (¢)", domain: [0.56, 1] }, yaxis4: { ...PLOTLY_LAYOUT.yaxis, title: "Avg Spread (¢)", domain: [0, 0.42], anchor: "x4" },
        showlegend: true, legend: { x: 0, y: 1.12, orientation: "h", font: { size: 10 } }, height: 650,
        shapes: [{ type: "line", x0: d.avg_spread, x1: d.avg_spread, y0: 0, y1: 1, yref: "paper", xref: "x", line: { color: C.amber, dash: "dash", width: 1.5 } }],
        annotations: [{ x: d.avg_spread, y: 1, xref: "x", yref: "paper", text: `Mean: ${d.avg_spread}¢`, showarrow: false, font: { color: C.amber, size: 11 }, yshift: 10 }] };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}

// ── Analysis detail HTML (content preserved) ─────────────
function buildAnalysisHTML(a) {
    const statsHTML = a.stats && a.stats.length
        ? `<div class="kv-grid">${a.stats.map(s => `<div class="kv-item"><div class="label">${s.label}</div><div class="value color-${s.color}${s.small ? " small" : ""}">${s.value}</div></div>`).join("")}</div>`
        : "";
    const insightsHTML = a.insights.map(ins => `<span class="insight ${ins.color}">${ins.text}</span>`).join("");
    const isOpen = state.learnStates[a.id] || false;
    const learnHTML = a.learn
        ? `<div class="learn-section" id="learn-${a.id}">
            <div class="learn-header" id="learn-toggle-${a.id}" role="button" tabindex="0" aria-expanded="${isOpen}">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
                <h3>${a.learn.title}</h3>
                <span class="learn-toggle">${isOpen ? "Hide" : "Learn"} <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="${isOpen ? "18 15 12 9 6 15" : "6 9 12 15 18 9"}"/></svg></span>
            </div>
            <div class="learn-body${isOpen ? " open" : ""}" id="learn-body-${a.id}">
                <p>${a.learn.body}</p>
                ${a.learn.key_terms ? `<div class="learn-terms">${a.learn.key_terms.map(t => `<div class="learn-term"><div class="learn-term-name">${t.term}</div><div class="learn-term-def">${t.definition}</div></div>`).join("")}</div>` : ""}
            </div>
        </div>` : "";
    return `
        <div class="analysis-heading"><span class="num">${String(a.id).padStart(2, "0")} / ${String(state.filteredAnalyses.length).padStart(2, "0")}</span><h2>${a.title}</h2></div>
        <p class="analysis-desc">${a.description}</p>
        ${statsHTML}
        <div class="analysis-card">
            <div class="chart-container"><div class="plotly-chart" id="plotly-chart-${a.id}"></div></div>
            <div class="analysis-content">
                <h3>What This Shows</h3><p>${a.what_it_shows}</p>
                <h3>Key Takeaways</h3><p>${a.takeaways}</p>
                <div class="insights">${insightsHTML}</div>
            </div>
        </div>
        ${learnHTML}
        <div class="analysis-nav-buttons">
            ${state.activeAnalysis > 0 ? `<button class="nav-btn" type="button" onclick="showAnalysis(${state.activeAnalysis - 1})"><svg width="13" height="13" viewBox="0 0 16 16" fill="none"><path d="M13 8H3M7 4L3 8l4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg> Previous</button>` : "<div></div>"}
            ${state.activeAnalysis < state.filteredAnalyses.length - 1 ? `<button class="nav-btn" type="button" onclick="showAnalysis(${state.activeAnalysis + 1})">Next <svg width="13" height="13" viewBox="0 0 16 16" fill="none"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>` : "<div></div>"}
        </div>`;
}
function setupLearnToggle(analysisId) {
    const toggle = document.getElementById(`learn-toggle-${analysisId}`);
    if (!toggle) return;
    const flip = () => {
        const body = document.getElementById(`learn-body-${analysisId}`);
        const label = toggle.querySelector(".learn-toggle");
        const isOpen = body.classList.toggle("open");
        state.learnStates[analysisId] = isOpen;
        toggle.setAttribute("aria-expanded", String(isOpen));
        label.innerHTML = `${isOpen ? "Hide" : "Learn"} <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="${isOpen ? "18 15 12 9 6 15" : "6 9 12 15 18 9"}"/></svg>`;
    };
    toggle.addEventListener("click", flip);
    toggle.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } });
}
function bindKeyboardNav() {
    document.addEventListener("keydown", e => {
        if (!state.DATA || !state.filteredAnalyses.length) return;
        const tag = (e.target && e.target.tagName) || "";
        if (["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(tag) || e.target.isContentEditable) return;
        if (e.metaKey || e.ctrlKey || e.altKey) return;
        const section = document.getElementById("analyses");
        if (!section) return;
        const rect = section.getBoundingClientRect();
        if (!(rect.top < window.innerHeight * 0.7 && rect.bottom > 120)) return;
        const max = state.filteredAnalyses.length - 1;
        if (e.key === "ArrowRight" || e.key === "ArrowDown") { e.preventDefault(); showAnalysis(Math.min(state.activeAnalysis + 1, max), true); }
        else if (e.key === "ArrowLeft" || e.key === "ArrowUp") { e.preventDefault(); showAnalysis(Math.max(state.activeAnalysis - 1, 0), true); }
    });
}
