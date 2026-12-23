/* ============================================================================
 * やる夫で学ぶ高速メモリ I/O — Interactive Toggleable Demos (Zero-Dependency)
 * Offline & file:// compatible Vanilla JS IIFE (Light/Dark + Retina + Mobile)
 * ============================================================================ */
(function () {
  "use strict";

  var REGISTRY = Object.create(null);
  var MOUNTED = [];

  function isDark() {
    return document.documentElement.getAttribute("data-theme") === "dark";
  }

  function getPalette() {
    var d = isDark();
    return {
      dark: d,
      bg: d ? "#0b1220" : "#ffffff",
      panel: d ? "#111b2e" : "#f8fafc",
      surface: d ? "#1e293b" : "#f1f5f9",
      border: d ? "#334155" : "#cbd5e1",
      grid: d ? "#1f2e45" : "#e2e8f0",
      axis: d ? "#94a3b8" : "#64748b",
      text: d ? "#e5e7eb" : "#0f172a",
      muted: d ? "#94a3b8" : "#475569",
      blue: d ? "#60a5fa" : "#2563eb",
      blueSoft: d ? "rgba(96,165,250,0.20)" : "rgba(37,99,235,0.14)",
      green: d ? "#4ade80" : "#15803d",
      greenSoft: d ? "rgba(74,222,128,0.18)" : "rgba(21,128,61,0.13)",
      red: d ? "#f87171" : "#dc2626",
      redSoft: d ? "rgba(248,113,113,0.22)" : "rgba(220,38,38,0.14)",
      orange: d ? "#fb923c" : "#ea580c",
      orangeSoft: d ? "rgba(251,146,60,0.20)" : "rgba(234,88,12,0.14)",
      purple: d ? "#a78bfa" : "#7c3aed",
      purpleSoft: d ? "rgba(167,139,250,0.20)" : "rgba(124,58,237,0.14)",
      teal: d ? "#2dd4bf" : "#0d9488",
      yellow: d ? "#facc15" : "#ca8a04",
      maskFill: d ? "rgba(248,113,113,0.22)" : "rgba(220,38,38,0.16)"
    };
  }

  // Numerical Recipes erfcc(x): relative error < 1.2e-7 for ALL x (valid down to 1e-300!)
  function erfc(x) {
    var z = Math.abs(x);
    var t = 1.0 / (1.0 + 0.5 * z);
    var ans = t * Math.exp(
      -z * z - 1.26551223 +
      t * (1.00002368 +
      t * (0.37409196 +
      t * (0.09678418 +
      t * (-0.18628806 +
      t * (0.27886807 +
      t * (-1.13520398 +
      t * (1.48851587 +
      t * (-0.82215223 +
      t * 0.17087277))))))))
    );
    return x >= 0 ? ans : 2.0 - ans;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      var keys = Object.keys(attrs);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var v = attrs[k];
        if (v == null || v === false) continue;
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k === "html") node.innerHTML = v;
        else if (k === "style" && typeof v === "object") {
          var sk = Object.keys(v);
          for (var j = 0; j < sk.length; j++) node.style[sk[j]] = v[sk[j]];
        } else if (k.slice(0, 2) === "on" && typeof v === "function") {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (k === "value") {
          node.value = v;
        } else {
          node.setAttribute(k, v === true ? "" : String(v));
        }
      }
    }
    for (var a = 2; a < arguments.length; a++) {
      var child = arguments[a];
      if (child == null || child === false) continue;
      if (Array.isArray(child)) {
        for (var c = 0; c < child.length; c++) {
          if (child[c] != null) node.appendChild(typeof child[c] === "string" ? document.createTextNode(child[c]) : child[c]);
        }
      } else {
        node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
      }
    }
    return node;
  }

  function bindCanvas(canvas, heightSpec, onDraw) {
    var ctx = canvas.getContext("2d");
    var lastW = 0, lastH = 0;

    function redraw() {
      var parent = canvas.parentElement;
      var cssW = Math.max(260, Math.floor((parent ? parent.clientWidth : 640) || canvas.clientWidth || 640));
      var cssH = typeof heightSpec === "function" ? Math.round(heightSpec(cssW)) : heightSpec;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (cssW !== lastW || cssH !== lastH || canvas.width !== Math.round(cssW * dpr)) {
        canvas.style.width = cssW + "px";
        canvas.style.height = cssH + "px";
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
        lastW = cssW;
        lastH = cssH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);
      onDraw(ctx, cssW, cssH, getPalette());
    }

    var ro = null;
    if (typeof ResizeObserver !== "undefined" && canvas.parentElement) {
      ro = new ResizeObserver(function () {
        if (canvas.offsetParent !== null) redraw();
      });
      ro.observe(canvas.parentElement);
    } else {
      window.addEventListener("resize", redraw);
    }

    var onTheme = function () {
      if (canvas.offsetParent !== null) redraw();
    };
    window.addEventListener("ddr-theme-change", onTheme);

    return {
      redraw: redraw,
      destroy: function () {
        if (ro) ro.disconnect();
        window.removeEventListener("ddr-theme-change", onTheme);
      }
    };
  }

  function createLoop(cardEl, onTick) {
    var rafId = 0;
    var playing = false;
    var visible = true;
    var lastTs = 0;

    var io = null;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(function (entries) {
        visible = entries[0] ? entries[0].isIntersecting : true;
        if (visible && playing && cardEl.open && !rafId) {
          lastTs = 0;
          rafId = requestAnimationFrame(step);
        }
      }, { threshold: 0.05 });
      io.observe(cardEl);
    }

    cardEl.addEventListener("toggle", function () {
      if (!cardEl.open && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (cardEl.open && playing && visible && !rafId) {
        lastTs = 0;
        rafId = requestAnimationFrame(step);
      }
    });

    function step(ts) {
      rafId = 0;
      if (!playing || !visible || !cardEl.open) return;
      var dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.06) : 0.016;
      lastTs = ts;
      onTick(dt, ts);
      if (playing && visible && cardEl.open) {
        rafId = requestAnimationFrame(step);
      }
    }

    return {
      start: function () {
        if (playing) return;
        playing = true;
        lastTs = 0;
        if (visible && cardEl.open && !rafId) rafId = requestAnimationFrame(step);
      },
      stop: function () {
        playing = false;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      isRunning: function () { return playing; }
    };
  }

  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawArrow(ctx, x1, y1, x2, y2, color, lw, head) {
    var hl = head || 7;
    var ang = Math.atan2(y2 - y1, x2 - x1);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lw || 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - hl * Math.cos(ang - 0.42), y2 - hl * Math.sin(ang - 0.42));
    ctx.lineTo(x2 - hl * Math.cos(ang + 0.42), y2 - hl * Math.sin(ang + 0.42));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  var HELPERS = {
    isDark: isDark,
    getPalette: getPalette,
    erfc: erfc,
    clamp: clamp,
    el: el,
    bindCanvas: bindCanvas,
    createLoop: createLoop,
    roundRect: roundRect,
    drawArrow: drawArrow
  };

  function mountCard(card) {
    if (card.dataset.demoMounted === "1") {
      if (card._demoOnOpen) card._demoOnOpen();
      return;
    }
    var id = card.dataset.demo;
    var fn = REGISTRY[id];
    var mountEl = card.querySelector(".demo-mount");
    if (!fn || !mountEl) return;
    card.dataset.demoMounted = "1";
    var handle = fn(mountEl, card, HELPERS) || {};
    card._demoOnOpen = handle.redraw || null;
    MOUNTED.push(handle);
    if (handle.redraw) {
      requestAnimationFrame(function () { handle.redraw(); });
    }
  }

  function boot() {
    var cards = document.querySelectorAll("details.demo-card[data-demo]");
    for (var i = 0; i < cards.length; i++) {
      (function (card) {
        var cta = card.querySelector(".demo-cta");
        function syncCta() {
          if (cta) cta.textContent = card.open ? "閉じる ▲" : "開いて触る ▼";
        }
        syncCta();
        card.addEventListener("toggle", function () {
          syncCta();
          if (card.open) mountCard(card);
        });
        if (card.open) mountCard(card);
      })(cards[i]);
    }
  }

  window.__DDR_DEMO_RUNTIME__ = {
    register: function (id, mountFn) { REGISTRY[id] = mountFn; },
    helpers: HELPERS,
    boot: boot,
    ids: function () { return Object.keys(REGISTRY); }
  };
})();

/* ============================================================================
 * やる夫で学ぶ CPU 回路【全10章】 — Interactive Toggleable Demos (All 6)
 * Zero-Dependency Vanilla JS IIFE (Offline & file:// safe, Light/Dark + Mobile)
 *
 * Registered demos:
 *   1. sta_timing      (Ch.0 §0.1: STA セットアップ＆ホールド・クロックスキュー)
 *   2. adder_race      (Ch.2 §2.2: Ripple-Carry vs Carry-Select vs Kogge-Stone)
 *   3. pipeline_hazard (Ch.4 §4.2-4.3: RISC-V 5段パイプライン＆フォワーディング)
 *   4. cache_explorer  (Ch.6 §6.2: ダイレクトマップ vs 2-Way セット連想 L1)
 *   5. ooo_tomasulo    (Ch.7 §7.2-7.4: Out-of-Order Rename / CAM / ROB)
 *   6. branch_pred     (Ch.8 §8.2: 1-bit vs 2-bit vs 2-Level 分岐予測)
 * ============================================================================ */
