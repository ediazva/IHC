---
name: html-interface-hci
description: Review and improve existing HTML/CSS interfaces using user-centered design, usability evaluation, interaction-design patterns, efficiency principles, and Gestalt grouping. Use when asked to inspect, redesign, refine, or implement changes in a website or web app, including when source files, screenshots, or task descriptions are provided.
---

# Mejorar interfaces HTML con HCI y Gestalt

Mejora la calidad de la interacción y el cumplimiento de las tareas; no te limites a cambiar colores o decoración. Trabaja a partir de las personas usuarias, sus objetivos y el contexto. Usa las leyes de Gestalt para organizar la percepción y la jerarquía visual, y valida que los cambios también mejoren usabilidad, aprendizaje y eficiencia.

## Flujo de trabajo

1. **Averigua qué debe lograr la interfaz.** Identifica usuarios, tareas frecuentes y críticas, contexto de uso, limitaciones y objetivos de usabilidad. Si falta información, declara supuestos razonables y pregunta solo por lo que bloquea el trabajo.
2. **Inspecciona el proyecto antes de editar.** Localiza la página o componente, estilos, recursos y convenciones existentes. Conserva el stack, el contenido, la funcionalidad y el lenguaje visual que no estén dentro del alcance. Si solo hay una captura, limita las conclusiones a lo visible; para editar código pide o localiza los archivos.
3. **Recorre la tarea como usuario.** Anota la secuencia desde el inicio hasta el resultado esperado, lo que la persona debe percibir y decidir, y el feedback recibido en cada paso.
4. **Diagnostica problemas concretos.** Revisa jerarquía, agrupación, navegación, comprensión, esfuerzo, errores y consistencia. Vincula cada hallazgo a una tarea y a evidencia del HTML, CSS, captura o prueba.
5. **Genera alternativas sencillas.** Antes de una reestructuración grande, bosqueja opciones, escribe un escenario o secuencia de pasos y considera patrones conocidos. Elige patrones por su ajuste a la tarea; no los copies automáticamente.
6. **Implementa cambios focalizados.** Prioriza los problemas que bloquean o ralentizan las tareas. Conserva la semántica HTML y el comportamiento correcto; reutiliza estilos y componentes del proyecto.
7. **Evalúa y ajusta.** Repite el recorrido de tareas, revisa los estados relevantes y compara el resultado con los objetivos. Si se dispone de usuarios, observa su desempeño y recoge comentarios. Itera a partir de los hallazgos.

Favorece el diseño iterativo: usa prototipos baratos y fáciles de cambiar para explorar opciones; eleva su fidelidad cuando los riesgos de interacción estén mejor entendidos. Un ciclo en espiral o iterativo es apropiado cuando las necesidades o la interfaz son inciertas. No trates el diseño como una secuencia lineal en la que la evaluación ocurre solo al final.

## Principios de Gestalt aplicados a interfaces

Las personas perciben configuraciones y grupos, no solo elementos aislados. Aplica cada principio para hacer evidente qué elementos se relacionan y qué estructura tiene la página. La agrupación visual debe coincidir con la relación funcional y conceptual.

- **Proximidad:** coloca cerca los elementos relacionados y separa grupos distintos. Úsala en etiquetas y campos, títulos y contenido, controles de una misma tarea y elementos de navegación. Ajusta espaciado antes de añadir bordes o colores innecesarios.
- **Similitud:** da apariencia y comportamiento coherentes a elementos con la misma función, como botones primarios, enlaces o tarjetas del mismo tipo. Diferencia visualmente acciones que tienen consecuencias distintas.
- **Región común:** agrupa contenido relacionado dentro de un contenedor cuando el límite facilite entender su pertenencia. Evita encerrar cada elemento en una tarjeta si la repetición crea ruido visual.
- **Conexión uniforme:** usa líneas, fondos compartidos u otra conexión visual para indicar que elementos separados forman una unidad. No uses una conexión ornamental que sugiera una relación inexistente.
- **Continuidad o buena continuación:** alinea títulos, columnas, listas y pasos para guiar la mirada por una secuencia clara. Mantén la lectura y el flujo de la tarea previsibles.
- **Figura y fondo:** asegura que el contenido principal se distinga del fondo y que las capas, paneles, diálogos y elementos interactivos no compitan entre sí. Mantén suficiente contraste y no dependas únicamente del color para comunicar estados.
- **Cierre:** aprovecha formas incompletas o patrones reconocibles solo cuando las personas puedan inferir la unidad sin perder información importante. No ocultes contenido esencial para crear un efecto visual.
- **Simetría, equilibrio y buena forma (Prägnanz):** busca una composición estable, simple y ordenada que reduzca la complejidad aparente sin borrar diferencias o controles necesarios.
- **Destino común:** si varios elementos cambian o se mueven en sincronía, pueden percibirse como un grupo. Usa movimiento con moderación, respeta las preferencias de movimiento reducido y no dependas de animación para comunicar información necesaria.

