# eye-heatmap.js

Módulo autocontenido que combina **WebGazer.js 3.5.3** con **heatmap.js** para mostrar:

- una **cámara flotante** con la caja de encuadre de la cara (verde/roja);
- un **heatmap** ponderado por tiempo de fijación;
- una **línea temporal** para rebobinar la sesión y una **ruta numerada de fijaciones**;
- **calibración automática** por clics, sin tutorial ni pantalla intermedia.

No requiere añadir nada al HTML de la página final: inyecta su propio CSS y su propio DOM. Se puede cambiar por completo el contenido del sitio y el módulo sigue funcionando igual.

---

## Archivos

```text
IHC/
├── webgazer.js                    # WebGazer 3.5.3
├── eye-heatmap.js                 # este módulo (único archivo necesario)
├── vendor/
│   └── heatmap.min.js             # heatmap.js 2.0.5
├── mediapipe/
│   └── face_mesh/                 # assets de MediaPipe (~17 MB)
├── demo.html                      # página de prueba, NO forma parte del módulo
└── README.md
```

`demo.html` es solo un banco de pruebas. El módulo no depende de ella.

---

## Requisitos

- Servir por **HTTPS** o **http://localhost**. Con `file://` la cámara no funciona.
- Permiso de cámara del usuario.
- Navegador compatible con WebGazer: Chrome, Edge, Firefox, Opera o Safari.
- Los assets de `mediapipe/face_mesh` deben ser accesibles (locales o por CDN).
- Una cara, frontal, con luz razonable.

Para probar:

```bash
cd IHC
python3 -m http.server 8000
# abrir http://localhost:8000/demo.html
```

---

## Uso mínimo

```html
<script src="./eye-heatmap.js"></script>
<script>
  EyeHeatmap.start();
</script>
```

Con `EyeHeatmap.start()` se usan las rutas por defecto, resueltas **relativas a `eye-heatmap.js`**, no a la página. Por eso funciona igual desde cualquier URL.

Uso con configuración:

```html
<script src="./eye-heatmap.js"></script>
<script>
  EyeHeatmap.start({
    camera:  { enabled: true, corner: 'bottom-right' },
    heatmap: { enabled: true, radius: 30 },
    temporal: { enabled: true, showPath: true },
    calibration: { targetClicks: 30, persist: false },
    ui: { showBadge: true, showControls: true, hotkey: 'Alt+Shift+H' }
  }).then(function (eh) {
    window.eh = eh;          // controlador para la consola
  }).catch(console.error);
</script>
```

---

## Configuración

### Rutas

| Opción | Default | Descripción |
|---|---|---|
| `webgazerUrl` | `./webgazer.js` junto al módulo | Script de WebGazer |
| `heatmapUrl` | `./vendor/heatmap.min.js` | heatmap.js (carga perezosa) |
| `faceMeshSolutionPath` | `./mediapipe/face_mesh` | Assets de MediaPipe |

También se puede apuntar `faceMeshSolutionPath` a un CDN:

```js
faceMeshSolutionPath: 'https://cdn.jsdelivr.net/npm/webgazer@3.5.3/src/mediapipe/face_mesh'
```

### `camera`

| Opción | Default | Descripción |
|---|---|---|
| `enabled` | `true` | Visibilidad inicial del preview |
| `corner` | `'bottom-right'` | `top-left`, `top-right`, `bottom-left`, `bottom-right` |
| `size` | `[240, 180]` | Tamaño en píxeles; mantiene la caja alineada |
| `offset` | `16` | Separación de la esquina |
| `showFaceOverlay` | `true` | Malla facial de MediaPipe |
| `showFeedbackBox` | `true` | Caja de encuadre (verde/roja) |
| `zIndex` | `2147483646` | Capa del preview |

La caja de encuadre es el feedback nativo de WebGazer: **verde** si los ojos están dentro, **roja** si están fuera, **negra** si aún no hay detección. El preview tiene `pointer-events: none`, así que nunca bloquea clics de la página.

### `heatmap`

| Opción | Default | Descripción |
|---|---|---|
| `enabled` | `true` | Se crea al arrancar |
| `mode` | `'document'` | `'document'`: el mapa se queda sobre el contenido y se mueve con el scroll. `'viewport'`: fijo en pantalla |
| `radius` | `30` | Radio de cada mancha |
| `maxOpacity` | `0.6` | Opacidad máxima |
| `minOpacity` | `0` | Opacidad mínima |
| `blur` | `0.85` | Difuminado |
| `maxValueMs` | `1000` | Peso máximo por fijación (ms) |
| `zIndex` | `2147483000` | Capa del overlay |
| `pauseWhenHidden` | `false` | Si `true`, ocultar congela la recolección |
| `gradient` | `null` | Gradiente de heatmap.js, p. ej. `{0.4:'blue',0.65:'lime',0.9:'yellow',1:'red'}` |