(function () {
  "use strict";

  var RT = window.__DDR_DEMO_RUNTIME__;
  if (!RT) return;

  var FONT = "'Noto Sans JP','Hiragino Kaku Gothic ProN','Yu Gothic',sans-serif";
  var MONO = "'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace";

  function tealSoft(P) {
    return P.dark ? "rgba(45,212,191,0.20)" : "rgba(13,148,136,0.14)";
  }

  function yellowSoft(P) {
    return P.dark ? "rgba(250,204,21,0.20)" : "rgba(202,138,4,0.14)";
  }

  function mutedSoft(P) {
    return P.dark ? "rgba(148,163,184,0.18)" : "rgba(100,116,139,0.13)";
  }

  function makeMetric(H, label, initVal) {
    var valEl = H.el("div", { class: "demo-metric-val", text: initVal || "" });
    var box = H.el("div", { class: "demo-metric" },
      H.el("div", { class: "demo-metric-label", text: label }),
      valEl
    );
    return {
      box: box,
      valEl: valEl,
      set: function (text, stateCls) {
        valEl.textContent = text;
        box.className = "demo-metric" + (stateCls ? " " + stateCls : "");
      }
    };
  }

  function drawPill(ctx, H, cx, cy, text, bg, border, fg, font) {
    ctx.save();
    ctx.font = font || ("700 11px " + FONT);
    var tw = ctx.measureText(text).width;
    var pw = tw + 12;
    var ph = 20;
    H.roundRect(ctx, cx - pw / 2, cy - ph / 2, pw, ph, 6);
    ctx.fillStyle = bg;
    ctx.fill();
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cx, cy + 0.5);
    ctx.restore();
  }

  function drawHatchRect(ctx, x, y, w, h, color) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();
    ctx.strokeStyle = color;
    ctx.lineWidth = 1.2;
    for (var d = -h; d < w + h; d += 7) {
      ctx.beginPath();
      ctx.moveTo(x + d, y + h);
      ctx.lineTo(x + d + h, y);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawCurvedArrow(ctx, x1, y1, cx, cy, x2, y2, color, lw, head) {
    var hl = head || 7;
    var ang = Math.atan2(y2 - cy, x2 - cx);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lw || 2.2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.quadraticCurveTo(cx, cy, x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - hl * Math.cos(ang - 0.42), y2 - hl * Math.sin(ang - 0.42));
    ctx.lineTo(x2 - hl * Math.cos(ang + 0.42), y2 - hl * Math.sin(ang + 0.42));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function fmtHex32(v) {
    return "0x" + ("00000000" + ((v >>> 0).toString(16).toUpperCase())).slice(-8);
  }

  function fmtHex8(v) {
    return "0x" + ("00" + ((v & 0xFF).toString(16).toUpperCase())).slice(-2);
  }

  function toBin(v, bits) {
    var s = ((v >>> 0).toString(2));
    while (s.length < bits) s = "0" + s;
    return s.slice(-bits);
  }

  function setActiveBtn(list, activeIdx, activeCls) {
    for (var i = 0; i < list.length; i++) {
      var cls = "demo-btn";
      if (i === activeIdx) cls += " " + (activeCls || "is-active");
      list[i].className = cls;
    }
  }

  /* ==========================================================================
   * 1. sta_timing — Ch.0 §0.1: STA セットアップ＆ホールド時間・クロックスキュー
   * ========================================================================== */
  RT.register("sta_timing", function (mountEl, cardEl, H) {
    var T_CLKQ = 50;
    var T_SETUP = 40;
    var T_HOLD = 45;

    var state = {
      tClk: 400,
      tComb: 260,
      tSkew: 0,
      preset: 0
    };

    var PRESETS = [
      { label: "① 正常動作", tClk: 400, tComb: 260, tSkew: 0 },
      { label: "② Setup 違反（クロック速すぎ！）", tClk: 280, tComb: 260, tSkew: 0 },
      { label: "③ Hold 違反の罠（遅くしても直らない！）", tClk: 800, tComb: 40, tSkew: 110 }
    ];

    var slClk = H.el("input", {
      type: "range", min: "250", max: "1000", step: "10", value: String(state.tClk),
      oninput: function () {
        state.tClk = parseInt(slClk.value, 10) || 400;
        state.preset = -1;
        update();
      }
    });
    var valClk = H.el("span", { class: "demo-val" });

    var slComb = H.el("input", {
      type: "range", min: "20", max: "600", step: "5", value: String(state.tComb),
      oninput: function () {
        state.tComb = parseInt(slComb.value, 10) || 260;
        state.preset = -1;
        update();
      }
    });
    var valComb = H.el("span", { class: "demo-val" });

    var slSkew = H.el("input", {
      type: "range", min: "-120", max: "180", step: "5", value: String(state.tSkew),
      oninput: function () {
        state.tSkew = parseInt(slSkew.value, 10) || 0;
        state.preset = -1;
        update();
      }
    });
    var valSkew = H.el("span", { class: "demo-val" });

    var presetBtns = [];
    for (var p = 0; p < PRESETS.length; p++) {
      (function (idx) {
        var b = H.el("button", {
          type: "button",
          class: "demo-btn",
          text: PRESETS[idx].label,
          onclick: function () {
            state.tClk = PRESETS[idx].tClk;
            state.tComb = PRESETS[idx].tComb;
            state.tSkew = PRESETS[idx].tSkew;
            state.preset = idx;
            update();
          }
        });
        presetBtns.push(b);
      })(p);
    }

    var tb1 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "プリセット" }),
        presetBtns
      )
    );
    var tb2 = H.el("div", { class: "demo-toolbar" },
      H.el("label", { class: "demo-slider-wrap" }, "クロック周期 T_clk", slClk, valClk),
      H.el("label", { class: "demo-slider-wrap" }, "組み合わせ遅延 t_comb", slComb, valComb),
      H.el("label", { class: "demo-slider-wrap" }, "クロックスキュー t_skew", slSkew, valSkew)
    );

    var canvas = H.el("canvas", { class: "demo-canvas" });
    var canvasWrap = H.el("div", { class: "demo-canvas-wrap" }, canvas);

    var mFreq = makeMetric(H, "動作周波数");
    var mSetup = makeMetric(H, "Setup Slack");
    var mHold = makeMetric(H, "Hold Slack");
    var mFmax = makeMetric(H, "最大周波数 Fmax");
    var metricsEl = H.el("div", { class: "demo-metrics" }, mFreq.box, mSetup.box, mHold.box, mFmax.box);
    var noteEl = H.el("div", { class: "demo-note" });

    mountEl.appendChild(tb1);
    mountEl.appendChild(tb2);
    mountEl.appendChild(canvasWrap);
    mountEl.appendChild(metricsEl);
    mountEl.appendChild(noteEl);

    function compute() {
      var tClk = state.tClk;
      var tComb = state.tComb;
      var tSkew = state.tSkew;
      var tArr = T_CLKQ + tComb;
      var setupSlack = tClk + tSkew - (T_CLKQ + tComb + T_SETUP);
      var holdSlack = (T_CLKQ + tComb) - (T_HOLD + tSkew);
      var tMinPeriod = Math.max(100, T_CLKQ + tComb + T_SETUP - tSkew);
      var fmaxGhz = 1000 / tMinPeriod;
      var freqGhz = 1000 / tClk;
      return {
        tClk: tClk,
        tComb: tComb,
        tSkew: tSkew,
        tArr: tArr,
        setupSlack: setupSlack,
        holdSlack: holdSlack,
        fmaxGhz: fmaxGhz,
        freqGhz: freqGhz,
        setupOk: setupSlack >= 0,
        holdOk: holdSlack >= 0
      };
    }

    function drawMiniCircuit(ctx, x, y, w, h, P, res) {
      var narrow = w < 460;
      H.roundRect(ctx, x, y, w, h, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      var ffW = narrow ? 46 : 62;
      var ffH = 38;
      var ffY = y + 10;
      var leftX = x + (narrow ? 12 : 24);
      var rightX = x + w - ffW - (narrow ? 12 : 24);
      var combW = Math.min(narrow ? 110 : 168, Math.max(76, (rightX - (leftX + ffW)) * 0.56));
      var combX = (leftX + ffW + rightX - combW) / 2;
      var combY = ffY + 2;
      var combH = ffH - 4;
      var midY = ffY + ffH / 2;

      // FF1 box
      H.roundRect(ctx, leftX, ffY, ffW, ffH, 6);
      ctx.fillStyle = P.blueSoft;
      ctx.fill();
      ctx.strokeStyle = P.blue;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = P.text;
      ctx.font = "800 12px " + MONO;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("FF1", leftX + ffW / 2, ffY + 14);
      ctx.fillStyle = P.muted;
      ctx.font = "600 11px " + FONT;
      ctx.fillText("送信", leftX + ffW / 2, ffY + 28);

      // Combinational cloud/box
      H.roundRect(ctx, combX, combY, combW, combH, 8);
      ctx.fillStyle = P.orangeSoft;
      ctx.fill();
      ctx.strokeStyle = P.orange;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = P.text;
      ctx.font = "700 11px " + FONT;
      ctx.fillText(narrow ? "組合せ" : "組み合わせ回路", combX + combW / 2, combY + 11);
      ctx.fillStyle = P.orange;
      ctx.font = "800 11.5px " + MONO;
      ctx.fillText("t_comb=" + res.tComb + "ps", combX + combW / 2, combY + 25);

      // FF2 box
      var ff2Color = (res.setupOk && res.holdOk) ? P.green : P.red;
      var ff2Fill = (res.setupOk && res.holdOk) ? P.greenSoft : P.redSoft;
      H.roundRect(ctx, rightX, ffY, ffW, ffH, 6);
      ctx.fillStyle = ff2Fill;
      ctx.fill();
      ctx.strokeStyle = ff2Color;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.fillStyle = P.text;
      ctx.font = "800 12px " + MONO;
      ctx.fillText("FF2", rightX + ffW / 2, ffY + 14);
      ctx.fillStyle = ff2Color;
      ctx.font = "700 11px " + FONT;
      ctx.fillText((res.setupOk && res.holdOk) ? "OK" : "違反!", rightX + ffW / 2, ffY + 28);

      // Data path arrows
      H.drawArrow(ctx, leftX + ffW + 2, midY, combX - 3, midY, P.text, 1.8, 6);
      H.drawArrow(ctx, combX + combW + 2, midY, rightX - 3, midY, P.text, 1.8, 6);

      // Clock tree rail along bottom of mini diagram
      var clkY = y + h - 14;
      var ff1Cx = leftX + ffW / 2;
      var ff2Cx = rightX + ffW / 2;
      ctx.strokeStyle = P.axis;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ff1Cx, ffY + ffH);
      ctx.lineTo(ff1Cx, clkY);
      ctx.lineTo(ff2Cx, clkY);
      ctx.lineTo(ff2Cx, ffY + ffH);
      ctx.stroke();

      // Skew badge on clock rail
      var skewTxt = res.tSkew === 0
        ? "t_skew = 0 ps (同時)"
        : (res.tSkew > 0
            ? (narrow ? "skew +" + res.tSkew + "ps (FF2遅れ)" : "t_skew = +" + res.tSkew + " ps (FF2クロック遅れ)")
            : (narrow ? "skew " + res.tSkew + "ps (FF2進み)" : "t_skew = " + res.tSkew + " ps (FF2クロック進み)"));
      var skewBg = res.tSkew === 0 ? P.surface : (res.holdOk ? P.blueSoft : P.redSoft);
      var skewBd = res.tSkew === 0 ? P.border : (res.holdOk ? P.blue : P.red);
      var skewFg = res.tSkew === 0 ? P.muted : (res.holdOk ? P.blue : P.red);
      drawPill(ctx, H, (ff1Cx + ff2Cx) / 2, clkY, skewTxt, skewBg, skewBd, skewFg, "700 11px " + FONT);
    }

    function drawWaveforms(ctx, x, y, w, h, P, res) {
      var narrow = w < 480;
      H.roundRect(ctx, x, y, w, h, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      var labelW = narrow ? 54 : 82;
      var plotX = x + labelW;
      var plotW = w - labelW - 14;

      var tMin = -140;
      var tMax = Math.max(res.tClk + Math.max(res.tSkew, 0) + 150, res.tArr + 150, 620);
      function tx(t) {
        return plotX + ((t - tMin) / (tMax - tMin)) * plotW;
      }

      // Row vertical positions
      var headerH = 24;
      var axisH = 26;
      var bodyTop = y + headerH;
      var bodyH = h - headerH - axisH;
      var row1Y = bodyTop + bodyH * 0.15;
      var row2Y = bodyTop + bodyH * 0.44;
      var row3Y = bodyTop + bodyH * 0.81;
      var amp = 13;

      // Top legend bar inside waveform box
      ctx.font = "700 11px " + FONT;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      var legY = y + 13;
      var lx = plotX;
      ctx.fillStyle = P.redSoft;
      ctx.fillRect(lx, legY - 6, 12, 12);
      ctx.strokeStyle = P.red;
      ctx.lineWidth = 1;
      ctx.strokeRect(lx, legY - 6, 12, 12);
      ctx.fillStyle = P.red;
      ctx.fillText(narrow ? "Setup窓(40ps)" : "Setup 禁止帯 (40ps)", lx + 16, legY);

      var lx2 = lx + (narrow ? 108 : 148);
      ctx.fillStyle = P.purpleSoft;
      ctx.fillRect(lx2, legY - 6, 12, 12);
      ctx.strokeStyle = P.purple;
      ctx.strokeRect(lx2, legY - 6, 12, 12);
      ctx.fillStyle = P.purple;
      ctx.fillText(narrow ? "Hold窓(45ps)" : "Hold 禁止帯 (45ps)", lx2 + 16, legY);

      if (!narrow) {
        var lx3 = lx2 + 144;
        ctx.fillStyle = P.muted;
        ctx.fillText("固定: t_clk-q=50ps", lx3, legY);
      }

      // Vertical time grid
      var step = (tMax - tMin) > 950 ? 200 : 100;
      ctx.save();
      ctx.font = "600 11px " + MONO;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (var gt = Math.ceil(tMin / step) * step; gt <= tMax; gt += step) {
        var gx = tx(gt);
        ctx.strokeStyle = gt === 0 ? P.axis : P.grid;
        ctx.lineWidth = gt === 0 ? 1.2 : 1;
        ctx.beginPath();
        ctx.moveTo(gx, bodyTop);
        ctx.lineTo(gx, y + h - axisH);
        ctx.stroke();
        ctx.fillStyle = P.muted;
        ctx.fillText(gt + (narrow ? "" : "ps"), gx, y + h - axisH + 6);
      }
      ctx.restore();

      // Clip shaded windows & waveforms cleanly to plotX..plotX+plotW
      ctx.save();
      ctx.beginPath();
      ctx.rect(plotX, bodyTop, plotW, bodyH);
      ctx.clip();

      // FF2 Capture edges: tCap0 = tSkew (Hold check), tCap1 = tClk + tSkew (Setup check)
      var tCap0 = res.tSkew;
      var tCap1 = res.tClk + res.tSkew;

      // Shaded Hold window around tCap0 (and ghost around tCap1)
      var holdX0 = tx(tCap0);
      var holdX1 = tx(tCap0 + T_HOLD);
      ctx.fillStyle = P.purpleSoft;
      ctx.fillRect(holdX0, row3Y - amp - 7, Math.max(2, holdX1 - holdX0), amp * 2 + 14);
      ctx.strokeStyle = P.purple;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(holdX0, row3Y - amp - 7, Math.max(2, holdX1 - holdX0), amp * 2 + 14);

      // Shaded Setup window before tCap1
      var setX0 = tx(tCap1 - T_SETUP);
      var setX1 = tx(tCap1);
      ctx.fillStyle = P.redSoft;
      ctx.fillRect(setX0, row3Y - amp - 7, Math.max(2, setX1 - setX0), amp * 2 + 14);
      ctx.strokeStyle = P.red;
      ctx.lineWidth = 1.2;
      ctx.strokeRect(setX0, row3Y - amp - 7, Math.max(2, setX1 - setX0), amp * 2 + 14);

      // Guide dashed lines for launch edge (t=0) and capture edges (tCap0, tCap1)
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = P.blue;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(tx(0), row1Y - amp);
      ctx.lineTo(tx(0), row3Y + amp + 6);
      ctx.stroke();

      ctx.strokeStyle = P.purple;
      ctx.beginPath();
      ctx.moveTo(tx(tCap0), row2Y - amp);
      ctx.lineTo(tx(tCap0), row3Y + amp + 6);
      ctx.stroke();

      ctx.strokeStyle = P.red;
      ctx.beginPath();
      ctx.moveTo(tx(tCap1), row2Y - amp);
      ctx.lineTo(tx(tCap1), row3Y + amp + 6);
      ctx.stroke();
      ctx.setLineDash([]);

      // Draw square clock wave helper
      function drawClock(cy, phaseOffset, color) {
        var half = res.tClk / 2;
        ctx.strokeStyle = color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        var kStart = Math.floor((tMin - phaseOffset) / res.tClk) - 1;
        var kEnd = Math.ceil((tMax - phaseOffset) / res.tClk) + 1;
        var first = true;
        for (var k = kStart; k <= kEnd; k++) {
          var tRise = phaseOffset + k * res.tClk;
          var tFall = tRise + half;
          var xR = tx(tRise);
          var xF = tx(tFall);
          if (first) {
            ctx.moveTo(xR, cy + amp);
            first = false;
          } else {
            ctx.lineTo(xR, cy + amp);
          }
          ctx.lineTo(xR, cy - amp);
          ctx.lineTo(xF, cy - amp);
          ctx.lineTo(xF, cy + amp);
        }
        ctx.stroke();
      }

      drawClock(row1Y, 0, P.blue);
      drawClock(row2Y, res.tSkew, P.orange);

      // Rising edge markers
      function drawEdgeDot(tEdge, cy, color) {
        var ex = tx(tEdge);
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(ex, cy - 5);
        ctx.lineTo(ex - 4.5, cy + 3);
        ctx.lineTo(ex + 4.5, cy + 3);
        ctx.closePath();
        ctx.fill();
      }
      drawEdgeDot(0, row1Y, P.blue);
      drawEdgeDot(res.tClk, row1Y, P.blue);
      drawEdgeDot(tCap0, row2Y, P.purple);
      drawEdgeDot(tCap1, row2Y, P.red);

      // Data @ FF2 bus waveform (old D(n-1) transitions to new D(n) at tArr)
      var arrX = tx(res.tArr);
      var edgeW = 6;
      var dataCol = (res.setupOk && res.holdOk) ? P.green : P.red;
      var dataFill = (res.setupOk && res.holdOk) ? P.greenSoft : P.redSoft;

      // Old data block left of arrX
      ctx.fillStyle = P.surface;
      ctx.strokeStyle = P.axis;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(plotX, row3Y - amp);
      ctx.lineTo(arrX - edgeW, row3Y - amp);
      ctx.lineTo(arrX, row3Y);
      ctx.lineTo(arrX - edgeW, row3Y + amp);
      ctx.lineTo(plotX, row3Y + amp);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // New data block right of arrX
      ctx.fillStyle = dataFill;
      ctx.strokeStyle = dataCol;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(arrX, row3Y);
      ctx.lineTo(arrX + edgeW, row3Y - amp);
      ctx.lineTo(plotX + plotW, row3Y - amp);
      ctx.lineTo(plotX + plotW, row3Y + amp);
      ctx.lineTo(arrX + edgeW, row3Y + amp);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Data labels inside bus
      ctx.font = "700 11px " + MONO;
      ctx.textBaseline = "middle";
      if (arrX - plotX > 52) {
        ctx.fillStyle = P.muted;
        ctx.textAlign = "center";
        ctx.fillText("旧データ", (plotX + arrX - edgeW) / 2, row3Y);
      }
      if ((plotX + plotW) - (arrX + edgeW) > 74) {
        ctx.fillStyle = dataCol;
        ctx.textAlign = "center";
        ctx.fillText("新データ D(n)", (arrX + edgeW + plotX + plotW) / 2, row3Y);
      }

      // Arrival vertical marker line
      ctx.strokeStyle = dataCol;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(arrX, row3Y - amp - 14);
      ctx.lineTo(arrX, row3Y + amp + 8);
      ctx.stroke();

      ctx.restore();

      // Arrival callout pill (unclipped so it never slices off)
      var callX = H.clamp(tx(res.tArr), plotX + 46, plotX + plotW - 56);
      var verdictShort = (!res.holdOk && !res.setupOk)
        ? "両方NG!"
        : (!res.holdOk ? "Hold違反!" : (!res.setupOk ? "Setup違反!" : "PASS"));
      var pillTxt = "到着 " + res.tArr + "ps (" + verdictShort + ")";
      drawPill(
        ctx, H, callX, row3Y - amp - 17, pillTxt,
        (res.setupOk && res.holdOk) ? P.green : P.red,
        null, "#ffffff", "700 11px " + FONT
      );

      // Left-column waveform labels
      ctx.fillStyle = P.blue;
      ctx.font = "800 11.5px " + MONO;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText("CLK1", plotX - 8, row1Y);

      ctx.fillStyle = P.orange;
      ctx.fillText("CLK2", plotX - 8, row2Y - (narrow ? 0 : 6));
      if (!narrow) {
        ctx.fillStyle = P.muted;
        ctx.font = "600 11px " + MONO;
        ctx.fillText((res.tSkew >= 0 ? "+" : "") + res.tSkew + "ps", plotX - 8, row2Y + 8);
      }

      ctx.fillStyle = P.text;
      ctx.font = "800 11.5px " + FONT;
      ctx.fillText(narrow ? "Data" : "Data@FF2", plotX - 8, row3Y);
    }

    var bound = H.bindCanvas(canvas, function (w) {
      return w < 480 ? 330 : 300;
    }, function (ctx, W, Hh, P) {
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, W, Hh);
      var res = compute();
      var pad = 8;
      var topH = 74;
      drawMiniCircuit(ctx, pad, pad, W - pad * 2, topH, P, res);
      drawWaveforms(ctx, pad, pad + topH + 8, W - pad * 2, Hh - topH - pad * 2 - 8, P, res);
    });

    function update() {
      var res = compute();
      slClk.value = String(state.tClk);
      slComb.value = String(state.tComb);
      slSkew.value = String(state.tSkew);

      valClk.textContent = res.tClk + " ps (" + res.freqGhz.toFixed(2) + " GHz)";
      valComb.textContent = res.tComb + " ps";
      valSkew.textContent = (res.tSkew >= 0 ? "+" : "") + res.tSkew + " ps";

      setActiveBtn(presetBtns, state.preset);

      mFreq.set(res.freqGhz.toFixed(2) + " GHz (" + res.tClk + " ps)", "");
      mSetup.set(
        (res.setupSlack >= 0 ? "+" : "") + res.setupSlack + " ps " + (res.setupOk ? "PASS" : "FAIL"),
        res.setupOk ? (res.setupSlack < 25 ? "is-warn" : "is-pass") : "is-fail"
      );
      mHold.set(
        (res.holdSlack >= 0 ? "+" : "") + res.holdSlack + " ps " + (res.holdOk ? "PASS" : "FAIL"),
        res.holdOk ? (res.holdSlack < 20 ? "is-warn" : "is-pass") : "is-fail"
      );
      mFmax.set(
        res.holdOk ? (res.fmaxGhz.toFixed(2) + " GHz") : ("動作不可 (Hold違反)"),
        res.holdOk ? (res.setupOk ? "is-pass" : "is-warn") : "is-fail"
      );

      if (!res.holdOk && !res.setupOk) {
        noteEl.textContent = "🚨 Setup と Hold が同時に破綻しています！クロックスキューを減らしつつ、組み合わせ遅延 t_comb と周期 T_clk を見直す必要があります。";
      } else if (!res.holdOk) {
        noteEl.textContent = "🚨 Hold 違反発生！上の T_clk スライダを 1000 ps（低速）まで動かして確かめてみてください——Hold Slack の式 (t_clk-q + t_comb − t_hold − t_skew) には周期 T_clk が入っていないため、クロックを遅くしても絶対に直りません！修正には遅延バッファ追加かスキュー削減が必須です。";
      } else if (!res.setupOk) {
        noteEl.textContent = "⚠️ Setup 違反（クロック速すぎ）！新データ到着 (" + res.tArr + " ps) が FF2 の Setup 禁止帯に食い込んでいます。T_clk を " + Math.max(250, res.tArr + T_SETUP - res.tSkew) + " ps 以上へ遅くするか、パイプライン分割で t_comb を短くすれば解消できます。";
      } else if (res.tSkew > 0) {
        noteEl.textContent = "✅ Setup / Hold ともに PASS！正のスキュー (+" + res.tSkew + " ps) は FF2 の締切を遅らせて Setup 余裕（Fmax）を増やす「Useful Skew」効果がある一方、Hold 余裕を同じ分だけ削る両刃の剣です。";
      } else {
        noteEl.textContent = "✅ Setup / Hold ともに PASS！FF1 からのデータ (" + res.tArr + " ps) は Hold 禁止帯の後・Setup 禁止帯の前に安全に到着しています。プリセット③で「周波数を下げても直らない Hold 違反」も体験してみましょう。";
      }

      bound.redraw();
    }

    update();
    return { redraw: bound.redraw };
  });

  /* ==========================================================================
   * 2. adder_race — Ch.2 §2.2: Ripple-Carry vs Carry-Select vs Kogge-Stone
   * ========================================================================== */
  RT.register("adder_race", function (mountEl, cardEl, H) {
    var MAX_STAGE = 32;
    var CSA_DONE = 11;
    var KS_DONE = 6;

    var state = {
      a: 0xFFFFFFFF >>> 0,
      b: 0x00000001 >>> 0,
      preset: 0,
      stage: 7,
      playing: false,
      acc: 0
    };

    var PRESETS = [
      { label: "① 最悪キャリー連鎖 (0xFFFFFFFF + 1)", a: 0xFFFFFFFF >>> 0, b: 0x00000001 >>> 0 },
      { label: "② ランダム 32-bit", random: true },
      { label: "③ 短距離キャリー (0x12345678 + 0x00000101)", a: 0x12345678 >>> 0, b: 0x00000101 >>> 0 }
    ];

    function randomU32() {
      var hi = Math.floor(Math.random() * 0x10000);
      var lo = Math.floor(Math.random() * 0x10000);
      return (((hi << 16) | lo) >>> 0);
    }

    function analyzeAdder(a, b) {
      var sum = ((a + b) >>> 0);
      var cout = (a + b) >= 0x100000000 ? 1 : 0;
      var p = new Array(32);
      var g = new Array(32);
      var cIn = new Array(32);
      var sBits = new Array(32);
      var rcaBitDone = new Array(32);
      var carryChain = 0;
      var maxCarryChain = 0;
      var c = 0;

      for (var i = 0; i < 32; i++) {
        var ai = (a >>> i) & 1;
        var bi = (b >>> i) & 1;
        p[i] = ai ^ bi;
        g[i] = ai & bi;
        cIn[i] = c;
        sBits[i] = p[i] ^ c;
        var cNext = g[i] | (p[i] & c);
        if (cNext) {
          carryChain++;
          if (carryChain > maxCarryChain) maxCarryChain = carryChain;
        } else {
          carryChain = 0;
        }
        c = cNext;

        // Worst-case ripple stabilization from nearest generate/kill (p==0)
        if (i === 0) {
          rcaBitDone[0] = 1;
        } else if (p[i - 1] === 0) {
          rcaBitDone[i] = 2;
        } else {
          rcaBitDone[i] = rcaBitDone[i - 1] + 1;
        }
      }

      var rcaActualDone = 1;
      for (var j = 0; j < 32; j++) {
        if (rcaBitDone[j] > rcaActualDone) rcaActualDone = rcaBitDone[j];
      }

      // Carry-Select (8 blocks x 4 bits): Block 0 ripples 1..4; Blocks 1..7 precompute in 1..4, MUX selects at 4 + blk
      var csaBitDone = new Array(32);
      for (var k = 0; k < 32; k++) {
        var blk = Math.floor(k / 4);
        var inBlk = k % 4;
        csaBitDone[k] = blk === 0 ? (inBlk + 1) : (4 + blk);
      }

      // Kogge-Stone: Stage 1 = P/G prep, Stage 2..6 = prefix spans 1,2,4,8,16 -> bit i resolves at 1 + ceil(log2(i+1)) or Stage 6 final XOR
      var ksBitDone = new Array(32);
      for (var m = 0; m < 32; m++) {
        if (m === 0) ksBitDone[m] = 1;
        else if (m < 2) ksBitDone[m] = 2;
        else if (m < 4) ksBitDone[m] = 3;
        else if (m < 8) ksBitDone[m] = 4;
        else if (m < 16) ksBitDone[m] = 5;
        else ksBitDone[m] = 6;
      }

      return {
        a: a,
        b: b,
        sum: sum,
        cout: cout,
        sBits: sBits,
        rcaBitDone: rcaBitDone,
        rcaActualDone: rcaActualDone,
        maxCarryChain: maxCarryChain,
        csaBitDone: csaBitDone,
        ksBitDone: ksBitDone
      };
    }

    var loop = H.createLoop(cardEl, function (dt) {
      state.acc += dt;
      var stepDur = 0.24;
      if (state.acc >= stepDur) {
        var steps = Math.floor(state.acc / stepDur);
        state.acc -= steps * stepDur;
        state.stage = Math.min(MAX_STAGE, state.stage + steps);
        if (state.stage >= MAX_STAGE) {
          stopPlay();
        }
        update();
      }
    });

    function stopPlay() {
      state.playing = false;
      loop.stop();
    }

    var presetBtns = [];
    for (var pi = 0; pi < PRESETS.length; pi++) {
      (function (idx) {
        var b = H.el("button", {
          type: "button",
          class: "demo-btn",
          text: PRESETS[idx].label,
          onclick: function () {
            stopPlay();
            state.preset = idx;
            if (PRESETS[idx].random) {
              state.a = randomU32();
              state.b = randomU32();
            } else {
              state.a = PRESETS[idx].a;
              state.b = PRESETS[idx].b;
            }
            state.stage = 0;
            update();
          }
        });
        presetBtns.push(b);
      })(pi);
    }

    var playBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "▶ 伝播アニメ再生",
      onclick: function () {
        if (state.playing) {
          stopPlay();
        } else {
          if (state.stage >= MAX_STAGE) state.stage = 0;
          state.playing = true;
          state.acc = 0;
          loop.start();
        }
        update();
      }
    });

    var stepBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "1 段進める ▶",
      onclick: function () {
        stopPlay();
        state.stage = state.stage >= MAX_STAGE ? 0 : state.stage + 1;
        update();
      }
    });

    var resetBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "リセット",
      onclick: function () {
        stopPlay();
        state.stage = 0;
        update();
      }
    });

    var tb1 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "入力データ" }),
        presetBtns
      )
    );
    var tb2 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "シミュレーション" }),
        playBtn, stepBtn, resetBtn
      )
    );

    var canvas = H.el("canvas", { class: "demo-canvas" });
    var canvasWrap = H.el("div", { class: "demo-canvas-wrap" }, canvas);

    var mStage = makeMetric(H, "現在ゲート段数");
    var mRca = makeMetric(H, "RCA 完了");
    var mCsa = makeMetric(H, "Carry-Select 完了");
    var mKs = makeMetric(H, "Kogge-Stone 完了 (速度比)");
    var metricsEl = H.el("div", { class: "demo-metrics" }, mStage.box, mRca.box, mCsa.box, mKs.box);
    var noteEl = H.el("div", { class: "demo-note" });

    mountEl.appendChild(tb1);
    mountEl.appendChild(tb2);
    mountEl.appendChild(canvasWrap);
    mountEl.appendChild(metricsEl);
    mountEl.appendChild(noteEl);

    var bound = H.bindCanvas(canvas, function (w) {
      return w < 480 ? 355 : 315;
    }, function (ctx, W, Hh, P) {
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, W, Hh);

      var info = analyzeAdder(state.a, state.b);
      var t = state.stage;
      var narrow = W < 480;
      var pad = 10;

      // Top arithmetic strip
      H.roundRect(ctx, pad, 8, W - pad * 2, 26, 6);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = "700 " + (narrow ? "11px " : "12px ") + MONO;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = P.text;
      var eqText = narrow
        ? fmtHex32(info.a) + " + " + fmtHex32(info.b) + " = " + fmtHex32(info.sum)
        : "A=" + fmtHex32(info.a) + "  +  B=" + fmtHex32(info.b) + "  =  " + fmtHex32(info.sum) + (info.cout ? " (Cout=1)" : "");
      ctx.fillText(eqText, pad + 8, 21);

      if (!narrow) {
        ctx.textAlign = "right";
        ctx.fillStyle = P.orange;
        ctx.font = "700 11px " + FONT;
        ctx.fillText("現在 t = " + t + " 段  (MSB bit31 ← bit0 LSB)", W - pad - 8, 21);
      }

      // 3 Adder 32-bit LED wavefront lanes
      var lanes = [
        {
          name: narrow ? "RCA (直列波及)" : "Ripple-Carry (RCA・直列32段)",
          sub: "面積 1.0×",
          doneArr: info.rcaBitDone,
          wcDone: 32,
          actualDone: info.rcaActualDone,
          mode: "rca"
        },
        {
          name: narrow ? "CSA (4bit×8並列)" : "Carry-Select (4-bit×8ブロック + MUX)",
          sub: "面積 1.8×",
          doneArr: info.csaBitDone,
          wcDone: CSA_DONE,
          actualDone: CSA_DONE,
          mode: "csa"
        },
        {
          name: narrow ? "Kogge-Stone (並列木)" : "Kogge-Stone (並列プレフィックス log₂32=5段)",
          sub: "面積 2.5×・配線密",
          doneArr: info.ksBitDone,
          wcDone: KS_DONE,
          actualDone: KS_DONE,
          mode: "ks"
        }
      ];

      var laneTop = 42;
      var laneH = narrow ? 62 : 56;
      var laneGap = 8;
      var bitsX = pad + 8;
      var bitsW = W - pad * 2 - 16;
      // Add subtle 3px nibble gaps between 4-bit groups (7 gaps)
      var nibGap = narrow ? 2 : 4;
      var cellW = (bitsW - nibGap * 7 - 24) / 32;
      var cellGap = 24 / 31;

      function bitX(bitIdx) {
        // MSB (31) on left, LSB (0) on right
        var pos = 31 - bitIdx;
        var nib = Math.floor(pos / 4);
        return bitsX + pos * (cellW + cellGap) + nib * nibGap;
      }

      for (var li = 0; li < lanes.length; li++) {
        var ln = lanes[li];
        var ly = laneTop + li * (laneH + laneGap);
        var settledCount = 0;
        for (var bi = 0; bi < 32; bi++) {
          if (t >= ln.doneArr[bi]) settledCount++;
        }
        var isAllDone = settledCount === 32;

        H.roundRect(ctx, pad, ly, W - pad * 2, laneH, 8);
        ctx.fillStyle = P.panel;
        ctx.fill();
        ctx.strokeStyle = isAllDone ? P.green : P.border;
        ctx.lineWidth = isAllDone ? 1.6 : 1.1;
        ctx.stroke();

        // Lane header
        ctx.fillStyle = P.text;
        ctx.font = "800 " + (narrow ? "11px " : "12px ") + FONT;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(ln.name, bitsX, ly + 13);

        // Status badge on right of lane header
        var statusTxt = isAllDone
          ? ("確定済! (" + ln.actualDone + "段)")
          : (t === 0 ? "待機中 (0/32)" : ("伝播中 " + settledCount + "/32"));
        var stBg = isAllDone ? P.greenSoft : (t > 0 ? P.orangeSoft : P.surface);
        var stBd = isAllDone ? P.green : (t > 0 ? P.orange : P.border);
        var stFg = isAllDone ? P.green : (t > 0 ? P.orange : P.muted);
        var badgeW = narrow ? 92 : 114;
        drawPill(ctx, H, W - pad - badgeW / 2 - 4, ly + 13, statusTxt, stBg, stBd, stFg, "700 11px " + FONT);

        // 32 bit cells
        var cy = ly + 26;
        var ch = narrow ? 20 : 21;
        for (var b = 0; b < 32; b++) {
          var bx = bitX(b);
          var need = ln.doneArr[b];
          var settled = t >= need;
          var wave = !settled && t > 0 && (need === t + 1 || (ln.mode === "ks" && need === t + 1));
          var precomp = !settled && ln.mode === "csa" && t >= 1 && t <= 4 && b >= 4;

          var fill = P.surface;
          var stroke = P.border;
          if (settled) {
            fill = P.green;
            stroke = P.green;
          } else if (wave) {
            fill = P.orange;
            stroke = P.red;
          } else if (precomp) {
            fill = P.blueSoft;
            stroke = P.blue;
          }

          H.roundRect(ctx, bx, cy, Math.max(4, cellW), ch, 2.5);
          ctx.fillStyle = fill;
          ctx.fill();
          ctx.strokeStyle = stroke;
          ctx.lineWidth = wave ? 1.5 : 0.8;
          ctx.stroke();

          if (!narrow && cellW >= 12) {
            ctx.fillStyle = settled || wave ? "#ffffff" : P.muted;
            ctx.font = "700 11px " + MONO;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(settled ? String(info.sBits[b]) : (precomp ? "±" : "·"), bx + cellW / 2, cy + ch / 2 + 0.5);
          }
        }

        // Bit index caption on narrow or below
        if (narrow && li === 2) {
          ctx.fillStyle = P.muted;
          ctx.font = "600 11px " + MONO;
          ctx.textAlign = "left";
          ctx.fillText("bit31", bitsX, ly + laneH - 7);
          ctx.textAlign = "right";
          ctx.fillText("bit0", bitsX + bitsW, ly + laneH - 7);
        } else if (ln.mode === "ks" && !narrow) {
          ctx.fillStyle = P.muted;
          ctx.font = "600 11px " + FONT;
          ctx.textAlign = "left";
          ctx.fillText("木段数: 1→2→4→8→16→32bit 並列確定", bitsX, ly + laneH - 5);
        }
      }

      // Bottom stage-count & worst-case comparison bar panel
      var barY = laneTop + 3 * (laneH + laneGap) + 4;
      var barH = Hh - barY - 8;
      H.roundRect(ctx, pad, barY, W - pad * 2, barH, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.fillStyle = P.text;
      ctx.font = "800 11.5px " + FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("最悪遅延 (FO4換算) ＆ 面積トレードオフ比較", pad + 10, barY + 7);

      var rows = [
        { lbl: "RCA", stages: 32, col: P.red, info: narrow ? "32段 / 1.0×" : "32 FO4 / 面積 1.0×" },
        { lbl: "CSA", stages: 11, col: P.blue, info: narrow ? "11段 / 1.8×" : "11 FO4 / 面積 1.8×" },
        { lbl: "Kogge", stages: 6, col: P.green, info: narrow ? "6段 / 2.5×" : "6 FO4 / 面積 2.5× (配線密)" }
      ];

      var bx0 = pad + (narrow ? 52 : 66);
      var infoW = narrow ? 88 : 158;
      var bwMax = Math.max(60, W - pad * 2 - (bx0 - pad) - infoW - 14);
      var rStart = barY + 26;
      var rStep = Math.max(18, (barH - 32) / 3);

      for (var ri = 0; ri < rows.length; ri++) {
        var r = rows[ri];
        var ry = rStart + ri * rStep;
        ctx.fillStyle = P.text;
        ctx.font = "700 11px " + MONO;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(r.lbl, bx0 - 8, ry + 6);

        // Background track
        H.roundRect(ctx, bx0, ry, bwMax, 12, 4);
        ctx.fillStyle = P.surface;
        ctx.fill();

        // Worst-case bar
        var fullW = (r.stages / 32) * bwMax;
        H.roundRect(ctx, bx0, ry, Math.max(6, fullW), 12, 4);
        ctx.fillStyle = r.col;
        ctx.globalAlpha = 0.28;
        ctx.fill();
        ctx.globalAlpha = 1;

        // Live progress fill up to current stage t
        var progW = (Math.min(t, r.stages) / 32) * bwMax;
        if (progW > 1) {
          H.roundRect(ctx, bx0, ry, Math.max(4, progW), 12, 4);
          ctx.fillStyle = r.col;
          ctx.fill();
        }

        ctx.fillStyle = P.muted;
        ctx.font = "700 11px " + FONT;
        ctx.textAlign = "left";
        ctx.fillText(r.info, bx0 + bwMax + 8, ry + 6);
      }

      // Vertical current-stage cursor across bar chart
      var curX = bx0 + (t / 32) * bwMax;
      ctx.save();
      ctx.strokeStyle = P.orange;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([3, 2]);
      ctx.beginPath();
      ctx.moveTo(curX, rStart - 3);
      ctx.lineTo(curX, rStart + rStep * 2 + 15);
      ctx.stroke();
      ctx.restore();
    });

    function update() {
      var info = analyzeAdder(state.a, state.b);
      setActiveBtn(presetBtns, state.preset);
      playBtn.textContent = state.playing ? "⏸ 一時停止" : "▶ 伝播アニメ再生";
      playBtn.className = "demo-btn" + (state.playing ? " is-active" : "");

      mStage.set(state.stage + " / 32 段", "");
      mRca.set(
        info.rcaActualDone < 32
          ? ("実入力 " + info.rcaActualDone + "段 (最悪32段)")
          : "32 段 (最悪キャリー)",
        state.stage >= info.rcaActualDone ? "is-pass" : "is-fail"
      );
      mCsa.set(
        CSA_DONE + " 段 (最悪比 2.9×)",
        state.stage >= CSA_DONE ? "is-pass" : "is-warn"
      );
      mKs.set(
        KS_DONE + " 段 (最悪比 5.3×高速!)",
        state.stage >= KS_DONE ? "is-pass" : ""
      );

      if (state.preset === 0) {
        noteEl.textContent = "🔥 0xFFFFFFFF + 1 は bit0 から bit31 まで全32ビットをキャリーがドミノ倒しで突き抜ける最悪ケース！Kogge-Stone がわずか 6 段で終わるのに対し、RCA は 32 段（5.3倍遅い）もかかります。";
      } else if (state.preset === 2) {
        noteEl.textContent = "💡 この入力はキャリー連鎖が短いため RCA でも " + info.rcaActualDone + " 段で信号自体は落ち着きます。しかし同期CPUのクロック周期は『最悪入力（32段）』で決まるため、高速CPUでは並列プレフィックス加算器が必須になります！";
      } else {
        noteEl.textContent = "🎲 ランダム入力（最長キャリー連鎖 " + info.maxCarryChain + " bit / 安定 " + info.rcaActualDone + " 段）。Kogge-Stone はどんな入力でも一定 6 段で終わる代わり、配線本数と面積が約 2.5 倍に増えるのが設計の悩みどころです。";
      }

      bound.redraw();
    }

    update();
    return { redraw: bound.redraw };
  });

  /* ==========================================================================
   * 3. pipeline_hazard — Ch.4 §4.2-4.3: RISC-V 5段パイプライン＆フォワーディング
   * ========================================================================== */
  RT.register("pipeline_hazard", function (mountEl, cardEl, H) {
    var state = {
      preset: 1, // Default: Load-Use の壁
      fwdOn: true,
      cycle: 5,
      playing: false,
      acc: 0
    };

    var PRESET_LABELS = [
      "① ALU 連続依存 (add→sub→and)",
      "② Load-Use の壁 (lw→add→sub)",
      "③ 分岐フラッシュ (beq成立→2命令洗浄)"
    ];

    function buildSchedule(presetIdx, fwdOn) {
      // Each cell: { c: 1-based cycle, st: 'IF'|'ID'|'EX'|'MEM'|'WB'|'STALL'|'FLUSH' }
      // Each arrow: { fromRow, fromC, toRow, toC, label }
      if (presetIdx === 0) {
        if (fwdOn) {
          return {
            maxC: 10,
            stalls: 0,
            flushes: 0,
            offStalls: 2,
            insts: [
              { asm: "add x1, x5, x6", shortAsm: "add x1,x5,x6", cells: [{ c: 1, st: "IF" }, { c: 2, st: "ID" }, { c: 3, st: "EX" }, { c: 4, st: "MEM" }, { c: 5, st: "WB" }] },
              { asm: "sub x2, x1, x7", shortAsm: "sub x2,x1,x7", cells: [{ c: 2, st: "IF" }, { c: 3, st: "ID" }, { c: 4, st: "EX" }, { c: 5, st: "MEM" }, { c: 6, st: "WB" }] },
              { asm: "and x3, x1, x8", shortAsm: "and x3,x1,x8", cells: [{ c: 3, st: "IF" }, { c: 4, st: "ID" }, { c: 5, st: "EX" }, { c: 6, st: "MEM" }, { c: 7, st: "WB" }] },
              { asm: "or  x4, x8, x9", shortAsm: "or x4,x8,x9", cells: [{ c: 4, st: "IF" }, { c: 5, st: "ID" }, { c: 6, st: "EX" }, { c: 7, st: "MEM" }, { c: 8, st: "WB" }] }
            ],
            arrows: [
              { fromRow: 0, fromC: 3, toRow: 1, toC: 4, label: "EX→EX (x1)" },
              { fromRow: 0, fromC: 4, toRow: 2, toC: 5, label: "MEM→EX (x1)" }
            ],
            committedN: 4
          };
        }
        return {
          maxC: 10,
          stalls: 2,
          flushes: 0,
          offStalls: 2,
          insts: [
            { asm: "add x1, x5, x6", shortAsm: "add x1,x5,x6", cells: [{ c: 1, st: "IF" }, { c: 2, st: "ID" }, { c: 3, st: "EX" }, { c: 4, st: "MEM" }, { c: 5, st: "WB" }] },
            { asm: "sub x2, x1, x7", shortAsm: "sub x2,x1,x7", cells: [{ c: 2, st: "IF" }, { c: 3, st: "STALL" }, { c: 4, st: "STALL" }, { c: 5, st: "ID" }, { c: 6, st: "EX" }, { c: 7, st: "MEM" }, { c: 8, st: "WB" }] },
            { asm: "and x3, x1, x8", shortAsm: "and x3,x1,x8", cells: [{ c: 5, st: "IF" }, { c: 6, st: "ID" }, { c: 7, st: "EX" }, { c: 8, st: "MEM" }, { c: 9, st: "WB" }] },
            { asm: "or  x4, x8, x9", shortAsm: "or x4,x8,x9", cells: [{ c: 6, st: "IF" }, { c: 7, st: "ID" }, { c: 8, st: "EX" }, { c: 9, st: "MEM" }, { c: 10, st: "WB" }] }
          ],
          arrows: [],
          committedN: 4
        };
      }

      if (presetIdx === 1) {
        if (fwdOn) {
          return {
            maxC: 10,
            stalls: 1,
            flushes: 0,
            offStalls: 4,
            insts: [
              { asm: "lw  x1, 0(x10)", shortAsm: "lw x1,0(x10)", cells: [{ c: 1, st: "IF" }, { c: 2, st: "ID" }, { c: 3, st: "EX" }, { c: 4, st: "MEM" }, { c: 5, st: "WB" }] },
              { asm: "add x2, x1, x3", shortAsm: "add x2,x1,x3", cells: [{ c: 2, st: "IF" }, { c: 3, st: "ID" }, { c: 4, st: "STALL" }, { c: 5, st: "EX" }, { c: 6, st: "MEM" }, { c: 7, st: "WB" }] },
              { asm: "sub x3, x2, x4", shortAsm: "sub x3,x2,x4", cells: [{ c: 3, st: "IF" }, { c: 4, st: "STALL" }, { c: 5, st: "ID" }, { c: 6, st: "EX" }, { c: 7, st: "MEM" }, { c: 8, st: "WB" }] },
              { asm: "or  x5, x6, x7", shortAsm: "or x5,x6,x7", cells: [{ c: 5, st: "IF" }, { c: 6, st: "ID" }, { c: 7, st: "EX" }, { c: 8, st: "MEM" }, { c: 9, st: "WB" }] }
            ],
            arrows: [
              { fromRow: 0, fromC: 4, toRow: 1, toC: 5, label: "MEM→EX (x1)" },
              { fromRow: 1, fromC: 5, toRow: 2, toC: 6, label: "EX→EX (x2)" }
            ],
            committedN: 4
          };
        }
        return {
          maxC: 12,
          stalls: 4,
          flushes: 0,
          offStalls: 4,
          insts: [
            { asm: "lw  x1, 0(x10)", shortAsm: "lw x1,0(x10)", cells: [{ c: 1, st: "IF" }, { c: 2, st: "ID" }, { c: 3, st: "EX" }, { c: 4, st: "MEM" }, { c: 5, st: "WB" }] },
            { asm: "add x2, x1, x3", shortAsm: "add x2,x1,x3", cells: [{ c: 2, st: "IF" }, { c: 3, st: "STALL" }, { c: 4, st: "STALL" }, { c: 5, st: "ID" }, { c: 6, st: "EX" }, { c: 7, st: "MEM" }, { c: 8, st: "WB" }] },
            { asm: "sub x3, x2, x4", shortAsm: "sub x3,x2,x4", cells: [{ c: 5, st: "IF" }, { c: 6, st: "STALL" }, { c: 7, st: "STALL" }, { c: 8, st: "ID" }, { c: 9, st: "EX" }, { c: 10, st: "MEM" }, { c: 11, st: "WB" }] },
            { asm: "or  x5, x6, x7", shortAsm: "or x5,x6,x7", cells: [{ c: 8, st: "IF" }, { c: 9, st: "ID" }, { c: 10, st: "EX" }, { c: 11, st: "MEM" }, { c: 12, st: "WB" }] }
          ],
          arrows: [],
          committedN: 4
        };
      }

      // Preset 2: Branch flush (beq taken in EX at C3 -> squash 2 fetched instructions)
      if (fwdOn) {
        return {
          maxC: 10,
          stalls: 0,
          flushes: 2,
          offStalls: 2,
          insts: [
            { asm: "beq x1, x2, L1", shortAsm: "beq x1,x2,L1", cells: [{ c: 1, st: "IF" }, { c: 2, st: "ID" }, { c: 3, st: "EX" }, { c: 4, st: "MEM" }, { c: 5, st: "WB" }] },
            { asm: "add x3, x4, x5 (破棄)", shortAsm: "add (破棄)", cells: [{ c: 2, st: "IF" }, { c: 3, st: "ID" }, { c: 4, st: "FLUSH" }] },
            { asm: "sub x6, x7, x8 (破棄)", shortAsm: "sub (破棄)", cells: [{ c: 3, st: "IF" }, { c: 4, st: "FLUSH" }] },
            { asm: "L1: xor x9, x1, x2", shortAsm: "L1:xor x9", cells: [{ c: 4, st: "IF" }, { c: 5, st: "ID" }, { c: 6, st: "EX" }, { c: 7, st: "MEM" }, { c: 8, st: "WB" }] },
            { asm: "and x10, x9, x3", shortAsm: "and x10,x9", cells: [{ c: 5, st: "IF" }, { c: 6, st: "ID" }, { c: 7, st: "EX" }, { c: 8, st: "MEM" }, { c: 9, st: "WB" }] }
          ],
          arrows: [
            { fromRow: 3, fromC: 6, toRow: 4, toC: 7, label: "EX→EX (x9)" }
          ],
          committedN: 3
        };
      }
      return {
        maxC: 11,
        stalls: 2,
        flushes: 2,
        offStalls: 2,
        insts: [
          { asm: "beq x1, x2, L1", shortAsm: "beq x1,x2,L1", cells: [{ c: 1, st: "IF" }, { c: 2, st: "ID" }, { c: 3, st: "EX" }, { c: 4, st: "MEM" }, { c: 5, st: "WB" }] },
          { asm: "add x3, x4, x5 (破棄)", shortAsm: "add (破棄)", cells: [{ c: 2, st: "IF" }, { c: 3, st: "ID" }, { c: 4, st: "FLUSH" }] },
          { asm: "sub x6, x7, x8 (破棄)", shortAsm: "sub (破棄)", cells: [{ c: 3, st: "IF" }, { c: 4, st: "FLUSH" }] },
          { asm: "L1: xor x9, x1, x2", shortAsm: "L1:xor x9", cells: [{ c: 4, st: "IF" }, { c: 5, st: "ID" }, { c: 6, st: "EX" }, { c: 7, st: "MEM" }, { c: 8, st: "WB" }] },
          { asm: "and x10, x9, x3", shortAsm: "and x10,x9", cells: [{ c: 5, st: "IF" }, { c: 6, st: "STALL" }, { c: 7, st: "STALL" }, { c: 8, st: "ID" }, { c: 9, st: "EX" }, { c: 10, st: "MEM" }, { c: 11, st: "WB" }] }
        ],
        arrows: [],
        committedN: 3
      };
    }

    var loop = H.createLoop(cardEl, function (dt) {
      state.acc += dt;
      if (state.acc >= 0.72) {
        state.acc -= 0.72;
        var sch = buildSchedule(state.preset, state.fwdOn);
        if (state.cycle >= sch.maxC) {
          stopPlay();
        } else {
          state.cycle++;
        }
        update();
      }
    });

    function stopPlay() {
      state.playing = false;
      loop.stop();
    }

    var presetBtns = [];
    for (var pi = 0; pi < PRESET_LABELS.length; pi++) {
      (function (idx) {
        var b = H.el("button", {
          type: "button",
          class: "demo-btn",
          text: PRESET_LABELS[idx],
          onclick: function () {
            stopPlay();
            state.preset = idx;
            state.cycle = idx === 2 ? 4 : 5;
            update();
          }
        });
        presetBtns.push(b);
      })(pi);
    }

    var fwdBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      onclick: function () {
        stopPlay();
        state.fwdOn = !state.fwdOn;
        var sch = buildSchedule(state.preset, state.fwdOn);
        state.cycle = H.clamp(state.cycle, 1, sch.maxC);
        update();
      }
    });

    var prevBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "◀ 1サイクル戻す",
      onclick: function () {
        stopPlay();
        state.cycle = Math.max(1, state.cycle - 1);
        update();
      }
    });

    var nextBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "1サイクル進める ▶",
      onclick: function () {
        stopPlay();
        var sch = buildSchedule(state.preset, state.fwdOn);
        state.cycle = state.cycle >= sch.maxC ? 1 : state.cycle + 1;
        update();
      }
    });

    var playBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "▶ 自動再生",
      onclick: function () {
        var sch = buildSchedule(state.preset, state.fwdOn);
        if (state.playing) {
          stopPlay();
        } else {
          if (state.cycle >= sch.maxC) state.cycle = 1;
          state.playing = true;
          state.acc = 0;
          loop.start();
        }
        update();
      }
    });

    var resetBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "リセット",
      onclick: function () {
        stopPlay();
        state.cycle = 1;
        update();
      }
    });

    var tb1 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "プログラム" }),
        presetBtns
      ),
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "バイパス回路" }),
        fwdBtn
      )
    );
    var tb2 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "サイクル操作" }),
        prevBtn, nextBtn, playBtn, resetBtn
      )
    );

    var canvas = H.el("canvas", { class: "demo-canvas" });
    var canvasWrap = H.el("div", { class: "demo-canvas-wrap" }, canvas);

    var mCycle = makeMetric(H, "現在サイクル");
    var mPen = makeMetric(H, "ストール/フラッシュ回数");
    var mCpi = makeMetric(H, "実効 CPI");
    var mFwd = makeMetric(H, "フォワーディング効果");
    var metricsEl = H.el("div", { class: "demo-metrics" }, mCycle.box, mPen.box, mCpi.box, mFwd.box);
    var noteEl = H.el("div", { class: "demo-note" });

    mountEl.appendChild(tb1);
    mountEl.appendChild(tb2);
    mountEl.appendChild(canvasWrap);
    mountEl.appendChild(metricsEl);
    mountEl.appendChild(noteEl);

    function stageStyle(st, P) {
      if (st === "IF") return { bg: P.blueSoft, bd: P.blue, fg: P.blue, txt: "IF" };
      if (st === "ID") return { bg: tealSoft(P), bd: P.teal, fg: P.teal, txt: "ID" };
      if (st === "EX") return { bg: P.orangeSoft, bd: P.orange, fg: P.orange, txt: "EX" };
      if (st === "MEM") return { bg: P.purpleSoft, bd: P.purple, fg: P.purple, txt: "MEM" };
      if (st === "WB") return { bg: P.greenSoft, bd: P.green, fg: P.green, txt: "WB" };
      if (st === "STALL") return { bg: P.redSoft, bd: P.red, fg: P.red, txt: "泡" };
      return { bg: mutedSoft(P), bd: P.axis, fg: P.muted, txt: "×" };
    }

    var bound = H.bindCanvas(canvas, function (w) {
      return w < 480 ? 355 : 330;
    }, function (ctx, W, Hh, P) {
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, W, Hh);

      var sch = buildSchedule(state.preset, state.fwdOn);
      var narrow = W < 480;
      var pad = 8;
      var nRows = sch.insts.length;
      var maxC = sch.maxC;

      var panelX = pad;
      var panelY = pad;
      var panelW = W - pad * 2;
      var legendH = narrow ? 44 : 28;
      var panelH = Hh - pad * 2 - legendH - 6;

      H.roundRect(ctx, panelX, panelY, panelW, panelH, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1.2;
      ctx.stroke();

      var asmColW = narrow ? 88 : 158;
      var gridX = panelX + asmColW;
      var gridW = panelW - asmColW - 8;
      var colW = gridW / maxC;
      var hdrH = 30;
      var gridY = panelY + hdrH;
      var rowH = (panelH - hdrH - 8) / nRows;

      // Playhead column background
      var curColX = gridX + (state.cycle - 1) * colW;
      ctx.fillStyle = yellowSoft(P);
      ctx.fillRect(curColX, panelY + 3, colW, panelH - 6);
      ctx.strokeStyle = P.yellow;
      ctx.lineWidth = 1.6;
      ctx.strokeRect(curColX, panelY + 3, colW, panelH - 6);

      // Column headers (C1..Cmax)
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      for (var c = 1; c <= maxC; c++) {
        var cx = gridX + (c - 0.5) * colW;
        var isCur = c === state.cycle;
        ctx.fillStyle = isCur ? P.orange : P.muted;
        ctx.font = (isCur ? "800 " : "700 ") + "11px " + MONO;
        ctx.fillText((narrow ? "" : "C") + c, cx, panelY + hdrH / 2 + 1);
        if (c > 1) {
          ctx.strokeStyle = P.grid;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(gridX + (c - 1) * colW, gridY);
          ctx.lineTo(gridX + (c - 1) * colW, panelY + panelH - 4);
          ctx.stroke();
        }
      }

      // Header left label
      ctx.fillStyle = P.muted;
      ctx.font = "700 11px " + FONT;
      ctx.textAlign = "left";
      ctx.fillText(narrow ? "命令" : "RISC-V 命令列", panelX + 8, panelY + hdrH / 2 + 1);

      // Horizontal dividers & rows
      for (var r = 0; r < nRows; r++) {
        var ry = gridY + r * rowH;
        ctx.strokeStyle = P.grid;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(panelX + 4, ry);
        ctx.lineTo(panelX + panelW - 4, ry);
        ctx.stroke();

        // Instruction text
        var inst = sch.insts[r];
        ctx.fillStyle = P.text;
        ctx.font = "700 " + (narrow ? "11px " : "11.5px ") + MONO;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText(narrow ? inst.shortAsm : inst.asm, panelX + 8, ry + rowH / 2);

        // Stage cells
        for (var ci = 0; ci < inst.cells.length; ci++) {
          var cell = inst.cells[ci];
          var cellX = gridX + (cell.c - 1) * colW + 2;
          var cellW2 = Math.max(10, colW - 4);
          var cellH2 = Math.min(nRows >= 5 ? 23 : 27, rowH - 16);
          var cellY = ry + (rowH - cellH2) / 2;
          var st = stageStyle(cell.st, P);
          var future = cell.c > state.cycle;

          ctx.save();
          if (future) ctx.globalAlpha = 0.28;
          H.roundRect(ctx, cellX, cellY, cellW2, cellH2, 5);
          ctx.fillStyle = st.bg;
          ctx.fill();
          if (cell.st === "STALL") {
            drawHatchRect(ctx, cellX + 1, cellY + 1, cellW2 - 2, cellH2 - 2, P.red);
          }
          ctx.strokeStyle = st.bd;
          ctx.lineWidth = cell.c === state.cycle ? 2 : 1.2;
          ctx.stroke();

          if (cell.st === "FLUSH") {
            ctx.strokeStyle = P.red;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(cellX + 3, cellY + 3);
            ctx.lineTo(cellX + cellW2 - 3, cellY + cellH2 - 3);
            ctx.moveTo(cellX + cellW2 - 3, cellY + 3);
            ctx.lineTo(cellX + 3, cellY + cellH2 - 3);
            ctx.stroke();
          }

          ctx.fillStyle = st.fg;
          ctx.font = "800 11px " + (cell.st === "STALL" || cell.st === "FLUSH" ? FONT : MONO);
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          var cellLabel = cell.st === "STALL" ? (narrow ? "泡" : (cellW2 >= 42 ? "STALL" : "泡"))
            : (cell.st === "FLUSH" ? (cellW2 >= 44 ? "FLUSH" : "×") : st.txt);
          ctx.fillText(cellLabel, cellX + cellW2 / 2, cellY + cellH2 / 2 + 0.5);
          ctx.restore();
        }
      }

      // Forwarding arrows (curved orange!)
      for (var ai = 0; ai < sch.arrows.length; ai++) {
        var ar = sch.arrows[ai];
        var x1 = gridX + (ar.fromC - 0.12) * colW;
        var y1 = gridY + (ar.fromRow + 0.5) * rowH + 6;
        var x2 = gridX + (ar.toC - 0.88) * colW;
        var y2 = gridY + (ar.toRow + 0.5) * rowH - 6;
        var active = state.cycle >= ar.toC;
        var seamY = gridY + ar.toRow * rowH;
        var midX = (x1 + x2) / 2 + (ar.toRow - ar.fromRow > 1 ? 14 : 10);
        var midY = seamY;

        ctx.save();
        if (!active) ctx.globalAlpha = 0.35;
        drawCurvedArrow(ctx, x1, y1, midX, midY, x2, y2, P.orange, active ? 2.4 : 1.7, 7);
        if (!narrow) {
          var pillX = H.clamp(x2 + 44, gridX + 46, gridX + gridW - 48);
          // Compact 16px pill sitting cleanly inside the horizontal seam above target row
          ctx.font = "700 11px " + MONO;
          var ptw = ctx.measureText(ar.label).width;
          var ppw = ptw + 10;
          var pph = 15;
          H.roundRect(ctx, pillX - ppw / 2, seamY - pph / 2, ppw, pph, 4);
          ctx.fillStyle = P.orange;
          ctx.fill();
          ctx.fillStyle = "#ffffff";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(ar.label, pillX, seamY + 0.5);
        }
        ctx.restore();
      }

      // Bottom legend strip
      var legY = panelY + panelH + 6;
      H.roundRect(ctx, pad, legY, W - pad * 2, legendH, 6);
      ctx.fillStyle = P.surface;
      ctx.fill();

      var items = [
        { st: "IF", lbl: "IF" },
        { st: "ID", lbl: "ID" },
        { st: "EX", lbl: "EX" },
        { st: "MEM", lbl: "MEM" },
        { st: "WB", lbl: "WB" },
        { st: "STALL", lbl: "泡:STALL" },
        { st: "FLUSH", lbl: "×:FLUSH" }
      ];
      ctx.font = "700 11px " + FONT;
      ctx.textBaseline = "middle";
      ctx.textAlign = "left";
      var curX = pad + 10;
      var curY = legY + (narrow ? 12 : legendH / 2);
      for (var ii = 0; ii < items.length; ii++) {
        var it = items[ii];
        var sty = stageStyle(it.st, P);
        var wEst = ctx.measureText(it.lbl).width + 22;
        if (narrow && curX + wEst > W - pad - 6) {
          curX = pad + 10;
          curY = legY + 32;
        }
        H.roundRect(ctx, curX, curY - 6, 12, 12, 3);
        ctx.fillStyle = sty.bg;
        ctx.fill();
        ctx.strokeStyle = sty.bd;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        ctx.fillStyle = P.text;
        ctx.fillText(it.lbl, curX + 15, curY + 0.5);
        curX += wEst;
      }
      if (!narrow) {
        ctx.fillStyle = P.orange;
        ctx.textAlign = "right";
        ctx.fillText("オレンジ矢印: フォワーディング(バイパス)", W - pad - 10, curY + 0.5);
      }
    });

    function update() {
      var sch = buildSchedule(state.preset, state.fwdOn);
      state.cycle = H.clamp(state.cycle, 1, sch.maxC);
      setActiveBtn(presetBtns, state.preset);

      fwdBtn.textContent = state.fwdOn ? "✅ フォワーディング: ON" : "❌ フォワーディング: OFF";
      fwdBtn.className = "demo-btn " + (state.fwdOn ? "is-success" : "is-danger");

      playBtn.textContent = state.playing ? "⏸ 一時停止" : "▶ 自動再生";
      playBtn.className = "demo-btn" + (state.playing ? " is-active" : "");

      var pen = sch.stalls + sch.flushes;
      var cpi = (sch.committedN + pen) / sch.committedN;
      var saved = sch.offStalls - sch.stalls;

      mCycle.set("Cycle " + state.cycle + " / " + sch.maxC, "");
      mPen.set(
        pen === 0
          ? "0 サイクル (完全解消!)"
          : (sch.flushes > 0 && sch.stalls > 0
              ? (sch.flushes + " フラッシュ + " + sch.stalls + " ストール")
              : (sch.flushes > 0 ? sch.flushes + " 命令フラッシュ" : sch.stalls + " サイクル停止")),
        pen === 0 ? "is-pass" : (pen <= 2 ? "is-warn" : "is-fail")
      );
      mCpi.set(cpi.toFixed(2) + " (理想 1.00)", cpi <= 1.01 ? "is-pass" : (cpi <= 1.5 ? "is-warn" : "is-fail"));
      mFwd.set(
        state.fwdOn
          ? (saved > 0 ? (saved + " サイクル短縮!") : "分岐フラッシュは別途発生")
          : ("OFF中 (+" + sch.offStalls + "サイクル損!)"),
        state.fwdOn ? "is-pass" : "is-fail"
      );

      if (state.preset === 0) {
        noteEl.textContent = state.fwdOn
          ? "✅ ALU 連続依存はフォワーディング（EX→EX / MEM→EX バイパス）によりストール 0 で完全解消！上のボタンで OFF にすると赤い泡が 2 つ飛び出すのを確認できます。"
          : "❌ フォワーディング OFF だと、add の結果が WB でレジスタへ戻るまで sub が 2 サイクルも待ちぼうけ（赤ハッチ STALL）になります！";
      } else if (state.preset === 1) {
        noteEl.textContent = state.fwdOn
          ? "⚠️ これが有名な「Load-Use の壁」！lw のデータは MEM 段の最後（C4）まで届かないため、フォワーディング ON でも直後の add に必ず 1 サイクルの泡（STALL）が入ります。コンパイラが独立命令を間に挟む理由です！"
          : "🚨 フォワーディング OFF だと lw→add で 2 サイクル、さらに add→sub でも 2 サイクル、合計 4 サイクルもの泡が発生し CPI が 2.00 まで悪化します！";
      } else {
        noteEl.textContent = "💥 分岐命令 beq の成立が EX 段（C3）で判明すると、すでに投機フェッチしていた後続 2 命令（add / sub）を丸ごと FLUSH（洗浄）して捨てなければなりません。これが第8章「分岐予測器」が命になる理由です！";
      }

      bound.redraw();
    }

    update();
    return { redraw: bound.redraw };
  });

  /* ==========================================================================
   * 4. cache_explorer — Ch.6 §6.2: ダイレクトマップ vs 2-Way セット連想 L1
   * ========================================================================== */
  RT.register("cache_explorer", function (mountEl, cardEl, H) {
    var TRACES = [
      {
        label: "① スラッシング地獄 (0x00, 0x40 交互)",
        addrs: [0x00, 0x40, 0x00, 0x40, 0x00, 0x40]
      },
      {
        label: "② ループ局所性 (0x00, 0x04, 0x08...)",
        addrs: [0x00, 0x04, 0x08, 0x00, 0x04, 0x08]
      },
      {
        label: "③ 混合アクセス (8回)",
        addrs: [0x00, 0x10, 0x40, 0x04, 0x50, 0x14, 0x44, 0x80]
      }
    ];

    var state = {
      ways: 1,      // Default: 1-Way (Direct-Mapped) to show thrashing immediately!
      preset: 0,
      step: 3,      // Start at 3rd access so thrashing is immediately visible
      playing: false,
      acc: 0
    };

    function simulateCache(ways, addrs, uptoStep) {
      // Total capacity IDENTICAL: 4 lines x 16 bytes = 64 bytes
      var numSets = ways === 1 ? 4 : 2;
      var indexBits = ways === 1 ? 2 : 1;
      var tagBits = 8 - 4 - indexBits; // 2 bits (1-Way) or 3 bits (2-Way)
      var indexMask = numSets - 1;

      var sets = [];
      for (var s = 0; s < numSets; s++) {
        var lineArr = [];
        for (var w = 0; w < ways; w++) {
          lineArr.push({ valid: false, tag: 0, baseAddr: 0 });
        }
        sets.push({ ways: lineArr, lruWay: 0 });
      }

      var hits = 0;
      var conflictMisses = 0;
      var coldMisses = 0;
      var history = [];
      var lastEvent = null;

      var limit = Math.min(uptoStep, addrs.length);
      for (var i = 0; i < limit; i++) {
        var addr = addrs[i] & 0xFF;
        var offset = addr & 0x0F;
        var setIdx = (addr >>> 4) & indexMask;
        var tag = addr >>> (4 + indexBits);
        var baseAddr = addr & 0xF0;
        var setObj = sets[setIdx];

        // Snapshot of tags BEFORE update for comparator display
        var cmpWays = [];
        var hitWay = -1;
        for (var w2 = 0; w2 < ways; w2++) {
          var slot = setObj.ways[w2];
          var matched = slot.valid && slot.tag === tag;
          cmpWays.push({ valid: slot.valid, tag: slot.tag, matched: matched });
          if (matched) hitWay = w2;
        }

        var resultType = "HIT";
        var targetWay = hitWay;
        var evictedTag = null;

        if (hitWay >= 0) {
          hits++;
          if (ways === 2) setObj.lruWay = 1 - hitWay;
        } else {
          // Find empty slot first
          var emptyWay = -1;
          for (var w3 = 0; w3 < ways; w3++) {
            if (!setObj.ways[w3].valid) {
              emptyWay = w3;
              break;
            }
          }
          if (emptyWay >= 0) {
            targetWay = emptyWay;
            resultType = "COLD";
            coldMisses++;
          } else {
            targetWay = ways === 1 ? 0 : setObj.lruWay;
            evictedTag = setObj.ways[targetWay].tag;
            resultType = "CONFLICT";
            conflictMisses++;
          }
          setObj.ways[targetWay] = { valid: true, tag: tag, baseAddr: baseAddr };
          if (ways === 2) setObj.lruWay = 1 - targetWay;
        }

        var ev = {
          addr: addr,
          offset: offset,
          setIdx: setIdx,
          tag: tag,
          tagBits: tagBits,
          indexBits: indexBits,
          cmpWays: cmpWays,
          resultType: resultType,
          targetWay: targetWay,
          evictedTag: evictedTag
        };
        history.push(ev);
        lastEvent = ev;
      }

      return {
        ways: ways,
        numSets: numSets,
        tagBits: tagBits,
        indexBits: indexBits,
        sets: sets,
        hits: hits,
        coldMisses: coldMisses,
        conflictMisses: conflictMisses,
        count: limit,
        history: history,
        last: lastEvent
      };
    }

    var loop = H.createLoop(cardEl, function (dt) {
      state.acc += dt;
      if (state.acc >= 0.78) {
        state.acc -= 0.78;
        var len = TRACES[state.preset].addrs.length;
        if (state.step >= len) {
          stopPlay();
        } else {
          state.step++;
        }
        update();
      }
    });

    function stopPlay() {
      state.playing = false;
      loop.stop();
    }

    var btn1Way = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "❌ ダイレクトマップ (1-Way)",
      onclick: function () {
        stopPlay();
        state.ways = 1;
        update();
      }
    });
    var btn2Way = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "✅ 2-Way セット連想 (LRU)",
      onclick: function () {
        stopPlay();
        state.ways = 2;
        update();
      }
    });

    var traceBtns = [];
    for (var ti = 0; ti < TRACES.length; ti++) {
      (function (idx) {
        var b = H.el("button", {
          type: "button",
          class: "demo-btn",
          text: TRACES[idx].label,
          onclick: function () {
            stopPlay();
            state.preset = idx;
            state.step = Math.min(3, TRACES[idx].addrs.length);
            update();
          }
        });
        traceBtns.push(b);
      })(ti);
    }

    var stepBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "1アクセス進める ▶",
      onclick: function () {
        stopPlay();
        var len = TRACES[state.preset].addrs.length;
        state.step = state.step >= len ? 1 : state.step + 1;
        update();
      }
    });
    var playBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "▶ 自動実行",
      onclick: function () {
        var len = TRACES[state.preset].addrs.length;
        if (state.playing) {
          stopPlay();
        } else {
          if (state.step >= len) state.step = 0;
          state.playing = true;
          state.acc = 0;
          loop.start();
        }
        update();
      }
    });
    var resetBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "リセット",
      onclick: function () {
        stopPlay();
        state.step = 0;
        update();
      }
    });

    var tb1 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "キャッシュ方式 (同容量 64B)" }),
        btn1Way, btn2Way
      )
    );
    var tb2 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "アクセス列" }),
        traceBtns
      ),
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "実行" }),
        stepBtn, playBtn, resetBtn
      )
    );

    var canvas = H.el("canvas", { class: "demo-canvas" });
    var canvasWrap = H.el("div", { class: "demo-canvas-wrap" }, canvas);

    var mVerdict = makeMetric(H, "現在アドレス判定");
    var mHitRate = makeMetric(H, "累計ヒット率");
    var mConflict = makeMetric(H, "Conflict Miss 回数");
    var mComp = makeMetric(H, "必要 Tag 比較器数");
    var metricsEl = H.el("div", { class: "demo-metrics" }, mVerdict.box, mHitRate.box, mConflict.box, mComp.box);
    var noteEl = H.el("div", { class: "demo-note" });

    mountEl.appendChild(tb1);
    mountEl.appendChild(tb2);
    mountEl.appendChild(canvasWrap);
    mountEl.appendChild(metricsEl);
    mountEl.appendChild(noteEl);

    var bound = H.bindCanvas(canvas, function (w) {
      return w < 480 ? 375 : 325;
    }, function (ctx, W, Hh, P) {
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, W, Hh);

      var addrs = TRACES[state.preset].addrs;
      var sim = simulateCache(state.ways, addrs, state.step);
      var narrow = W < 480;
      var pad = 8;

      // 1) Top Trace Ribbon
      var ribY = 8;
      var ribH = 30;
      H.roundRect(ctx, pad, ribY, W - pad * 2, ribH, 6);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      var nAcc = addrs.length;
      var itemW = (W - pad * 2 - 12) / nAcc;
      for (var i = 0; i < nAcc; i++) {
        var ix = pad + 6 + i * itemW + 2;
        var iw = Math.max(24, itemW - 4);
        var done = i < sim.count;
        var isCur = i === sim.count - 1;
        var ev = done ? sim.history[i] : null;
        var bg = P.surface;
        var bd = P.border;
        var fg = P.muted;
        if (ev) {
          if (ev.resultType === "HIT") { bg = P.greenSoft; bd = P.green; fg = P.green; }
          else if (ev.resultType === "CONFLICT") { bg = P.redSoft; bd = P.red; fg = P.red; }
          else { bg = P.orangeSoft; bd = P.orange; fg = P.orange; }
        }
        H.roundRect(ctx, ix, ribY + 4, iw, ribH - 8, 4);
        ctx.fillStyle = bg;
        ctx.fill();
        ctx.strokeStyle = bd;
        ctx.lineWidth = isCur ? 2 : 1;
        ctx.stroke();

        ctx.fillStyle = fg;
        ctx.font = (isCur ? "800 " : "700 ") + "11px " + MONO;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        var lbl = narrow
          ? fmtHex8(addrs[i]).slice(2)
          : fmtHex8(addrs[i]) + (ev ? (ev.resultType === "HIT" ? "○" : "×") : "");
        ctx.fillText(lbl, ix + iw / 2, ribY + ribH / 2 + 0.5);
      }

      // 2) Address Breakdown + Parallel Tag Comparator Panel
      var decY = ribY + ribH + 8;
      var decH = narrow ? 114 : 82;
      H.roundRect(ctx, pad, decY, W - pad * 2, decH, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      var cur = sim.last;
      if (!cur) {
        ctx.fillStyle = P.muted;
        ctx.font = "700 " + (narrow ? "11.5px " : "12px ") + FONT;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        if (narrow) {
          ctx.fillText("「1アクセス進める ▶」または", W / 2, decY + decH / 2 - 10);
          ctx.fillText("「▶ 自動実行」で開始します", W / 2, decY + decH / 2 + 10);
        } else {
          ctx.fillText("「1アクセス進める ▶」または「▶ 自動実行」でキャッシュ動作を開始します", W / 2, decY + decH / 2);
        }
      } else {
        // Left: [Tag | Index | Offset] breakdown
        var addrPanelW = narrow ? (W - pad * 2 - 16) : Math.floor((W - pad * 2) * 0.52);
        var bx = pad + 10;
        var by = decY + 8;

        ctx.fillStyle = P.text;
        ctx.font = "800 11.5px " + FONT;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        ctx.fillText("アクセスアドレス " + fmtHex8(cur.addr) + " (" + toBin(cur.addr, 8) + ")", bx, by);

        var segY = by + 20;
        var segH = 34;
        var tagW = Math.round(addrPanelW * (sim.tagBits / 8));
        var idxW = Math.round(addrPanelW * (sim.indexBits / 8));
        var offW = Math.max(48, addrPanelW - tagW - idxW - 8);

        var segs = [
          { x: bx, w: tagW, title: "Tag(" + sim.tagBits + "b)", val: toBin(cur.tag, sim.tagBits), bg: P.purpleSoft, bd: P.purple, fg: P.purple },
          { x: bx + tagW + 4, w: idxW, title: "Idx(" + sim.indexBits + "b)", val: "Set" + cur.setIdx, bg: P.blueSoft, bd: P.blue, fg: P.blue },
          { x: bx + tagW + idxW + 8, w: offW, title: "Offset(4b)", val: toBin(cur.offset, 4), bg: P.surface, bd: P.axis, fg: P.muted }
        ];
        for (var si = 0; si < segs.length; si++) {
          var sg = segs[si];
          H.roundRect(ctx, sg.x, segY, sg.w, segH, 5);
          ctx.fillStyle = sg.bg;
          ctx.fill();
          ctx.strokeStyle = sg.bd;
          ctx.lineWidth = 1.3;
          ctx.stroke();
          ctx.fillStyle = sg.fg;
          ctx.font = "700 11px " + FONT;
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.fillText(sg.title, sg.x + sg.w / 2, segY + 3);
          ctx.fillStyle = P.text;
          ctx.font = "800 11px " + MONO;
          ctx.fillText(sg.val, sg.x + sg.w / 2, segY + 18);
        }

        // Right (or bottom on narrow): Parallel Tag Comparator(s)
        var cmpX = narrow ? bx : (bx + addrPanelW + 18);
        var cmpY = narrow ? (segY + segH + 10) : (decY + 10);
        var cmpW = narrow ? (W - pad * 2 - 20) : (W - pad - cmpX - 8);

        ctx.fillStyle = P.muted;
        ctx.font = "700 11px " + FONT;
        ctx.textAlign = "left";
        ctx.textBaseline = "top";
        if (!narrow) {
          ctx.fillText("並列 Tag 比較器 (" + sim.ways + "個) — Set " + cur.setIdx, cmpX, cmpY);
        }

        var boxY = narrow ? cmpY : (cmpY + 18);
        var verdictTxt = cur.resultType === "HIT"
          ? (narrow ? ("HIT(W" + cur.targetWay + ")") : ("HIT! (Way" + cur.targetWay + ")"))
          : (cur.resultType === "CONFLICT"
              ? (narrow ? "Conflict!" : "Conflict MISS!")
              : (narrow ? "Cold MISS" : "Cold MISS"));
        var vCol = cur.resultType === "HIT" ? P.green : (cur.resultType === "CONFLICT" ? P.red : P.orange);
        var vBg = cur.resultType === "HIT" ? P.greenSoft : (cur.resultType === "CONFLICT" ? P.redSoft : P.orangeSoft);

        var pillReserve = narrow ? 88 : 112;
        var eachW = sim.ways === 1
          ? Math.min(130, cmpW - pillReserve - 8)
          : Math.min(104, Math.floor((cmpW - pillReserve - 12) / 2));
        for (var wi = 0; wi < sim.ways; wi++) {
          var cw = cur.cmpWays[wi];
          var wx = cmpX + wi * (eachW + 6);
          H.roundRect(ctx, wx, boxY, eachW, 34, 6);
          ctx.fillStyle = cw.matched ? P.greenSoft : P.surface;
          ctx.fill();
          ctx.strokeStyle = cw.matched ? P.green : P.border;
          ctx.lineWidth = cw.matched ? 1.8 : 1.1;
          ctx.stroke();

          ctx.fillStyle = P.muted;
          ctx.font = "700 11px " + MONO;
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.fillText("W" + wi + " == ?", wx + eachW / 2, boxY + 3);
          ctx.fillStyle = cw.matched ? P.green : P.red;
          ctx.font = "800 11px " + MONO;
          var oldTagStr = cw.valid ? toBin(cw.tag, sim.tagBits) : "空";
          ctx.fillText(oldTagStr + (cw.matched ? (narrow ? " =" : " =一致") : " ≠"), wx + eachW / 2, boxY + 18);
        }

        var vCx = cmpX + sim.ways * (eachW + 6) + Math.max(38, (cmpW - sim.ways * (eachW + 6)) / 2);
        drawPill(ctx, H, Math.min(W - pad - 44, vCx), boxY + 17, verdictTxt, vBg, vCol, vCol, "800 11px " + FONT);
      }

      // 3) Visual Cache SRAM Table (Bottom panel)
      var tblY = decY + decH + 8;
      var tblH = Hh - tblY - 8;
      H.roundRect(ctx, pad, tblY, W - pad * 2, tblH, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.fillStyle = P.text;
      ctx.font = "800 11.5px " + FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      var tblTitle = sim.ways === 1
        ? (narrow ? "L1 SRAM 表 (4 Set × 1 Way = 64 B)" : "L1 キャッシュ SRAM 表 (4 Set × 1 Way = 64 B)")
        : (narrow ? "L1 SRAM 表 (2 Set × 2 Way = 64 B・LRU)" : "L1 キャッシュ SRAM 表 (2 Set × 2 Way = 64 B ・ LRU 置換)");
      ctx.fillText(tblTitle, pad + 10, tblY + 8);

      var rowsY = tblY + 28;
      var rowGap = 6;
      var rowH = (tblH - 36 - rowGap * (sim.numSets - 1)) / sim.numSets;

      for (var sIdx = 0; sIdx < sim.numSets; sIdx++) {
        var setObj = sim.sets[sIdx];
        var ry = rowsY + sIdx * (rowH + rowGap);
        var isHitSet = cur && cur.setIdx === sIdx;

        // Set label box
        var setLblW = narrow ? 46 : 58;
        H.roundRect(ctx, pad + 10, ry, setLblW, rowH, 5);
        ctx.fillStyle = isHitSet ? P.blueSoft : P.surface;
        ctx.fill();
        ctx.strokeStyle = isHitSet ? P.blue : P.border;
        ctx.lineWidth = isHitSet ? 1.8 : 1;
        ctx.stroke();
        ctx.fillStyle = isHitSet ? P.blue : P.muted;
        ctx.font = "800 11px " + MONO;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText("Set " + sIdx, pad + 10 + setLblW / 2, ry + rowH / 2);

        // Ways inside Set
        var lruColW = sim.ways === 2 ? (narrow ? 60 : 88) : 0;
        var waysAreaX = pad + 10 + setLblW + 8;
        var waysAreaW = W - pad * 2 - 20 - setLblW - 8 - lruColW - (lruColW ? 8 : 0);
        var wayGap = 8;
        var wayW = (waysAreaW - wayGap * (sim.ways - 1)) / sim.ways;

        for (var wIdx = 0; wIdx < sim.ways; wIdx++) {
          var line = setObj.ways[wIdx];
          var wx2 = waysAreaX + wIdx * (wayW + wayGap);
          var isTarget = isHitSet && cur.targetWay === wIdx;
          var wBg = line.valid ? P.bg : P.surface;
          var wBd = P.border;
          if (isTarget) {
            wBg = cur.resultType === "HIT" ? P.greenSoft : (cur.resultType === "CONFLICT" ? P.redSoft : P.orangeSoft);
            wBd = cur.resultType === "HIT" ? P.green : (cur.resultType === "CONFLICT" ? P.red : P.orange);
          }

          H.roundRect(ctx, wx2, ry, wayW, rowH, 6);
          ctx.fillStyle = wBg;
          ctx.fill();
          ctx.strokeStyle = wBd;
          ctx.lineWidth = isTarget ? 2 : 1.1;
          ctx.stroke();

          ctx.textAlign = "left";
          ctx.textBaseline = "middle";
          if (!line.valid) {
            ctx.fillStyle = P.muted;
            ctx.font = "600 11px " + FONT;
            ctx.fillText(narrow && sim.ways === 2 ? ("W" + wIdx + ": (空き)") : ("Way" + wIdx + ": (空き — 未使用)"), wx2 + 8, ry + rowH / 2);
          } else {
            var lineRange = fmtHex8(line.baseAddr) + ".." + fmtHex8(line.baseAddr + 15);
            if (narrow && sim.ways === 2) {
              ctx.fillStyle = P.purple;
              ctx.font = "800 11px " + MONO;
              ctx.fillText("W" + wIdx + " T:" + toBin(line.tag, sim.tagBits), wx2 + 6, ry + rowH * 0.34);
              ctx.fillStyle = P.text;
              ctx.font = "600 11px " + MONO;
              ctx.fillText(fmtHex8(line.baseAddr) + "~", wx2 + 6, ry + rowH * 0.70);
            } else {
              ctx.fillStyle = P.purple;
              ctx.font = "800 11px " + MONO;
              ctx.fillText("W" + wIdx + " V=1 Tag=" + toBin(line.tag, sim.tagBits), wx2 + 8, ry + rowH * (rowH >= 46 ? 0.36 : 0.5));
              if (rowH >= 46) {
                ctx.fillStyle = P.text;
                ctx.font = "600 11px " + MONO;
                ctx.fillText("データ: " + lineRange, wx2 + 8, ry + rowH * 0.70);
              } else {
                ctx.fillStyle = P.text;
                ctx.font = "600 11px " + MONO;
                ctx.textAlign = "right";
                ctx.fillText(lineRange, wx2 + wayW - 8, ry + rowH * 0.5);
              }
            }
          }
        }

        // LRU badge for 2-Way
        if (sim.ways === 2) {
          var lruX = waysAreaX + waysAreaW + 8;
          H.roundRect(ctx, lruX, ry, lruColW, rowH, 6);
          ctx.fillStyle = P.surface;
          ctx.fill();
          ctx.strokeStyle = P.border;
          ctx.lineWidth = 1;
          ctx.stroke();
          ctx.fillStyle = P.muted;
          ctx.font = "700 11px " + FONT;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("次追出", lruX + lruColW / 2, ry + rowH * 0.34);
          ctx.fillStyle = P.orange;
          ctx.font = "800 11.5px " + MONO;
          ctx.fillText("Way " + setObj.lruWay, lruX + lruColW / 2, ry + rowH * 0.70);
        }
      }
    });

    function update() {
      var addrs = TRACES[state.preset].addrs;
      var sim = simulateCache(state.ways, addrs, state.step);

      btn1Way.className = "demo-btn" + (state.ways === 1 ? " is-danger" : "");
      btn2Way.className = "demo-btn" + (state.ways === 2 ? " is-success" : "");
      setActiveBtn(traceBtns, state.preset);
      playBtn.textContent = state.playing ? "⏸ 一時停止" : "▶ 自動実行";
      playBtn.className = "demo-btn" + (state.playing ? " is-active" : "");

      if (!sim.last) {
        mVerdict.set("待機中 (0/" + addrs.length + ")", "");
        mHitRate.set("—", "");
        mConflict.set("0 回", "");
      } else {
        var vStr = sim.last.resultType === "HIT"
          ? (fmtHex8(sim.last.addr) + " → HIT (Way " + sim.last.targetWay + ")")
          : (sim.last.resultType === "CONFLICT"
              ? (fmtHex8(sim.last.addr) + " → Conflict MISS")
              : (fmtHex8(sim.last.addr) + " → Cold MISS"));
        mVerdict.set(vStr, sim.last.resultType === "HIT" ? "is-pass" : (sim.last.resultType === "CONFLICT" ? "is-fail" : "is-warn"));
        var rate = sim.count > 0 ? (sim.hits / sim.count) * 100 : 0;
        mHitRate.set(rate.toFixed(1) + "% (" + sim.hits + "/" + sim.count + ")", rate >= 60 ? "is-pass" : (rate > 0 ? "is-warn" : "is-fail"));
        mConflict.set(sim.conflictMisses + " 回", sim.conflictMisses === 0 ? "is-pass" : "is-fail");
      }
      mComp.set(sim.ways === 1 ? "1 個 (省電力・最速)" : "2 個並列 (電力やや増)", "");

      if (state.preset === 0 && state.ways === 1) {
        noteEl.textContent = "🚨 スラッシング地獄！Set 1〜3 がガラ空きなのに、0x00 と 0x40 がどちらも Set 0 に当たって互いに追い出し合い、ヒット率 0% に転落します。上の「✅ 2-Way セット連想 (LRU)」を押して同じ 64B 容量で激変する様子を見てください！";
      } else if (state.preset === 0 && state.ways === 2) {
        noteEl.textContent = "✅ 容量は全く同じ 64B のまま、Set 0 に 2 つの部屋（Way 0 / Way 1）を用意しただけで 0x00 と 0x40 が共存！全6回実行で Conflict Miss が 0 回、ヒット率が 0% → 66.7% へ劇的に回復します。";
      } else if (state.preset === 1) {
        noteEl.textContent = "💡 0x00, 0x04, 0x08 は同じ 16 バイトのキャッシュラインに乗っているため、最初の 1 回（Cold Miss）でまとめて読み込まれ、残りはすべて空間局所性＆時間局所性で HIT します！";
      } else {
        noteEl.textContent = "🔍 混合アクセスでは 1-Way と 2-Way (LRU) の差がくっきり出ます。さらに 0x80 が来ると Set 0 の 2 枠がいっぱいになり、最も古く使われた Way が LRU で追い出されます。";
      }

      bound.redraw();
    }

    update();
    return { redraw: bound.redraw };
  });

  /* ==========================================================================
   * 5. ooo_tomasulo — Ch.7 §7.2-7.4: Out-of-Order Rename / CAM / ROB
   * ========================================================================== */
  RT.register("ooo_tomasulo", function (mountEl, cardEl, H) {
    var state = {
      mode: "ooo",  // Default: Out-of-Order
      cycle: 5,     // Peak "aha!" cycle: I2, I3, I4 finished ahead of stalled I0!
      playing: false,
      acc: 0
    };

    var INSTS = [
      {
        id: "I0",
        arch: "lw  x1, 0(x10)",
        shortArch: "lw x1,0(x10)",
        renamed: "lw  p32, 0(p10)",
        shortRen: "p32←mem",
        dep: "L1ミス 6cyc",
        depType: "miss",
        ooo: { disp: 1, exStart: 2, exEnd: 7, commit: 8, waitTag: null },
        ino: { disp: 1, exStart: 2, exEnd: 7, commit: 8, blockLbl: null }
      },
      {
        id: "I1",
        arch: "add x2, x1, x3",
        shortArch: "add x2,x1,x3",
        renamed: "add p33, p32, p3",
        shortRen: "p33=p32+p3",
        dep: "RAW(x1真依存)",
        depType: "raw",
        ooo: { disp: 1, exStart: 8, exEnd: 8, commit: 9, waitTag: "p32" },
        ino: { disp: 2, exStart: 8, exEnd: 8, commit: 9, blockLbl: "RAW待ち(x1)" }
      },
      {
        id: "I2",
        arch: "add x1, x4, x5",
        shortArch: "add x1,x4,x5",
        renamed: "add p34, p4, p5",
        shortRen: "p34=p4+p5",
        dep: "WAW偽依存(x1→p34)",
        depType: "fake",
        ooo: { disp: 2, exStart: 3, exEnd: 3, commit: 9, waitTag: null },
        ino: { disp: 3, exStart: 9, exEnd: 9, commit: 10, blockLbl: "先頭詰まり停止" }
      },
      {
        id: "I3",
        arch: "sub x6, x1, x7",
        shortArch: "sub x6,x1,x7",
        renamed: "sub p35, p34, p7",
        shortRen: "p35=p34-p7",
        dep: "I2のp34使用",
        depType: "bypass",
        ooo: { disp: 2, exStart: 4, exEnd: 4, commit: 10, waitTag: "p34" },
        ino: { disp: 4, exStart: 10, exEnd: 10, commit: 11, blockLbl: "先頭詰まり停止" }
      },
      {
        id: "I4",
        arch: "xor x4, x8, x9",
        shortArch: "xor x4,x8,x9",
        renamed: "xor p36, p8, p9",
        shortRen: "p36=p8^p9",
        dep: "WAR偽依存(x4→p36)",
        depType: "fake",
        ooo: { disp: 3, exStart: 4, exEnd: 4, commit: 10, waitTag: null },
        ino: { disp: 5, exStart: 11, exEnd: 11, commit: 12, blockLbl: "先頭詰まり停止" }
      }
    ];

    var OOO_TOTAL = 10;
    var INO_TOTAL = 12;

    function getStatus(inst, idx, mode, cyc) {
      var t = mode === "ooo" ? inst.ooo : inst.ino;
      var iqTxt = "未発行";
      var iqKind = "idle";
      var robTxt = "—";
      var robKind = "idle";
      var bypassed = mode === "ooo" && idx >= 2 && cyc >= t.exStart;

      if (cyc < t.disp) {
        iqTxt = "フェッチ待ち";
        iqKind = "idle";
        robTxt = "未登録";
        robKind = "idle";
      } else if (cyc === t.disp && cyc < t.exStart) {
        iqTxt = mode === "ooo"
          ? (t.waitTag ? ("CAM待機:" + t.waitTag) : "Rename済・即準備")
          : (t.blockLbl || "デコード済");
        iqKind = t.waitTag ? "wait" : "ready";
        robTxt = "実行待ち";
        robKind = "wait";
      } else if (cyc < t.exStart) {
        if (mode === "ooo") {
          iqTxt = t.waitTag ? ("CAM待機: " + t.waitTag) : "発行待ち";
          iqKind = "wait";
        } else {
          iqTxt = t.blockLbl || "停止中";
          iqKind = "stall";
        }
        robTxt = "実行待ち";
        robKind = "wait";
      } else if (cyc >= t.exStart && cyc <= t.exEnd) {
        var stepNum = cyc - t.exStart + 1;
        var totalEx = t.exEnd - t.exStart + 1;
        if (totalEx > 1) {
          iqTxt = "L1ミス待ち (" + stepNum + "/" + totalEx + ")";
          iqKind = "miss";
          robTxt = "実行中 (" + stepNum + "/" + totalEx + ")";
          robKind = "miss";
        } else {
          iqTxt = bypassed ? "追い越し実行中!" : (t.waitTag ? "Wakeup→実行!" : "実行中 (EX)");
          iqKind = bypassed ? "ooo" : "exec";
          robTxt = bypassed ? "追い越しEX!" : "実行中";
          robKind = bypassed ? "ooo" : "exec";
        }
      } else if (cyc < t.commit) {
        iqTxt = "実行完了 (IQ解放)";
        iqKind = "done";
        robTxt = "完了(順序待機)";
        robKind = "donewait";
      } else {
        iqTxt = "済";
        iqKind = "committed";
        robTxt = "コミット済 ✓";
        robKind = "committed";
      }

      return {
        iqTxt: iqTxt,
        iqKind: iqKind,
        robTxt: robTxt,
        robKind: robKind,
        executed: cyc > t.exEnd,
        committed: cyc >= t.commit,
        bypassed: bypassed
      };
    }

    var loop = H.createLoop(cardEl, function (dt) {
      state.acc += dt;
      if (state.acc >= 0.80) {
        state.acc -= 0.80;
        var maxC = state.mode === "ooo" ? OOO_TOTAL : INO_TOTAL;
        if (state.cycle >= maxC) {
          stopPlay();
        } else {
          state.cycle++;
        }
        update();
      }
    });

    function stopPlay() {
      state.playing = false;
      loop.stop();
    }

    var btnIno = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "In-Order（順序通り停止）",
      onclick: function () {
        stopPlay();
        state.mode = "ino";
        state.cycle = H.clamp(state.cycle, 1, INO_TOTAL);
        update();
      }
    });
    var btnOoo = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "Out-of-Order（Rename＋追い越し実行）",
      onclick: function () {
        stopPlay();
        state.mode = "ooo";
        state.cycle = H.clamp(state.cycle, 1, OOO_TOTAL);
        update();
      }
    });

    var prevBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "◀ 戻す",
      onclick: function () {
        stopPlay();
        state.cycle = Math.max(1, state.cycle - 1);
        update();
      }
    });
    var nextBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "1サイクル進める ▶",
      onclick: function () {
        stopPlay();
        var maxC = state.mode === "ooo" ? OOO_TOTAL : INO_TOTAL;
        state.cycle = state.cycle >= maxC ? 1 : state.cycle + 1;
        update();
      }
    });
    var playBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "▶ 自動再生",
      onclick: function () {
        var maxC = state.mode === "ooo" ? OOO_TOTAL : INO_TOTAL;
        if (state.playing) {
          stopPlay();
        } else {
          if (state.cycle >= maxC) state.cycle = 1;
          state.playing = true;
          state.acc = 0;
          loop.start();
        }
        update();
      }
    });
    var resetBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "リセット",
      onclick: function () {
        stopPlay();
        state.cycle = 1;
        update();
      }
    });

    var tb1 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "実行方式" }),
        btnIno, btnOoo
      )
    );
    var tb2 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "サイクル操作" }),
        prevBtn, nextBtn, playBtn, resetBtn
      )
    );

    var canvas = H.el("canvas", { class: "demo-canvas" });
    var canvasWrap = H.el("div", { class: "demo-canvas-wrap" }, canvas);

    var mCycle = makeMetric(H, "現在サイクル");
    var mDone = makeMetric(H, "完了(実行済) / コミット済");
    var mBypass = makeMetric(H, "追い越し実行された命令");
    var mSpeed = makeMetric(H, "総サイクル短縮 (vs In-Order)");
    var metricsEl = H.el("div", { class: "demo-metrics" }, mCycle.box, mDone.box, mBypass.box, mSpeed.box);
    var noteEl = H.el("div", { class: "demo-note" });

    mountEl.appendChild(tb1);
    mountEl.appendChild(tb2);
    mountEl.appendChild(canvasWrap);
    mountEl.appendChild(metricsEl);
    mountEl.appendChild(noteEl);

    function statusColors(kind, P) {
      if (kind === "committed") return { bg: P.green, bd: P.green, fg: "#ffffff" };
      if (kind === "donewait") return { bg: P.greenSoft, bd: P.green, fg: P.green };
      if (kind === "ooo") return { bg: P.blueSoft, bd: P.blue, fg: P.blue };
      if (kind === "exec") return { bg: tealSoft(P), bd: P.teal, fg: P.teal };
      if (kind === "miss") return { bg: P.redSoft, bd: P.red, fg: P.red };
      if (kind === "stall") return { bg: P.redSoft, bd: P.red, fg: P.red };
      if (kind === "wait") return { bg: P.orangeSoft, bd: P.orange, fg: P.orange };
      if (kind === "ready") return { bg: P.purpleSoft, bd: P.purple, fg: P.purple };
      if (kind === "done") return { bg: P.surface, bd: P.green, fg: P.green };
      return { bg: P.surface, bd: P.border, fg: P.muted };
    }

    var bound = H.bindCanvas(canvas, function (w) {
      return w < 520 ? 395 : 350;
    }, function (ctx, W, Hh, P) {
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, W, Hh);

      var narrow = W < 520;
      var pad = 8;
      var maxC = state.mode === "ooo" ? OOO_TOTAL : INO_TOTAL;

      // Main container
      var tblY = 8;
      var timelineH = 44;
      var tblH = Hh - tblY - timelineH - 14;

      H.roundRect(ctx, pad, tblY, W - pad * 2, tblH, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      // Column geometry
      var innerX = pad + 8;
      var innerW = W - pad * 2 - 16;
      var c1W = narrow ? Math.floor(innerW * 0.42) : Math.floor(innerW * 0.40);
      var c2W = narrow ? Math.floor(innerW * 0.28) : Math.floor(innerW * 0.29);
      var c3W = innerW - c1W - c2W - 12;
      var c1X = innerX;
      var c2X = c1X + c1W + 6;
      var c3X = c2X + c2W + 6;

      // Column headers
      var hdrH = 26;
      ctx.font = "800 11px " + FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = P.purple;
      ctx.fillText(state.mode === "ooo" ? (narrow ? "① 命令＆Rename" : "① 命令列 ＆ Rename (物理レジスタ)") : "① 命令列 (Renameなし)", c1X + 4, tblY + hdrH / 2);
      ctx.fillStyle = P.orange;
      ctx.fillText(state.mode === "ooo" ? (narrow ? "② IQ(CAM)" : "② Issue Queue (CAM 監視)") : "② 実行ステージ", c2X + 4, tblY + hdrH / 2);
      ctx.fillStyle = P.green;
      ctx.fillText(narrow ? "③ ROB(順序)" : "③ ROB (プログラム順コミット)", c3X + 4, tblY + hdrH / 2);

      // Find ROB head (oldest uncommitted)
      var robHead = -1;
      var statuses = [];
      for (var i = 0; i < INSTS.length; i++) {
        var st = getStatus(INSTS[i], i, state.mode, state.cycle);
        statuses.push(st);
        if (robHead < 0 && !st.committed) robHead = i;
      }

      var rowsTop = tblY + hdrH + 4;
      var rowGap = 6;
      var rowH = (tblH - hdrH - 12 - rowGap * 4) / 5;

      for (var r = 0; r < INSTS.length; r++) {
        var inst = INSTS[r];
        var st2 = statuses[r];
        var ry = rowsTop + r * (rowH + rowGap);

        // Col 1: Instruction + Rename
        H.roundRect(ctx, c1X, ry, c1W, rowH, 6);
        ctx.fillStyle = st2.bypassed && !st2.committed ? P.blueSoft : P.bg;
        ctx.fill();
        ctx.strokeStyle = st2.bypassed && !st2.committed ? P.blue : P.border;
        ctx.lineWidth = st2.bypassed && !st2.committed ? 1.5 : 1;
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = P.text;
        ctx.font = "800 11px " + MONO;
        ctx.fillText(inst.id + ": " + (narrow ? inst.shortArch : inst.arch), c1X + 6, ry + rowH * 0.30);

        if (state.mode === "ooo") {
          ctx.fillStyle = inst.depType === "fake" ? P.purple : (inst.depType === "miss" ? P.red : P.muted);
          ctx.font = "700 11px " + (narrow ? MONO : FONT);
          var renLine = narrow
            ? ("→" + inst.shortRen)
            : ("→ " + inst.renamed + "  [" + inst.dep + "]");
          ctx.fillText(renLine, c1X + 6, ry + rowH * 0.72);
        } else {
          ctx.fillStyle = inst.depType === "miss" ? P.red : P.muted;
          ctx.font = "600 11px " + FONT;
          ctx.fillText(narrow ? inst.dep.slice(0, 10) : inst.dep, c1X + 6, ry + rowH * 0.72);
        }

        // Col 2: Issue Queue / CAM status
        var iqC = statusColors(st2.iqKind, P);
        H.roundRect(ctx, c2X, ry, c2W, rowH, 6);
        ctx.fillStyle = iqC.bg;
        ctx.fill();
        ctx.strokeStyle = iqC.bd;
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.fillStyle = iqC.fg;
        ctx.font = "700 11px " + FONT;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        var iqLabel = narrow
          ? st2.iqTxt
              .replace("L1ミス待ち ", "ミス")
              .replace("実行完了 (IQ解放)", "完了(解放)")
              .replace("Rename済・即準備", "準備OK")
              .replace("追い越し実行中!", "追越EX!")
              .replace("先頭詰まり停止", "先頭停止")
              .replace("CAM待機: ", "CAM:")
              .replace("Wakeup→実行!", "起動→EX")
              .replace("フェッチ待ち", "待機")
              .replace("RAW待ち(x1)", "RAW待")
          : st2.iqTxt;
        ctx.fillText(iqLabel, c2X + c2W / 2, ry + rowH / 2);

        // Col 3: ROB slot + Head pointer
        var robC = statusColors(st2.robKind, P);
        H.roundRect(ctx, c3X, ry, c3W, rowH, 6);
        ctx.fillStyle = robC.bg;
        ctx.fill();
        ctx.strokeStyle = r === robHead ? P.yellow : robC.bd;
        ctx.lineWidth = r === robHead ? 2.2 : 1.2;
        ctx.stroke();

        ctx.fillStyle = robC.fg;
        ctx.font = "800 11px " + FONT;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        var headPrefix = r === robHead ? "▶" : "";
        var robLabel = narrow
          ? (headPrefix + st2.robTxt
              .replace("(順序待機)", "(待)")
              .replace("コミット済 ✓", "確定✓")
              .replace("追い越しEX!", "追越EX")
              .replace("実行中 ", "実行"))
          : ((r === robHead ? "▶ " : "") + "ROB#" + r + " " + st2.robTxt);
        ctx.fillText(robLabel, c3X + c3W / 2, ry + rowH / 2);
      }

      // Bottom cycle timeline bar (C1..C12)
      var tlY = tblY + tblH + 8;
      H.roundRect(ctx, pad, tlY, W - pad * 2, timelineH, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.fillStyle = P.muted;
      ctx.font = "700 11px " + FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(narrow ? "周期" : "サイクル進行", pad + 10, tlY + timelineH / 2);

      var barX = pad + (narrow ? 42 : 94);
      var barW = W - pad * 2 - (barX - pad) - 10;
      var stepW = barW / INO_TOTAL;
      for (var c = 1; c <= INO_TOTAL; c++) {
        var cx = barX + (c - 1) * stepW + 1.5;
        var cw = Math.max(12, stepW - 3);
        var active = c === state.cycle;
        var past = c < state.cycle;
        var beyondMode = c > maxC;

        H.roundRect(ctx, cx, tlY + 9, cw, timelineH - 18, 4);
        ctx.fillStyle = active
          ? P.orange
          : (beyondMode ? P.surface : (past ? P.greenSoft : P.surface));
        ctx.fill();
        ctx.strokeStyle = active ? P.orange : (beyondMode ? P.grid : (past ? P.green : P.border));
        ctx.lineWidth = active ? 1.8 : 1;
        ctx.stroke();

        ctx.fillStyle = active ? "#ffffff" : (beyondMode ? P.grid : (past ? P.green : P.muted));
        ctx.font = "700 11px " + MONO;
        ctx.textAlign = "center";
        ctx.fillText(String(c), cx + cw / 2, tlY + timelineH / 2 + 0.5);
      }
    });

    function update() {
      var maxC = state.mode === "ooo" ? OOO_TOTAL : INO_TOTAL;
      state.cycle = H.clamp(state.cycle, 1, maxC);

      btnIno.className = "demo-btn" + (state.mode === "ino" ? " is-danger" : "");
      btnOoo.className = "demo-btn" + (state.mode === "ooo" ? " is-success" : "");
      playBtn.textContent = state.playing ? "⏸ 一時停止" : "▶ 自動再生";
      playBtn.className = "demo-btn" + (state.playing ? " is-active" : "");

      var execCnt = 0;
      var commitCnt = 0;
      var bypassedNames = [];
      for (var i = 0; i < INSTS.length; i++) {
        var st = getStatus(INSTS[i], i, state.mode, state.cycle);
        if (st.executed) execCnt++;
        if (st.committed) commitCnt++;
        if (st.bypassed) bypassedNames.push(INSTS[i].id);
      }

      mCycle.set("Cycle " + state.cycle + " / " + maxC, "");
      mDone.set("実行済 " + execCnt + "/5 ・ コミット " + commitCnt + "/5", commitCnt === 5 ? "is-pass" : "");
      mBypass.set(
        state.mode === "ooo"
          ? (bypassedNames.length > 0 ? (bypassedNames.length + " 命令 (" + bypassedNames.join(",") + ")") : "0 命令 (これから追い越し)")
          : "0 命令 (順序固定)",
        bypassedNames.length > 0 ? "is-pass" : (state.mode === "ino" ? "is-fail" : "")
      );
      mSpeed.set(
        state.mode === "ooo"
          ? ("10 vs 12 サイクル (2サイクル短縮!)")
          : "基準 12 サイクル (追い越し不可)",
        state.mode === "ooo" ? "is-pass" : "is-warn"
      );

      if (state.mode === "ooo") {
        if (state.cycle >= 4 && state.cycle <= 7) {
          noteEl.textContent = "🔥 Out-of-Order の真骨頂！I0（lw）が L1 ミスで足止めされている間に、Rename（x1→p34, x4→p36）で偽依存を消した I2・I3・I4 が I0 を追い越して完了！ただし ROB の先頭（▶ I0）がまだ終わっていないので、コミットだけは順序通り待機します。";
        } else if (state.cycle >= 8) {
          noteEl.textContent = "✅ I0 のデータが届いて p32 が CAM Wakeup された瞬間、I1 が実行され、待機していた I2→I3→I4 もプログラム順に ROB から一気にお片付け（コミット）されます！「実行は順不同、コミットは順序通り」が現代CPUの鉄則です。";
        } else {
          noteEl.textContent = "💡 1サイクルずつ進めてみてください！I2 の x1→p34（WAW解消）と I4 の x4→p36（WAR解消）の瞬間、I0 を追い越して実行が始まります。";
        }
      } else {
        noteEl.textContent = "🐢 In-Order モードでは、I0（L1ミス）に依存する I1 が詰まった瞬間に、全く無関係な I2・I3・I4 まで後ろで丸ごと停止（先頭詰まり）してしまいます。Out-of-Order に切り替えて差を体感してください！";
      }

      bound.redraw();
    }

    update();
    return { redraw: bound.redraw };
  });

  /* ==========================================================================
   * 6. branch_pred — Ch.8 §8.2: 1-bit vs 2-bit vs 2-Level 分岐予測
   * ========================================================================== */
  RT.register("branch_pred", function (mountEl, cardEl, H) {
    var PATTERNS = [
      {
        label: "① 4回ループ繰返し (TTTTN ×3)",
        seq: [1, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1, 1, 1, 1, 0, 1],
        // Steady-state prior context (right after a previous TTTTN iteration):
        init1: 0,
        init2: 2, // 10 (弱T)
        initGhr: 0xE // 1110 (TTTN)
      },
      {
        label: "② 交互パターン (T N T N T N...)",
        seq: [1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0],
        // Steady-state prior context (right after ...TNTN):
        init1: 0,
        init2: 2, // 10 (弱T)
        initGhr: 0xA // 1010 (TNTN)
      },
      {
        label: "③ ほぼ成立＋たまに不成立",
        seq: [1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 0, 1, 1],
        init1: 1,
        init2: 3, // 11 (強T)
        initGhr: 0xF // 1111 (TTTT)
      }
    ];

    var PREDICTORS = [
      { id: "1bit", label: "1-bit 予測器" },
      { id: "2bit", label: "2-bit 飽和カウンタ" },
      { id: "2lvl", label: "2-Level (gshare 風履歴)" }
    ];

    var state = {
      predIdx: 1,  // Default: 2-bit 飽和カウンタ
      patIdx: 0,   // Default: 4回ループ繰返し
      depth: 15
    };

    function runPredictor(predId, pat) {
      var seq = pat.seq;
      var steps = [];
      var hits = 0;
      var st1 = pat.init1;
      var st2 = pat.init2;
      var ghr = pat.initGhr & 0xF;
      var pht = [];
      for (var k = 0; k < 16; k++) pht.push(2); // Initialize all PHT entries to 10 (弱T)

      for (var i = 0; i < seq.length; i++) {
        var actual = seq[i];
        var pred = 0;
        var stateStr = "";

        if (predId === "1bit") {
          pred = st1;
          stateStr = String(st1);
          st1 = actual;
        } else if (predId === "2bit") {
          pred = st2 >= 2 ? 1 : 0;
          stateStr = toBin(st2, 2);
          st2 = actual ? Math.min(3, st2 + 1) : Math.max(0, st2 - 1);
        } else {
          var idx = ghr & 0xF;
          var ctr = pht[idx];
          pred = ctr >= 2 ? 1 : 0;
          stateStr = toBin(ctr, 2);
          pht[idx] = actual ? Math.min(3, ctr + 1) : Math.max(0, ctr - 1);
          ghr = ((ghr << 1) | actual) & 0xF;
        }

        var ok = pred === actual;
        if (ok) hits++;
        steps.push({ actual: actual, pred: pred, ok: ok, stateStr: stateStr });
      }

      var misses = seq.length - hits;
      return {
        id: predId,
        steps: steps,
        hits: hits,
        misses: misses,
        acc: (hits / seq.length) * 100
      };
    }

    var predBtns = [];
    for (var p = 0; p < PREDICTORS.length; p++) {
      (function (idx) {
        var b = H.el("button", {
          type: "button",
          class: "demo-btn",
          text: PREDICTORS[idx].label,
          onclick: function () {
            state.predIdx = idx;
            update();
          }
        });
        predBtns.push(b);
      })(p);
    }

    var patBtns = [];
    for (var q = 0; q < PATTERNS.length; q++) {
      (function (idx) {
        var b = H.el("button", {
          type: "button",
          class: "demo-btn",
          text: PATTERNS[idx].label,
          onclick: function () {
            state.patIdx = idx;
            update();
          }
        });
        patBtns.push(b);
      })(q);
    }

    var slDepth = H.el("input", {
      type: "range", min: "5", max: "20", step: "1", value: String(state.depth),
      oninput: function () {
        state.depth = parseInt(slDepth.value, 10) || 15;
        update();
      }
    });
    var valDepth = H.el("span", { class: "demo-val" });

    var tb1 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "分岐予測器" }),
        predBtns
      )
    );
    var tb2 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "分岐パターン" }),
        patBtns
      ),
      H.el("label", { class: "demo-slider-wrap" }, "パイプライン深さ (ミス損失)", slDepth, valDepth)
    );

    var canvas = H.el("canvas", { class: "demo-canvas" });
    var canvasWrap = H.el("div", { class: "demo-canvas-wrap" }, canvas);

    var mAcc = makeMetric(H, "選択予測器の的中率");
    var mMiss = makeMetric(H, "ミス回数 (16分岐中)");
    var mLoss = makeMetric(H, "フラッシュ損失サイクル");
    var mDiff = makeMetric(H, "最強方式との差");
    var metricsEl = H.el("div", { class: "demo-metrics" }, mAcc.box, mMiss.box, mLoss.box, mDiff.box);
    var noteEl = H.el("div", { class: "demo-note" });

    mountEl.appendChild(tb1);
    mountEl.appendChild(tb2);
    mountEl.appendChild(canvasWrap);
    mountEl.appendChild(metricsEl);
    mountEl.appendChild(noteEl);

    var bound = H.bindCanvas(canvas, function (w) {
      return w < 520 ? 410 : 320;
    }, function (ctx, W, Hh, P) {
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, W, Hh);

      var pat = PATTERNS[state.patIdx];
      var allRes = [
        runPredictor("1bit", pat),
        runPredictor("2bit", pat),
        runPredictor("2lvl", pat)
      ];
      var sel = allRes[state.predIdx];
      var narrow = W < 520;
      var pad = 8;

      // Top panel: 16-branch sequence strip (1x16 on desktop, 2x8 on mobile)
      var topY = 8;
      var topH = narrow ? 236 : 150;
      H.roundRect(ctx, pad, topY, W - pad * 2, topH, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.fillStyle = P.text;
      ctx.font = "800 11.5px " + FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(
        narrow ? ("16分岐トレース — " + PREDICTORS[state.predIdx].label) : ("16分岐の予測トレース — " + PREDICTORS[state.predIdx].label),
        pad + 10, topY + 8
      );

      var rows = narrow ? 2 : 1;
      var cols = narrow ? 8 : 16;
      var lblColW = narrow ? 34 : 44;
      var gridX = pad + lblColW + 6;
      var gridW = W - pad * 2 - lblColW - 14;
      var colW = gridW / cols;
      var rowBlockH = (topH - 32) / rows;

      for (var rb = 0; rb < rows; rb++) {
        var by = topY + 28 + rb * rowBlockH;
        var bh = rowBlockH - 6;
        var yIdx = by + bh * 0.11;
        var yAct = by + bh * 0.30;
        var yPrd = by + bh * 0.50;
        var ySta = by + bh * 0.69;
        var yMrk = by + bh * 0.88;

        // Row labels on left
        ctx.fillStyle = P.muted;
        ctx.font = "700 11px " + FONT;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText("正解", gridX - 6, yAct);
        ctx.fillText("予測", gridX - 6, yPrd);
        ctx.fillText("状態", gridX - 6, ySta);

        for (var ci = 0; ci < cols; ci++) {
          var idx = rb * cols + ci;
          var st = sel.steps[idx];
          var cx = gridX + ci * colW + 1.5;
          var cw = Math.max(18, colW - 3);

          H.roundRect(ctx, cx, by, cw, bh, 5);
          ctx.fillStyle = st.ok ? P.greenSoft : P.redSoft;
          ctx.fill();
          ctx.strokeStyle = st.ok ? P.green : P.red;
          ctx.lineWidth = 1.2;
          ctx.stroke();

          var midX = cx + cw / 2;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";

          // Index #
          ctx.fillStyle = P.muted;
          ctx.font = "600 11px " + MONO;
          ctx.fillText(String(idx + 1), midX, yIdx);

          // Actual (T/N)
          ctx.fillStyle = st.actual ? P.blue : P.purple;
          ctx.font = "800 11.5px " + MONO;
          ctx.fillText(st.actual ? "T" : "N", midX, yAct);

          // Predicted (T/N)
          ctx.fillStyle = P.text;
          ctx.font = "700 11.5px " + MONO;
          ctx.fillText(st.pred ? "T" : "N", midX, yPrd);

          // Counter state
          ctx.fillStyle = P.muted;
          ctx.font = "700 11px " + MONO;
          ctx.fillText(st.stateStr, midX, ySta);

          // HIT/MISS mark
          ctx.fillStyle = st.ok ? P.green : P.red;
          ctx.font = "800 12px " + FONT;
          ctx.fillText(st.ok ? "○" : "×", midX, yMrk);
        }
      }

      // Bottom panel: Simultaneous 3-predictor comparison bars
      var botY = topY + topH + 8;
      var botH = Hh - botY - 8;
      H.roundRect(ctx, pad, botY, W - pad * 2, botH, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.fillStyle = P.text;
      ctx.font = "800 11.5px " + FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(
        narrow
          ? ("3方式比較（的中率・損失 @深さ" + state.depth + "段）")
          : ("3方式の同時比較（的中率 ＆ フラッシュ損失サイクル @深さ" + state.depth + "段）"),
        pad + 10, botY + 8
      );

      var bNames = [
        narrow ? "1-bit" : "1-bit 予測器",
        narrow ? "2-bit" : "2-bit 飽和カウンタ",
        narrow ? "2-Level" : "2-Level (gshare風)"
      ];
      var bCols = [P.red, P.blue, P.green];
      var nameW = narrow ? 56 : 132;
      var valW = narrow ? 106 : 166;
      var bx0 = pad + nameW + 10;
      var bwMax = Math.max(60, W - pad * 2 - nameW - valW - 22);
      var rStart = botY + 32;
      var rStep = Math.max(30, (botH - 38) / 3);

      for (var bi = 0; bi < 3; bi++) {
        var r = allRes[bi];
        var ry = rStart + bi * rStep;
        var isSel = bi === state.predIdx;
        var loss = r.misses * state.depth;

        if (isSel) {
          H.roundRect(ctx, pad + 6, ry - 4, W - pad * 2 - 12, rStep - 4, 6);
          ctx.fillStyle = P.blueSoft;
          ctx.fill();
        }

        ctx.fillStyle = isSel ? P.text : P.muted;
        ctx.font = (isSel ? "800 " : "700 ") + "11px " + FONT;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText((isSel ? "▶ " : "") + bNames[bi], bx0 - 8, ry + 11);

        // Accuracy bar track
        H.roundRect(ctx, bx0, ry + 3, bwMax, 16, 4);
        ctx.fillStyle = P.surface;
        ctx.fill();

        var fillW = (r.acc / 100) * bwMax;
        if (fillW > 1) {
          H.roundRect(ctx, bx0, ry + 3, Math.max(4, fillW), 16, 4);
          ctx.fillStyle = bCols[bi];
          ctx.fill();
        }

        ctx.fillStyle = P.text;
        ctx.font = "700 11px " + MONO;
        ctx.textAlign = "left";
        var statTxt = narrow
          ? (r.acc.toFixed(0) + "% / 損" + loss + "c")
          : (r.acc.toFixed(1) + "% (" + r.hits + "/16) ・ 損" + loss + "cyc");
        ctx.fillText(statTxt, bx0 + bwMax + 8, ry + 11);
      }
    });

    function update() {
      var pat = PATTERNS[state.patIdx];
      var allRes = [
        runPredictor("1bit", pat),
        runPredictor("2bit", pat),
        runPredictor("2lvl", pat)
      ];
      var sel = allRes[state.predIdx];
      var best = allRes[0];
      for (var i = 1; i < allRes.length; i++) {
        if (allRes[i].hits > best.hits) best = allRes[i];
      }

      setActiveBtn(predBtns, state.predIdx);
      setActiveBtn(patBtns, state.patIdx);
      slDepth.value = String(state.depth);
      valDepth.textContent = state.depth + " サイクル";

      var selLoss = sel.misses * state.depth;
      var bestLoss = best.misses * state.depth;
      var extraLoss = selLoss - bestLoss;

      mAcc.set(sel.acc.toFixed(1) + "% (" + sel.hits + "/16)", sel.acc >= 85 ? "is-pass" : (sel.acc >= 60 ? "is-warn" : "is-fail"));
      mMiss.set(sel.misses + " 回", sel.misses <= 2 ? "is-pass" : (sel.misses <= 5 ? "is-warn" : "is-fail"));
      mLoss.set(selLoss + " サイクル (" + sel.misses + "×" + state.depth + ")", selLoss <= 30 ? "is-pass" : (selLoss <= 75 ? "is-warn" : "is-fail"));
      mDiff.set(
        extraLoss === 0 ? "このパターンの最優秀! (0 差)" : ("最強比 +" + extraLoss + " サイクル損"),
        extraLoss === 0 ? "is-pass" : "is-fail"
      );

      if (state.patIdx === 0) {
        noteEl.textContent = "🔁 4回ループ（TTTTN）では、1-bit はループ脱出（N）で外して即座に N 予測へ裏返るため次の突入（T）も外し 2 回ミスします。2-bit 飽和カウンタは 1 回の N では 11→10（弱T）に耐えるためミス半減、2-Level は履歴「TTTT→N」を覚えて 2 周目から 100% 的中します！";
      } else if (state.patIdx === 1) {
        noteEl.textContent = "⚡ 交互パターン（T N T N...）は 1-bit 予測器の天敵——毎回 1 歩遅れて逆張りするため的中率 0%（全敗）に陥ります！一方 2-Level 予測器は履歴（1010→T / 0101→N）を 1 回で学習し、以降のミスを 0 に抑えます。";
      } else {
        noteEl.textContent = "🎯 ほぼ成立＋たまに不成立のパターンでは、2-bit 飽和カウンタのヒステリシス（強T=11→弱T=10）が絶大な威力を発揮！パイプラインが深いほど 1 回の予測ミスによる損失（" + state.depth + " サイクル）が重くなります。";
      }

      bound.redraw();
    }

    update();
    return { redraw: bound.redraw };
  });
})();

/* Auto-boot all interactive CPU demo cards */
(function () {
  function run() {
    if (window.__DDR_DEMO_RUNTIME__) window.__DDR_DEMO_RUNTIME__.boot();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run);
  } else {
    run();
  }
})();
