/*!
 * eye-heatmap.js — WebGazer 3.x + heatmap.js, encapsulado y reutilizable.
 *
 * Un único archivo: inyecta su propio CSS y su propio DOM. No necesita nada
 * de la página anfitriona y no asume ningún layout.
 *
 * Uso mínimo:
 *   <script src="./eye-heatmap.js"></script>
 *   <script>EyeHeatmap.start();</script>
 *
 * Requiere HTTPS o http://localhost (getUserMedia).
 */
(function (global) {
  'use strict';

  var VERSION = '1.2.0';

  var IDS = {
    badge: 'eyeheat-badge',
    controls: 'eyeheat-controls',
    heatmap: 'eyeheat-heatmap',
    path: 'eyeheat-path',
    temporal: 'eyeheat-temporal',
    viewer: 'eyeheat-viewer',
    csvFile: 'eyeheat-csv-file',
    styles: 'eyeheat-styles'
  };

  var SVGNS = 'http://www.w3.org/2000/svg';

  function detectBase() {
    var current = document.currentScript;
    if (current && current.src) {
      return current.src.slice(0, current.src.lastIndexOf('/') + 1);
    }
    var scripts = document.getElementsByTagName('script');
    for (var i = scripts.length - 1; i >= 0; i--) {
      var src = scripts[i].src || '';
      if (/eye-heatmap(\.min)?\.js(\?|#|$)/.test(src)) {
        return src.slice(0, src.lastIndexOf('/') + 1);
      }
    }
    return '';
  }

  var BASE = detectBase();

  var DEFAULTS = {
    // Dependencias. Por defecto se resuelven junto a este archivo, de modo
    // que el módulo funciona igual desde cualquier página.
    webgazerUrl: BASE + 'webgazer.js',
    heatmapUrl: BASE + 'vendor/heatmap.min.js',
    html2canvasUrl: BASE + 'vendor/html2canvas.min.js',
    faceMeshSolutionPath: BASE + 'mediapipe/face_mesh',

    camera: {
      enabled: true,
      corner: 'bottom-right', // top-left | top-right | bottom-left | bottom-right
      size: [240, 180],
      offset: 16,
      showFaceOverlay: true,
      showFeedbackBox: true,
      zIndex: 2147483646
    },

    heatmap: {
      enabled: true,
      mode: 'document',       // 'document' (sigue al contenido) | 'viewport' (fijo en pantalla)
      radius: 30,
      maxOpacity: 0.6,
      minOpacity: 0,
      blur: 0.85,
      maxValueMs: 1000,
      zIndex: 2147483000,
      pauseWhenHidden: false, // si true, ocultar congela la recolección
      gradient: null,         // opcional: {0.25:'blue', 0.55:'lime', ...}
      // Anclaje de elementos que no viajan con el documento. 'auto' detecta
      // position:fixed/sticky y contenedores con scroll interno; también se
      // puede pasar una lista de selectores.
      anchors: false,
      anchorExclude: [],
      maxAnchors: 12
    },

    temporal: {
      enabled: true,           // añade el botón Tiempo y graba la sesión
      showPath: true,          // la ruta de fijaciones se activa al abrir el panel
      fixationRadius: 60,      // radio en px para agrupar muestras en una fijación
      fixationMinMs: 120,      // duración mínima para dibujar una fijación
      fixationGapMs: 500,      // un hueco mayor inicia una fijación nueva
      maxLabels: 60,           // números máximos dibujados en la ruta
      maxSamples: 30000,       // límite de muestras guardadas
      speeds: [1, 2, 4],
      autoPlay: false          // reproducir al abrir el panel
    },

    calibration: {
      targetClicks: 30,        // 0 desactiva el contador (solo auto-calibración nativa)
      clickOnlyAfterTarget: true,
      persist: false,          // no reutilizar calibración entre sesiones
      regression: 'ridge',
      tracker: 'TFFacemesh'
    },

    ui: {
      showBadge: true,
      badgeTimeoutMs: 15000,   // 0 = no ocultar automáticamente
      showControls: false,
      hotkey: null             // p. ej. 'Alt+Shift+H' para ocultar/mostrar todo
    },

    onReady: null,
    onGaze: null,
    onCalibrationProgress: null,
    onCalibrationComplete: null,
    onError: null
  };

  // --------------------------------------------------------------------- utils

  function isPlainObject(value) {
    return !!value && typeof value === 'object' && !Array.isArray(value);
  }

  function merge(base, extra) {
    var out = {};
    Object.keys(base).forEach(function (key) {
      out[key] = isPlainObject(base[key]) ? merge(base[key], {}) : base[key];
    });
    if (isPlainObject(extra)) {
      Object.keys(extra).forEach(function (key) {
        if (extra[key] === undefined) return;
        if (isPlainObject(extra[key]) && isPlainObject(out[key])) {
          out[key] = merge(out[key], extra[key]);
        } else {
          out[key] = extra[key];
        }
      });
    }
    return out;
  }

  var scriptCache = {};

  function loadScript(url) {
    if (!url) return Promise.reject(new Error('eye-heatmap: URL de script vacía'));
    if (scriptCache[url]) return scriptCache[url];

    scriptCache[url] = new Promise(function (resolve, reject) {
      var existing = null;
      var scripts = document.getElementsByTagName('script');
      for (var i = 0; i < scripts.length; i++) {
        if (scripts[i].src === url) { existing = scripts[i]; break; }
      }
      if (existing) {
        if (existing.dataset.eyeheatLoaded === '1') return resolve();
        existing.addEventListener('load', function () { resolve(); });
        existing.addEventListener('error', function () {
          reject(new Error('eye-heatmap: no se pudo cargar ' + url));
        });
        return;
      }
      var el = document.createElement('script');
      el.src = url;
      el.async = true;
      el.dataset.eyeheatLoaded = '0';
      el.onload = function () {
        el.dataset.eyeheatLoaded = '1';
        resolve();
      };
      el.onerror = function () {
        delete scriptCache[url];
        reject(new Error('eye-heatmap: no se pudo cargar ' + url));
      };
      document.head.appendChild(el);
    });

    return scriptCache[url];
  }

  function viewport() {
    var doc = document.documentElement;
    return {
      w: Math.max(1, doc.clientWidth || window.innerWidth || 1),
      h: Math.max(1, doc.clientHeight || window.innerHeight || 1)
    };
  }

  function scrollPos() {
    return {
      x: Number(window.scrollX || window.pageXOffset || 0) || 0,
      y: Number(window.scrollY || window.pageYOffset || 0) || 0
    };
  }

  function documentSize() {
    var vp = viewport();
    var doc = document.documentElement;
    var body = document.body;
    return {
      w: Math.max(1, vp.w, doc ? doc.scrollWidth || 0 : 0, body ? body.scrollWidth || 0 : 0),
      h: Math.max(1, vp.h, doc ? doc.scrollHeight || 0 : 0, body ? body.scrollHeight || 0 : 0)
    };
  }

  function rootNode() {
    return document.documentElement || document.body;
  }

  function isEditable(el) {
    if (!el) return false;
    var tag = (el.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
  }

  function clearNode(el) {
    while (el && el.firstChild) el.removeChild(el.firstChild);
  }

  function matchesHotkey(event, spec) {
    if (!spec) return false;
    var parts = spec.split('+').map(function (part) { return part.trim(); }).filter(Boolean);
    if (!parts.length) return false;
    var key = parts.pop().toLowerCase();
    var needAlt = false;
    var needShift = false;
    var needCtrl = false;
    var needMeta = false;
    parts.forEach(function (part) {
      var p = part.toLowerCase();
      if (p === 'alt' || p === 'option') needAlt = true;
      else if (p === 'shift') needShift = true;
      else if (p === 'ctrl' || p === 'control') needCtrl = true;
      else if (p === 'meta' || p === 'cmd' || p === 'command') needMeta = true;
    });
    if ((event.key || '').toLowerCase() !== key) return false;
    return event.altKey === needAlt &&
      event.shiftKey === needShift &&
      event.ctrlKey === needCtrl &&
      event.metaKey === needMeta;
  }

  // --------------------------------------------------------------------- CSS

  var CSS = [
    '#webgazerVideoContainer{',
    '  pointer-events:none!important;',
    '  background:#000!important;',
    '  border-radius:12px!important;',
    '  overflow:hidden!important;',
    '  box-shadow:0 8px 28px rgba(0,0,0,.28)!important;',
    '}',
    '#webgazerGazeDot{display:none!important;}',
    '#' + IDS.heatmap + '{',
    '  pointer-events:none!important;',
    '  display:none;',
    '}',
    '#' + IDS.badge + '{',
    '  position:fixed;',
    '  left:50%;',
    '  bottom:24px;',
    '  transform:translateX(-50%) translateY(8px);',
    '  z-index:2147483647;',
    '  padding:8px 14px;',
    '  border-radius:999px;',
    '  background:rgba(17,17,17,.86);',
    '  color:#fff;',
    '  font:500 13px/1.2 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;',
    '  letter-spacing:.01em;',
    '  white-space:nowrap;',
    '  pointer-events:none;',
    '  opacity:0;',
    '  visibility:hidden;',
    '  transition:opacity .22s ease,transform .22s ease,visibility .22s;',
    '  box-shadow:0 6px 20px rgba(0,0,0,.25);',
    '}',
    '#' + IDS.badge + '.eyeheat-visible{',
    '  opacity:1;',
    '  visibility:visible;',
    '  transform:translateX(-50%) translateY(0);',
    '}',
    '#' + IDS.controls + '{',
    '  position:fixed;',
    '  left:16px;',
    '  bottom:16px;',
    '  z-index:2147483647;',
    '  display:flex;',
    '  flex-wrap:wrap;',
    '  max-width:calc(100vw - 32px);',
    '  box-sizing:border-box;',
    '  gap:6px;',
    '  padding:6px;',
    '  border-radius:12px;',
    '  background:rgba(17,17,17,.86);',
    '  box-shadow:0 6px 20px rgba(0,0,0,.25);',
    '}',
    '#' + IDS.controls + ' button{',
    '  appearance:none;',
    '  border:0;',
    '  border-radius:8px;',
    '  padding:7px 10px;',
    '  background:rgba(255,255,255,.12);',
    '  color:#fff;',
    '  font:600 12px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;',
    '  cursor:pointer;',
    '}',
    '#' + IDS.controls + ' button:hover{background:rgba(255,255,255,.22);}',
    '#' + IDS.controls + ' button[aria-pressed="false"]{opacity:.45;}',
    '#' + IDS.controls + ' button:focus-visible{outline:2px solid #fff;outline-offset:2px;}',
    '#' + IDS.controls + ' [data-eyeheat-import-status]{flex-basis:100%;max-width:500px;margin:0;color:#fff;font:12px/1.4 system-ui;}',
    '#' + IDS.controls + ' [data-eyeheat-import-status]:empty{display:none;}',
    '#' + IDS.temporal + '{',
    '  position:fixed;',
    '  left:50%;',
    '  bottom:64px;',
    '  z-index:2147483647;',
    '  display:none;',
    '  align-items:center;',
    '  justify-content:center;',
    '  flex-wrap:wrap;',
    '  gap:8px;',
    '  max-width:calc(100vw - 32px);',
    '  width:max-content;',
    '  box-sizing:border-box;',
    '  overflow:auto;',
    '  padding:8px 10px;',
    '  border-radius:12px;',
    '  background:rgba(17,17,17,.9);',
    '  color:#fff;',
    '  font:500 12px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;',
    '  box-shadow:0 6px 20px rgba(0,0,0,.28);',
    '  transform:translateX(-50%);',
    '}',
    '#' + IDS.temporal + '.eyeheat-open{display:flex;}',
    '#' + IDS.temporal + ' button{',
    '  appearance:none;',
    '  border:0;',
    '  border-radius:8px;',
    '  padding:7px 9px;',
    '  background:rgba(255,255,255,.12);',
    '  color:#fff;',
    '  font:600 12px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;',
    '  cursor:pointer;',
    '}',
    '#' + IDS.temporal + ' button:hover{background:rgba(255,255,255,.22);}',
    '#' + IDS.temporal + ' button[aria-pressed="false"]{opacity:.45;}',
    '#' + IDS.temporal + ' button[data-eyeheat-temporal="play"]{min-width:34px;}',
    '#' + IDS.temporal + ' button[data-eyeheat-temporal="speed"]{min-width:34px;}',
    '#' + IDS.temporal + ' button:focus-visible{outline:2px solid #fff;outline-offset:2px;}',
    '#' + IDS.temporal + ' input[type="range"]{',
    '  width:160px;',
    '  min-width:110px;',
    '  accent-color:#7d97ff;',
    '  cursor:pointer;',
    '}',
    '#' + IDS.temporal + ' .eyeheat-temporal-clock{',
    '  min-width:38px;',
    '  text-align:right;',
    '  font-variant-numeric:tabular-nums;',
    '}',
    '#' + IDS.temporal + ' .eyeheat-temporal-duration{',
    '  opacity:.62;',
    '  font-variant-numeric:tabular-nums;',
    '}',
    '#' + IDS.temporal + ' [data-eyeheat-source],#' + IDS.temporal + ' [data-eyeheat-point]{flex-basis:100%;max-width:650px;overflow-wrap:anywhere;line-height:1.5;}',
    '#' + IDS.path + ',',
    '[data-eyeheat-anchor-path]{',
    '  pointer-events:none!important;',
    '  display:none;',
    '  overflow:visible;',
    '}',
    '[data-eyeheat-anchor-layer]{',
    '  pointer-events:none!important;',
    '  display:none;',
    '}',
    '#' + IDS.viewer + '{box-sizing:border-box;width:min(1100px,calc(100vw - 32px));',
    'height:min(850px,calc(100dvh - 32px));max-width:calc(100vw - 32px);max-height:calc(100dvh - 32px);',
    'padding:0;border:1px solid #ccd5e4;border-radius:14px;background:#fff;color:#172033;',
    'font:14px/1.5 system-ui;overflow:hidden;}',
    '#' + IDS.viewer + '[open]{display:flex;flex-direction:column;}',
    '#' + IDS.viewer + '::backdrop{background:rgba(10,18,32,.7);}',
    '#' + IDS.viewer + ' header{display:flex;align-items:center;justify-content:space-between;gap:12px;',
    'padding:12px 16px;border-bottom:1px solid #dce3ee;}',
    '#' + IDS.viewer + ' h2{margin:0;font:700 18px/1.4 system-ui;}',
    '#' + IDS.viewer + ' .eyeheat-viewer-tools{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:12px 16px;}',
    '#' + IDS.viewer + ' input{max-width:100%;min-width:0;color:inherit;font:inherit;}',
    '#' + IDS.viewer + ' button{padding:7px 12px;border:1px solid #bdcbe0;border-radius:7px;',
    'background:#edf2ff;color:#183566;font:600 13px system-ui;cursor:pointer;}',
    '#' + IDS.viewer + ' button:disabled{opacity:.5;cursor:default;}',
    '#' + IDS.viewer + ' :focus-visible{outline:2px solid #315de0;outline-offset:2px;}',
    '#' + IDS.viewer + ' output{min-width:48px;font-variant-numeric:tabular-nums;}',
    '#' + IDS.viewer + ' .eyeheat-viewer-stage{flex:1;min-height:0;overflow:auto;padding:16px;',
    'background:repeating-conic-gradient(#e5eaf2 0% 25%,#f4f6fa 0% 50%) 0/20px 20px;}',
    '#' + IDS.viewer + ' img{display:block;max-width:none;max-height:none;height:auto;margin:0 auto;}',
    '#' + IDS.viewer + ' img[hidden]{display:none;}',
    '#' + IDS.viewer + ' p{margin:0;padding:10px 16px;overflow-wrap:anywhere;}',
    '.eyeheat-path-line{',
    '  fill:none;',
    '  stroke:rgba(255,255,255,.55);',
    '  stroke-width:1.5;',
    '  stroke-linecap:round;',
    '  stroke-linejoin:round;',
    '}',
    '.eyeheat-path-dot{',
    '  stroke:#fff;',
    '  stroke-width:1.5;',
    '}',
    '.eyeheat-path-label{',
    '  fill:#fff;',
    '  font:700 11px/1 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;',
    '  text-anchor:middle;',
    '  dominant-baseline:central;',
    '  paint-order:stroke;',
    '  stroke:rgba(0,0,0,.7);',
    '  stroke-width:2.5px;',
    '  stroke-linejoin:round;',
    '}'
  ].join('\n');

  function injectStyles() {
    if (document.getElementById(IDS.styles)) return;
    var style = document.createElement('style');
    style.id = IDS.styles;
    style.textContent = CSS;
    document.head.appendChild(style);
  }

  // --------------------------------------------------------------------- module

  var activeInstance = null;

  function create(options) {
    if (activeInstance && !activeInstance.isDestroyed()) {
      throw new Error('eye-heatmap: ya hay una instancia activa. Llama a destroy() primero.');
    }

    var cfg = merge(DEFAULTS, options || {});
    var state = {
      started: false,
      startPromise: null,
      ready: false,
      destroyed: false,
      uiAllHidden: false,
      badgeSuppressed: false,
      controlsSuppressed: false,
      camera: {
        visible: !!cfg.camera.enabled,
        video: true,
        overlay: !!cfg.camera.showFaceOverlay,
        box: !!cfg.camera.showFeedbackBox
      },
      heat: {
        visible: false,
        instance: null,
        loading: null,
        dirty: false,
        dims: null,
        anchors: [],
        anchorSeq: 0,
        hitAt: 0,
        hitResult: null
      },
      temporal: {
        enabled: !!cfg.temporal.enabled,
        visible: false,
        active: false,
        playing: false,
        follow: true,
        pathVisible: false,
        pathInitialized: false,
        speed: 1,
        t0: null,
        samples: [],
        points: [],
        pointSequence: 0,
        droppedPoints: 0,
        imported: null,
        fixations: [],
        clusters: {},
        playhead: 0,
        appliedIndex: 0,
        lastFrame: 0,
        raf: 0,
        uiRaf: 0,
        pathRaf: 0,
        pathDims: null
      },
      cal: {
        active: false,
        clicks: 0,
        target: Math.max(0, Number(cfg.calibration.targetClicks) || 0),
        hasPrediction: false,
        switched: false
      },
      prevVisibility: null
    };
    var sessionClock = null;
    var sessionStartedAt = null;

    var lastGaze = null;
    var lastObservedPoint = null;
    var lastClock = 0;
    var badgeTimer = 0;
    var resizeRaf = 0;
    var exportPromise = null;
    var pngURL = null;
    var pngZoom = 1;
    var pngLoadId = 0;
    var csvLoadId = 0;
    var cleanupFns = [];
    var heatOrigin = { x: 0, y: 0 };
    var pathOrigin = { x: 0, y: 0 };

    var speeds = Array.isArray(cfg.temporal.speeds) && cfg.temporal.speeds.length
      ? cfg.temporal.speeds.map(function (value) { return Math.max(0.1, Number(value) || 1); })
      : [1, 2, 4];
    state.temporal.speed = speeds[0];

    var anchorAuto = false;
    var anchorSelectors = [];

    (function initAnchorConfig() {
      var spec = cfg.heatmap.anchors;
      if (spec === true || spec === 'auto') {
        anchorAuto = true;
      } else if (Array.isArray(spec)) {
        anchorSelectors = spec.filter(function (selector) {
          return typeof selector === 'string' && selector.trim();
        });
      } else if (typeof spec === 'string' && spec.trim()) {
        anchorSelectors = [spec.trim()];
      }
    })();

    var anchorExclude = Array.isArray(cfg.heatmap.anchorExclude)
      ? cfg.heatmap.anchorExclude.filter(function (selector) {
        return typeof selector === 'string' && selector.trim();
      })
      : [];

    function isModuleNode(el) {
      if (!el || !el.closest) return false;
      return !!el.closest(
        '#' + IDS.controls + ', #' + IDS.badge + ', #' + IDS.heatmap + ', ' +
        '#' + IDS.temporal + ', #' + IDS.path + ', ' +
        '[data-eyeheat-anchor-layer], [data-eyeheat-anchor-path]'
      );
    }

    function isWebgazerNode(el) {
      if (!el || !el.closest) return false;
      return !!el.closest(
        '#webgazerVideoContainer, #webgazerFaceOverlay, ' +
        '#webgazerFaceFeedbackBox, #webgazerGazeDot'
      );
    }

    function isAnchorExcluded(el) {
      if (!el || !el.closest) return false;
      if (el.closest('[data-eyeheat-ignore]')) return true;
      for (var i = 0; i < anchorExclude.length; i++) {
        try {
          if (el.closest(anchorExclude[i])) return true;
        } catch (err) { /* selector inválido: se ignora */ }
      }
      return false;
    }

    function describeElement(el) {
      if (!el) return 'elemento';
      var tag = String(el.tagName || 'elemento').toLowerCase();
      if (el.id) return tag + '#' + el.id;
      var className = typeof el.className === 'string' ? el.className : '';
      var classes = className.trim().split(/\s+/).filter(Boolean).slice(0, 2);
      return tag + (classes.length ? '.' + classes.join('.') : '');
    }

    function reportError(err) {
      try {
        if (typeof cfg.onError === 'function') cfg.onError(err);
      } catch (callbackError) {
        console.error('[eye-heatmap] onError lanzó:', callbackError);
      }
      console.error('[eye-heatmap]', err);
    }

    function safeCall(fn, args) {
      if (typeof fn !== 'function') return;
      try { fn.apply(null, args || []); } catch (err) { reportError(err); }
    }

    // ----------------------------------------------------------------- camera

    function normalizeCorner(corner) {
      var c = String(corner || '').toLowerCase();
      return /^(top|bottom)-(left|right)$/.test(c) ? c : 'bottom-right';
    }

    function positionCamera(el) {
      if (!el) return;
      var camera = cfg.camera;
      var size = camera.size || [240, 180];
      var corner = normalizeCorner(camera.corner);
      var offset = Math.max(0, Number(camera.offset) || 0);

      ['top', 'right', 'bottom', 'left'].forEach(function (side) {
        el.style.setProperty(side, 'auto', 'important');
      });

      if (corner.indexOf('top') === 0) el.style.setProperty('top', offset + 'px', 'important');
      if (corner.indexOf('bottom') === 0) el.style.setProperty('bottom', offset + 'px', 'important');
      if (corner.indexOf('left') !== -1) el.style.setProperty('left', offset + 'px', 'important');
      if (corner.indexOf('right') !== -1) el.style.setProperty('right', offset + 'px', 'important');

      el.style.setProperty('position', 'fixed', 'important');
      el.style.setProperty('z-index', String(camera.zIndex), 'important');
      el.style.setProperty('pointer-events', 'none', 'important');
      el.style.setProperty('width', size[0] + 'px', 'important');
      el.style.setProperty('height', size[1] + 'px', 'important');
    }

    function applyCamera() {
      if (state.destroyed) return;
      var wg = global.webgazer;
      if (!state.ready || !wg) return;

      if (!state.camera.visible) {
        // Importante: no usar display:none; WebGazer resuelve Safari/Firefox
        // con opacity para no romper el tracking.
        wg.showVideoPreview(false);
        syncControls();
        return;
      }

      var el = document.getElementById('webgazerVideoContainer');
      wg.params.showVideoPreview = true;
      wg.showVideo(state.camera.video);
      wg.showFaceOverlay(state.camera.overlay);
      wg.showFaceFeedbackBox(state.camera.box);

      if (el) {
        var size = cfg.camera.size || [240, 180];
        try {
          wg.setVideoViewerSize(size[0], size[1]);
        } catch (err) {
          reportError(err);
        }
        positionCamera(el);
      }
      syncControls();
    }

    // ------------------------------------------------------------------ heatmap

    function heatMode() {
      return cfg.heatmap.mode === 'viewport' ? 'viewport' : 'document';
    }

    function heatSize() {
      if (heatMode() === 'viewport') return viewport();
      return contentSize();
    }

    function overlayList() {
      return [document.getElementById(IDS.heatmap), document.getElementById(IDS.path)]
        .filter(function (el) { return !!el; });
    }

    // Los overlays son absolutos y pueden agrandar el documento. Se ocultan
    // mientras se mide para que al encoger la página no se detecte como altura
    // propia del contenido.
    function contentSize() {
      var els = overlayList();
      var prev = els.map(function (el) { return el.style.display; });
      els.forEach(function (el) { el.style.display = 'none'; });
      var dims = documentSize();
      els.forEach(function (el, i) { el.style.display = prev[i]; });
      return dims;
    }

    function measureOverlayOrigin(el, dims) {
      // Se hace con el overlay fuera de la vista (visibility:hidden) para no
      // provocar un parpadeo. Así el origen (0,0) del canvas coincide con el
      // origen real del documento aunque el host tenga márgenes o un
      // contenedor posicionado.
      var prevDisplay = el.style.display;
      var prevVisibility = el.style.visibility;
      el.style.setProperty('display', 'block', 'important');
      el.style.setProperty('visibility', 'hidden', 'important');
      el.style.setProperty('left', '0px', 'important');
      el.style.setProperty('top', '0px', 'important');
      el.style.setProperty('width', dims.w + 'px', 'important');
      el.style.setProperty('height', dims.h + 'px', 'important');

      var rect = el.getBoundingClientRect();
      var scroll = scrollPos();
      var origin = { x: rect.left + scroll.x, y: rect.top + scroll.y };

      el.style.display = prevDisplay;
      el.style.visibility = prevVisibility;
      return origin;
    }

    function applyOverlayGeometry(el, origin, measure, zIndex) {
      var mode = heatMode();
      var dims = heatSize();

      if (mode === 'viewport') {
        origin.x = 0;
        origin.y = 0;
        el.style.setProperty('position', 'fixed', 'important');
        el.style.setProperty('left', '0px', 'important');
        el.style.setProperty('top', '0px', 'important');
      } else {
        el.style.setProperty('position', 'absolute', 'important');
        if (measure) {
          var measured = measureOverlayOrigin(el, dims);
          origin.x = measured.x;
          origin.y = measured.y;
        }
        el.style.setProperty('left', (-origin.x) + 'px', 'important');
        el.style.setProperty('top', (-origin.y) + 'px', 'important');
      }

      el.style.setProperty('width', dims.w + 'px', 'important');
      el.style.setProperty('height', dims.h + 'px', 'important');
      el.style.setProperty('z-index', String(zIndex), 'important');
      return dims;
    }

    function applyHeatGeometry(el, measure) {
      return applyOverlayGeometry(el, heatOrigin, measure, cfg.heatmap.zIndex);
    }

    function ensureHeatmap() {
      if (state.heat.instance) return Promise.resolve(state.heat.instance);
      if (state.heat.loading) return state.heat.loading;

      state.heat.loading = Promise.resolve()
        .then(function () {
          return global.h337 ? null : loadScript(cfg.heatmapUrl);
        })
        .then(function () {
          if (!global.h337) throw new Error('eye-heatmap: heatmap.js no está disponible');

          var parent = rootNode();
          var el = document.getElementById(IDS.heatmap);
          if (!el) {
            el = document.createElement('div');
            el.id = IDS.heatmap;
            parent.appendChild(el);
          } else if (el.parentNode !== parent) {
            parent.appendChild(el);
          }

          var dims = applyHeatGeometry(el, true);
          state.heat.dims = dims;

          var conf = {
            container: el,
            width: dims.w,
            height: dims.h,
            radius: cfg.heatmap.radius,
            maxOpacity: cfg.heatmap.maxOpacity,
            minOpacity: cfg.heatmap.minOpacity,
            blur: cfg.heatmap.blur
          };
          if (cfg.heatmap.gradient) conf.gradient = cfg.heatmap.gradient;

          state.heat.instance = global.h337.create(conf);
          state.heat.instance.setDataMax(cfg.heatmap.maxValueMs);
          el.style.display = 'none';
          return state.heat.instance;
        })
        .catch(function (err) {
          state.heat.loading = null;
          throw err;
        });

      return state.heat.loading;
    }

    function applyHeat() {
      if (state.destroyed) return;
      var el = document.getElementById(IDS.heatmap);
      if (!el) return;

      if (!state.heat.visible) {
        el.style.display = 'none';
        lastGaze = null;
        syncControls();
        return;
      }

      el.style.display = 'block';
      var dims = applyHeatGeometry(el, true);
      var changed = !state.heat.dims ||
        state.heat.dims.w !== dims.w ||
        state.heat.dims.h !== dims.h;

      if (state.heat.instance && changed) {
        // configure() redimensiona el canvas y lo limpia; repaint() vuelve a
        // pintar desde el store interno para no perder los datos.
        state.heat.instance.configure({ width: dims.w, height: dims.h });
        state.heat.instance.repaint();
      }
      state.heat.dims = dims;
      lastGaze = null;
      state.heat.dirty = false;
      syncControls();
    }

    // ------------------------------------------------------------------ temporal

    function nowMs() {
      if (global.performance && typeof global.performance.now === 'function') {
        return global.performance.now();
      }
      return Date.now();
    }

    function formatTime(ms) {
      var total = Math.max(0, Math.floor((Number(ms) || 0) / 1000));
      var minutes = Math.floor(total / 60);
      var seconds = total % 60;
      return (minutes < 10 ? '0' : '') + minutes + ':' + (seconds < 10 ? '0' : '') + seconds;
    }

    function formatDuration(ms) {
      var value = Math.max(0, Math.round(ms));
      return String(Math.floor(value / 3600000)).padStart(2, '0') + ':' +
        String(Math.floor(value / 60000) % 60).padStart(2, '0') + ':' +
        String(Math.floor(value / 1000) % 60).padStart(2, '0') + '.' +
        String(value % 1000).padStart(3, '0');
    }

    function temporalDuration() {
      if (state.temporal.imported) return state.temporal.imported.duration;
      var samples = state.temporal.samples;
      return samples.length ? samples[samples.length - 1].t : 0;
    }

    function sampleCountAt(t) {
      if (t <= 0) return 0;
      var samples = state.temporal.samples;
      var lo = 0;
      var hi = samples.length;
      while (lo < hi) {
        var mid = (lo + hi) >> 1;
        if (samples[mid].t <= t) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    }

    function heatAddSample(sample) {
      if (!state.heat.instance) return;
      state.heat.instance.addData({
        x: Math.round(sample.x),
        y: Math.round(sample.y),
        value: Math.round(sample.value)
      });
    }

    function heatAddRange(from, to) {
      if (!state.heat.instance) return;
      var samples = state.temporal.samples;
      for (var i = from; i < to; i++) {
        heatAddSample(samples[i]);
      }
    }

    function heatRebuild(count) {
      if (!state.heat.instance) return;
      var samples = state.temporal.samples;
      var data = [];
      for (var i = 0; i < count && i < samples.length; i++) {
        data.push({
          x: samples[i].x,
          y: samples[i].y,
          value: samples[i].value
        });
      }
      state.heat.instance.setData({
        data: data,
        max: cfg.heatmap.maxValueMs,
        min: 0
      });
    }

    // Lleva el heatmap al instante t: avanza solo con las muestras nuevas o
    // reconstruye si hay que retroceder.
    function heatSeek(t) {
      var count = sampleCountAt(t);
      var applied = state.temporal.appliedIndex;
      if (count < applied) {
        heatRebuild(count);
      } else if (count > applied) {
        heatAddRange(applied, count);
      }
      state.temporal.appliedIndex = count;
    }

    function finalizeFixation() {
      var cluster = state.temporal.cluster;
      state.temporal.cluster = null;
      if (!cluster || cluster.sw <= 0) return;
      if (cluster.sw < Math.max(0, Number(cfg.temporal.fixationMinMs) || 0)) return;
      state.temporal.fixations.push({
        x: cluster.sx / cluster.sw,
        y: cluster.sy / cluster.sw,
        start: cluster.t0,
        end: cluster.t1,
        duration: cluster.sw
      });
    }

    function fixationFeed(sample, index) {
      var radius = Math.max(1, Number(cfg.temporal.fixationRadius) || 60);
      var gap = Math.max(0, Number(cfg.temporal.fixationGapMs) || 500);
      var weight = Math.max(1, Number(sample.value) || 1);
      var cluster = state.temporal.cluster;

      if (cluster) {
        var cx = cluster.sx / cluster.sw;
        var cy = cluster.sy / cluster.sw;
        var dx = sample.x - cx;
        var dy = sample.y - cy;
        if (sample.t - cluster.t1 > gap || dx * dx + dy * dy > radius * radius) {
          finalizeFixation();
          cluster = null;
        }
      }

      if (!cluster) {
        state.temporal.cluster = {
          sx: sample.x * weight,
          sy: sample.y * weight,
          sw: weight,
          t0: sample.t,
          t1: sample.t,
          i0: index
        };
      } else {
        cluster.sx += sample.x * weight;
        cluster.sy += sample.y * weight;
        cluster.sw += weight;
        cluster.t1 = sample.t;
      }
    }

    function recomputeFixations() {
      state.temporal.fixations = [];
      state.temporal.cluster = null;
      var samples = state.temporal.samples;
      for (var i = 0; i < samples.length; i++) fixationFeed(samples[i], i);
    }

    function trimTemporal() {
      var max = Math.max(200, Number(cfg.temporal.maxSamples) || 30000);
      var samples = state.temporal.samples;
      if (samples.length <= max + 500) return;
      var drop = samples.length - max;
      samples.splice(0, drop);
      state.temporal.appliedIndex = Math.max(0, state.temporal.appliedIndex - drop);
      recomputeFixations();
    }

    function temporalRecord(sample, stamp) {
      var t = state.temporal;
      if (!t.enabled) return null;
      if (t.t0 === null) t.t0 = stamp;
      var rel = Math.max(0, stamp - t.t0);
      var last = t.samples.length ? t.samples[t.samples.length - 1] : null;
      if (last && rel < last.t) rel = last.t;

      var rec = {
        t: rel,
        x: Math.round(sample.x),
        y: Math.round(sample.y),
        value: Math.max(1, Math.round(sample.value))
      };
      t.samples.push(rec);
      fixationFeed(rec, t.samples.length - 1);
      trimTemporal();

      if (t.active && t.follow) {
        t.playhead = rel;
        scheduleTemporalUI();
        schedulePathRender();
      } else if (t.visible) {
        scheduleTemporalUI();
        schedulePathRender();
      }
      return rec;
    }

    function recordObservedPoint(data) {
      var t = state.temporal;
      if (!t.enabled) return;
      var elapsed = Math.max(0, nowMs() - sessionClock);
      var scroll = scrollPos();
      var point = {
        id: ++t.pointSequence,
        timestamp: new Date().toISOString(),
        sessionMs: elapsed,
        intervalMs: null,
        viewportX: data.x,
        viewportY: data.y,
        scrollX: scroll.x,
        scrollY: scroll.y,
        documentX: data.x + scroll.x,
        documentY: data.y + scroll.y
      };
      if (lastObservedPoint) {
        lastObservedPoint.intervalMs = Math.max(0, elapsed - lastObservedPoint.sessionMs);
      }
      lastObservedPoint = point;
      t.points.push(point);
      var max = Math.max(200, Number(cfg.temporal.maxSamples) || 30000);
      if (t.points.length > max + 500) {
        var drop = t.points.length - max;
        t.points.splice(0, drop);
        t.droppedPoints += drop;
      }
      if (t.points.length === 1) syncControls();
    }

    async function importGazeCSV(text, filename) {
      if (state.destroyed || !cfg.temporal.enabled) throw new Error('El registro temporal no está disponible.');
      var request = ++csvLoadId;
      if (typeof text !== 'string' || text.length > 50 * 1024 * 1024) throw new Error('El CSV debe ser texto de hasta 50 MB.');
      // Parser de CSV con BOM, campos entre comillas y saltos de línea CRLF/LF.
      var rows = [], row = [], field = '', quoted = false, closed = false;
      text = text.replace(/^\uFEFF/, '');
      for (var i = 0; i <= text.length; i++) {
        var char = text[i];
        if (quoted) {
          if (char === undefined) throw new Error('El CSV tiene comillas sin cerrar.');
          if (char === '"') {
            if (text[i + 1] === '"') { field += '"'; i++; }
            else { quoted = false; closed = true; }
          } else field += char;
        } else if (char === ',' || char === '\r' || char === '\n' || char === undefined) {
          row.push(field); field = ''; closed = false;
          if (char !== ',') {
            if (row.some(function (value) { return value !== ''; })) rows.push(row);
            row = [];
            if (char === '\r' && text[i + 1] === '\n') i++;
            if (rows.length > 100001) throw new Error('El CSV supera el límite de 100 000 puntos.');
          }
        } else if (char === '"' && field === '' && !closed) quoted = true;
        else {
          if (closed || char === '"') throw new Error('El CSV tiene un campo mal formado.');
          field += char;
        }
      }
      if (rows.length < 2) throw new Error('El CSV no contiene puntos observados.');
      var headers = rows.shift();
      var required = ['Sesion_inicio_UTC', 'Punto', 'Fecha_UTC', 'Tiempo_sesion_ms',
        'Intervalo_siguiente_ms', 'X_viewport', 'Y_viewport', 'Scroll_X', 'Scroll_Y',
        'X_documento', 'Y_documento', 'Modo_heatmap', 'Puntos_descartados'];
      if (new Set(headers).size !== headers.length || required.some(function (key) { return headers.indexOf(key) < 0; })) {
        throw new Error('Usa el CSV de puntos del eye tracking, no el CSV de casos de prueba.');
      }
      var mode, startedAt, dropped;
      var points = rows.map(function (values, index) {
        function value(key) { return values[headers.indexOf(key)]; }
        function number(key) {
          var raw = value(key);
          if (!raw || !raw.trim() || !Number.isFinite(Number(raw))) throw new Error('Número inválido en la fila ' + (index + 2) + ': ' + key);
          return Number(raw);
        }
        if (values.length !== headers.length) throw new Error('Cantidad de columnas inválida en la fila ' + (index + 2));
        var rowMode = value('Modo_heatmap');
        var rowStart = value('Sesion_inicio_UTC');
        var rowDropped = number('Puntos_descartados');
        if (!/^(document|viewport)$/.test(rowMode) || !Number.isFinite(Date.parse(rowStart)) ||
            !Number.isFinite(Date.parse(value('Fecha_UTC'))) || !Number.isInteger(rowDropped) || rowDropped < 0) {
          throw new Error('Metadatos inválidos en la fila ' + (index + 2));
        }
        if (index === 0) { mode = rowMode; startedAt = rowStart; dropped = rowDropped; }
        if (mode !== rowMode || startedAt !== rowStart || dropped !== rowDropped) throw new Error('El CSV mezcla sesiones o modos diferentes.');
        var point = {
          id: number('Punto'), timestamp: value('Fecha_UTC'), sessionMs: number('Tiempo_sesion_ms'),
          intervalMs: value('Intervalo_siguiente_ms') === '' ? null : number('Intervalo_siguiente_ms'),
          viewportX: number('X_viewport'), viewportY: number('Y_viewport'),
          scrollX: number('Scroll_X'), scrollY: number('Scroll_Y'),
          documentX: number('X_documento'), documentY: number('Y_documento')
        };
        if (!Number.isInteger(point.id) || point.id < 1 || point.sessionMs < 0 || point.intervalMs < 0 ||
            [point.viewportX, point.viewportY, point.documentX, point.documentY].some(function (coordinate) { return Math.abs(coordinate) > 100000; })) {
          throw new Error('Punto fuera de rango en la fila ' + (index + 2));
        }
        return point;
      });
      var first = points[0], last = points[points.length - 1];
      var samples = [];
      points.forEach(function (point, index) {
        var next = points[index + 1];
        if (next && (next.sessionMs < point.sessionMs || next.id <= point.id)) throw new Error('Los puntos deben estar ordenados por tiempo y número.');
        if (point.intervalMs !== null && (!next || Math.abs(point.intervalMs - (next.sessionMs - point.sessionMs)) > 0.01)) {
          throw new Error('El intervalo de un punto no coincide con el siguiente.');
        }
        if (point.intervalMs > 0) samples.push({
          t: next.sessionMs - first.sessionMs,
          x: Math.round(mode === 'document' ? point.documentX : point.viewportX),
          y: Math.round(mode === 'document' ? point.documentY : point.viewportY),
          value: Math.max(1, Math.min(Math.round(point.intervalMs), cfg.heatmap.maxValueMs))
        });
      });
      await ensureHeatmap();
      if (state.destroyed || request !== csvLoadId) throw new Error('Importación cancelada.');
      var liveMode = state.temporal.imported ? state.temporal.imported.liveMode : heatMode();
      temporalClear();
      var t = state.temporal;
      t.imported = { name: filename || 'CSV importado', mode: mode, startedAt: startedAt,
        startMs: first.sessionMs, duration: last.sessionMs - first.sessionMs, liveMode: liveMode };
      cfg.heatmap.mode = mode;
      t.points = points;
      t.pointSequence = last.id;
      t.droppedPoints = dropped;
      t.samples = samples;
      recomputeFixations();
      state.heat.visible = true;
      applyHeat();
      heatRebuild(samples.length);
      t.appliedIndex = samples.length;
      openTemporal();
      return controller.temporal.getState();
    }

    function openCSVPicker() {
      var input = document.getElementById(IDS.csvFile);
      if (!input) {
        input = document.createElement('input');
        input.id = IDS.csvFile;
        input.type = 'file';
        input.accept = '.csv,text/csv';
        input.hidden = true;
        input.addEventListener('change', async function () {
          var file = input.files[0]; input.value = '';
          if (!file) return;
          var status = document.querySelector('[data-eyeheat-import-status]');
          var request = ++csvLoadId;
          try {
            if (file.size > 50 * 1024 * 1024) throw new Error('El CSV supera el límite de 50 MB.');
            if (state.temporal.points.length && !global.confirm('Importar reemplaza el registro actual. Descarga su CSV antes si quieres conservarlo. ¿Continuar?')) return;
            status.textContent = 'Importando CSV...';
            var text = await file.text();
            if (state.destroyed || request !== csvLoadId) return;
            await importGazeCSV(text, file.name);
            status.textContent = '';
          } catch (err) {
            if (!state.destroyed) status.textContent = err.message || 'No se pudo importar el CSV.';
          }
        });
        document.body.appendChild(input);
      }
      input.click();
    }

    function truncatedCluster(cutoff) {
      var cluster = state.temporal.cluster;
      if (!cluster || cluster.sw <= 0) return null;

      var samples = state.temporal.samples;
      var sx = 0;
      var sy = 0;
      var sw = 0;
      var t0 = null;
      var t1 = null;

      for (var i = cluster.i0 || 0; i < samples.length; i++) {
        var sample = samples[i];
        if (sample.t > cutoff) break;
        var weight = Math.max(1, Number(sample.value) || 1);
        sx += sample.x * weight;
        sy += sample.y * weight;
        sw += weight;
        if (t0 === null) t0 = sample.t;
        t1 = sample.t;
      }

      if (!sw || sw < Math.max(0, Number(cfg.temporal.fixationMinMs) || 0)) return null;
      return {
        x: sx / sw,
        y: sy / sw,
        start: t0 === null ? cluster.t0 : t0,
        end: t1 === null ? cluster.t1 : t1,
        duration: sw
      };
    }

    function provisionalFixation() {
      return truncatedCluster(Infinity);
    }

    function fixationCountAt(t) {
      if (t <= 0) return 0;
      var list = state.temporal.fixations;
      var lo = 0;
      var hi = list.length;
      while (lo < hi) {
        var mid = (lo + hi) >> 1;
        if (list[mid].start <= t) lo = mid + 1;
        else hi = mid;
      }
      return lo;
    }

    function pathZIndex() {
      return Math.min(2147483646, (Number(cfg.heatmap.zIndex) || 2147483000) + 1);
    }

    function ensurePath() {
      if (!cfg.temporal.enabled) return null;
      var svg = document.getElementById(IDS.path);
      if (svg) return svg;
      var parent = rootNode();
      svg = document.createElementNS(SVGNS, 'svg');
      svg.setAttribute('id', IDS.path);
      svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('preserveAspectRatio', 'none');
      parent.appendChild(svg);
      return svg;
    }

    function applyPathGeometry(svg, measure) {
      var dims = applyOverlayGeometry(svg, pathOrigin, measure, pathZIndex());
      svg.setAttribute('viewBox', '0 0 ' + dims.w + ' ' + dims.h);
      svg.setAttribute('width', String(dims.w));
      svg.setAttribute('height', String(dims.h));
      state.temporal.pathDims = { w: dims.w, h: dims.h };
      return dims;
    }

    function hidePath() {
      var svg = document.getElementById(IDS.path);
      if (!svg) return;
      svg.style.setProperty('display', 'none', 'important');
      clearNode(svg);
      state.temporal.pathDims = null;
    }

    function shouldShowPath() {
      var t = state.temporal;
      return t.enabled && t.pathVisible && t.visible &&
        !state.uiAllHidden && !state.controlsSuppressed && !state.destroyed;
    }

    function schedulePathRender() {
      var t = state.temporal;
      if (t.pathRaf || state.destroyed) return;
      t.pathRaf = requestAnimationFrame(function () {
        t.pathRaf = 0;
        renderPath();
      });
    }

    function renderPath() {
      var t = state.temporal;
      if (!shouldShowPath()) {
        hidePath();
        return;
      }

      var svg = ensurePath();
      if (!svg) return;

      if (!t.pathDims) applyPathGeometry(svg, true);
      svg.style.setProperty('display', 'block', 'important');

      var cutoff = t.active && !t.follow ? t.playhead : Infinity;
      var count = cutoff === Infinity ? t.fixations.length : fixationCountAt(cutoff);
      var current = truncatedCluster(cutoff);
      if (current && current.start > cutoff) current = null;
      if (cutoff <= 0) current = null;
      var total = count + (current ? 1 : 0);

      clearNode(svg);
      if (!total) return;

      var points = [];
      for (var i = 0; i < total; i++) points.push(
        Math.round((i < count ? t.fixations[i].x : current.x)) + ',' +
        Math.round((i < count ? t.fixations[i].y : current.y))
      );
      if (total > 1) {
        var line = document.createElementNS(SVGNS, 'polyline');
        line.setAttribute('class', 'eyeheat-path-line');
        line.setAttribute('points', points.join(' '));
        svg.appendChild(line);
      }

      var labels = Math.max(1, Number(cfg.temporal.maxLabels) || 60);
      var stride = Math.max(1, Math.ceil(total / labels));
      var duration = Math.max(1, temporalDuration());

      for (var j = 0; j < total; j++) {
        var fixation = j < count ? t.fixations[j] : current;
        var radius = Math.max(7, Math.min(16, 6 + Math.sqrt(Math.max(1, fixation.duration)) / 3));
        var hue = Math.round(210 - 210 * Math.min(1, fixation.start / duration));

        var dot = document.createElementNS(SVGNS, 'circle');
        dot.setAttribute('class', 'eyeheat-path-dot');
        dot.setAttribute('cx', String(Math.round(fixation.x)));
        dot.setAttribute('cy', String(Math.round(fixation.y)));
        dot.setAttribute('r', radius.toFixed(1));
        dot.setAttribute('style', 'fill:hsl(' + hue + ',78%,48%)');
        svg.appendChild(dot);

        if (j % stride === 0 || j === total - 1) {
          var label = document.createElementNS(SVGNS, 'text');
          label.setAttribute('class', 'eyeheat-path-label');
          label.setAttribute('x', String(Math.round(fixation.x)));
          label.setAttribute('y', String(Math.round(fixation.y)));
          label.textContent = String(j + 1);
          svg.appendChild(label);
        }
      }
    }

    function ensureTemporal() {
      if (state.destroyed || !cfg.temporal.enabled) return null;
      var panel = document.getElementById(IDS.temporal);
      if (panel) return panel;

      panel = document.createElement('div');
      panel.id = IDS.temporal;
      panel.setAttribute('role', 'group');
      panel.setAttribute('aria-label', 'Línea temporal de la mirada');

      function makeButton(action, text, title, ariaLabel) {
        var button = document.createElement('button');
        button.type = 'button';
        button.dataset.eyeheatTemporal = action;
        button.textContent = text;
        if (title) button.title = title;
        if (ariaLabel) button.setAttribute('aria-label', ariaLabel);
        panel.appendChild(button);
        return button;
      }

      makeButton('play', '▶', 'Reproducir / pausar', 'Reproducir');

      var clock = document.createElement('span');
      clock.className = 'eyeheat-temporal-clock';
      clock.dataset.eyeheatClock = '';
      clock.textContent = '00:00';
      panel.appendChild(clock);

      var slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '1';
      slider.step = '1';
      slider.value = '0';
      slider.dataset.eyeheatSlider = '';
      slider.setAttribute('aria-label', 'Línea temporal');
      panel.appendChild(slider);

      var duration = document.createElement('span');
      duration.className = 'eyeheat-temporal-duration';
      duration.dataset.eyeheatDuration = '';
      duration.textContent = '00:00';
      panel.appendChild(duration);

      makeButton('speed', '1×', 'Cambiar velocidad');

      var pathButton = makeButton('path', 'Ruta', 'Mostrar u ocultar la ruta de fijaciones');
      pathButton.setAttribute('aria-pressed', 'true');

      makeButton('live', 'Ahora', 'Volver al final y seguir en vivo');
      makeButton('close', '×', 'Cerrar', 'Cerrar panel');
      var source = document.createElement('span');
      source.dataset.eyeheatSource = '';
      panel.appendChild(source);
      var point = document.createElement('span');
      point.dataset.eyeheatPoint = '';
      panel.appendChild(point);

      document.body.appendChild(panel);

      panel.addEventListener('input', onTemporalInput);
      syncTemporalPanel();
      return panel;
    }

    function onTemporalInput(event) {
      var target = event.target;
      if (!target || !target.matches || !target.matches('[data-eyeheat-slider]')) return;
      event.stopPropagation();
      controller.temporal.seek(Number(target.value) || 0);
    }

    function scheduleTemporalUI() {
      var t = state.temporal;
      if (t.uiRaf || state.destroyed) return;
      t.uiRaf = requestAnimationFrame(function () {
        t.uiRaf = 0;
        syncTemporalPanel();
      });
    }

    function syncTemporalPanel() {
      var panel = document.getElementById(IDS.temporal);
      var t = state.temporal;
      if (!panel) return;

      var open = t.visible && !state.uiAllHidden && !state.controlsSuppressed && !state.destroyed;
      panel.classList.toggle('eyeheat-open', open);
      if (!open) return;
      var dock = document.getElementById(IDS.controls);
      var bottom = dock && dock.getBoundingClientRect().height
        ? Math.max(16, global.innerHeight - dock.getBoundingClientRect().top + 8) : 16;
      panel.style.bottom = bottom + 'px';
      panel.style.maxHeight = 'calc(100dvh - ' + (bottom + 16) + 'px)';

      var duration = temporalDuration();
      var playhead = t.active ? Math.min(t.playhead, duration) : duration;
      var slider = panel.querySelector('[data-eyeheat-slider]');
      var clock = panel.querySelector('[data-eyeheat-clock]');
      var durationEl = panel.querySelector('[data-eyeheat-duration]');
      var play = panel.querySelector('[data-eyeheat-temporal="play"]');
      var speed = panel.querySelector('[data-eyeheat-temporal="speed"]');
      var path = panel.querySelector('[data-eyeheat-temporal="path"]');

      if (slider) {
        slider.max = String(Math.max(1, Math.round(duration)));
        slider.value = String(Math.max(0, Math.round(playhead)));
      }
      if (clock) clock.textContent = t.imported ? formatDuration(playhead) : formatTime(playhead);
      if (durationEl) durationEl.textContent = t.imported ? formatDuration(duration) : formatTime(duration);
      var live = panel.querySelector('[data-eyeheat-temporal="live"]');
      live.textContent = t.imported ? 'Volver en vivo' : 'Ahora';
      var source = panel.querySelector('[data-eyeheat-source]');
      var pointInfo = panel.querySelector('[data-eyeheat-point]');
      source.hidden = pointInfo.hidden = !t.imported;
      if (t.imported) {
        source.textContent = t.imported.name + ' | ' + t.points.length + ' puntos | ' + t.imported.mode +
          (t.droppedPoints ? ' | ' + t.droppedPoints + ' puntos anteriores descartados' : '') +
          ' | Sobre la página actual; usa el tamaño y contenido originales.';
        var low = 0, high = t.points.length;
        while (low < high) {
          var mid = (low + high) >> 1;
          if (t.points[mid].sessionMs <= t.imported.startMs + playhead) low = mid + 1;
          else high = mid;
        }
        var selected = t.points[Math.max(0, low - 1)];
        pointInfo.textContent = 'Punto ' + selected.id + ' | x: ' + (t.imported.mode === 'document' ? selected.documentX : selected.viewportX) +
          ', y: ' + (t.imported.mode === 'document' ? selected.documentY : selected.viewportY) +
          ' | Tiempo de sesión: ' + formatDuration(selected.sessionMs) + ' | Intervalo siguiente: ' +
          (selected.intervalMs === null ? 'Sin dato' : formatDuration(selected.intervalMs));
      }
      if (play) {
        play.textContent = t.playing ? '❚❚' : '▶';
        play.setAttribute('aria-label', t.playing ? 'Pausar' : 'Reproducir');
      }
      if (speed) speed.textContent = t.speed + '×';
      if (path) path.setAttribute('aria-pressed', String(!!t.pathVisible));
    }

    function cancelTemporalRaf() {
      var t = state.temporal;
      if (t.raf) {
        cancelAnimationFrame(t.raf);
        t.raf = 0;
      }
      if (t.uiRaf) {
        cancelAnimationFrame(t.uiRaf);
        t.uiRaf = 0;
      }
    }

    function temporalClear() {
      var t = state.temporal;
      if (t.imported) {
        cfg.heatmap.mode = t.imported.liveMode;
        t.imported = null;
        sessionClock = nowMs();
        sessionStartedAt = new Date().toISOString();
      }
      cancelTemporalRaf();
      t.samples = [];
      t.points = [];
      t.pointSequence = 0;
      t.droppedPoints = 0;
      lastObservedPoint = null;
      t.fixations = [];
      t.cluster = null;
      t.t0 = null;
      t.playhead = 0;
      t.appliedIndex = 0;
      t.playing = false;
      t.follow = true;
      lastGaze = null;
      lastClock = 0;
      if (state.heat.instance) {
        state.heat.instance.setData({
          data: [],
          max: cfg.heatmap.maxValueMs,
          min: 0
        });
      }
      renderPath();
      syncTemporalPanel();
      syncControls();
      if (state.heat.visible) applyHeat();
    }

    function openTemporal() {
      var t = state.temporal;
      if (!t.enabled) return controller;
      t.visible = true;
      t.active = true;
      t.playing = false;
      t.follow = true;
      if (!t.pathInitialized) {
        t.pathVisible = !!cfg.temporal.showPath;
        t.pathInitialized = true;
      }
      ensureTemporal();
      var duration = temporalDuration();
      t.playhead = duration;
      heatSeek(duration);
      renderPath();
      syncTemporalPanel();
      syncControls();
      if (cfg.temporal.autoPlay && duration > 0) playTemporal();
      return controller;
    }

    function closeTemporal() {
      var t = state.temporal;
      if (!t.enabled) return controller;
      t.playing = false;
      cancelTemporalRaf();
      t.visible = false;
      t.active = false;
      t.follow = true;
      var duration = temporalDuration();
      t.playhead = duration;
      heatSeek(duration);
      renderPath();
      syncTemporalPanel();
      syncControls();
      return controller;
    }

    function playTemporal() {
      var t = state.temporal;
      if (!t.enabled || !t.visible) return controller;
      var duration = temporalDuration();
      if (duration <= 0) return controller;
      if (t.playhead >= duration - 0.5) {
        t.playhead = 0;
        heatSeek(0);
      }
      t.follow = false;
      t.playing = true;
      t.lastFrame = nowMs();
      cancelTemporalRaf();
      t.raf = requestAnimationFrame(tickTemporal);
      renderPath();
      syncTemporalPanel();
      return controller;
    }

    function pauseTemporal() {
      var t = state.temporal;
      t.playing = false;
      cancelTemporalRaf();
      if (t.playhead >= temporalDuration() - 0.5) t.follow = true;
      syncTemporalPanel();
      return controller;
    }

    function tickTemporal(now) {
      var t = state.temporal;
      if (!t.playing || !t.active || state.destroyed) {
        t.playing = false;
        t.raf = 0;
        syncTemporalPanel();
        return;
      }

      var dt = Math.max(0, now - t.lastFrame);
      t.lastFrame = now;
      var duration = temporalDuration();
      var next = t.playhead + dt * t.speed;
      if (next >= duration) next = duration;

      t.playhead = next;
      heatSeek(next);
      renderPath();
      syncTemporalPanel();

      if (next >= duration) {
        t.raf = 0;
        t.playing = false;
        t.follow = true;
        t.playhead = duration;
        heatSeek(duration);
        renderPath();
        syncTemporalPanel();
      } else {
        t.raf = requestAnimationFrame(tickTemporal);
      }
    }

    function seekTemporal(ms) {
      var t = state.temporal;
      if (!t.enabled) return controller;
      t.playing = false;
      cancelTemporalRaf();
      var duration = temporalDuration();
      var target = Math.min(Math.max(0, Number(ms) || 0), duration);
      t.playhead = target;
      t.follow = target >= duration - 0.5;
      heatSeek(target);
      renderPath();
      syncTemporalPanel();
      return controller;
    }

    function toLiveTemporal() {
      var t = state.temporal;
      if (!t.enabled) return controller;
      if (t.imported) temporalClear();
      t.playing = false;
      cancelTemporalRaf();
      var duration = temporalDuration();
      t.playhead = duration;
      t.follow = true;
      heatSeek(duration);
      renderPath();
      syncTemporalPanel();
      return controller;
    }

    function setSpeedTemporal(value) {
      var speed = Math.max(0.1, Number(value) || 1);
      state.temporal.speed = speed;
      syncTemporalPanel();
      return speed;
    }

    function cycleSpeedTemporal() {
      var t = state.temporal;
      var index = speeds.indexOf(t.speed);
      t.speed = speeds[(index + 1) % speeds.length];
      syncTemporalPanel();
      return t.speed;
    }

    function showPathTemporal(visible) {
      var t = state.temporal;
      t.pathVisible = !!visible;
      t.pathInitialized = true;
      renderPath();
      syncTemporalPanel();
      return t.pathVisible;
    }

    function getFixations() {
      var t = state.temporal;
      var out = [];
      for (var i = 0; i < t.fixations.length; i++) {
        var f = t.fixations[i];
        out.push({
          order: i + 1,
          x: f.x,
          y: f.y,
          start: f.start,
          end: f.end,
          duration: f.duration
        });
      }
      var current = provisionalFixation();
      if (current) {
        out.push({
          order: out.length + 1,
          x: current.x,
          y: current.y,
          start: current.start,
          end: current.end,
          duration: current.duration
        });
      }
      return out;
    }

    // -------------------------------------------------------------------- badge

    function ensureBadge() {
      if (!cfg.ui.showBadge) return null;
      var el = document.getElementById(IDS.badge);
      if (!el) {
        el = document.createElement('div');
        el.id = IDS.badge;
        el.setAttribute('role', 'status');
        el.setAttribute('aria-live', 'polite');
        document.body.appendChild(el);
      }
      return el;
    }

    function dismissBadge() {
      clearTimeout(badgeTimer);
      badgeTimer = 0;
      var el = document.getElementById(IDS.badge);
      if (el) el.classList.remove('eyeheat-visible');
    }

    function setBadge(text, autoHideMs) {
      if (!cfg.ui.showBadge || state.badgeSuppressed || state.uiAllHidden) return;
      var el = ensureBadge();
      if (!el) return;
      el.textContent = text;
      el.classList.add('eyeheat-visible');
      clearTimeout(badgeTimer);
      var delay = typeof autoHideMs === 'number' ? autoHideMs : cfg.ui.badgeTimeoutMs;
      if (delay > 0) {
        badgeTimer = setTimeout(dismissBadge, delay);
      }
    }

    function updateCalibrationBadge() {
      if (state.destroyed || !cfg.ui.showBadge || state.badgeSuppressed || state.uiAllHidden) return;
      if (state.cal.target <= 0 || !state.cal.active) return;
      if (!state.cal.hasPrediction) {
        setBadge('Preparando el seguimiento de mirada…');
        return;
      }
      var count = Math.min(state.cal.clicks, state.cal.target);
      setBadge('Calibrando automáticamente · ' + count + '/' + state.cal.target);
    }

    // ----------------------------------------------------------------- controls

    function zoomPNG(value) {
      var viewer = document.getElementById(IDS.viewer);
      if (!viewer) return;
      var image = viewer.querySelector('img');
      if (image.hidden) return;
      var stage = viewer.querySelector('.eyeheat-viewer-stage');
      if (value === 'fit') {
        value = Math.min(1, (stage.clientWidth - 32) / image.naturalWidth,
          (stage.clientHeight - 32) / image.naturalHeight);
      }
      pngZoom = Math.min(8, Math.max(0.01, Number(value) || 1));
      image.style.width = Math.max(1, Math.round(image.naturalWidth * pngZoom)) + 'px';
      viewer.querySelector('output').textContent = Math.round(pngZoom * 100) + '%';
    }

    function openPNGViewer() {
      if (state.destroyed) return;
      var viewer = document.getElementById(IDS.viewer);
      if (!viewer) {
        viewer = document.createElement('dialog');
        viewer.id = IDS.viewer;
        viewer.setAttribute('aria-labelledby', 'eyeheat-viewer-title');
        viewer.innerHTML = '<header><h2 id="eyeheat-viewer-title">Visor de PNG</h2>' +
          '<button type="button" data-eyeheat-viewer="close" autofocus>Cerrar</button></header>' +
          '<div class="eyeheat-viewer-tools"><label for="eyeheat-png-file">Archivo PNG</label>' +
          '<input id="eyeheat-png-file" type="file" accept="image/png,.png">' +
          '<button type="button" data-eyeheat-viewer="out" aria-label="Reducir zoom" disabled>-</button>' +
          '<output aria-label="Nivel de zoom">100%</output>' +
          '<button type="button" data-eyeheat-viewer="in" aria-label="Ampliar zoom" disabled>+</button>' +
          '<button type="button" data-eyeheat-viewer="fit" disabled>Ajustar</button>' +
          '<button type="button" data-eyeheat-viewer="actual" disabled>100%</button></div>' +
          '<p role="status" aria-live="polite">Selecciona un PNG para visualizarlo.</p>' +
          '<div class="eyeheat-viewer-stage" tabindex="0" role="region" aria-label="Imagen PNG; desplázate para explorar">' +
          '<img hidden alt="PNG importado con la página y el mapa de calor"></div>' +
          '<p>Imagen estática. No recupera los puntos ni permite reproducir la mirada. No se registran puntos mientras este visor está abierto.</p>';
        viewer.querySelector('input').addEventListener('change', async function (event) {
          var file = event.target.files[0];
          event.target.value = '';
          if (!file) return;
          var request = ++pngLoadId;
          var status = viewer.querySelector('[role="status"]');
          var url = null;
          status.textContent = 'Abriendo imagen...';
          try {
            if (file.size > 50 * 1024 * 1024) throw new Error('El PNG supera el límite de 50 MB.');
            var signature = new Uint8Array(await file.slice(0, 8).arrayBuffer());
            if (![137, 80, 78, 71, 13, 10, 26, 10].every(function (byte, i) { return signature[i] === byte; })) {
              throw new Error('El archivo seleccionado no es un PNG válido.');
            }
            url = URL.createObjectURL(file);
            var decoded = new Image();
            decoded.src = url;
            await decoded.decode();
            if (state.destroyed || request !== pngLoadId || !viewer.open) return;
            var image = viewer.querySelector('img');
            var previousURL = pngURL;
            image.src = url;
            image.hidden = false;
            pngURL = url;
            url = null;
            if (previousURL) URL.revokeObjectURL(previousURL);
            status.textContent = file.name + ' | ' + decoded.naturalWidth + ' × ' + decoded.naturalHeight + ' px';
            viewer.querySelectorAll('[data-eyeheat-viewer]').forEach(function (button) { button.disabled = false; });
            var stage = viewer.querySelector('.eyeheat-viewer-stage');
            stage.scrollTo(0, 0);
            await image.decode();
            if (!state.destroyed && request === pngLoadId && viewer.open) zoomPNG('fit');
          } catch (err) {
            if (!state.destroyed && request === pngLoadId && viewer.open) {
              status.textContent = err.message || 'No se pudo abrir el PNG.';
            }
          } finally {
            if (url) URL.revokeObjectURL(url);
          }
        });
        viewer.addEventListener('close', function () {
          pngLoadId++;
          lastGaze = null;
          lastObservedPoint = null;
        });
        viewer.addEventListener('keydown', function (event) { event.stopPropagation(); });
        document.body.appendChild(viewer);
      }
      if (!viewer.open) viewer.showModal();
      lastGaze = null;
      lastObservedPoint = null;
    }

    function ensureControls() {
      if (state.destroyed) return null;
      var dock = document.getElementById(IDS.controls);
      if (dock) return dock;
      dock = document.createElement('div');
      dock.id = IDS.controls;
      dock.setAttribute('role', 'group');
      dock.setAttribute('aria-label', 'Controles de eye tracking');

      var items = [
        ['camera', 'Cámara', 'Mostrar u ocultar la cámara flotante'],
        ['heatmap', 'Heatmap', 'Mostrar u ocultar el mapa de calor']
      ];
      if (cfg.temporal.enabled) {
        items.push(['temporal', 'Tiempo', 'Línea temporal, reproducción y ruta de la mirada']);
        items.push(['csv', 'CSV', 'Descargar coordenadas y tiempos de cada punto observado']);
        items.push(['open-csv', 'Abrir CSV', 'Reconstruir el heatmap y reproducir los tiempos de un CSV']);
      }
      items.push(
        ['clear', 'Limpiar', 'Vaciar los datos del mapa de calor y de la sesión temporal'],
        ['export', 'PNG', 'Descargar la página con el mapa de calor superpuesto'],
        ['open-png', 'Abrir PNG', 'Visualizar un PNG local con zoom y desplazamiento']
      );

      items.forEach(function (item) {
        var button = document.createElement('button');
        button.type = 'button';
        button.dataset.eyeheatAction = item[0];
        button.textContent = item[1];
        button.title = item[2];
        dock.appendChild(button);
      });

      document.body.appendChild(dock);
      var importStatus = document.createElement('p');
      importStatus.dataset.eyeheatImportStatus = '';
      importStatus.setAttribute('role', 'status');
      dock.appendChild(importStatus);
      syncControls();
      return dock;
    }

    function syncControls() {
      var dock = document.getElementById(IDS.controls);
      if (!dock) return;
      var cameraButton = dock.querySelector('[data-eyeheat-action="camera"]');
      var heatButton = dock.querySelector('[data-eyeheat-action="heatmap"]');
      var temporalButton = dock.querySelector('[data-eyeheat-action="temporal"]');
      if (cameraButton) cameraButton.setAttribute('aria-pressed', String(!!state.camera.visible));
      if (heatButton) heatButton.setAttribute('aria-pressed', String(!!state.heat.visible));
      if (temporalButton) temporalButton.setAttribute('aria-pressed', String(!!state.temporal.visible));
      var csvButton = dock.querySelector('[data-eyeheat-action="csv"]');
      if (csvButton) csvButton.disabled = !state.temporal.points.length;
    }

    function handleAction(action) {
      if (action === 'camera') {
        controller.camera.toggle();
      } else if (action === 'heatmap') {
        controller.heatmap.toggle();
      } else if (action === 'temporal') {
        controller.temporal.toggle();
      } else if (action === 'clear') {
        controller.heatmap.clear();
      } else if (action === 'export') {
        controller.heatmap.exportPNG().catch(reportError);
      } else if (action === 'csv') {
        controller.temporal.exportCSV();
      } else if (action === 'open-png') {
        openPNGViewer();
      } else if (action === 'open-csv') {
        openCSVPicker();
      }
    }

    function handleTemporalAction(action) {
      if (action === 'play') {
        if (state.temporal.playing) controller.temporal.pause();
        else controller.temporal.play();
      } else if (action === 'speed') {
        controller.temporal.cycleSpeed();
      } else if (action === 'path') {
        controller.temporal.showPath(!state.temporal.pathVisible);
      } else if (action === 'live') {
        controller.temporal.toLive();
      } else if (action === 'close') {
        controller.temporal.hide();
      }
    }

    // -------------------------------------------------------------- input capture

    function isOurUI(target) {
      if (!target || !target.closest) return false;
      return !!target.closest('#' + IDS.controls + ', #' + IDS.badge + ', ' +
        '#' + IDS.heatmap + ', #' + IDS.temporal + ', #' + IDS.path + ', #' + IDS.viewer);
    }

    // Se registra antes de begin() para ejecutarse antes que el listener de
    // WebGazer y que los clics en los controles no contaminen la calibración.
    function uiClickCapture(event) {
      var target = event.target;
      if (!target || !target.closest) return;

      var viewer = document.getElementById(IDS.viewer);
      if (viewer && viewer.contains(target)) {
        event.stopImmediatePropagation();
        var viewerButton = target.closest('[data-eyeheat-viewer]');
        if (viewerButton && !viewerButton.disabled) {
          var viewerAction = viewerButton.getAttribute('data-eyeheat-viewer');
          if (viewerAction === 'close') viewer.close();
          if (viewerAction === 'in') zoomPNG(pngZoom * 1.25);
          if (viewerAction === 'out') zoomPNG(pngZoom / 1.25);
          if (viewerAction === 'fit') zoomPNG('fit');
          if (viewerAction === 'actual') zoomPNG(1);
        }
        return;
      }

      var dock = document.getElementById(IDS.controls);
      if (dock && dock.contains(target)) {
        // Cualquier clic dentro del dock (incluido el padding) queda aislado
        // del listener de calibración de WebGazer.
        event.preventDefault();
        event.stopImmediatePropagation();

        var actionEl = target.closest('[data-eyeheat-action]');
        if (actionEl) handleAction(actionEl.getAttribute('data-eyeheat-action'));
        return;
      }

      var panel = document.getElementById(IDS.temporal);
      if (panel && panel.contains(target)) {
        // No se hace preventDefault: el slider y el teclado deben conservar su
        // comportamiento nativo. Las acciones de los botones se delegan aquí
        // porque stopImmediatePropagation impide que lleguen al target.
        event.stopImmediatePropagation();
        var temporalEl = target.closest('[data-eyeheat-temporal]');
        if (temporalEl) handleTemporalAction(temporalEl.getAttribute('data-eyeheat-temporal'));
      }
    }

    function countingClickCapture(event) {
      if (state.destroyed || !state.cal.active || !state.cal.hasPrediction) return;
      if (isOurUI(event.target)) return;

      state.cal.clicks += 1;
      safeCall(cfg.onCalibrationProgress, [state.cal.clicks, state.cal.target]);
      updateCalibrationBadge();

      if (state.cal.clicks >= state.cal.target) {
        finishCalibration();
      }
    }

    function trainClickCapture(event) {
      if (state.destroyed) return;
      if (isOurUI(event.target)) return;
      var wg = global.webgazer;
      if (!wg) return;
      try {
        wg.recordScreenPosition(event.clientX, event.clientY, 'click');
      } catch (err) {
        reportError(err);
      }
    }

    function finishCalibration() {
      state.cal.active = false;

      if (cfg.calibration.clickOnlyAfterTarget && !cfg.calibration.persist && global.webgazer) {
        try {
          global.webgazer.removeMouseEventListeners();
          document.addEventListener('click', trainClickCapture, true);
          state.cal.switched = true;
        } catch (err) {
          reportError(err);
        }
      }

      setBadge('Calibración lista ✓', 1400);
      safeCall(cfg.onCalibrationComplete, [state.cal.clicks]);
    }

    // ------------------------------------------------------------------ hotkey

    function onKeydown(event) {
      if (!matchesHotkey(event, cfg.ui.hotkey)) return;
      if (isEditable(event.target)) return;
      event.preventDefault();
      if (state.uiAllHidden) {
        controller.showAll();
      } else {
        controller.hideAll();
      }
    }

    function onResize() {
      if (resizeRaf) return;
      resizeRaf = requestAnimationFrame(function () {
        resizeRaf = 0;
        if (state.destroyed) return;

        if (state.heat.instance) {
          if (!state.heat.visible) {
            state.heat.dirty = true;
          } else {
            applyHeat();
          }
        }

        if (shouldShowPath()) {
          var svg = document.getElementById(IDS.path);
          if (svg) {
            applyPathGeometry(svg, true);
            renderPath();
          }
        }
      });
    }

    function watchHeatmapSize() {
      if (typeof ResizeObserver === 'undefined') return;
      var observer = new ResizeObserver(onResize);
      if (document.documentElement) observer.observe(document.documentElement);
      if (document.body) observer.observe(document.body);
      cleanupFns.push(function () {
        observer.disconnect();
      });
    }

    // ---------------------------------------------------------------- gaze loop

    function onGaze(data, clock) {
      if (state.destroyed) return;
      if (state.temporal.imported) return;
      var viewer = document.getElementById(IDS.viewer);
      if (viewer && viewer.open) return;

      if (!state.cal.hasPrediction && data) {
        state.cal.hasPrediction = true;
        updateCalibrationBadge();
      }

      safeCall(cfg.onGaze, [data, clock]);

      if (!data || !Number.isFinite(data.x) || !Number.isFinite(data.y)) {
        lastGaze = null;
        lastObservedPoint = null;
        return;
      }

      if (!state.heat.instance && !cfg.temporal.enabled) return;
      if (!state.heat.visible && cfg.heatmap.pauseWhenHidden) {
        lastObservedPoint = null;
        return;
      }

      recordObservedPoint(data);

      var point;
      if (heatMode() === 'document') {
        var scroll = scrollPos();
        point = { x: data.x + scroll.x, y: data.y + scroll.y };
        var dims = state.heat.dims;
        if (dims) {
          point.x = Math.min(Math.max(point.x, 0), Math.max(0, dims.w - 1));
          point.y = Math.min(Math.max(point.y, 0), Math.max(0, dims.h - 1));
        }
      } else {
        point = { x: data.x, y: data.y };
      }

      var stamp = Number.isFinite(clock) ? clock : nowMs();
      var duration = lastGaze && Number.isFinite(clock) && Number.isFinite(lastClock)
        ? clock - lastClock
        : 0;

      if (lastGaze && duration > 0) {
        var sample = {
          x: lastGaze.x,
          y: lastGaze.y,
          value: Math.min(duration, cfg.heatmap.maxValueMs)
        };

        if (cfg.temporal.enabled) {
          var rec = temporalRecord(sample, stamp);
          var t = state.temporal;
          var liveHeat = !!state.heat.instance && (!t.active || t.follow);
          if (liveHeat && rec) {
            heatAddSample(rec);
            t.appliedIndex = t.samples.length;
            if (t.active) t.playhead = rec.t;
          }
        } else {
          heatAddSample(sample);
        }
      }

      lastGaze = point;
      lastClock = stamp;
    }

    // ------------------------------------------------------------------ start

    function applyPreBeginParams(wg) {
      wg.params.faceMeshSolutionPath = cfg.faceMeshSolutionPath;
      wg.saveDataAcrossSessions(!!cfg.calibration.persist);
      wg.params.showGazeDot = false;

      // Evita el flash del preview cuando la cámara arranca desactivada.
      wg.params.showVideo = state.camera.visible;
      wg.params.showFaceOverlay = state.camera.visible && state.camera.overlay;
      wg.params.showFaceFeedbackBox = state.camera.visible && state.camera.box;
    }

    async function doStart() {
      injectStyles();

      // El bloqueador de clics de la UI debe existir antes que begin().
      document.addEventListener('click', uiClickCapture, true);
      cleanupFns.push(function () {
        document.removeEventListener('click', uiClickCapture, true);
      });

      if (cfg.ui.showControls && !state.controlsSuppressed) ensureControls();
      if (cfg.ui.hotkey) {
        document.addEventListener('keydown', onKeydown, true);
        cleanupFns.push(function () {
          document.removeEventListener('keydown', onKeydown, true);
        });
      }

      try {
        if (!global.webgazer) {
          await loadScript(cfg.webgazerUrl);
        }
        if (!global.webgazer) throw new Error('eye-heatmap: WebGazer no está disponible');

        var wg = global.webgazer;
        applyPreBeginParams(wg);

        var alreadyReady = false;
        try { alreadyReady = !!wg.isReady(); } catch (err) { alreadyReady = false; }

        if (!alreadyReady) {
          await wg
            .setRegression(cfg.calibration.regression)
            .setTracker(cfg.calibration.tracker)
            .begin();
        }

        state.ready = true;
        state.started = true;
        if (sessionClock === null) {
          sessionClock = nowMs();
          sessionStartedAt = new Date().toISOString();
        }

        wg.showPredictionPoints(false);
        wg.setGazeListener(onGaze);

        // Se registra después de begin(): WebGazer ya guardó la muestra del clic
        // cuando este listener cuenta, así el clic número N también entrena.
        document.addEventListener('click', countingClickCapture, true);
        cleanupFns.push(function () {
          document.removeEventListener('click', countingClickCapture, true);
        });

        state.cal.active = state.cal.target > 0;

        applyCamera();

        if (cfg.heatmap.enabled) {
          try {
            await ensureHeatmap();
            state.heat.visible = true;
            applyHeat();
          } catch (err) {
            state.heat.visible = false;
            reportError(err);
          }
        }

        window.addEventListener('resize', onResize, { passive: true });
        cleanupFns.push(function () {
          window.removeEventListener('resize', onResize);
        });
        watchHeatmapSize();

        updateCalibrationBadge();
        safeCall(cfg.onReady, [controller]);
        return controller;
      } catch (err) {
        reportError(err);
        cleanup();
        // La revisión de archivos no necesita permiso de cámara.
        document.addEventListener('click', uiClickCapture, true);
        cleanupFns.push(function () { document.removeEventListener('click', uiClickCapture, true); });
        state.startPromise = null;
        if (activeInstance === controller) activeInstance = null;
        throw err;
      }
    }

    // ------------------------------------------------------------------- API

    var controller = {
      version: VERSION,

      start: function () {
        if (state.destroyed) return Promise.reject(new Error('eye-heatmap: instancia destruida'));
        if (state.startPromise) return state.startPromise;
        state.startPromise = doStart();
        return state.startPromise;
      },

      camera: {
        show: function () {
          state.camera.visible = true;
          applyCamera();
          return state.camera.visible;
        },
        hide: function () {
          state.camera.visible = false;
          applyCamera();
          return state.camera.visible;
        },
        toggle: function () {
          state.camera.visible = !state.camera.visible;
          applyCamera();
          return state.camera.visible;
        },
        isVisible: function () {
          return !!state.camera.visible;
        },
        setCorner: function (corner) {
          cfg.camera.corner = normalizeCorner(corner);
          var el = document.getElementById('webgazerVideoContainer');
          if (el) positionCamera(el);
          return cfg.camera.corner;
        },
        setSize: function (width, height) {
          cfg.camera.size = [Math.max(80, Number(width) || 240), Math.max(60, Number(height) || 180)];
          applyCamera();
          return cfg.camera.size.slice();
        },
        setFaceOverlay: function (visible) {
          state.camera.overlay = !!visible;
          applyCamera();
        },
        setFeedbackBox: function (visible) {
          state.camera.box = !!visible;
          applyCamera();
        }
      },

      heatmap: {
        show: function () {
          return ensureHeatmap()
            .then(function () {
              state.heat.visible = true;
              // Si el heatmap se creó después de acumular muestras (por ejemplo,
              // estaba desactivado al arrancar), se reconstruye el estado actual.
              if (cfg.temporal.enabled) {
                var cutoff = state.temporal.active && !state.temporal.follow
                  ? state.temporal.playhead
                  : temporalDuration();
                heatRebuild(sampleCountAt(cutoff));
                state.temporal.appliedIndex = sampleCountAt(cutoff);
              }
              applyHeat();
              return true;
            })
            .catch(function (err) {
              reportError(err);
              return false;
            });
        },
        hide: function () {
          state.heat.visible = false;
          if (cfg.heatmap.pauseWhenHidden) lastObservedPoint = null;
          applyHeat();
          return false;
        },
        toggle: function () {
          if (state.heat.visible) {
            controller.heatmap.hide();
            return Promise.resolve(false);
          }
          return controller.heatmap.show();
        },
        isVisible: function () {
          return !!state.heat.visible;
        },
        clear: function () {
          csvLoadId++;
          lastGaze = null;
          lastClock = 0;
          if (cfg.temporal.enabled) {
            temporalClear();
            return;
          }
          if (!state.heat.instance) return;
          state.heat.instance.setData({
            data: [],
            max: cfg.heatmap.maxValueMs,
            min: 0
          });
        },
        exportPNG: function (filename) {
          if (exportPromise) return exportPromise;
          if (!state.heat.instance || state.destroyed) return Promise.resolve(null);
          var button = document.querySelector('[data-eyeheat-action="export"]');
          if (button) {
            button.disabled = true;
            button.textContent = 'Exportando...';
          }
          exportPromise = (async function () {
            var dims = heatSize();
            var scroll = scrollPos();
            var vp = viewport();
            var source = document.querySelector('#' + IDS.heatmap + ' canvas');
            // Congelar el calor antes de la captura evita mezclar muestras posteriores.
            var heat = document.createElement('canvas');
            heat.width = source.width;
            heat.height = source.height;
            heat.getContext('2d').drawImage(source, 0, 0);
            var imported = state.temporal.imported;
            var sessionElapsed = imported ? imported.startMs + imported.duration :
              sessionClock === null ? 0 : Math.max(0, nowMs() - sessionClock);
            var startedAt = imported ? imported.startedAt : sessionStartedAt;
            var exportedAt = new Date().toISOString();
            var gazeDuration = temporalDuration();
            var gazeTime = state.temporal.active && !state.temporal.follow
              ? state.temporal.playhead : gazeDuration;
            var gazeSamples = state.temporal.samples.length;

            if (!global.html2canvas) await loadScript(cfg.html2canvasUrl);
            if (state.destroyed) throw new Error('eye-heatmap: instancia destruida');
            if (!global.html2canvas) throw new Error('eye-heatmap: html2canvas no está disponible');

            var canvas = await global.html2canvas(document.documentElement, {
              width: dims.w,
              height: dims.h,
              x: heatMode() === 'viewport' ? scroll.x : 0,
              y: heatMode() === 'viewport' ? scroll.y : 0,
              windowWidth: vp.w,
              windowHeight: vp.h,
              scrollX: scroll.x,
              scrollY: scroll.y,
              scale: 1,
              backgroundColor: '#ffffff',
              useCORS: true,
              logging: false,
              ignoreElements: function (el) {
                return el.id.indexOf('eyeheat-') === 0 ||
                  el.id.indexOf('webgazer') === 0 ||
                  el.hasAttribute('data-eyeheat-anchor-layer') ||
                  el.hasAttribute('data-eyeheat-anchor-path');
              }
            });
            var context = canvas.getContext('2d');
            // La captura puede dejar una traslación aplicada al recortar el viewport.
            context.setTransform(1, 0, 0, 1, 0, 0);
            context.drawImage(heat, 0, 0);
            var lines = [];
            context.font = '12px sans-serif';
            function reportLine(text) {
              var line = '';
              Array.from(text).forEach(function (character) {
                if (line && context.measureText(line + character).width > canvas.width - 32) {
                  lines.push(line);
                  line = '';
                }
                line += character;
              });
              lines.push(line);
            }
            reportLine('Exportado (UTC): ' + exportedAt);
            reportLine('Inicio de sesión (UTC): ' + (startedAt || 'Sin iniciar'));
            if (imported) reportLine('CSV: ' + imported.name + ' | Primer punto en sesión: ' + formatDuration(imported.startMs));
            reportLine('Tiempo de sesión: ' + formatDuration(sessionElapsed));
            if (cfg.temporal.enabled) {
              reportLine('Mirada: ' + gazeSamples + ' muestras | Duración registrada: ' + formatDuration(gazeDuration));
              reportLine('Heatmap hasta: ' + formatDuration(gazeTime) + ' desde la primera muestra registrada');
            } else {
              reportLine('Registro temporal de mirada desactivado.');
            }
            var report = document.createElement('canvas');
            report.width = canvas.width;
            report.height = canvas.height + 72 + lines.length * 19;
            var reportContext = report.getContext('2d');
            reportContext.fillStyle = '#f4f7fb';
            reportContext.fillRect(0, 0, report.width, report.height);
            reportContext.drawImage(canvas, 0, 0);
            reportContext.fillStyle = '#172033';
            reportContext.font = 'bold 16px sans-serif';
            reportContext.fillText('Resumen temporal de la sesión', 16, canvas.height + 30, report.width - 32);
            reportContext.font = '12px sans-serif';
            lines.forEach(function (line, index) {
              reportContext.fillText(line, 16, canvas.height + 56 + index * 19);
            });
            var url = report.toDataURL('image/png');
            var link = document.createElement('a');
            link.href = url;
            link.download = filename || 'heatmap.png';
            document.body.appendChild(link);
            link.click();
            link.remove();
            return url;
          })().finally(function () {
            exportPromise = null;
            if (button) {
              button.disabled = false;
              button.textContent = 'PNG';
            }
          });
          return exportPromise;
        }
      },

      temporal: {
        show: function () {
          return openTemporal();
        },
        hide: function () {
          return closeTemporal();
        },
        toggle: function () {
          return state.temporal.visible ? closeTemporal() : openTemporal();
        },
        isVisible: function () {
          return !!state.temporal.visible;
        },
        isActive: function () {
          return !!state.temporal.active;
        },
        play: function () {
          return playTemporal();
        },
        pause: function () {
          return pauseTemporal();
        },
        togglePlay: function () {
          return state.temporal.playing ? pauseTemporal() : playTemporal();
        },
        isPlaying: function () {
          return !!state.temporal.playing;
        },
        seek: function (ms) {
          return seekTemporal(ms);
        },
        toStart: function () {
          return seekTemporal(0);
        },
        toLive: function () {
          return toLiveTemporal();
        },
        setSpeed: function (value) {
          return setSpeedTemporal(value);
        },
        cycleSpeed: function () {
          return cycleSpeedTemporal();
        },
        getSpeed: function () {
          return state.temporal.speed;
        },
        getDuration: function () {
          return temporalDuration();
        },
        getFixations: getFixations,
        importCSV: importGazeCSV,
        getPoints: function () {
          return state.temporal.points.map(function (point) { return Object.assign({}, point); });
        },
        exportCSV: function (filename) {
          var t = state.temporal;
          var rows = [['Sesion_inicio_UTC', 'Punto', 'Fecha_UTC', 'Tiempo_sesion_ms',
            'Intervalo_siguiente_ms', 'X_viewport', 'Y_viewport', 'Scroll_X', 'Scroll_Y',
            'X_documento', 'Y_documento', 'Modo_heatmap', 'Puntos_descartados']];
          t.points.forEach(function (point) {
            rows.push([t.imported ? t.imported.startedAt : sessionStartedAt, point.id, point.timestamp,
              point.sessionMs.toFixed(3), point.intervalMs === null ? '' : point.intervalMs.toFixed(3),
              point.viewportX, point.viewportY, point.scrollX, point.scrollY,
              point.documentX, point.documentY, heatMode(), t.droppedPoints]);
          });
          var csv = '\uFEFF' + rows.map(function (row) {
            return row.map(function (value) {
              return '"' + String(value === null ? '' : value).replace(/"/g, '""') + '"';
            }).join(',');
          }).join('\r\n');
          var url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
          var link = document.createElement('a');
          link.href = url;
          link.download = filename || 'eye-tracking-puntos.csv';
          document.body.appendChild(link);
          link.click();
          link.remove();
          setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
          return csv;
        },
        showPath: function (visible) {
          return showPathTemporal(visible);
        },
        togglePath: function () {
          return showPathTemporal(!state.temporal.pathVisible);
        },
        isPathVisible: function () {
          return !!state.temporal.pathVisible;
        },
        clear: function () {
          csvLoadId++;
          if (cfg.temporal.enabled) temporalClear();
          return controller;
        },
        getState: function () {
          var t = state.temporal;
          var provisional = t.cluster &&
            t.cluster.sw >= Math.max(0, Number(cfg.temporal.fixationMinMs) || 0) ? 1 : 0;
          return {
            visible: t.visible,
            active: t.active,
            playing: t.playing,
            follow: t.follow,
            pathVisible: t.pathVisible,
            speed: t.speed,
            duration: temporalDuration(),
            playhead: t.playhead,
            samples: t.samples.length,
            points: t.points.length,
            droppedPoints: t.droppedPoints,
            imported: t.imported ? Object.assign({}, t.imported) : null,
            fixations: t.fixations.length + provisional
          };
        }
      },

      pause: function () {
        lastGaze = null;
        lastObservedPoint = null;
        if (global.webgazer) global.webgazer.pause();
        return controller;
      },

      resume: function () {
        if (global.webgazer) {
          var result = global.webgazer.resume();
          if (result && typeof result.then === 'function') return result.then(function () { return controller; });
        }
        return controller;
      },

      resetCalibration: async function () {
        if (state.destroyed) return controller;

        if (state.cal.switched) {
          document.removeEventListener('click', trainClickCapture, true);
          state.cal.switched = false;
        }
        if (global.webgazer) {
          try {
            if (cfg.calibration.clickOnlyAfterTarget && !cfg.calibration.persist) {
              global.webgazer.addMouseEventListeners();
            }
          } catch (err) {
            reportError(err);
          }
          try {
            await global.webgazer.clearData();
          } catch (err) {
            reportError(err);
          }
        }

        state.cal.clicks = 0;
        state.cal.hasPrediction = false;
        state.cal.active = state.cal.target > 0;
        updateCalibrationBadge();
        return controller;
      },

      hideAll: function () {
        if (state.destroyed) return controller;
        if (!state.uiAllHidden) {
          state.prevVisibility = {
            camera: state.camera.visible,
            heat: state.heat.visible
          };
        }
        state.uiAllHidden = true;
        state.camera.visible = false;
        applyCamera();
        state.heat.visible = false;
        applyHeat();
        if (state.temporal.playing) pauseTemporal();
        dismissBadge();
        var dock = document.getElementById(IDS.controls);
        if (dock) dock.style.display = 'none';
        renderPath();
        syncTemporalPanel();
        return controller;
      },

      showAll: function () {
        if (state.destroyed) return Promise.resolve(controller);
        state.uiAllHidden = false;
        var prev = state.prevVisibility || {};
        state.camera.visible = prev.camera !== undefined ? !!prev.camera : !!cfg.camera.enabled;
        applyCamera();

        var dock = document.getElementById(IDS.controls);
        if (dock) {
          dock.style.display = state.controlsSuppressed ? 'none' : '';
        } else if (cfg.ui.showControls && !state.controlsSuppressed) {
          ensureControls();
        }

        updateCalibrationBadge();
        syncTemporalPanel();
        renderPath();

        var shouldShowHeat = prev.heat !== undefined ? !!prev.heat : !!cfg.heatmap.enabled;
        if (shouldShowHeat) {
          return controller.heatmap.show().then(function () { return controller; });
        }
        state.heat.visible = false;
        applyHeat();
        return Promise.resolve(controller);
      },

      hideBadge: function () {
        state.badgeSuppressed = true;
        dismissBadge();
        return controller;
      },

      showBadge: function () {
        state.badgeSuppressed = false;
        updateCalibrationBadge();
        return controller;
      },

      hideControls: function () {
        state.controlsSuppressed = true;
        var dock = document.getElementById(IDS.controls);
        if (dock) dock.style.display = 'none';
        syncTemporalPanel();
        renderPath();
        return controller;
      },

      showControls: function () {
        state.controlsSuppressed = false;
        var dock = ensureControls();
        if (dock) dock.style.display = '';
        syncControls();
        syncTemporalPanel();
        renderPath();
        return controller;
      },

      getState: function () {
        return {
          ready: state.ready,
          cameraVisible: state.camera.visible,
          heatmapVisible: state.heat.visible,
          heatmapMode: heatMode(),
          temporal: controller.temporal.getState(),
          calibration: {
            active: state.cal.active,
            clicks: state.cal.clicks,
            target: state.cal.target,
            hasPrediction: state.cal.hasPrediction,
            clickOnly: state.cal.switched
          }
        };
      },

      isDestroyed: function () {
        return state.destroyed;
      },

      destroy: function () {
        if (state.destroyed) return Promise.resolve();
        var wg = global.webgazer;

        cleanup();
        dismissBadge();

        if (wg) {
          try { wg.clearGazeListener(); } catch (err) { /* noop */ }
          try { wg.stopVideo(); } catch (err) { /* noop */ }
          try { wg.end(); } catch (err) { /* noop */ }
        }

        [IDS.heatmap, IDS.path, IDS.badge, IDS.controls, IDS.temporal, IDS.viewer, IDS.csvFile, IDS.styles].forEach(function (id) {
          var el = document.getElementById(id);
          if (el) el.remove();
        });

        state.destroyed = true;
        if (activeInstance === controller) activeInstance = null;
        return Promise.resolve();
      }
    };

    function cleanup() {
      csvLoadId++;
      pngLoadId++;
      if (pngURL) {
        URL.revokeObjectURL(pngURL);
        pngURL = null;
      }
      while (cleanupFns.length) {
        try { cleanupFns.pop()(); } catch (err) { /* noop */ }
      }
      clearTimeout(badgeTimer);
      badgeTimer = 0;
      if (resizeRaf) {
        cancelAnimationFrame(resizeRaf);
        resizeRaf = 0;
      }
      cancelTemporalRaf();
      if (state.temporal.pathRaf) {
        cancelAnimationFrame(state.temporal.pathRaf);
        state.temporal.pathRaf = 0;
      }
      document.removeEventListener('click', trainClickCapture, true);
    }

    activeInstance = controller;
    return controller;
  }

  function start(options) {
    return create(options).start();
  }

  global.EyeHeatmap = {
    version: VERSION,
    create: create,
    start: start,
    defaults: DEFAULTS
  };
})(typeof window !== 'undefined' ? window : this);