Antes de cambiar estilos, explica qué agrupación o jerarquía buscas y qué expectativa de usuario apoya. Las leyes de Gestalt son tendencias perceptivas, no reglas infalibles: cultura, experiencia, contexto, atención y características individuales pueden cambiar la interpretación. Comprueba la agrupación con usuarios cuando sea importante.

## Aprendizaje y usabilidad

Comprueba estas propiedades en la interfaz:

- **Visibilidad:** muestra dónde está la persona, qué puede hacer y qué está ocurriendo.
- **Feedback:** responde a acciones con confirmaciones claras y oportunas; muestra carga o progreso si la espera lo requiere.
- **Affordance e indicios:** haz que los elementos parezcan accionables cuando lo son y que sus etiquetas indiquen su propósito. No confundas decoración con una posibilidad de acción.
- **Mapeamiento:** relaciona controles y efectos de forma comprensible y, cuando sea posible, natural.
- **Consistencia:** mantén patrones internos y respeta convenciones de la plataforma y expectativas comunes. Usa el mismo término para la misma acción.
- **Reconocimiento antes que recuerdo:** presenta opciones, etiquetas, ejemplos y valores útiles en contexto. Evita exigir que las personas recuerden instrucciones, formatos o datos ya ingresados.
- **Control y libertad:** permite cancelar, salir o deshacer acciones cuando corresponda; evita recorridos rígidos sin una salida comprensible.
- **Prevención y recuperación de errores:** valida entradas, explica qué falta y cómo corregirlo. Usa mensajes en el lenguaje del usuario, no códigos o detalles internos.
- **Ayuda contextual:** facilita instrucciones breves centradas en una tarea; la documentación no debe compensar una interfaz innecesariamente difícil.

Diseña para que las personas aprendan haciendo cuando sea apropiado: facilita explorar, muestra consecuencias y conserva opciones de recuperación. Recuerda que una metáfora visual familiar puede ayudar, pero también puede confundir o depender de la cultura; no garantiza por sí sola facilidad de aprendizaje.

## Eficiencia y carga de interacción

- Reduce pasos, decisiones y movimientos innecesarios en tareas frecuentes sin hacer más difícil descubrir la interfaz.
- Agrupa información relacionada y presenta solo lo necesario en cada momento; una pantalla cargada compite por atención y memoria.
- Usa valores predeterminados, historial o autocompletado cuando reduzcan trabajo sin imponer decisiones arriesgadas. Deja claro qué se completó automáticamente y permite corregirlo.
- Ofrece atajos para acciones frecuentes de usuarios con experiencia, manteniendo controles visibles y descubribles para personas nuevas.
- Aplica la Ley de Fitts como guía cualitativa: aumenta el tamaño de objetivos de uso frecuente o crítico y reduce la distancia para alcanzarlos. No uses su predicción como sustituto de pruebas, especialmente en pantallas táctiles y diseños responsivos.
- Usa KLM solo para estimar secuencias elementales y comparar alternativas a nivel de acciones físicas; sus estimaciones dependen de supuestos sobre experiencia, dispositivo y tarea.
- No inventes un número universal de elementos que una pantalla puede contener ni sacrifiques claridad para reducir clics.

## Simplicidad, escenarios y patrones

