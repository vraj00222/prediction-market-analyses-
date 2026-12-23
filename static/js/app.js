/* ═══════════════════════════════════════════════════════════
   PredictView — Quant Research Terminal
   Vanilla JS · Plotly.js · KaTeX · exported client-side inference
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
};

const COLORS = {
    gold: "#d9b36c", goldBright: "#f0d49c", cyan: "#6fe3d2",
    blue: "#8b9cff", green: "#5ee2a0", red: "#ff7b8a",
    amber: "#f6c76b", violet: "#b69cff", ink: "#f2efe7",
    ink2: "#c2c7d2", muted: "#8a93a6", dim: "#5c6476",
};

const PLOTLY_LAYOUT = {
    paper_bgcolor: "rgba(0,0,0,0)",
    plot_bgcolor: "rgba(6,8,12,0.45)",
    font: { family: "Manrope, system-ui, sans-serif", color: COLORS.muted, size: 11 },
    margin: { l: 56, r: 24, t: 40, b: 48 },
    xaxis: {
        gridcolor: "rgba(238,240,246,0.045)", zerolinecolor: "rgba(238,240,246,0.12)",
        linecolor: "rgba(238,240,246,0.08)", ticks: "outside", tickcolor: "rgba(238,240,246,0.08)",
    },
    yaxis: {
        gridcolor: "rgba(238,240,246,0.045)", zerolinecolor: "rgba(238,240,246,0.12)",
        linecolor: "rgba(238,240,246,0.08)", ticks: "outside", tickcolor: "rgba(238,240,246,0.08)",
    },
    hoverlabel: {
        bgcolor: "#0b0e15", bordercolor: "rgba(217,179,108,0.35)",
        font: { color: COLORS.ink, size: 12, family: "JetBrains Mono, monospace" },
    },
    modebar: { bgcolor: "transparent", color: "#5c6476", activecolor: COLORS.gold },
    legend: { orientation: "h", x: 0, y: 1.06, yanchor: "bottom", font: { size: 9.5, color: COLORS.muted } },
};
const PLOTLY_CONFIG = {
    responsive: true, displaylogo: false,
    modeBarButtonsToRemove: ["lasso2d", "select2d", "autoScale2d", "resetScale2d"],
};
const C = {
    accent: COLORS.gold, green: COLORS.green, red: COLORS.red,
    amber: COLORS.amber, blue: COLORS.blue, neutral: COLORS.dim, cyan: COLORS.cyan,
};

const COMPONENT_KEYS = ["market", "logistic", "gbdt", "mlp"];
const COMPONENT_NAMES = ["Market", "Ridge logit", "GBDT", "MLP"];
const COMPONENT_COLORS = ["gold", "cyan", "blue", "violet"];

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
    gbdt: "F_M = logit π + ν Σ hₘ(x)",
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
// Panel headers carry the chart title; Plotly renders a clean legend at the plot top.
const edgeTitle = () => ({});

function texHTML(tex, display = false, fallback = "") {
    if (window.katex) {
        try {
            return katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: "ignore" });
        } catch (err) { /* fall back to readable text */ }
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
    setupNavScroll();
    setupMobileNav();
    setupPlatformSwitcher();
    setupScrollSpy();
    bindAnalysisNavOnce();
    bindKeyboardNav();
    hydrateMath();

    const [dataRes, edgeRes] = await Promise.allSettled([
        fetch("/api/data").then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }),
        fetch("/api/edge").then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); }),
    ]);

    if (dataRes.status === "fulfilled") {
        state.DATA = dataRes.value;
        applyPlatform("all");
    } else {
        console.error("Failed to load microstructure archive:", dataRes.reason);
        $("#hero-badge-text").textContent = "Archive link unavailable";
        $("#hero-subtitle").textContent = "Could not load the original 12 studies. Verify /api/data and reload.";
        $("#analysis-nav").innerHTML = "";
        $("#analysis-detail").innerHTML = `<div class="loading-block">Archive unavailable — check /api/data</div>`;
    }

    if (edgeRes.status === "fulfilled") {
        state.EDGE = edgeRes.value;
        populateHeroConsole(state.EDGE);
        renderEdge(state.EDGE);
        initHeroCanvas(state.EDGE);
    } else {
        console.error("Failed to load alpha artifact:", edgeRes.reason);
        $("#edge-root").innerHTML = `<div class="loading-block">Alpha artifact unavailable — rebuild with <code>python scripts/build_edge.py --refresh</code></div>`;
        $("#provenance-root").innerHTML = `<div class="loading-block">Provenance unavailable</div>`;
    }
    setupRevealObserver();
}

// ── Navigation & chrome ────────────────────────────────────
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
    const links = $("#nav-links");
    btn.addEventListener("click", () => {
        const open = links.classList.toggle("open");
        btn.setAttribute("aria-expanded", String(open));
    });
    links.addEventListener("click", e => {
        if (e.target.closest("a")) {
            links.classList.remove("open");
            btn.setAttribute("aria-expanded", "false");
        }
    });
}

function setupScrollSpy() {
    if (!("IntersectionObserver" in window)) return;
    const ids = ["edge", "methodology", "provenance", "analyses"];
    const links = $$(".nav-links a[data-nav]");
    const io = new IntersectionObserver(entries => {
        entries.forEach(entry => {
            if (entry.isIntersecting) {
                links.forEach(a => a.classList.toggle("active", a.dataset.nav === entry.target.id));
            }
        });
    }, { rootMargin: "-35% 0px -55% 0px", threshold: 0 });
    ids.forEach(id => { const el = document.getElementById(id); if (el) io.observe(el); });
}

function setupRevealObserver() {
    const els = $$("[data-reveal]");
    if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) {
        els.forEach(el => el.classList.add("is-visible"));
        return;
    }
    const io = new IntersectionObserver((entries, obs) => {
        entries.forEach(e => {
            if (e.isIntersecting) { e.target.classList.add("is-visible"); obs.unobserve(e.target); }
        });
    }, { threshold: 0.05, rootMargin: "0px 0px -30px 0px" });
    els.forEach(el => io.observe(el));
}

// ── Platform switching (original behaviour preserved) ─────
function setupPlatformSwitcher() {
    const container = $("#platform-switcher");
    container.addEventListener("click", e => {
        const btn = e.target.closest(".platform-btn");
        if (!btn || btn.classList.contains("active")) return;
        $$(".platform-btn", container).forEach(b => b.classList.remove("active"));
        btn.classList.add("active");
        applyPlatform(btn.dataset.platform);
    });
}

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
    $("#hero-badge-text").textContent = h.badge;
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
        all: { eyebrow: "Microstructure Archive", title: `${state.filteredAnalyses.length} Field Studies` },
        kalshi: { eyebrow: "Kalshi Exchange", title: `${state.filteredAnalyses.length} Field Studies` },
        polymarket: { eyebrow: "Polymarket On-Chain", title: `${state.filteredAnalyses.length} Field Studies` },
    };
    const l = labels[state.currentPlatform] || labels.all;
    eyebrow.textContent = l.eyebrow;
    title.textContent = l.title;
}

function updateFooter() {
    const el = $("#footer-trades");
    const texts = { all: "476M+ trades", kalshi: "72M+ Kalshi trades", polymarket: "404M+ Polymarket trades" };
    el.textContent = texts[state.currentPlatform] || texts.all;
}

function populateHeroConsole(E) {
    const h = E.headline, m = E.meta;
    $("#console-folds").textContent = m.n_folds;
    $("#console-skill").textContent = pct(h.brier_skill, 2, true);
    $("#console-sharpe").textContent = num(h.sharpe, 2);
    $("#console-ece").textContent = pct(h.ece_model, 1);
    $("#console-oos").textContent = m.n_oos_observations.toLocaleString();
    $("#dataset-window").textContent = `${E.provenance?.filters?.kept || m.n_markets} resolved markets · ${m.date_start} → ${m.date_end}`;
    $("#edge-meta").innerHTML = `Generated ${esc(m.generated_at_utc)} · ${m.pipeline_seconds}s build<br>${m.n_markets} markets · ${m.n_observations.toLocaleString()} snapshots · ${m.n_oos_observations.toLocaleString()} OOS obs`;
    $("#prov-meta").textContent = `Fetched ${E.provenance?.fetched_at_utc || "—"} · artifact ${m.generated_at_utc}`;
    $("#footer-generated").textContent = `Artifact ${m.generated_at_utc}`;
    $("#method-weights").textContent =
        `the model registry (w = [${m.config.ensemble_weights.map(w => Math.round(w * 100) + "%").join(", ")}], τ = ${num(m.config.temperature, 3)})`;
}