### `temporal`

| Opción | Default | Descripción |
|---|---|---|
| `enabled` | `true` | Añade el botón **Tiempo** y graba la sesión |
| `showPath` | `true` | Activa la ruta de fijaciones al abrir el panel |
| `fixationRadius` | `60` | Radio en px para agrupar muestras en una fijación |
| `fixationMinMs` | `120` | Duración mínima para dibujar una fijación |
| `fixationGapMs` | `500` | Hueco de tiempo que inicia una fijación nueva |
| `maxLabels` | `60` | Números máximos dibujados en la ruta |
| `maxSamples` | `30000` | Límite de muestras guardadas; al superarlo se descartan las más antiguas |
| `speeds` | `[1, 2, 4]` | Velocidades del botón de reproducción |
| `autoPlay` | `false` | Reproducir automáticamente al abrir el panel |

### `calibration`

| Opción | Default | Descripción |
|---|---|---|
| `targetClicks` | `30` | Clics para considerar completada la calibración (`0` desactiva el contador) |
| `clickOnlyAfterTarget` | `true` | Tras el objetivo, quita `mousemove` y deja solo clics |
| `persist` | `false` | Reutilizar/guardar calibración entre recargas (IndexedDB) |
| `regression` | `'ridge'` | `ridge`, `weightedRidge`, `threadedRidge` |
| `tracker` | `'TFFacemesh'` | Único tracker válido en 3.5.3 |

### `ui`

| Opción | Default | Descripción |
|---|---|---|
| `showBadge` | `true` | Badge discreto de progreso |
| `badgeTimeoutMs` | `15000` | Autoocultar el badge (`0` = nunca) |
| `showControls` | `false` | Dock flotante con botones |
| `hotkey` | `null` | Atajo para `hideAll()`/`showAll()`, p. ej. `'Alt+Shift+H'` |

### Callbacks

| Callback | Firma | Cuándo |
|---|---|---|
| `onReady` | `(controller)` | WebGazer arrancado |
| `onGaze` | `(data, elapsedMs)` | Cada predicción; `data` puede ser `null` |
| `onCalibrationProgress` | `(clicks, target)` | Cada clic contado |
| `onCalibrationComplete` | `(clicks)` | Se alcanza el objetivo |
| `onError` | `(error)` | Fallo de cámara, assets, heatmap, etc. |

---

## API

```js
var eh = EyeHeatmap.create(options);
await eh.start();

// Cámara
eh.camera.show();
eh.camera.hide();
eh.camera.toggle();
eh.camera.isVisible();
eh.camera.setCorner('top-right');
eh.camera.setSize(320, 240);
eh.camera.setFaceOverlay(false);
eh.camera.setFeedbackBox(false);

// Heatmap
await eh.heatmap.show();
eh.heatmap.hide();
await eh.heatmap.toggle();
eh.heatmap.isVisible();
eh.heatmap.clear();
eh.heatmap.exportPNG('heatmap.png');

// Temporalidad y ruta de fijaciones
eh.temporal.show();
eh.temporal.hide();
eh.temporal.toggle();
eh.temporal.isVisible();
eh.temporal.play();
eh.temporal.pause();
eh.temporal.togglePlay();
eh.temporal.seek(30000);      // rebobina a 30 s
eh.temporal.toStart();
eh.temporal.toLive();         // vuelve al final y sigue en vivo
eh.temporal.setSpeed(2);
eh.temporal.showPath(true);
eh.temporal.getDuration();
eh.temporal.getFixations();   // [{ order, x, y, start, end, duration }]
eh.temporal.clear();

// Calibración y tracking
await eh.resetCalibration();
eh.pause();
await eh.resume();

// Visibilidad global
eh.hideAll();      // cámara + heatmap + badge + controles + panel temporal
await eh.showAll(); // restaura el estado anterior
eh.hideBadge();
eh.showBadge();
eh.hideControls();
eh.showControls();

// Estado y ciclo de vida
eh.getState();
await eh.destroy();
```

### Atajo

`EyeHeatmap.start(config)` equivale a `EyeHeatmap.create(config).start()`.

