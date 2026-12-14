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

  var VERSION = '1.0.0';

  var IDS = {
    badge: 'eyeheat-badge',
    controls: 'eyeheat-controls',
    heatmap: 'eyeheat-heatmap',
    styles: 'eyeheat-styles'
  };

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
      gradient: null          // opcional: {0.25:'blue', 0.55:'lime', ...}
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
    '#' + IDS.controls + ' button:focus-visible{outline:2px solid #fff;outline-offset:2px;}'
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
        dims: null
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

    var lastGaze = null;
    var lastClock = 0;
    var badgeTimer = 0;
    var resizeRaf = 0;
    var cleanupFns = [];
    var heatOrigin = { x: 0, y: 0 };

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
      return heatMode() === 'viewport' ? viewport() : documentSize();
    }

    function measureHeatOrigin(el, dims) {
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
      heatOrigin = { x: rect.left + scroll.x, y: rect.top + scroll.y };

      el.style.display = prevDisplay;
      el.style.visibility = prevVisibility;
    }

    function applyHeatGeometry(el, measure) {
      var mode = heatMode();
      var prevDisplay = el.style.display;

      // El overlay no debe contar para el tamaño del documento: si no, al
      // encoger la página su propia altura antigua impediría detectar el
      // cambio y dejaría espacio en blanco extra.
      if (mode === 'document') el.style.display = 'none';
      var dims = heatSize();
      if (mode === 'document') el.style.display = prevDisplay;

      if (mode === 'viewport') {
        heatOrigin = { x: 0, y: 0 };
        el.style.setProperty('position', 'fixed', 'important');
        el.style.setProperty('left', '0px', 'important');
        el.style.setProperty('top', '0px', 'important');
      } else {
        el.style.setProperty('position', 'absolute', 'important');
        if (measure) measureHeatOrigin(el, dims);
        el.style.setProperty('left', (-heatOrigin.x) + 'px', 'important');
        el.style.setProperty('top', (-heatOrigin.y) + 'px', 'important');
      }

      el.style.setProperty('width', dims.w + 'px', 'important');
      el.style.setProperty('height', dims.h + 'px', 'important');
      el.style.setProperty('z-index', String(cfg.heatmap.zIndex), 'important');
      return dims;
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

    function ensureControls() {
      if (state.destroyed) return null;
      var dock = document.getElementById(IDS.controls);
      if (dock) return dock;
      dock = document.createElement('div');
      dock.id = IDS.controls;
      dock.setAttribute('role', 'group');
      dock.setAttribute('aria-label', 'Controles de eye tracking');

      [
        ['camera', 'Cámara', 'Mostrar u ocultar la cámara flotante'],
        ['heatmap', 'Heatmap', 'Mostrar u ocultar el mapa de calor'],
        ['clear', 'Limpiar', 'Vaciar los datos del mapa de calor'],
        ['export', 'PNG', 'Descargar el mapa de calor como imagen']
      ].forEach(function (item) {
        var button = document.createElement('button');
        button.type = 'button';
        button.dataset.eyeheatAction = item[0];
        button.textContent = item[1];
        button.title = item[2];
        dock.appendChild(button);
      });

      document.body.appendChild(dock);
      syncControls();
      return dock;
    }

    function syncControls() {
      var dock = document.getElementById(IDS.controls);
      if (!dock) return;
      var cameraButton = dock.querySelector('[data-eyeheat-action="camera"]');
      var heatButton = dock.querySelector('[data-eyeheat-action="heatmap"]');
      if (cameraButton) cameraButton.setAttribute('aria-pressed', String(!!state.camera.visible));
      if (heatButton) heatButton.setAttribute('aria-pressed', String(!!state.heat.visible));
    }

    function handleAction(action) {
      if (action === 'camera') {
        controller.camera.toggle();
      } else if (action === 'heatmap') {
        controller.heatmap.toggle();
      } else if (action === 'clear') {
        controller.heatmap.clear();
      } else if (action === 'export') {
        controller.heatmap.exportPNG();
      }
    }

    // -------------------------------------------------------------- input capture

    function isOurUI(target) {
      if (!target || !target.closest) return false;
      return !!target.closest('#' + IDS.controls + ', #' + IDS.badge + ', #' + IDS.heatmap);
    }

    // Se registra antes de begin() para ejecutarse antes que el listener de
    // WebGazer y que los clics en los controles no contaminen la calibración.
    function uiClickCapture(event) {
      var target = event.target;
      if (!target || !target.closest) return;
      var dock = document.getElementById(IDS.controls);
      if (!dock || !dock.contains(target)) return;

      // Cualquier clic dentro del dock (incluido el padding) queda aislado
      // del listener de calibración de WebGazer.
      event.preventDefault();
      event.stopImmediatePropagation();

      var actionEl = target.closest('[data-eyeheat-action]');
      if (actionEl) handleAction(actionEl.getAttribute('data-eyeheat-action'));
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
        if (!state.heat.instance) return;
        if (!state.heat.visible) {
          state.heat.dirty = true;
          return;
        }
        applyHeat();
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

      if (!state.cal.hasPrediction && data) {
        state.cal.hasPrediction = true;
        updateCalibrationBadge();
      }

      safeCall(cfg.onGaze, [data, clock]);

      if (!data || !Number.isFinite(data.x) || !Number.isFinite(data.y)) {
        lastGaze = null;
        return;
      }

      if (!state.heat.instance) return;
      if (!state.heat.visible && cfg.heatmap.pauseWhenHidden) return;

      var point;
      if (heatMode() === 'document') {
        var scroll = scrollPos();
        point = { x: data.x + scroll.x, y: data.y + scroll.y };
        var dims = state.heat.dims || heatSize();
        point.x = Math.min(Math.max(point.x, 0), Math.max(0, dims.w - 1));
        point.y = Math.min(Math.max(point.y, 0), Math.max(0, dims.h - 1));
      } else {
        point = { x: data.x, y: data.y };
      }

      if (lastGaze) {
        var duration = clock - lastClock;
        if (duration > 0) {
          state.heat.instance.addData({
            x: Math.round(lastGaze.x),
            y: Math.round(lastGaze.y),
            value: Math.min(duration, cfg.heatmap.maxValueMs)
          });
        }
      }

      lastGaze = point;
      lastClock = clock;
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
          lastGaze = null;
          if (!state.heat.instance) return;
          state.heat.instance.setData({
            data: [],
            max: cfg.heatmap.maxValueMs,
            min: 0
          });
        },
        exportPNG: function (filename) {
          if (!state.heat.instance) return null;
          var url = state.heat.instance.getDataURL();
          var link = document.createElement('a');
          link.href = url;
          link.download = filename || 'heatmap.png';
          document.body.appendChild(link);
          link.click();
          link.remove();
          return url;
        }
      },

      pause: function () {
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
        dismissBadge();
        var dock = document.getElementById(IDS.controls);
        if (dock) dock.style.display = 'none';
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
        return controller;
      },

      showControls: function () {
        state.controlsSuppressed = false;
        var dock = ensureControls();
        if (dock) dock.style.display = '';
        syncControls();
        return controller;
      },

      getState: function () {
        return {
          ready: state.ready,
          cameraVisible: state.camera.visible,
          heatmapVisible: state.heat.visible,
          heatmapMode: heatMode(),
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

        [IDS.heatmap, IDS.badge, IDS.controls, IDS.styles].forEach(function (id) {
          var el = document.getElementById(id);
          if (el) el.remove();
        });

        state.destroyed = true;
        if (activeInstance === controller) activeInstance = null;
        return Promise.resolve();
      }
    };

    function cleanup() {
      while (cleanupFns.length) {
        try { cleanupFns.pop()(); } catch (err) { /* noop */ }
      }
      clearTimeout(badgeTimer);
      badgeTimer = 0;
      if (resizeRaf) {
        cancelAnimationFrame(resizeRaf);
        resizeRaf = 0;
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