- Quita elementos que no apoyen una tarea, ayuden a comprender o mantengan orientación; conserva contenido necesario para decidir con seguridad.
- Considera combinar funciones solo si el control sigue siendo entendible y su comportamiento consistente.
- Escribe escenarios concretos: quién usa la página, con qué objetivo, qué pasos sigue y qué sucede ante errores o alternativas.
- Usa bosquejos y storyboards para revisar jerarquía y secuencia antes de codificar cambios grandes.
- Aprovecha patrones conocidos para navegación, selección, formularios y organización de contenido, pero verifica que encajen con la tarea. Un widget conocido mal usado sigue siendo un problema de usabilidad.

## Implementación HTML y CSS

Al editar código:

- Usa elementos semánticos y una jerarquía de encabezados coherente; relaciona etiquetas con sus campos y controles.
- Conserva navegación por teclado, foco visible y nombres comprensibles para controles; no reemplaces elementos HTML nativos por controles personalizados sin una necesidad clara.
- Usa CSS Grid o Flexbox según la estructura existente. Mantén una escala consistente de espacios, tipografía, color, ancho y estados, preferiblemente mediante variables si el proyecto ya las usa.
- Comprueba cómo se reacomodan grupos, texto, formularios y controles en anchos estrechos y amplios; no asumas que proximidad visual en escritorio seguirá siendo clara en móvil.
- No uses color, forma, posición o animación como única señal de estado. Acompaña señales visuales importantes con texto, iconos con etiqueta u otra indicación perceptible.
- Respeta los patrones y convenciones del proyecto. No reescribas componentes ni introduzcas dependencias para un ajuste localizado.
- No elimines contenido o comportamiento funcional solo para lograr una composición más limpia.

## Evaluación

Combina métodos según la etapa y la pregunta:

- **Revisión heurística sin usuarios:** inspecciona la página en más de un recorrido; primero familiarízate con la interfaz y luego enfócate en tareas y elementos concretos. Usa heurísticas de Nielsen, visibilidad, feedback, affordance y mapeamiento para registrar problemas específicos.
- **Recorrido cognitivo:** para cada paso pregunta: ¿la persona intentará la acción correcta?, ¿notará que está disponible?, ¿la asociará al resultado esperado?, y si la realiza, ¿percibirá progreso?
- **Pruebas con usuarios:** observa a personas representativas intentando tareas frecuentes o críticas. Registra acciones, errores, dudas, tiempo, éxito de tarea y satisfacción; usa entrevistas o encuestas para complementar, no sustituir, la observación.
- **Contexto:** evalúa en laboratorio o en el entorno de uso, según lo que quieras comprender.

Prioriza los hallazgos por severidad, frecuencia y efecto sobre las tareas. Si se usa una escala de severidad de 0 a 4, explica la escala elegida: 0 sin problema confirmado, 1 cosmético, 2 menor, 3 importante y 4 crítico. No presentes una puntuación como objetiva si no se definieron criterios.

Al proponer un cambio, indica cómo comprobarlo. Usa criterios ligados a la tarea, por ejemplo: completar la tarea sin ayuda, número de errores, tiempo, éxito de búsqueda o valoración del usuario. No inventes metas numéricas ni afirmes mejora sin evidencia.

## Formato de hallazgos

Si se pide una evaluación, resume primero la tarea y las condiciones conocidas. Después presenta una tabla priorizada:

| Prioridad | Hallazgo y evidencia | Principio relacionado | Cambio propuesto | Cómo comprobarlo |
|---|---|---|---|---|

Separa observaciones de hipótesis. Para cada hallazgo, describe el componente o selector pertinente si el código lo permite. Si implementas cambios, resume archivos modificados y su efecto visible. No afirmes que ejecutaste pruebas o validaste con usuarios si no ocurrió.

## Referencia complementaria de Gestalt

Las diapositivas proporcionadas tratan diseño centrado en el usuario, generación de diseños, eficiencia, evaluación centrada en el usuario y facilidad de aprendizaje; una de ellas menciona principios de Gestalt como tema de diseño gráfico. Para ampliar la lista de principios perceptivos resumida aquí, consulta la revisión de Wagemans et al., *A Century of Gestalt Psychology in Visual Perception I: Perceptual Grouping and Figure-Ground Organization* (2012): https://pmc.ncbi.nlm.nih.gov/articles/PMC3482144/.