Solo puede existir **una instancia activa** a la vez. Llama a `destroy()` antes de crear otra.

---

## Calibración automática

No hay tutorial ni modal. El flujo es:

1. `begin()` instala los listeners nativos de `click` y `mousemove`.
2. El módulo espera a la primera predicción válida para empezar a contar.
3. Cada clic de la página añade una muestra al modelo ridge (WebGazer) y avanza el badge.
4. Al llegar a `targetClicks`:
   - se quita `mousemove` (menos deriva);
   - se deja un listener de solo clics que sigue entrenando;
   - el badge muestra “Calibración lista ✓” y desaparece.
5. Si la página no recibe clics, el modo nativo sigue activo. El badge se autooculta tras `badgeTimeoutMs`.

Notas:

- Los clics en el dock de controles y en el panel temporal **no** contaminan la calibración: se interceptan antes que el listener de WebGazer.
- Con `persist: true` no se cambia a solo-clics, para que WebGazer siga guardando en IndexedDB.
- `resetCalibration()` hace `clearData()`, vuelve a enganchar los listeners y reinicia el contador. `clearData()` borra el almacén de `localforage` del origen.

Para una calibración guiada de 9 puntos no se necesita este módulo: basta con poner botones y dejar que los clics entrenen, como en el ejemplo oficial `www/calibration.html`.

---

## Cámara: ocultar no es apagar

| Acción | Efecto |
|---|---|
| `eh.camera.hide()` | Oculta el preview; **el tracking y el heatmap siguen funcionando** |
| `eh.camera.show()` | Vuelve a mostrar el preview con las preferencias guardadas |
| `eh.pause()` | Detiene predicciones y recolección temporalmente |
| `eh.destroy()` | Para el stream, elimina el DOM del módulo y desengancha listeners |

`camera.hide()` delega en `webgazer.showVideoPreview(false)`. No se usa `display:none` propio porque WebGazer resuelve Safari/Firefox con `opacity` para no romper el tracking.

Al volver a mostrar se restauran individualmente `showVideo`, `showFaceOverlay` y `showFaceFeedbackBox`, ya que `showVideoPreview(false)` pone esos flags a `false` y un `showVideoPreview(true)` posterior no los recuperaría.

---

## Heatmap

### Modo documento (por defecto)

- El overlay es `position: absolute`, ocupa el tamaño completo del documento y tiene `pointer-events: none`.
- Cada muestra se guarda con coordenadas de documento: `x + scrollX`, `y + scrollY`.
- Al hacer scroll, el overlay se mueve con el contenido: si miras una tarjeta y bajas, el calor se queda sobre esa tarjeta.
- La cámara, el badge y los controles siguen fijos en pantalla; solo se mueve el heatmap.
- El peso de cada punto es la **duración de la fijación** en ms, limitada por `maxValueMs`.
- `exportPNG()` exporta el heatmap de **toda la página**.

### Modo viewport

```js
heatmap: { mode: 'viewport' }
```

Mantiene el comportamiento anterior: overlay fijo del tamaño de la pantalla y coordenadas de viewport. Útil si solo interesa analizar la posición en pantalla y no el contenido.

### Ambos modos

- El modo se define al crear la instancia; no se puede cambiar en caliente porque las coordenadas ya acumuladas pertenecen a un espacio distinto.
- Ocultar el heatmap no destruye los datos.
- Al mostrar o cambiar el tamaño del documento se recalcula la geometría y se hace `configure()` + `repaint()`, conservando lo acumulado.
- `clear()` vacía los datos y reinicia la conexión entre muestras.
- Un `ResizeObserver` detecta contenido que crece después de arrancar (imágenes, listas, scroll infinito).

### Límites del modo documento

- Las cabeceras o elementos `position: fixed`/`sticky` no se anclan: el calor se guarda en la posición del documento donde estaba la mirada, no en el elemento fijo.
- Solo se compensa el scroll de la ventana. El scroll interno de un `div` con `overflow: auto` o de un iframe no se sigue.
- Páginas extremadamente largas pueden superar los límites de tamaño de canvas del navegador. Para documentos normales no hay problema; para scroll infinito convendría añadir renderizado por tiles.
- Transformaciones CSS sobre el contenido pueden desalinear las coordenadas.

---

## Temporalidad y ruta de fijaciones

El botón **Tiempo** del dock abre un panel flotante propio del módulo:

```text
▶  00:00 ─────────●──────── 02:34  1×  Ruta  Ahora  ×
```