// ── Hero calibration canvas ────────────────────────────────
function initHeroCanvas(E) {
    const canvas = $("#hero-canvas");
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const rel = E.reliability || {};
    let w = 0, h = 0, dpr = 1;

    const pad = () => ({ l: 38, r: 20, t: 22, b: 34 });
    const xy = (xv, yv = xv) => {
        const P = pad();
        return [P.l + xv * (w - P.l - P.r), h - P.b - yv * (h - P.t - P.b)];
    };

    function resize() {
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        dpr = Math.min(window.devicePixelRatio || 1, 2);
        w = rect.width; h = rect.height;
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        if (reduce) draw(0);
    }

    function drawCurve(points, color, width, dashed = false) {
        if (!points || points.length < 2) return;
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = width;
        if (dashed) ctx.setLineDash([5, 5]);
        ctx.beginPath();
        points.forEach((pt, i) => {
            const [x, y] = xy(pt.x, pt.y);
            if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        });
        ctx.stroke();
        ctx.restore();
    }

    function draw(time) {
        if (!w || !h) return;
        ctx.clearRect(0, 0, w, h);
        const P = pad();
        const g = ctx.createRadialGradient(w * 0.5, h * 0.3, 8, w * 0.5, h * 0.5, w * 0.85);
        g.addColorStop(0, "rgba(217,179,108,0.055)");
        g.addColorStop(1, "rgba(4,6,10,0)");
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);

        ctx.strokeStyle = "rgba(238,240,246,0.055)";
        ctx.lineWidth = 1;
        for (let i = 0; i <= 5; i++) {
            const p = i / 5;
            const [x, y] = xy(p, p);
            ctx.beginPath(); ctx.moveTo(x, P.t); ctx.lineTo(x, h - P.b); ctx.stroke();
            ctx.beginPath(); ctx.moveTo(P.l, y); ctx.lineTo(w - P.r, y); ctx.stroke();
        }
        ctx.strokeStyle = "rgba(238,240,246,0.2)";
        ctx.setLineDash([3, 4]);
        ctx.beginPath(); ctx.moveTo(P.l, h - P.b); ctx.lineTo(w - P.r, P.t); ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = "rgba(138,147,166,0.68)";
        ctx.font = "9px 'JetBrains Mono', monospace";
        ctx.fillText("PREDICTED PROBABILITY", P.l, h - 10);
        if (w > 400) {
            ctx.save(); ctx.translate(14, h - P.b); ctx.rotate(-Math.PI / 2); ctx.fillText("REALISED FREQUENCY", 0, 0); ctx.restore();
        }
        [0, 0.5, 1].forEach(p => {
            const [x] = xy(p, p);
            ctx.fillText(`${p * 100}%`, x - 10, h - P.b + 14);
        });

        const ens = rel.ensemble || [];
        if (ens.length > 1) {
            ctx.fillStyle = "rgba(217,179,108,0.085)";
            ctx.beginPath();
            ens.forEach((pt, i) => {
                const [x, y] = xy(pt.x, pt.hi);
                if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
            });
            for (let i = ens.length - 1; i >= 0; i--) {
                const [x, y] = xy(ens[i].x, ens[i].lo);
                ctx.lineTo(x, y);
            }
            ctx.closePath(); ctx.fill();
        }
        drawCurve(rel.market, "rgba(139,156,255,0.75)", 1.6, true);
        drawCurve(ens, COLORS.goldBright, 2.2);

        ens.forEach(pt => {
            const [x, y] = xy(pt.x, pt.y);
            ctx.fillStyle = COLORS.goldBright;
            ctx.beginPath(); ctx.arc(x, y, 2.4, 0, Math.PI * 2); ctx.fill();
        });
        if (ens.length) {
            const pos = (time % 6000) / 6000;
            const pt = ens[Math.min(ens.length - 1, Math.floor(pos * ens.length))];
            const [x, y] = xy(pt.x, pt.y);
            ctx.strokeStyle = "rgba(240,212,156,0.55)";
            ctx.lineWidth = 1;
            ctx.beginPath(); ctx.arc(x, y, 5 + 3 * Math.sin(time / 240), 0, Math.PI * 2); ctx.stroke();
            ctx.strokeStyle = "rgba(240,212,156,0.12)";
            ctx.beginPath(); ctx.moveTo(x, P.t); ctx.lineTo(x, h - P.b); ctx.stroke();
        }
    }

    resize();
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(resize).observe(canvas);
    else window.addEventListener("resize", resize);
    if (!reduce) {
        const loop = (time) => { draw(time); requestAnimationFrame(loop); };
        requestAnimationFrame(loop);
    }
}

// ═══════════════════════════════════════════════════════════
//  ALPHA ENGINE RENDERING
// ═══════════════════════════════════════════════════════════
function kpiCard(label, value, sub, accent = "gold", valueClass = "") {
    return `<div class="kpi-card accent-${accent}" data-reveal>
        <div class="kpi-label">${esc(label)}</div>
        <div class="kpi-value ${valueClass}">${esc(value)}</div>
        <div class="kpi-sub">${sub}</div>
    </div>`;
}

function renderEdge(E) {
    const h = E.headline, m = E.meta, cfg = m.config;
    const s = E.backtest.summary, bt = E.backtest;

    const scoreboard = `<div class="kpi-grid">
        ${kpiCard("Brier skill vs market", pct(h.brier_skill, 2, true),
            `Market <b>${num(h.brier_market, 4)}</b> → model <b>${num(h.brier_model, 4)}</b>`, "gold", "pos")}
        ${kpiCard("Out-of-sample Sharpe", num(h.sharpe, 2),
            `${h.n_trades} trades · ${num(s.years, 1)}y · Sortino ${num(s.sortino, 2)}`, "cyan", "cyan")}
        ${kpiCard("Compounded return", pct(h.total_return, 1, true),
            `Max DD ${pct(h.max_drawdown, 1)} · profit factor ${num(s.profit_factor, 2)}`, "green", "")}
        ${kpiCard("Expected calib. error", pct(h.ece_model, 1),
            `Market ${pct(h.ece_market, 1)} · −${num(h.ece_reduction * 100, 1)}% relative`, "blue", "")}
        ${kpiCard("Deflated Sharpe", num(h.dsr, 3),
            `${bt.dsr.n_trials} sweep trials · bootstrap p = ${num(h.bootstrap_p, 3)}`, "violet", "")}
        ${kpiCard("Resolved universe", m.n_markets.toLocaleString(),
            `${m.n_observations.toLocaleString()} snapshots · ${m.n_oos_observations.toLocaleString()} OOS`, "gold", "")}
    </div>
    <div class="scoreboard-note">
        <span><b>Log-loss skill</b> ${pct(h.log_loss_skill, 2, true)}</span>
        <span><b>AUC</b> ${num(h.auc_market, 3)} → ${num(h.auc_model, 3)}</span>
        <span><b>Bootstrap 95% CI</b> [${pct(h.bootstrap_ci[0], 1)}, ${pct(h.bootstrap_ci[1], 1)}]</span>
        <span><b>Validation</b> ${m.n_folds} chronological folds · ${h.n_features} features</span>
    </div>`;

    // ── Model registry ─────────────────────────────────────
    const baseWeights = {
        market: cfg.ensemble_weights[0],
        logistic: cfg.ensemble_weights[1],
        gbdt: cfg.ensemble_weights[2],
        mlp: cfg.ensemble_weights[3],
    };
    const modelCards = E.model_order.map((key, idx) => {
        const mm = E.models[key];
        const isEns = key === "ensemble";
        const metrics = `<div class="model-metrics">
            <div><span>Brier</span><strong>${num(mm.brier, 4)}</strong></div>
            <div><span>LogLoss</span><strong>${num(mm.log_loss, 4)}</strong></div>
            <div><span>AUC</span><strong>${num(mm.auc, 3)}</strong></div>
            <div><span>ECE</span><strong>${num(mm.ece, 3)}</strong></div>
        </div>`;
        const stackFooter = isEns ? `
            <div class="ensemble-stack">
                ${cfg.ensemble_weights.map((w, i) => `
                <div class="stack-row">
                    <span class="stack-label"><i class="color-dot" style="--c:var(--${COMPONENT_COLORS[i]})"></i>${COMPONENT_NAMES[i]}</span>
                    <span class="stack-bar"><span style="width:${(w * 100).toFixed(1)}%;--c:var(--${COMPONENT_COLORS[i]})"></span></span>
                    <span class="stack-val">${pct(w, 0)}</span>
                </div>`).join("")}
            </div>
            <div class="ens-meta"><span class="tag gold">τ = ${num(cfg.temperature, 3)}</span><span>market prior ≥ 30% · simplex Δ⁴</span></div>` : "";
        return `<article class="model-card${isEns ? " is-ensemble" : ""}">
            <div class="model-top">
                <div class="model-id"><span class="model-code">M${idx}</span><span class="model-tag">${isEns ? "meta" : esc(key)}</span></div>
                <span class="model-weight">${isEns ? "deployed" : `stack ${pct(baseWeights[key] || 0, 0)}`}</span>
            </div>
            <h4 class="model-name">${esc(mm.name)}</h4>
            <div class="model-formula" data-display="inline" data-tex="${esc(MODEL_TEX[key])}" data-fallback="${esc(MODEL_FALLBACK[key])}"></div>
            ${metrics}
            ${stackFooter}
        </article>`;
    }).join("");

    const registry = `<div class="panel" data-reveal>
        <div class="panel-head">
            <div><div class="panel-kicker">Ensemble architecture</div><h3 class="panel-title">Model registry &amp; stacking weights</h3></div>
            <div class="panel-note">Market-anchored residuals · ${m.n_oos_observations.toLocaleString()} OOS obs</div>
        </div>
        <div class="model-grid">${modelCards}</div>
    </div>`;

    // ── Calibration & edge map ─────────────────────────────
    const edgeRows = E.edge_map.map(b => `<tr>
        <td class="bucket-name">${esc(b.bucket)}</td>
        <td class="num txt-muted">${b.n}</td>
        <td class="num">${num(b.market_implied, 1)}%</td>
        <td class="num">${num(b.win_rate, 1)}%</td>
        <td class="num">${num(b.model_prob, 1)}%</td>
        <td class="num"><span class="edge-pill ${b.avg_edge > 0 ? "up" : "down"}">${b.avg_edge > 0 ? "+" : ""}${num(b.avg_edge, 2)}pp</span></td>
    </tr>`).join("");

    const calibration = `<div class="split-grid">
        <div class="panel" data-reveal>
            <div class="panel-head">
                <div><div class="panel-kicker">Probability diagnostics</div><h3 class="panel-title">Out-of-sample reliability</h3></div>
                <span class="tag gold">ECE ${num(h.ece_market, 3)} → ${num(h.ece_model, 3)}</span>
            </div>
            <div class="chart-box"><div id="edge-calibration-chart" class="plotly-chart"></div></div>
            <div class="panel-foot"><span>Wilson 95% intervals · 10 deciles</span><span>Brier skill ${pct(h.brier_skill, 2, true)}</span></div>
        </div>
        <div class="stack-col">
            <div class="panel" data-reveal>
                <div class="panel-head">
                    <div><div class="panel-kicker">Cross-sectional signal</div><h3 class="panel-title">Edge map by price bucket</h3></div>
                    <span class="tag">${E.edge_map.length} buckets</span>
                </div>
                <div class="table-wrap"><table class="data-table compact edge-map-table">
                    <thead><tr><th>Bucket</th><th class="num">n</th><th class="num">Mkt</th><th class="num">Win</th><th class="num">Model</th><th class="num">Edge</th></tr></thead>
                    <tbody>${edgeRows}</tbody>
                </table></div>
            </div>
            <div class="panel" data-reveal>
                <div class="panel-head">
                    <div><div class="panel-kicker">Signal distribution</div><h3 class="panel-title">Model − market edge</h3></div>
                    <span class="tag">OOS markets</span>
                </div>
                <div class="chart-box small"><div id="edge-hist-chart" class="plotly-chart"></div></div>
            </div>
        </div>
    </div>`;

    // ── Walk-forward validation ────────────────────────────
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
        ${f.fold === 1 ? "F1" : `F${f.fold}`} <strong>${pct(f.total_return, 1, true)}</strong> <span>${f.n_trades}t</span>
    </span>`).join("");
    const fc = E.fold_consistency;

    const walkforward = `<div class="split-grid wf-grid">
        <div class="panel" data-reveal>
            <div class="panel-head">
                <div><div class="panel-kicker">Expanding-window audit</div><h3 class="panel-title">Brier skill by fold</h3></div>
                <span class="tag ${fc.consistency >= 0.75 ? "green" : "red"}">${fc.folds_positive}/${fc.folds_traded} positive</span>
            </div>
            <div class="chart-box medium"><div id="edge-fold-chart" class="plotly-chart"></div></div>
            <div class="panel-foot"><span>Each fold trains only on earlier resolutions</span><span>4 chronological folds</span></div>
        </div>
        <div class="panel" data-reveal>
            <div class="panel-head">
                <div><div class="panel-kicker">Fold ledger</div><h3 class="panel-title">Walk-forward diagnostics</h3></div>
                <span class="tag">weights: M / Ridge / GBDT / MLP</span>
            </div>
            <div class="table-wrap"><table class="data-table compact fold-table">
                <thead><tr><th>Fold</th><th>Window</th><th class="num">Obs</th><th class="num">Brier m→m</th><th class="num">Skill</th><th class="num">AUC</th><th>Stack</th></tr></thead>
                <tbody>${foldRows}</tbody>
            </table></div>
            <div class="fold-chip-row">${foldChips}
                <span class="consistency-badge">${Math.round(fc.consistency * 100)}% fold consistency</span>
            </div>
        </div>
    </div>`;

    // ── Execution backtest ─────────────────────────────────
    const stripItems = [
        ["Trades", String(s.n_trades)], ["Hit rate", pct(s.hit_rate, 1)],
        ["Avg net edge", pct(s.avg_edge, 2)], ["Profit factor", num(s.profit_factor, 2)],
        ["Sharpe", num(s.sharpe, 2)], ["Sortino", num(s.sortino, 2)],
        ["CAGR", pct(s.cagr, 1)], ["Max drawdown", pct(s.max_drawdown, 1)],
    ].map(([label, val]) => `<div class="stat-strip-item"><span>${label}</span><strong>${val}</strong></div>`).join("");

    const boot = bt.bootstrap;
    const backtest = `<div class="panel" data-reveal>
        <div class="panel-head">
            <div><div class="panel-kicker">Execution simulation</div><h3 class="panel-title">Out-of-sample equity &amp; underwater curve</h3></div>
            <span class="tag gold">${s.n_trades} TRADES · ¼ KELLY · ${pct(cfg.max_stake, 0)} CAP</span>
        </div>
        <div class="chart-box tall"><div id="edge-equity-chart" class="plotly-chart"></div></div>
        <div class="stat-strip">${stripItems}</div>
    </div>

    <div class="tri-grid">
        <div class="panel" data-reveal>
            <div class="panel-head"><div><div class="panel-kicker">Sensitivity</div><h3 class="panel-title">Threshold sweep</h3></div></div>
            <div class="chart-box tri"><div id="edge-sweep-chart" class="plotly-chart"></div></div>
            <div class="panel-foot"><span>Deployed min edge ${cents(cfg.min_edge, 1)}</span><span>Return vs Sharpe</span></div>
        </div>
        <div class="panel" data-reveal>
            <div class="panel-head"><div><div class="panel-kicker">Risk sizing</div><h3 class="panel-title">Kelly fraction curve</h3></div></div>
            <div class="chart-box tri"><div id="edge-kelly-chart" class="plotly-chart"></div></div>
            <div class="panel-foot"><span>Deployed ¼ Kelly</span><span>Return vs drawdown</span></div>
        </div>
        <div class="panel" data-reveal>
            <div class="panel-head"><div><div class="panel-kicker">Significance</div><h3 class="panel-title">Bootstrap ROI</h3></div></div>
            <div class="chart-box tri"><div id="edge-bootstrap-chart" class="plotly-chart"></div></div>
            <div class="panel-foot"><span>95% CI [${pct(boot.mean_roi_ci[0], 1)}, ${pct(boot.mean_roi_ci[1], 1)}]</span><span>p = ${num(boot.p_value_mean, 3)}</span></div>
        </div>
    </div>

    <div class="panel" data-reveal>
        <div class="panel-head">
            <div><div class="panel-kicker">Realised signal tape</div><h3 class="panel-title">Highest-conviction out-of-sample trades</h3></div>
            <span class="tag">${bt.signal_tape.length} signals · spread + slippage included</span>
        </div>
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

    // ── Cross-sectional diagnostics ────────────────────────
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
        <div class="panel" data-reveal>
            <div class="panel-head"><div><div class="panel-kicker">Temporal decay</div><h3 class="panel-title">Horizon term structure</h3></div><span class="tag">30d → 1d</span></div>
            <div class="chart-box medium"><div id="edge-horizon-chart" class="plotly-chart"></div></div>
            <div class="panel-foot"><span>Edge is strongest when priced further from resolution</span></div>
        </div>
        <div class="panel" data-reveal>
            <div class="panel-head"><div><div class="panel-kicker">Attribution</div><h3 class="panel-title">Feature importance</h3></div><span class="tag">${m.n_features} features</span></div>
            <div class="chart-box medium"><div id="edge-feature-chart" class="plotly-chart"></div></div>
            <div class="panel-foot"><span>Composite of ridge |β|, GBDT gain &amp; MLP input norm</span></div>
        </div>
    </div>
    <div class="panel" data-reveal>
        <div class="panel-head"><div><div class="panel-kicker">Category slices</div><h3 class="panel-title">Calibration &amp; execution by market class</h3></div><span class="tag">OOS deduplicated markets</span></div>
        <div class="table-wrap"><table class="data-table compact">
            <thead><tr><th>Category</th><th class="num">Markets</th><th class="num">Avg price</th><th class="num">Win rate</th><th class="num">Brier skill</th><th class="num">Avg edge</th><th class="num">Trades</th><th class="num">Strategy return</th><th class="num">Hit rate</th></tr></thead>
            <tbody>${catRows}</tbody>
        </table></div>
    </div>`;

    $("#edge-root").innerHTML = [scoreboard, registry, calibration, walkforward, backtest, diagnostics, simulatorHTML(E)].join("");
    $("#provenance-root").innerHTML = provenanceHTML(E);
    hydrateMath($("#edge-root"));
    renderEdgeCharts(E);
    setupSimulator(E);
    setupCopyButton();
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

function renderEdgeCharts(E) {
    const cfg = E.meta.config, h = E.headline, bt = E.backtest;

    // Reliability
    const rM = E.reliability.market, rE = E.reliability.ensemble;
    plot("edge-calibration-chart", [
        { x: [0, 1], y: [0, 1], mode: "lines", name: "Perfect calibration", line: { color: COLORS.dim, dash: "dash", width: 1 }, hoverinfo: "skip" },
        {
            x: rM.map(d => d.x), y: rM.map(d => d.y), mode: "lines+markers", name: "Market implied",
            line: { color: COLORS.blue, width: 1.6, dash: "dot" }, marker: { color: COLORS.blue, size: 6 },
            hovertemplate: "Market %{x:.1%} → observed %{y:.1%}<br>n=%{customdata}<extra></extra>",
            customdata: rM.map(d => d.n),
        },
        {
            x: rE.map(d => d.x), y: rE.map(d => d.y), mode: "markers", name: "Ensemble · Wilson 95%",
            error_y: {
                type: "data", symmetric: false,
                array: rE.map(d => d.hi - d.y), arrayminus: rE.map(d => d.y - d.lo),
                color: "rgba(217,179,108,0.45)", thickness: 1.5, width: 4,
            },
            marker: { color: COLORS.goldBright, size: 9, line: { color: "#050609", width: 1 } },
            hovertemplate: "Ensemble %{x:.1%} → observed %{y:.1%}<br>n=%{customdata}<extra></extra>",
            customdata: rE.map(d => d.n),
        },
    ], {
        title: edgeTitle("Calibration curve · 10 OOS probability deciles"),
        height: 390,
        margin: { l: 52, r: 22, t: 42, b: 46 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Predicted probability", range: [0, 1], tickformat: ".0%" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Realised frequency", range: [0, 1], tickformat: ".0%" },
        legend: { orientation: "h", x: 0, y: 1.06, yanchor: "bottom", font: { size: 9.5, color: COLORS.muted } },
    });

    // Edge distribution
    const eh = E.edge_histogram;
    plot("edge-hist-chart", [{
        type: "bar", x: eh.centers.map(c => c * 100), y: eh.counts, width: 1.8,
        marker: { color: eh.centers.map(c => (c >= 0 ? COLORS.green : COLORS.red)), opacity: 0.82 },
        hovertemplate: "Edge %{x:+.1f}¢<br>Markets %{y}<extra></extra>",
    }], {
        title: edgeTitle("Model − market probability edge (¢)"),
        height: 182,
        margin: { l: 36, r: 12, t: 36, b: 34 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, ticksuffix: "¢", dtick: 10 },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Count" },
        showlegend: false,
        shapes: [{ type: "line", x0: 0, x1: 0, y0: 0, y1: 1, yref: "paper", line: { color: COLORS.dim, width: 1 } }],
    });

    // Walk-forward skill
    const fm = E.fold_metrics;
    plot("edge-fold-chart", [{
        type: "bar", x: fm.map(f => f.label), y: fm.map(f => f.brier_skill * 100),
        marker: { color: fm.map(f => (f.brier_skill >= 0 ? COLORS.green : COLORS.red)), opacity: 0.85 },
        text: fm.map(f => `${f.brier_skill >= 0 ? "+" : ""}${(f.brier_skill * 100).toFixed(2)}%`),
        textposition: "outside", textfont: { family: "JetBrains Mono, monospace", size: 10, color: COLORS.ink2 },
        hovertemplate: "%{x}<br>Brier skill %{y:+.2f}%<br>Market %{customdata[0]:.4f} → Model %{customdata[1]:.4f}<extra></extra>",
        customdata: fm.map(f => [f.market_brier, f.model_brier]),
    }], {
        title: edgeTitle("Out-of-sample Brier skill by fold"),
        height: 330,
        margin: { l: 50, r: 16, t: 40, b: 44 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Chronological fold" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Skill vs market (%)", ticksuffix: "%" },
        showlegend: false,
        shapes: [{ type: "line", x0: -0.5, x1: fm.length - 0.5, y0: 0, y1: 0, line: { color: "rgba(238,240,246,0.2)", width: 1 } }],
    });

    // Equity + drawdown
    const eq = bt.equity_curve;
    plot("edge-equity-chart", [
        {
            x: eq.map((_, i) => i), y: eq.map(p => p.equity), mode: "lines", name: "Equity (start = 1.0)",
            line: { color: COLORS.goldBright, width: 2.4 }, fill: "tozeroy", fillcolor: "rgba(217,179,108,0.08)",
            hovertemplate: "Trade %{x}<br>Equity %{y:.3f}<extra></extra>", yaxis: "y",
        },
        {
            x: eq.map((_, i) => i), y: eq.map(p => p.drawdown * 100), mode: "lines", name: "Drawdown (%)",
            line: { color: COLORS.red, width: 1.4 }, fill: "tozeroy", fillcolor: "rgba(255,123,138,0.12)",
            hovertemplate: "Trade %{x}<br>Drawdown %{y:.1f}%<extra></extra>", yaxis: "y2",
        },
    ], {
        title: edgeTitle("Compounded bankroll & underwater drawdown"),
        height: 410,
        margin: { l: 56, r: 56, t: 42, b: 46 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Executed trade index", domain: [0, 1], anchor: "y" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Equity (×)", domain: [0.34, 1], anchor: "x", rangemode: "tozero" },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Drawdown (%)", domain: [0, 0.24], anchor: "x", ticksuffix: "%" },
        legend: { orientation: "h", x: 0, y: 1.06, yanchor: "bottom", font: { size: 9.5, color: COLORS.muted } },
        shapes: [{ type: "line", x0: 0, x1: 1, xref: "paper", y0: 1, y1: 1, yref: "y", line: { color: "rgba(238,240,246,0.18)", dash: "dash", width: 1 } }],
    });

    // Threshold sweep
    const sw = bt.sweep;
    plot("edge-sweep-chart", [
        {
            type: "bar", x: sw.map(d => d.min_edge * 100), y: sw.map(d => d.total_return * 100),
            name: "Return (%)", marker: { color: "rgba(217,179,108,0.62)" },
            hovertemplate: "Min edge %{x:.0f}¢<br>Return %{y:+.1f}%<br>%{customdata} trades<extra></extra>",
            customdata: sw.map(d => d.n_trades), yaxis: "y",
        },
        {
            type: "scatter", mode: "lines+markers", x: sw.map(d => d.min_edge * 100), y: sw.map(d => d.sharpe),
            name: "Sharpe", line: { color: COLORS.cyan, width: 2 }, marker: { color: COLORS.cyan, size: 6 },
            hovertemplate: "Min edge %{x:.0f}¢<br>Sharpe %{y:.2f}<extra></extra>", yaxis: "y2",
        },
    ], {
        title: edgeTitle("Threshold sensitivity"),
        height: 228,
        margin: { l: 46, r: 44, t: 38, b: 42 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Min edge (¢)", tickvals: sw.map(d => d.min_edge * 100) },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Return (%)", ticksuffix: "%" },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Sharpe", overlaying: "y", side: "right", showgrid: false },
        legend: { orientation: "h", x: 0, y: 1.06, yanchor: "bottom", font: { size: 9.5, color: COLORS.muted } },
        shapes: [{ type: "line", x0: cfg.min_edge * 100, x1: cfg.min_edge * 100, y0: 0, y1: 1, yref: "paper", line: { color: COLORS.goldBright, dash: "dash", width: 1 } }],
    });

    // Kelly sizing
    const kc = bt.kelly_curve;
    plot("edge-kelly-chart", [
        {
            type: "scatter", mode: "lines+markers", x: kc.map(d => d.kelly_fraction * 100), y: kc.map(d => d.total_return * 100),
            name: "Return (%)", line: { color: COLORS.goldBright, width: 2.2 }, marker: { size: 7, color: COLORS.goldBright },
            hovertemplate: "Kelly %{x:.0f}%<br>Return %{y:+.1f}%<extra></extra>", yaxis: "y",
        },
        {
            type: "scatter", mode: "lines+markers", x: kc.map(d => d.kelly_fraction * 100), y: kc.map(d => d.max_drawdown * 100),
            name: "Max DD (%)", line: { color: COLORS.red, width: 1.8, dash: "dot" }, marker: { size: 6, color: COLORS.red },
            hovertemplate: "Kelly %{x:.0f}%<br>Max DD %{y:.1f}%<extra></extra>", yaxis: "y2",
        },
    ], {
        title: edgeTitle("Fractional Kelly sizing"),
        height: 228,
        margin: { l: 46, r: 44, t: 38, b: 42 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Kelly fraction (%)", ticksuffix: "%" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Return (%)", ticksuffix: "%" },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Max DD (%)", overlaying: "y", side: "right", showgrid: false, ticksuffix: "%" },
        legend: { orientation: "h", x: 0, y: 1.06, yanchor: "bottom", font: { size: 9.5, color: COLORS.muted } },
        shapes: [{ type: "line", x0: cfg.kelly_fraction * 100, x1: cfg.kelly_fraction * 100, y0: 0, y1: 1, yref: "paper", line: { color: COLORS.goldBright, dash: "dash", width: 1 } }],
    });

    // Bootstrap
    const boot = bt.bootstrap.bootstrap || bt.bootstrap;
    plot("edge-bootstrap-chart", [{
        type: "bar", x: boot.hist.centers.map(c => c * 100), y: boot.hist.counts, width: 6,
        marker: { color: boot.hist.centers.map(c => (c >= 0 ? COLORS.green : COLORS.red)), opacity: 0.82 },
        hovertemplate: "Trade ROI %{x:+.1f}%<br>Draws %{y}<extra></extra>",
    }], {
        title: edgeTitle("2,000-draw bootstrap trade ROI"),
        height: 228,
        margin: { l: 42, r: 14, t: 38, b: 42 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Trade ROI (%)", ticksuffix: "%" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Draws" },
        showlegend: false,
        shapes: [{ type: "line", x0: 0, x1: 0, y0: 0, y1: 1, yref: "paper", line: { color: COLORS.dim, width: 1 } }],
    });

    // Horizon term structure
    const hz = E.horizon_term_structure;
    plot("edge-horizon-chart", [
        {
            type: "scatter", mode: "lines+markers", x: hz.map(d => `${d.horizon}d`), y: hz.map(d => d.brier_skill * 100),
            name: "Brier skill (%)", line: { color: COLORS.goldBright, width: 2.2 }, marker: { size: 7, color: COLORS.goldBright },
            hovertemplate: "%{x} before close<br>Skill %{y:+.2f}%<br>Market %{customdata[0]:.4f} → Model %{customdata[1]:.4f}<extra></extra>",
            customdata: hz.map(d => [d.market_brier, d.model_brier]), yaxis: "y",
        },
        {
            type: "bar", x: hz.map(d => `${d.horizon}d`), y: hz.map(d => d.avg_edge * 100),
            name: "Avg edge (pp)", marker: { color: "rgba(111,227,210,0.32)" },
            hovertemplate: "%{x} before close<br>Avg edge %{y:+.2f}pp<extra></extra>", yaxis: "y2",
        },
    ], {
        title: edgeTitle("Brier skill & signal by horizon to close"),
        height: 330,
        margin: { l: 50, r: 48, t: 40, b: 44 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Horizon before resolution" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Brier skill (%)", ticksuffix: "%" },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Avg edge (pp)", overlaying: "y", side: "right", showgrid: false, ticksuffix: "pp" },
        legend: { orientation: "h", x: 0, y: 1.06, yanchor: "bottom", font: { size: 9.5, color: COLORS.muted } },
        shapes: [{ type: "line", x0: -0.5, x1: hz.length - 0.5, y0: 0, y1: 0, line: { color: "rgba(238,240,246,0.2)", width: 1 } }],
    });

    // Feature importance
    const fi = E.feature_importance.slice(0, 10).slice().reverse();
    plot("edge-feature-chart", [{
        type: "bar", orientation: "h", y: fi.map(f => f.label), x: fi.map(f => f.importance * 100),
        marker: { color: fi.map((_, i) => (i >= fi.length - 3 ? COLORS.goldBright : "rgba(217,179,108,0.55)")) },
        text: fi.map(f => `${(f.importance * 100).toFixed(1)}%`), textposition: "outside",
        textfont: { family: "JetBrains Mono, monospace", size: 9, color: COLORS.muted },
        hovertemplate: "%{y}<br>Composite importance %{x:.1f}%<br>logistic %{customdata[0]:.1%} · GBDT %{customdata[1]:.1%} · MLP %{customdata[2]:.1%}<extra></extra>",
        customdata: fi.map(f => [f.logistic_abs, f.gbdt_gain, f.mlp_norm]),
    }], {
        title: edgeTitle("Top 10 composite feature attributions"),
        height: 330,
        margin: { l: 185, r: 46, t: 40, b: 44 },
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Attribution share (%)", ticksuffix: "%" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, automargin: true, tickfont: { size: 10, color: COLORS.ink2 } },
        showlegend: false,
    });
}

// ═══════════════════════════════════════════════════════════
//  LIVE EDGE SIMULATOR (exported ensemble, pure JS inference)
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
        { key: "price", id: "sim-price", label: "Market implied price", min: 0.01, max: 0.99, step: 0.005, value: def.price, fmt: v => `${(v * 100).toFixed(1)}¢` },
        { key: "days", id: "sim-days", label: "Days to close", min: 0.25, max: 60, step: 0.25, value: def.days_to_close, fmt: v => `${v.toFixed(v < 10 ? 2 : 1)}d` },
        { key: "momentum_7d", id: "sim-mom7", label: "7-day momentum Δ₇π", min: -0.35, max: 0.35, step: 0.005, value: def.momentum_7d, fmt: v => `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}¢` },
        { key: "momentum_30d", id: "sim-mom30", label: "30-day momentum Δ₃₀π", min: -0.5, max: 0.5, step: 0.005, value: def.momentum_30d, fmt: v => `${v > 0 ? "+" : ""}${(v * 100).toFixed(1)}¢` },
        { key: "volatility_14d", id: "sim-vol", label: "14-day volatility σ(Δπ)", min: 0, max: 0.12, step: 0.001, value: def.volatility_14d, fmt: v => v.toFixed(3) },
        { key: "range_14d", id: "sim-range", label: "14-day price range R₁₄", min: 0, max: 0.6, step: 0.005, value: def.range_14d, fmt: v => `${(v * 100).toFixed(1)}¢` },
    ];
}

function simulatorHTML(E) {
    const specs = simSpecs(E.inference.defaults);
    const controls = specs.map(s => `<div class="sim-control">
        <div class="sim-control-head"><label for="${s.id}">${esc(s.label)}</label><output id="${s.id}-out" for="${s.id}">${s.fmt(s.value)}</output></div>
        <input class="sim-range" type="range" id="${s.id}" data-key="${s.key}" min="${s.min}" max="${s.max}" step="${s.step}" value="${s.value}">
    </div>`).join("");
    return `<div class="panel sim-panel" data-reveal>
        <div class="panel-head">
            <div><div class="panel-kicker">Interactive · exact model export</div><h3 class="panel-title">Live edge simulator</h3></div>
            <span class="tag gold">LOCAL INFERENCE · NO SERVER CALL</span>
        </div>
        <div class="sim-grid">
            <div class="sim-controls">
                <div class="sim-presets">
                    <button class="sim-preset" type="button" data-preset="longshot">Longshot 8¢</button>
                    <button class="sim-preset" type="button" data-preset="coinflip">Coin flip 50¢</button>
                    <button class="sim-preset" type="button" data-preset="favorite">Favorite 92¢</button>
                    <button class="sim-preset" type="button" data-preset="surge">Momentum surge</button>
                    <button class="sim-preset" type="button" data-preset="reset">Reset</button>
                </div>
                ${controls}
                <div class="sim-control-note">
                    Derivatives are computed point-in-time from the six inputs above; the remaining 14-feature basis (log-odds, curvature, flags and interactions) is reconstructed exactly as in the offline pipeline.
                </div>
            </div>
            <div class="sim-result" aria-live="polite">
                <div class="sim-verdict">
                    <span class="sim-badge none" id="sim-verdict-badge">Evaluating</span>
                    <span class="sim-verdict-note" id="sim-verdict-note"></span>
                </div>
                <div class="sim-probs">
                    <div class="sim-prob"><span>Market implied</span><strong id="sim-market-prob">—</strong></div>
                    <div class="sim-arrow">→</div>
                    <div class="sim-prob model"><span>Model fair value</span><strong id="sim-model-prob">—</strong></div>
                    <div class="sim-prob edge" id="sim-edge-box"><span>Probability edge</span><strong id="sim-prob-edge">—</strong></div>
                </div>
                <div class="prob-track">
                    <div class="prob-fill" id="sim-prob-fill"></div>
                    <span class="prob-mark market" id="sim-marker-market"></span>
                    <span class="prob-mark model" id="sim-marker-model"></span>
                </div>
                <div class="prob-legend"><span><i class="dot market"></i>Market</span><span><i class="dot model"></i>Ensemble</span></div>
                <div class="sim-plan">
                    <div class="sim-plan-item"><span>Direction</span><strong id="sim-side">—</strong></div>
                    <div class="sim-plan-item"><span>All-in cost</span><strong id="sim-cost">—</strong></div>
                    <div class="sim-plan-item"><span>Net edge</span><strong id="sim-net-edge">—</strong></div>
                    <div class="sim-plan-item"><span>Suggested stake</span><strong id="sim-stake">—</strong></div>
                </div>
                <div class="sim-components">
                    <div class="sim-components-head">Component breakdown · probability / stack weight</div>
                    <div id="sim-components-rows"></div>
                </div>
                <div class="sim-foot" id="sim-foot"></div>
            </div>
        </div>
    </div>`;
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
    while (!("v" in node)) {
        node = X[node.f] <= node.t ? node.l : node.r;
    }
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
    const minEdge = cfg.min_edge;
    const halfCost = 0.01 / 2 + cfg.slippage; // 1¢ quoted spread + configured slippage
    const edgeYes = modelProb - price;
    if (price < 0.03 || price > 0.97 || Math.abs(edgeYes) < minEdge) {
        return { tradable: false, reason: `Below ${cents(minEdge, 1)} model edge or outside executable price band` };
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
            $("#sim-verdict-note").textContent =
                `Net edge ${cents(trade.netEdge, 2)} after 1.0¢ friction · full Kelly ${pct(trade.kellyFull, 1)} · expected ROE ${pct(trade.roe, 1, true)}`;
        } else {
            badge.className = "sim-badge none";
            badge.textContent = "NO EXECUTABLE SIGNAL";
            $("#sim-verdict-note").textContent = trade.reason;
        }
        $("#sim-side").textContent = trade.tradable ? trade.side : "—";
        $("#sim-cost").textContent = trade.tradable ? cents(trade.cost, 2) : "—";
        $("#sim-net-edge").textContent = trade.tradable ? cents(trade.netEdge, 2) : "—";
        $("#sim-stake").textContent = trade.tradable ? pct(trade.stake, 2) : "0.00%";

        $("#sim-components-rows").innerHTML = res.comps.map((p, i) => `<div class="sim-comp-row">
            <span class="sim-comp-name">${COMPONENT_NAMES[i]}</span>
            <span class="sim-comp-bar"><span style="width:${(p * 100).toFixed(1)}%;--c:var(--${COMPONENT_COLORS[i]})"></span></span>
            <span class="sim-comp-val">${pct(p, 1)}</span>
            <span class="sim-comp-wt">${pct(model.weights[i], 0)}</span>
        </div>`).join("");
        $("#sim-foot").textContent =
            `τ = ${num(model.temperature, 4)} · ${model.gbdt.trees.length} GBDT trees · MLP ${model.mlp.hidden.join("→")} · deployed on ${E.meta.n_observations.toLocaleString()} PIT snapshots · research simulation, not investment advice`;
    }

    specs.forEach(s => {
        const el = document.getElementById(s.id);
        el.addEventListener("input", () => {
            state.simInputs[s.key] = Number(el.value);
            syncSlider(s);
            update();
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

// ── Provenance rendering ───────────────────────────────────
function provenanceHTML(E) {
    const p = E.provenance, d = E.dataset, m = E.meta, cfg = m.config, f = p.filters;
    const sources = p.sources.map(s => `<div class="source-card">
        <div class="source-name">${esc(s.name)}<span class="source-badge">Public · no key</span></div>
        <div class="source-endpoint">${esc(s.endpoint)}</div>
        <div class="source-use">${esc(s.use)}</div>
    </div>`).join("");

    const defItems = (pairs) => pairs.map(([k, v]) =>
        `<div class="def-item"><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`
    ).join("");

    return `<div class="prov-grid" data-reveal>
        <div class="panel prov-card">
            <div class="panel-head">
                <div><div class="panel-kicker">Public endpoints</div><h3 class="panel-title">Data sources</h3></div>
                <span class="tag green">Unauthenticated</span>
            </div>
            ${sources}
            <div class="dataset-strip">
                <div class="dataset-stat"><span>Kept markets</span><strong>${d.n_markets_raw}</strong></div>
                <div class="dataset-stat"><span>Panel markets</span><strong>${d.n_markets}</strong></div>
                <div class="dataset-stat"><span>PIT snapshots</span><strong>${d.n_observations.toLocaleString()}</strong></div>
                <div class="dataset-stat"><span>Snapshots / market</span><strong>${d.n_snapshots_per_market}</strong></div>
            </div>
        </div>
        <div class="panel prov-card">
            <div class="panel-head">
                <div><div class="panel-kicker">Universe &amp; estimator</div><h3 class="panel-title">Filters &amp; configuration</h3></div>
                <span class="tag">${m.date_start} → ${m.date_end}</span>
            </div>
            <dl class="def-grid">${defItems([
                ["Closed markets", String(f.closed)],
                ["Binary outcomes", (f.binary_outcomes || []).join(" / ")],
                ["Min volume", `$${Number(f.min_volume_usd).toLocaleString()}`],
                ["Min history", `${f.history_min_points} daily points`],
                ["Eligible universe", String(f.eligible_universe)],
                ["Requested", String(f.requested)],
                ["Price histories kept", String(f.kept)],
                ["Fetch errors", String(f.errors)],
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
    <div class="panel repro-panel" data-reveal>
        <div class="panel-head">
            <div><div class="panel-kicker">Reproducible research</div><h3 class="panel-title">Rebuild the artifact locally</h3></div>
            <span class="tag gold">Deterministic JSON</span>
        </div>
        <div class="repro-body">
            <div class="code-block"><pre><span class="prompt">$</span>python scripts/build_edge.py --refresh --limit 900
<span class="prompt">$</span>python app.py   <span class="txt-dim"># http://localhost:5050</span></pre>
                <button class="copy-btn" id="copy-repro-btn" type="button">Copy</button>
            </div>
            <p class="prov-note"><strong>Integrity guarantee.</strong> The alpha engine reads only public Polymarket endpoints and writes its own <code>static/data/edge.json</code>. The original twelve microstructure analyses, their metadata in <code>static/data/analyses.json</code>, and every committed PNG/JSON chart artifact are preserved byte-for-byte. Public resolved-market cohorts carry survivorship, volume-threshold and daily-candle limitations; all returns shown are research simulations, not investment advice.</p>
        </div>
    </div>`;
}

function setupCopyButton() {
    const btn = $("#copy-repro-btn");
    if (!btn) return;
    btn.addEventListener("click", async () => {
        const cmd = "python scripts/build_edge.py --refresh --limit 900\npython app.py";
        try {
            await navigator.clipboard.writeText(cmd);
            btn.textContent = "Copied";
        } catch (err) {
            btn.textContent = "Copy failed";
        }
        setTimeout(() => { btn.textContent = "Copy"; }, 1800);
    });
}

// ═══════════════════════════════════════════════════════════
//  ORIGINAL 12 ANALYSES — DATA & RENDERERS PRESERVED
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
            <div class="analysis-nav-top">
                <div class="analysis-nav-num">${String(a.id).padStart(2, "0")}</div>
                ${showTag ? `<span class="analysis-platform-tag tag-${a.platform}">${tagLabels[a.platform]}</span>` : ""}
            </div>
            <div class="analysis-nav-text"><h4>${a.title}</h4><span>${a.nav_subtitle}</span></div>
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
    };

    if (scroll) {
        detail.classList.add("fading");
        setTimeout(render, 180);
        setTimeout(() => detail.scrollIntoView({ behavior: "smooth", block: "start" }), 220);
    } else {
        render();
    }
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
                "margin.t": 72,
                "legend.orientation": "h",
                "legend.x": 0,
                "legend.xanchor": "left",
                "legend.y": 1.02,
                "legend.yanchor": "bottom",
            });
        }
    } catch (err) {
        console.error("Chart render failed:", err);
        el.innerHTML = `<img class="chart-img loaded" src="/charts/${analysis.chart}" alt="${analysis.title}" style="max-width:100%;border-radius:8px">`;
    }
}

function archiveTitle(text) {
    return { text, font: { family: "Manrope, sans-serif", size: 15, color: COLORS.ink2 }, x: 0.02, xanchor: "left" };
}

// 1 — Dataset Overview (two bar charts)
async function renderChart1(el, d) {
    const traces = [
        { x: d.months, y: d.trades_millions, type: "bar", name: "Trades (M)", marker: { color: C.blue, opacity: 0.85 }, yaxis: "y", hovertemplate: "%{x|%b %Y}<br>%{y:.1f}M trades<extra></extra>" },
        { x: d.months, y: d.contracts_millions, type: "bar", name: "Contracts (M)", marker: { color: C.green, opacity: 0.85 }, yaxis: "y2", hovertemplate: "%{x|%b %Y}<br>%{y:.0f}M contracts<extra></extra>" },
    ];
    const layout = {
        ...PLOTLY_LAYOUT,
        title: archiveTitle("Monthly Trading Activity on Kalshi"),
        barmode: "group",
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Trades (millions)", domain: [0.55, 1] },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Contracts (millions)", domain: [0, 0.42] },
        xaxis: { ...PLOTLY_LAYOUT.xaxis },
        showlegend: true,
        legend: { x: 0, y: 1.12, orientation: "h", font: { size: 11 } },
    };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}

// 2 — Calibration Curve (scatter + diagonal)
async function renderChart2(el, d) {
    const maxTrades = Math.max(...d.total_trades);
    const sizes = d.total_trades.map(t => Math.max(6, (t / maxTrades) * 28));
    const traces = [
        { x: [0, 100], y: [0, 100], mode: "lines", name: "Perfect Calibration", line: { color: C.amber, dash: "dash", width: 2 }, hoverinfo: "skip" },
        { x: d.price, y: d.win_rate, mode: "markers", name: "Actual", marker: { color: C.blue, size: sizes, opacity: 0.8, line: { color: "rgba(255,255,255,0.3)", width: 0.5 } },
          hovertemplate: "Price: %{x}¢<br>Win rate: %{y:.1f}%<br>Trades: %{customdata:,}<extra></extra>", customdata: d.total_trades },
    ];
    const layout = {
        ...PLOTLY_LAYOUT,
        title: archiveTitle("Market Calibration: Do Prices Match Reality?"),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Contract Price (¢ = implied probability %)", range: [0, 100] },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Actual Win Rate (%)", range: [0, 100], scaleanchor: "x" },
        shapes: [{ type: "rect", x0: 0, x1: 15, y0: 0, y1: 100, fillcolor: "rgba(255,123,138,0.06)", line: { width: 0 }, layer: "below" }],
        annotations: [{ x: 7.5, y: 95, text: "Longshot<br>Zone", showarrow: false, font: { size: 11, color: C.red }, opacity: 0.7 }],
        showlegend: true, legend: { x: 0.02, y: 0.98, font: { size: 11 } },
    };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}

// 3 — Longshot Bias (grouped bar + EV bar)
async function renderChart3(el, d) {
    const labels = d.price.map(p => p + "¢");
    const evColors = d.ev_per_dollar.map(ev => ev < 1 ? C.red : C.green);
    const traces = [
        { x: labels, y: d.implied_prob, type: "bar", name: "Implied Prob (%)", marker: { color: C.blue, opacity: 0.85 }, hovertemplate: "%{x}: %{y:.1f}% implied<extra></extra>" },
        { x: labels, y: d.actual_win_rate, type: "bar", name: "Actual Win Rate (%)", marker: { color: C.amber, opacity: 0.85 }, hovertemplate: "%{x}: %{y:.1f}% actual<extra></extra>" },
        { x: labels, y: d.ev_per_dollar, type: "bar", name: "EV per $1", marker: { color: evColors }, yaxis: "y2", hovertemplate: "%{x}: $%{y:.2f} per $1 bet<extra></extra>", visible: "legendonly" },
    ];
    const layout = {
        ...PLOTLY_LAYOUT,
        title: archiveTitle("Longshot Bias: Cheap Contracts Are Overpriced"),
        barmode: "group",
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Contract Price" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Probability (%)" },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "EV per $1", overlaying: "y", side: "right", showgrid: false },
        showlegend: true, legend: { x: 0, y: 1.12, orientation: "h", font: { size: 11 } },
    };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}

// 4 — Maker vs Taker (excess return lines + P&L bars)
async function renderChart4(el, d) {
    const traces = [
        { x: d.price, y: d.taker_excess, type: "scatter", mode: "lines", name: "Taker Excess Return", line: { color: C.red, width: 2 }, fill: "tozeroy", fillcolor: "rgba(255,123,138,0.10)", hovertemplate: "Price: %{x}¢<br>Taker: %{y:+.2f}pp<extra></extra>" },
        { x: d.price, y: d.maker_excess, type: "scatter", mode: "lines", name: "Maker Excess Return", line: { color: C.green, width: 2 }, fill: "tozeroy", fillcolor: "rgba(94,226,160,0.10)", hovertemplate: "Price: %{x}¢<br>Maker: %{y:+.2f}pp<extra></extra>" },
        { x: d.price, y: d.taker_pnl, type: "bar", name: "Taker P&L", marker: { color: C.red, opacity: 0.5 }, yaxis: "y2", visible: "legendonly", hovertemplate: "Price: %{x}¢<br>Taker P&L: %{y:,.0f}<extra></extra>" },
        { x: d.price, y: d.maker_pnl, type: "bar", name: "Maker P&L", marker: { color: C.green, opacity: 0.5 }, yaxis: "y2", visible: "legendonly", hovertemplate: "Price: %{x}¢<br>Maker P&L: %{y:,.0f}<extra></extra>" },
    ];
    const layout = {
        ...PLOTLY_LAYOUT,
        title: archiveTitle("Maker vs Taker: Excess Returns by Price"),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Contract Price (¢)", range: [1, 99] },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Excess Return (pp)" },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "P&L (contracts)", overlaying: "y", side: "right", showgrid: false },
        showlegend: true, legend: { x: 0, y: 1.15, orientation: "h", font: { size: 11 } },
        shapes: [{ type: "line", x0: 1, x1: 99, y0: 0, y1: 0, line: { color: "rgba(255,255,255,0.2)", width: 1 } }],
    };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}

// 5 — Trade Size Distribution (histogram + Lorenz)
async function renderChart5(el, d) {
    const barX = [], barY = [];
    for (let i = 0; i < d.hist_counts.length; i++) {
        barX.push((d.hist_bin_edges[i] + d.hist_bin_edges[i + 1]) / 2);
        barY.push(d.hist_counts[i]);
    }
    const traces = [
        { x: barX, y: barY, type: "bar", name: "Trade Count", marker: { color: C.blue, opacity: 0.8 },
          hovertemplate: "Size: %{x:.0f} contracts<br>Count: %{y:,}<extra></extra>", xaxis: "x", yaxis: "y" },
        { x: d.lorenz_pct_trades, y: d.lorenz_pct_volume, type: "scatter", mode: "lines", name: "Volume Concentration", line: { color: C.green, width: 2.5 },
          hovertemplate: "Bottom %{x:.0f}% of trades<br>= %{y:.1f}% of volume<extra></extra>", xaxis: "x2", yaxis: "y2" },
        { x: [0, 100], y: [0, 100], type: "scatter", mode: "lines", name: "Equal Distribution", line: { color: C.neutral, dash: "dash", width: 1 },
          hoverinfo: "skip", xaxis: "x2", yaxis: "y2", showlegend: false },
    ];
    const layout = {
        ...PLOTLY_LAYOUT, grid: { rows: 1, columns: 2, pattern: "independent" },
        title: archiveTitle("Trade Size Distribution"),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Trade Size (contracts)", type: "log", domain: [0, 0.46] },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Frequency", type: "log" },
        xaxis2: { ...PLOTLY_LAYOUT.xaxis, title: "% of Trades (smallest→largest)", domain: [0.54, 1] },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "% of Total Volume", anchor: "x2" },
        showlegend: true, legend: { x: 0, y: 1.12, orientation: "h", font: { size: 11 } },
        annotations: [
            { x: 100 - d.top_pct_half_volume, y: 50, xref: "x2", yref: "y2", text: `Top ${d.top_pct_half_volume}% = 50% vol`, showarrow: true, arrowhead: 2, arrowcolor: C.amber, font: { color: C.amber, size: 11 }, ax: -60, ay: -40 },
        ],
    };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}

// 6 — Returns by Hour (bar + volume background)
async function renderChart6(el, d) {
    const barColors = d.excess_return.map(r => r < 0 ? C.red : C.green);
    const traces = [
        { x: d.hour, y: d.total_contracts_millions, type: "bar", name: "Volume (M)", marker: { color: C.neutral, opacity: 0.15 }, yaxis: "y2", hovertemplate: "Hour %{x}:00 UTC<br>Volume: %{y:.1f}M contracts<extra></extra>" },
        { x: d.hour, y: d.excess_return, type: "bar", name: "Taker Excess Return", marker: { color: barColors }, hovertemplate: "Hour %{x}:00 UTC<br>Excess: %{y:+.3f}pp<extra></extra>" },
    ];
    const layout = {
        ...PLOTLY_LAYOUT,
        title: archiveTitle("Taker Excess Return & Volume by Hour (UTC)"),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Hour (UTC)", dtick: 1, range: [-0.5, 23.5], tickvals: Array.from({ length: 24 }, (_, i) => i), ticktext: Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")) },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Excess Return (pp)" },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Volume (M contracts)", overlaying: "y", side: "right", showgrid: false },
        barmode: "overlay",
        showlegend: true, legend: { x: 0, y: 1.12, orientation: "h", font: { size: 11 } },
        shapes: [{ type: "line", x0: -0.5, x1: 23.5, y0: 0, y1: 0, line: { color: "rgba(255,255,255,0.2)", width: 1 } }],
    };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}

// 7 — Calibration Surface (heatmap)
async function renderChart7(el, d) {
    const traces = [{
        z: d.mispricing, x: d.time_bins, y: d.price_bins, type: "heatmap",
        colorscale: [[0, "#ff7b8a"], [0.5, "#0b0e15"], [1, "#6fe3d2"]],
        zmid: 0, zmin: -Math.max(...d.mispricing.flat().filter(v => v !== null).map(Math.abs)),
        zmax: Math.max(...d.mispricing.flat().filter(v => v !== null).map(Math.abs)),
        hovertemplate: "Price: %{y}<br>Time: %{x}<br>Mispricing: %{z:+.1f}pp<extra></extra>",
        colorbar: { title: { text: "Mispricing (pp)", side: "right" }, ticksuffix: "pp", len: 0.9 },
    }];
    const annotations = [];
    d.mispricing.forEach((row, i) => {
        row.forEach((val, j) => {
            if (val !== null) {
                annotations.push({ x: d.time_bins[j], y: d.price_bins[i], text: (val >= 0 ? "+" : "") + val.toFixed(1), showarrow: false,
                    font: { size: 10, color: Math.abs(val) > 3 ? "#fff" : "#aaa", weight: "bold" } });
            }
        });
    });
    const layout = {
        ...PLOTLY_LAYOUT,
        title: archiveTitle("Calibration Surface: Where & When Markets Are Wrong"),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Time to Market Close" },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Price Bucket" },
        annotations,
    };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}

// 8 — Monte Carlo Kelly (4 subplots)
async function renderChart8(el, d) {
    const posReturns = d.final_returns.filter(r => r >= 0);
    const negReturns = d.final_returns.filter(r => r < 0);
    const traces = [
        { x: d.drawdowns, type: "histogram", nbinsx: 50, marker: { color: C.red, opacity: 0.8 }, name: "Max Drawdown", xaxis: "x", yaxis: "y",
          hovertemplate: "Drawdown: %{x:.1f}%<br>Count: %{y}<extra></extra>" },
        { x: posReturns, type: "histogram", nbinsx: 40, marker: { color: C.green, opacity: 0.8 }, name: `Profitable (${(posReturns.length / d.final_returns.length * 100).toFixed(0)}%)`, xaxis: "x2", yaxis: "y2",
          hovertemplate: "Return: %{x:.1f}%<br>Count: %{y}<extra></extra>" },
        { x: negReturns, type: "histogram", nbinsx: 40, marker: { color: C.red, opacity: 0.8 }, name: `Losing (${(negReturns.length / d.final_returns.length * 100).toFixed(0)}%)`, xaxis: "x2", yaxis: "y2",
          hovertemplate: "Return: %{x:.1f}%<br>Count: %{y}<extra></extra>" },
        { x: d.kelly_fractions, y: d.kelly_median_return, type: "scatter", mode: "lines", name: "Median Return", line: { color: C.blue, width: 2 }, xaxis: "x4", yaxis: "y4",
          hovertemplate: "Kelly: %{x:.1f}%<br>Median: %{y:+.1f}%<extra></extra>" },
        { x: [...d.kelly_fractions, ...d.kelly_fractions.slice().reverse()],
          y: [...d.kelly_p95_return, ...d.kelly_p5_return.slice().reverse()],
          type: "scatter", fill: "toself", fillcolor: "rgba(139,156,255,0.15)", line: { width: 0 },
          name: "5th–95th pctl", xaxis: "x4", yaxis: "y4", hoverinfo: "skip" },
    ];
    d.equity_curves.forEach((curve) => {
        const x = Array.from({ length: curve.length }, (_, j) => j);
        traces.push({
            x, y: curve, type: "scatter", mode: "lines",
            line: { color: curve[curve.length - 1] > 1 ? C.green : C.red, width: 0.8 },
            opacity: 0.2, xaxis: "x3", yaxis: "y3", showlegend: false, hoverinfo: "skip",
        });
    });
    const layout = {
        ...PLOTLY_LAYOUT,
        title: archiveTitle("Monte Carlo Risk Sizing (5–15¢ Longshot Signal)"),
        margin: { l: 56, r: 56, t: 50, b: 48 },
        grid: { rows: 2, columns: 2, pattern: "independent", xgap: 0.08, ygap: 0.1 },
        xaxis:  { ...PLOTLY_LAYOUT.xaxis, title: "Max Drawdown (%)", domain: [0, 0.46] },
        yaxis:  { ...PLOTLY_LAYOUT.yaxis, title: "Frequency", domain: [0.55, 1] },
        xaxis2: { ...PLOTLY_LAYOUT.xaxis, title: "Total Return (%)", domain: [0.54, 1] },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Frequency", domain: [0.55, 1], anchor: "x2" },
        xaxis3: { ...PLOTLY_LAYOUT.xaxis, title: "Trade #", domain: [0, 0.46] },
        yaxis3: { ...PLOTLY_LAYOUT.yaxis, title: "Portfolio Value ($)", domain: [0, 0.42] },
        xaxis4: { ...PLOTLY_LAYOUT.xaxis, title: "Kelly Fraction (%)", domain: [0.54, 1] },
        yaxis4: { ...PLOTLY_LAYOUT.yaxis, title: "Total Return (%)", domain: [0, 0.42], anchor: "x4" },
        showlegend: true, legend: { x: 0, y: 1.15, orientation: "h", font: { size: 10 } },
        height: 700,
        shapes: [
            { type: "line", x0: 0, x1: 200, y0: 1, y1: 1, xref: "x3", yref: "y3", line: { color: "rgba(255,255,255,0.15)", dash: "dash", width: 1 } },
            { type: "line", x0: 0, x1: 30, y0: 0, y1: 0, xref: "x4", yref: "y4", line: { color: "rgba(255,255,255,0.15)", dash: "dash", width: 1 } },
        ],
    };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}

// 9 — Kalshi vs Polymarket (monthly bars + cumulative lines)
async function renderChart9(el, d) {
    const traces = [
        { x: d.kalshi_months, y: d.kalshi_trades_m, type: "bar", name: "Kalshi", marker: { color: C.blue, opacity: 0.85 },
          hovertemplate: "%{x|%b %Y}<br>%{y:.2f}M trades<extra>Kalshi</extra>", xaxis: "x", yaxis: "y" },
        { x: d.poly_months, y: d.poly_trades_m, type: "bar", name: "Polymarket", marker: { color: C.green, opacity: 0.85 },
          hovertemplate: "%{x|%b %Y}<br>%{y:.2f}M trades<extra>Poly</extra>", xaxis: "x", yaxis: "y" },
        { x: d.kalshi_months, y: d.kalshi_cum_m, type: "scatter", mode: "lines", name: "Kalshi Cumulative",
          line: { color: C.blue, width: 2.5 }, fill: "tozeroy", fillcolor: "rgba(139,156,255,0.1)",
          hovertemplate: "%{x|%b %Y}<br>%{y:.1f}M cumulative<extra>Kalshi</extra>", xaxis: "x2", yaxis: "y2" },
        { x: d.poly_months, y: d.poly_cum_m, type: "scatter", mode: "lines", name: "Polymarket Cumulative",
          line: { color: C.green, width: 2.5 }, fill: "tozeroy", fillcolor: "rgba(94,226,160,0.1)",
          hovertemplate: "%{x|%b %Y}<br>%{y:.1f}M cumulative<extra>Poly</extra>", xaxis: "x2", yaxis: "y2" },
    ];
    const layout = {
        ...PLOTLY_LAYOUT,
        title: archiveTitle("Kalshi vs Polymarket: Monthly Trade Count"),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, domain: [0, 1] },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, title: "Trades (millions)", domain: [0.55, 1] },
        xaxis2: { ...PLOTLY_LAYOUT.xaxis, domain: [0, 1], anchor: "y2" },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Cumulative Trades (M)", domain: [0, 0.42], anchor: "x2" },
        barmode: "group",
        showlegend: true, legend: { x: 0, y: 1.12, orientation: "h", font: { size: 11 } },
        height: 650,
    };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}

// 10 — Whale Tracker (top20 bar + Lorenz + distribution + pie)
async function renderChart10(el, d) {
    const shortAddr = d.top20_addresses.map(a => "..." + a.slice(-6));
    const traces = [
        { y: shortAddr, x: d.top20_volume_m, type: "bar", orientation: "h", name: "Top 20 Volume ($M)",
          marker: { color: C.green, opacity: 0.85 },
          hovertemplate: "%{y}<br>$%{x:.1f}M USDC<br>%{customdata:,} trades<extra></extra>",
          customdata: d.top20_trades, xaxis: "x", yaxis: "y" },
        { x: d.lorenz_x, y: d.lorenz_y, type: "scatter", mode: "lines", name: "Lorenz Curve",
          line: { color: C.green, width: 2.5 }, fill: "tozeroy", fillcolor: "rgba(94,226,160,0.1)",
          hovertemplate: "Bottom %{x:.1f}% of traders<br>= %{y:.1f}% of volume<extra></extra>",
          xaxis: "x2", yaxis: "y2" },
        { x: [0, 100], y: [0, 100], type: "scatter", mode: "lines",
          line: { color: C.neutral, dash: "dash", width: 1 }, hoverinfo: "skip",
          xaxis: "x2", yaxis: "y2", showlegend: false },
        { x: d.bins_labels, y: d.bins_counts, type: "bar", name: "Addresses",
          marker: { color: C.amber, opacity: 0.85 },
          hovertemplate: "%{x} trades<br>%{y:,} addresses<extra></extra>",
          xaxis: "x3", yaxis: "y3" },
        { values: [d.top100_pct, Math.max(0, d.top10_pct - d.top100_pct), Math.max(0, 100 - d.top10_pct)],
          labels: ["Top 100", "Top 10% (excl.)", "Remaining"], type: "pie",
          marker: { colors: [C.red, C.amber, C.neutral] },
          textinfo: "label+percent", textfont: { color: "#e0e0e0", size: 11 },
          hovertemplate: "%{label}<br>%{percent}<extra></extra>",
          domain: { x: [0.55, 1], y: [0, 0.42] }, showlegend: false },
    ];
    const layout = {
        ...PLOTLY_LAYOUT,
        title: archiveTitle(`Polymarket Whale Tracker (Gini: ${d.gini})`),
        xaxis:  { ...PLOTLY_LAYOUT.xaxis, title: "Volume ($M USDC)", domain: [0, 0.45] },
        yaxis:  { ...PLOTLY_LAYOUT.yaxis, domain: [0.55, 1], automargin: true, tickfont: { size: 8, family: "JetBrains Mono, monospace" } },
        xaxis2: { ...PLOTLY_LAYOUT.xaxis, title: "% of Traders", domain: [0.55, 1] },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "% of Volume", domain: [0.55, 1], anchor: "x2" },
        xaxis3: { ...PLOTLY_LAYOUT.xaxis, title: "Trades per Address", domain: [0, 0.45] },
        yaxis3: { ...PLOTLY_LAYOUT.yaxis, title: "Addresses (log)", type: "log", domain: [0, 0.42] },
        showlegend: true, legend: { x: 0, y: 1.12, orientation: "h", font: { size: 10 } },
        height: 700,
        annotations: [
            { x: 50, y: 2, xref: "x2", yref: "y2", text: `Gini = ${d.gini}`, showarrow: false, font: { color: C.red, size: 13 } },
        ],
    };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}

// 11 — Market Categories (horizontal bars + stacked area)
async function renderChart11(el, d) {
    const traces = [
        { y: d.categories, x: d.total_volume_m, type: "bar", orientation: "h", name: "Volume (M)",
          marker: { color: d.categories.map(c => d.cat_colors[c] || C.neutral), opacity: 0.85 },
          hovertemplate: "%{y}<br>%{x:.1f}M volume<extra></extra>",
          xaxis: "x", yaxis: "y" },
    ];
    const cats = Object.keys(d.monthly_stacks);
    cats.forEach(cat => {
        traces.push({
            x: d.monthly_months, y: d.monthly_stacks[cat], type: "scatter",
            mode: "lines", stackgroup: "one", name: cat,
            line: { color: d.cat_colors[cat] || C.neutral, width: 0.5 },
            fillcolor: (d.cat_colors[cat] || C.neutral) + "b3",
            hovertemplate: `%{x|%b %Y}<br>${cat}: %{y:,} markets<extra></extra>`,
            xaxis: "x2", yaxis: "y2",
        });
    });
    const layout = {
        ...PLOTLY_LAYOUT,
        title: archiveTitle("Kalshi Market Categories"),
        xaxis: { ...PLOTLY_LAYOUT.xaxis, title: "Total Volume (M contracts)", domain: [0, 0.42] },
        yaxis: { ...PLOTLY_LAYOUT.yaxis, domain: [0, 1], automargin: true },
        xaxis2: { ...PLOTLY_LAYOUT.xaxis, domain: [0.52, 1] },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Markets Created", domain: [0, 1], anchor: "x2" },
        showlegend: true, legend: { x: 0.52, y: 1.12, orientation: "h", font: { size: 10 } },
    };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}

// 12 — Spread & Liquidity (4 subplots)
async function renderChart12(el, d) {
    const barX = [];
    for (let i = 0; i < d.hist_counts.length; i++) {
        barX.push((d.hist_edges[i] + d.hist_edges[i + 1]) / 2);
    }
    const traces = [
        { x: barX, y: d.hist_counts, type: "bar", name: "Spread Dist", marker: { color: C.blue, opacity: 0.8 },
          hovertemplate: "Spread: %{x:.0f}¢<br>Count: %{y:,}<extra></extra>", xaxis: "x", yaxis: "y" },
        { x: d.vol_x, y: d.vol_y, type: "scatter", mode: "lines+markers", name: "Spread vs Volume",
          marker: { color: C.blue, size: 8 }, line: { color: C.blue, width: 2 },
          hovertemplate: "Avg Vol: %{x:,.0f}<br>Avg Spread: %{y:.1f}¢<extra></extra>",
          xaxis: "x2", yaxis: "y2" },
        { x: d.time_labels, y: d.time_spread, type: "bar", name: "Spread vs Time",
          marker: { color: C.amber, opacity: 0.85 },
          hovertemplate: "%{x}<br>Avg Spread: %{y:.1f}¢<br>%{customdata:,} markets<extra></extra>",
          customdata: d.time_counts, xaxis: "x3", yaxis: "y3" },
        { x: d.price_x, y: d.price_y, type: "scatter", mode: "lines+markers", name: "Liquidity Smile",
          marker: { color: C.green, size: 6 }, line: { color: C.green, width: 2 },
          hovertemplate: "Mid: %{x}¢<br>Avg Spread: %{y:.1f}¢<extra></extra>",
          xaxis: "x4", yaxis: "y4" },
    ];
    const layout = {
        ...PLOTLY_LAYOUT,
        title: archiveTitle("Kalshi Spread & Liquidity Analysis"),
        xaxis:  { ...PLOTLY_LAYOUT.xaxis, title: "Bid-Ask Spread (¢)", domain: [0, 0.46] },
        yaxis:  { ...PLOTLY_LAYOUT.yaxis, title: "Markets", domain: [0.55, 1] },
        xaxis2: { ...PLOTLY_LAYOUT.xaxis, title: "Volume (log)", type: "log", domain: [0.56, 1] },
        yaxis2: { ...PLOTLY_LAYOUT.yaxis, title: "Avg Spread (¢)", domain: [0.55, 1], anchor: "x2" },
        xaxis3: { ...PLOTLY_LAYOUT.xaxis, title: "Time to Close", domain: [0, 0.46] },
        yaxis3: { ...PLOTLY_LAYOUT.yaxis, title: "Avg Spread (¢)", domain: [0, 0.42] },
        xaxis4: { ...PLOTLY_LAYOUT.xaxis, title: "Mid Price (¢)", domain: [0.56, 1] },
        yaxis4: { ...PLOTLY_LAYOUT.yaxis, title: "Avg Spread (¢)", domain: [0, 0.42], anchor: "x4" },
        showlegend: true, legend: { x: 0, y: 1.12, orientation: "h", font: { size: 10 } },
        height: 650,
        shapes: [
            { type: "line", x0: d.avg_spread, x1: d.avg_spread, y0: 0, y1: 1, yref: "paper", xref: "x",
              line: { color: C.amber, dash: "dash", width: 1.5 } },
        ],
        annotations: [
            { x: d.avg_spread, y: 1, xref: "x", yref: "paper", text: `Mean: ${d.avg_spread}¢`,
              showarrow: false, font: { color: C.amber, size: 11 }, yshift: 10 },
        ],
    };
    await Plotly.newPlot(el, traces, layout, PLOTLY_CONFIG);
}

// ═══════════════════════════════════════════════════════════
//  ANALYSIS DETAIL HTML (content preserved)
// ═══════════════════════════════════════════════════════════
function buildAnalysisHTML(a) {
    const statsHTML = a.stats && a.stats.length
        ? `<div class="kv-grid">${a.stats.map(s => `<div class="kv-item"><div class="label">${s.label}</div><div class="value color-${s.color}${s.small ? " small" : ""}">${s.value}</div></div>`).join("")}</div>`
        : "";
    const insightsHTML = a.insights.map(ins => `<span class="insight ${ins.color}">${ins.text}</span>`).join("");
    const isOpen = state.learnStates[a.id] || false;

    const learnHTML = a.learn
        ? `<div class="learn-section" id="learn-${a.id}">
            <div class="learn-header" id="learn-toggle-${a.id}" role="button" tabindex="0" aria-expanded="${isOpen}">
                <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/></svg>
                <h3>${a.learn.title}</h3>
                <span class="learn-toggle">${isOpen ? "Hide" : "Learn"} <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="${isOpen ? "18 15 12 9 6 15" : "6 9 12 15 18 9"}"/></svg></span>
            </div>
            <div class="learn-body${isOpen ? " open" : ""}" id="learn-body-${a.id}">
                <p>${a.learn.body}</p>
                ${a.learn.key_terms ? `<div class="learn-terms">${a.learn.key_terms.map(t => `<div class="learn-term"><div class="learn-term-name">${t.term}</div><div class="learn-term-def">${t.definition}</div></div>`).join("")}</div>` : ""}
            </div>
        </div>` : "";

    return `
        <div class="analysis-heading">
            <span class="num">${String(a.id).padStart(2, "0")} / ${String(state.filteredAnalyses.length).padStart(2, "0")}</span>
            <h2>${a.title}</h2>
        </div>
        <p class="analysis-desc">${a.description}</p>
        ${statsHTML}
        <div class="analysis-card">
            <div class="chart-container">
                <div class="plotly-chart" id="plotly-chart-${a.id}"></div>
            </div>
            <div class="analysis-content">
                <h3>What This Shows</h3>
                <p>${a.what_it_shows}</p>
                <h3>Key Takeaways</h3>
                <p>${a.takeaways}</p>
                <div class="insights">${insightsHTML}</div>
            </div>
        </div>
        ${learnHTML}
        <div class="analysis-nav-buttons">
            ${state.activeAnalysis > 0 ? `<button class="nav-btn" type="button" onclick="showAnalysis(${state.activeAnalysis - 1})"><svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M13 8H3M7 4L3 8l4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg> Previous</button>` : "<div></div>"}
            ${state.activeAnalysis < state.filteredAnalyses.length - 1 ? `<button class="nav-btn" type="button" onclick="showAnalysis(${state.activeAnalysis + 1})">Next <svg width="14" height="14" viewBox="0 0 16 16" fill="none"><path d="M3 8h10M9 4l4 4-4 4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg></button>` : "<div></div>"}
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
        label.innerHTML = `${isOpen ? "Hide" : "Learn"} <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="${isOpen ? "18 15 12 9 6 15" : "6 9 12 15 18 9"}"/></svg>`;
    };
    toggle.addEventListener("click", flip);
    toggle.addEventListener("keydown", e => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); }
    });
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
        const inArchive = rect.top < window.innerHeight * 0.7 && rect.bottom > 120;
        if (!inArchive) return;
        const max = state.filteredAnalyses.length - 1;
        if (e.key === "ArrowRight" || e.key === "ArrowDown") {
            e.preventDefault();
            showAnalysis(Math.min(state.activeAnalysis + 1, max), true);
        } else if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
            e.preventDefault();
            showAnalysis(Math.max(state.activeAnalysis - 1, 0), true);
        }
    });
}