- **▶ / ❚❚**: reproduce o pausa la acumulación desde el inicio.
- **Slider**: rebobina a cualquier instante de la sesión.
- **Tiempo**: instante actual y duración total (`mm:ss`).
- **Velocidad**: cicla por `temporal.speeds` (1×, 2×, 4× por defecto).
- **Ruta**: muestra u oculta la ruta numerada de fijaciones.
- **Ahora**: salta al final y reanuda la acumulación en vivo.
- **×**: cierra el panel y vuelve al modo en vivo.

### Qué muestra la ruta

La ruta no dibuja cada muestra cruda de WebGazer: agrupa muestras cercanas en **fijaciones** para que sea legible.

- Cada círculo es una fijación; el número indica el orden.
- El tamaño del círculo crece con la duración de la fijación.
- El color va de azul (inicio) a rojo (final) según el momento de la sesión.
- La línea que une los círculos representa los saltos entre fijaciones.
- Se etiquetan como máximo `maxLabels` números; si hay más fijaciones, se etiqueta una de cada N para no saturar.

### Reproducción y scroll

- En modo documento, cada muestra ya incluye el scroll (`x + scrollX`, `y + scrollY`). La reproducción no necesita mover la página: el heatmap y la ruta se reconstruyen sobre el contenido y se mueven con él.
- Al abrir el panel se muestra el estado actual con el cursor al final. Las muestras nuevas se siguen grabando en segundo plano.
- Si el cursor está al final, el heatmap continúa creciendo en vivo.
- Al rebobinar, el heatmap se reconstruye solo hasta ese instante. Avanzar añade únicamente las muestras nuevas.
- Al llegar al final, la reproducción se detiene y vuelve al modo en vivo.
- Al cerrar el panel se restaura el heatmap completo y se oculta la ruta.

### Memoria

- Las muestras se guardan como `{ t, x, y, value }` con `t` relativo al inicio de la sesión.
- `maxSamples` limita la sesión. Al superarlo se descartan las muestras más antiguas y se recalculan las fijaciones.
- La ruta trabaja sobre fijaciones, no sobre muestras, así que dibujarla es barato incluso con miles de muestras.

### Límites

- La última fijación puede ser provisional: se está construyendo y se actualiza en vivo.
- La ruta y la reproducción usan el mismo espacio de coordenadas que el heatmap (`document` o `viewport`).
- En modo documento se aplican los mismos límites de scroll: no se siguen cabeceras `fixed`/`sticky`, scroll interno de contenedores ni iframes.
- `temporal.clear()` borra muestras, fijaciones y ruta; `heatmap.clear()` hace lo mismo, porque comparten la misma sesión.

---

## Independencia de la página

- El módulo no requiere IDs, clases ni contenedores del host.
- El heatmap y la ruta se añaden a `document.documentElement`; cámara, badge, controles y panel temporal son hijos de `document.body`.
- El CSS se inyecta y solo afecta a `#webgazerVideoContainer` y `#eyeheat-*`.
- Las rutas por defecto se resuelven respecto a `eye-heatmap.js`.
- Cambiar el contenido o el layout de la página no requiere tocar la configuración.

---

## Problemas frecuentes

| Síntoma | Causa / solución |
|---|---|
| No aparece la cámara | No es HTTPS/localhost, permiso denegado o assets 404 |
| “WebGazer works only over https” | Sirve con `python3 -m http.server` y abre `localhost` |
| La caja está roja | Ojos fuera del encuadre; acerca la cara o mejora la luz |
| El heatmap no aparece | `heatmap.enabled` falso o `heatmap.js` no cargó; revisa `onError` |
| El heatmap está desplazado | Comprueba que no haya transformaciones CSS en el contenido; el overlay se ancla al documento, no a contenedores transformados |
| El heatmap no sigue el scroll interno | El modo documento solo compensa el scroll de la ventana; los contenedores internos y los iframes no se siguen |
| El badge no avanza | Aún no hay predicción válida o no hay clics en la página |
| La ruta no aparece | Pulsa **Tiempo** y activa **Ruta**; hacen falta fijaciones de al menos `fixationMinMs` |
| El panel temporal no responde a clics | Comprueba que no haya otro listener capturando clics antes que el módulo |
| La calibración se mueve | Ventana móvil de 50 clics de WebGazer; usa `resetCalibration()` o `persist: false` |

---

## Licencias

- **WebGazer.js**: GPLv3 (LGPLv3 para compañías con valoración < 1 M$).
- **heatmap.js**: MIT.
- Este módulo es solo glue code; respeta las licencias de las dependencias.
