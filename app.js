'use strict';

const $ = (s) => document.querySelector(s);
const escapeHTML = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const uid = () => globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`;
const key = 'qa-assistant-v1';
const demoStory = 'Como cliente quiero registrarme con mi correo y una contraseña para poder comprar en la tienda. La contraseña debe tener al menos 8 caracteres, una mayúscula y un número.';
const initial = () => ({projects:[{id:'demo',name:'Tienda en línea',description:'Registro de clientes de una tienda. Proyecto de demostración para recorrer el flujo completo de QA.',documents:[{name:'HU-registro.md',text:demoStory}],progress:[],cases:[]}],chats:[],skills:{ambiguity:true,manual:true,automation:true,defects:true,pr:true},personal:'',team:'Playwright y TypeScript. Casos en español. Revisar los resultados antes de aprobar.'});
let state;
try { state = JSON.parse(localStorage.getItem(key)); if (!state || !Array.isArray(state.projects) || !Array.isArray(state.chats) || !state.skills) state = initial(); } catch { state = initial(); }
let route = 'home', chat = null, pendingFiles = [], busy = false;
let composerRoute = null;
let noticeTimer;
function notify(text) { $('#notice').textContent = text; $('#notice').classList.add('visible'); clearTimeout(noticeTimer); noticeTimer = setTimeout(() => $('#notice').classList.remove('visible'), 4500); }
function save() { try { localStorage.setItem(key, JSON.stringify(state)); } catch { notify('No se pudo guardar localmente. Exporta tu conversación para conservarla.'); } }
function saveComposer() {
  if (!composerRoute) return;
  state.drafts ??= {};
  state.drafts[composerRoute] = {text: $('#message').value, files: pendingFiles};
  save();
}
function project() { return state.projects.find(p => p.id === chat?.projectId); }
function badge(text, kind='gray') { return `<span class="badge ${kind}">${escapeHTML(text)}</span>`; }
function button(label, action, primary=false, extra='') { return `<button type="button" class="${primary?'primary':'secondary'}" data-action="${action}" ${extra}>${label}</button>`; }
function actions(items) { return `<div class="actions">${items.map(i => button(...i)).join('')}</div>`; }
function table(headers, rows) { return `<div class="table-wrap" tabindex="0" role="region" aria-label="Tabla de resultados"><table><thead><tr>${headers.map(h=>`<th scope="col">${h}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; }
const TASKS = [
  {
    id:'t1', n:1, verb:'Entender', name:'Comprender y analizar requisitos',
    signals:[/no entiendo/,/analiz/,/ticket/,/historia/,/requisito/,/criterio/,/regla/,/ambig/,/duda/,/comprender/,/entender/,/qu[eé] debo probar/],
    slots:['historia','reglas','criterios'],
    labels:{historia:'la historia o descripción',reglas:'las reglas de negocio',criterios:'los criterios de aceptación'}
  },
  {
    id:'t2', n:2, verb:'Diseñar', name:'Diseñar y preparar pruebas',
    signals:[/casos?/,/c[oó]mo pruebo/,/dise[ñn]/,/l[ií]mite/,/partici[oó]n/,/equivalencia/,/automat/,/playwright/,/cypress/,/revisa(r)? (mi|los) caso/,/cobertura/,/datos de prueba/],
    slots:['requisito','escenarios','datos','resultados'],
    labels:{requisito:'el requisito entendido',escenarios:'los escenarios',datos:'los datos de entrada',resultados:'los resultados esperados'}
  },
  {
    id:'t3', n:3, verb:'Evaluar', name:'Evaluar resultados y defectos',
    signals:[/fall[oó]/,/falla/,/no funciona/,/error/,/defecto/,/bug/,/blanco/,/reproduc/,/regresi[oó]n/,/evidencia/,/log\b/,/corrig/,/arregl/],
    slots:['casos','entorno','datos','resultado','evidencias','correccion'],
    labels:{casos:'los casos de prueba',entorno:'el entorno',datos:'los datos usados',resultado:'el resultado obtenido',evidencias:'las evidencias',correccion:'la versión corregida'}
  }
];
const SLOT_QUESTIONS = {
  historia:'¿Qué funcionalidad quieres probar? Pega la historia de usuario o cuéntamela en una frase.',
  reglas:'¿Qué reglas no están escritas? Por ejemplo: longitud, formato, permisos o estados.',
  criterios:'¿Qué resultado debe obtener el usuario cuando todo funciona? Con eso defino los criterios de aceptación.',
  escenarios:'Propongo escenarios válidos, inválidos y de límite. ¿Los revisamos o agregas uno?',
  datos:'¿Con qué datos los probamos? Dame de 3 a 5 valores representativos.',
  resultados:'¿Qué debería mostrar el sistema para cada dato? Así fijo los resultados esperados.',
  casos:'¿Qué caso ejecutaste y qué esperabas obtener?',
  entorno:'¿En qué entorno y navegador lo probaste?',
  resultado:'¿Qué obtuviste realmente, paso a paso?',
  evidencias:'¿Tienes captura, log o video? Si no, descríbelo y lo guardo como observación.',
  correccion:'¿Ya hay una versión corregida disponible?'
};
const SUBTASKS = {
  t1: [
    ['1.1','Leer historias de usuario y documentación',['historia']],
    ['1.2','Consultar la documentación relacionada',['documentacion']],
    ['2.1','Reconocer reglas de negocio',['reglas']],
    ['2.2','Identificar criterios de aceptación',['criterios']],
    ['3.1','Detectar información poco clara',['ambiguedades']],
    ['3.2','Identificar información faltante',['faltantes']],
    ['4.1','Reconocer escenarios de uso',['escenarios']],
    ['4.2','Identificar escenarios que requieren pruebas',['escenarios']]
  ],
  t2: [
    ['1.1.1','Establecer condiciones iniciales',['precondiciones']],
    ['1.1.2','Definir datos de entrada',['datos']],
    ['1.1.3','Especificar resultados esperados',['resultados']],
    ['1.2.1','Definir escenarios con datos válidos',['positivos']],
    ['1.2.2','Definir escenarios con datos inválidos',['negativos']],
    ['1.3.1','Identificar particiones de equivalencia',['particiones']],
    ['1.3.2','Seleccionar valores representativos',['representativos']],
    ['1.3.3','Identificar valores límite',['limites']],
    ['1.3.4','Definir pruebas para los límites',['limites']],
    ['2.1.1','Relacionar casos con requisitos',['cobertura']],
    ['2.1.2','Identificar requisitos sin cobertura',['cobertura']],
    ['2.2.1','Revisar claridad de instrucciones',['claridad']],
    ['2.2.2','Comprobar reproducibilidad',['reproducibilidad']],
    ['2.3.1','Comparar resultados con criterios',['validacion']],
    ['2.3.2','Comprobar que estén correctamente definidos',['validacion']],
    ['3.1.1','Reconocer pruebas frecuentes',['frecuencia']],
    ['3.1.2','Identificar pasos repetidos',['repeticion']],
    ['3.2.1','Revisar cambios frecuentes',['estabilidad']],
    ['3.2.2','Identificar funcionalidades estables',['estabilidad']],
    ['3.3.1','Estimar esfuerzo de implementación',['esfuerzo']],
    ['3.3.2','Estimar esfuerzo de mantenimiento',['mantenimiento']],
    ['3.4.1','Reconocer casos que necesitan valoración humana',['humana']],
    ['3.4.2','Diferenciar casos automatizables',['humana']],
    ['4.1.1','Revisar casos candidatos',['candidatos']],
    ['4.1.2','Seleccionar casos automatizables',['candidatos']],
    ['4.2.1','Especificar datos de prueba',['datos']],
    ['4.2.2','Definir condiciones de ejecución',['condiciones']],
    ['4.3.1','Traducir pasos a instrucciones automatizadas',['script']],
    ['4.3.2','Implementar acciones de prueba',['script']],
    ['4.4','Ejecutar pruebas automatizadas',['ejecucion']],
    ['4.5.1','Revisar condiciones de comprobación',['aserciones']],
    ['4.5.2','Compararlas con resultados esperados',['aserciones']]
  ],
  t3: [
    ['1.1.1','Verificar disponibilidad del entorno',['entorno']],
    ['1.1.2','Preparar datos necesarios',['datos']],
    ['1.2.1','Seguir pasos de cada caso',['casos']],
    ['1.2.2','Observar comportamiento del sistema',['resultado']],
    ['1.3.1','Comparar resultados obtenidos y esperados',['resultado']],
    ['1.3.2','Registrar estado de cada prueba',['estado']],
    ['1.4.1','Guardar capturas de pantalla',['evidencias']],
    ['1.4.2','Recopilar registros relevantes',['evidencias']],
    ['2.1.1','Revisar resultado esperado',['resultado']],
    ['2.1.2','Identificar diferencias observadas',['resultado']],
    ['2.2.1','Repetir pasos de la prueba',['reproduccion']],
    ['2.2.2','Comprobar si el error persiste',['reproduccion']],
    ['2.3.1','Consultar logs de ejecución',['logs']],
    ['2.3.2','Examinar evidencias recopiladas',['evidencias']],
    ['2.4.1','Verificar datos utilizados',['datos']],
    ['2.4.2','Revisar configuración del entorno',['configuracion']],
    ['3.1.1','Identificar funcionalidad afectada',['defecto']],
    ['3.1.2','Describir error observado',['defecto']],
    ['3.2.1','Enumerar pasos realizados',['pasos']],
    ['3.2.2','Especificar datos utilizados',['datos']],
    ['3.3.1','Describir resultado esperado',['resultado']],
    ['3.3.2','Describir resultado obtenido',['resultado']],
    ['3.4.1','Adjuntar evidencias del defecto',['evidencias']],
    ['3.4.2','Determinar severidad según impacto',['severidad']],
    ['4.1.1','Consultar cambios realizados',['correccion']],
    ['4.1.2','Identificar funcionalidades modificadas',['correccion']],
    ['4.2.1','Recuperar casos originales',['casos']],
    ['4.2.2','Ejecutar nuevamente los pasos',['reproduccion']],
    ['4.2.3','Comprobar si el error persiste',['reproduccion']],
    ['4.3.1','Seleccionar casos relacionados',['regresion']],
    ['4.3.2','Ejecutar pruebas seleccionadas',['regresion']],
    ['4.4.1','Revisar funcionalidades relacionadas',['regresion']],
    ['4.4.2','Identificar efectos no deseados',['efectos']]
  ]
};
const SLOT_LABELS = {
  documentacion:'documentación relacionada',ambiguedades:'ambigüedades',faltantes:'información faltante',
  precondiciones:'precondiciones',positivos:'escenarios positivos',negativos:'escenarios negativos',particiones:'particiones de equivalencia',
  representativos:'valores representativos',limites:'valores límite',cobertura:'cobertura de requisitos',claridad:'pasos claros',
  reproducibilidad:'pasos reproducibles',validacion:'resultados validados',frecuencia:'frecuencia',repeticion:'repetición de pasos',
  estabilidad:'estabilidad',esfuerzo:'esfuerzo de implementación',mantenimiento:'esfuerzo de mantenimiento',humana:'criterio humano',
  candidatos:'casos candidatos',condiciones:'condiciones de ejecución',script:'script automatizado',ejecucion:'ejecución',aserciones:'aserciones',
  estado:'estado de la prueba',reproduccion:'reproducción',logs:'logs',configuracion:'configuración',defecto:'defecto',pasos:'pasos de reproducción',
  severidad:'severidad',regresion:'regresión',efectos:'efectos no deseados'
};
function contextOf() {
  if (!chat) return null;
  chat.context ??= {slots:{},task:null,subtask:null,confidence:null,next:null,open:false,completed:[],assumptions:[],questions:[],results:[],defects:[]};
  chat.context.slots ??= {};
  chat.context.completed ??= [];
  chat.context.assumptions ??= [];
  chat.context.questions ??= [];
  chat.context.results ??= [];
  chat.context.defects ??= [];
  return chat.context;
}
function hasSlot(key, ctx) {
  if (!ctx) return false;
  if (key==='requisito') return ['historia','reglas','criterios'].every(s=>ctx.slots[s]);
  if (key==='casos') return !!(chat?.cases?.length || ctx.slots.casos || ctx.slots.escenarios);
  return !!ctx.slots[key];
}
function taskById(id) { return TASKS.find(t=>t.id===id); }
function extractSlots(text, files=[]) {
  const ctx = contextOf(); if (!ctx) return ctx;
  const t = String(text||'').toLowerCase();
  if (files.length) { ctx.slots.documentacion = true; if (files.some(f=>f.text)) ctx.slots.historia = true; }
  if (files.length || /como\s+.+\s+quiero\s+.+\s+para\s+/.test(t) || /historia de usuario|\bhu\b|ticket|funcionalidad|quiero que|necesito que/.test(t) || String(text||'').length > 90) ctx.slots.historia = true;
  if (/debe|deben|m[ií]nimo|m[aá]ximo|solo|s[oó]lo|no permite|obligatorio|formato|longitud|caracteres|may[uú]scula|min[uú]scula|n[uú]mero|s[ií]mbolo|caduca|expira|permiso|rol|rango/.test(t)) ctx.slots.reglas = true;
  if (/criterio|aceptaci[oó]n|dado que|cuando .* entonces|entonces/.test(t)) ctx.slots.criterios = true;
  if (/escenario|caso de prueba|casos|positivo|negativo|l[ií]mite|partici[oó]n|equivalencia/.test(t)) ctx.slots.escenarios = true;
  if (/dato|datos|correo|contrase[ñn]a|password|usuario|valor|entrada/.test(t)) ctx.slots.datos = true;
  if (/esperado|esperaba|resultado|deber[ií]a/.test(t)) ctx.slots.resultados = true;
  if (/chrome|firefox|safari|edge|entorno|staging|producci[oó]n|versi[oó]n|navegador/.test(t)) ctx.slots.entorno = true;
  if (/captura|log\b|evidencia|adjunto|video|grabaci[oó]n/.test(t)) ctx.slots.evidencias = true;
  if (/defecto|bug|error|fall[oó]|falla|no funciona|blanco|roto|incidencia/.test(t)) { ctx.slots.defecto = true; ctx.slots.resultado = true; }
  if (/corrig|arregl|fix|nueva versi[oó]n|despliegue/.test(t)) ctx.slots.correccion = true;
  if (/caso|casos|prueba ejecutada|ejecut[eé]/.test(t)) ctx.slots.casos = true;
  if (/ambig|poco claro|no se especifica|no est[aá] definido|duda/.test(t)) ctx.slots.ambiguedades = true;
  if (/falta|faltan|no hay|pendiente|sin definir/.test(t)) ctx.slots.faltantes = true;
  if (/precondici|antes de|formulario abierto|sesión iniciada|sesi[oó]n iniciada/.test(t)) ctx.slots.precondiciones = true;
  if (/v[aá]lid|correcto|exitoso|aceptado/.test(t)) ctx.slots.positivos = true;
  if (/inv[aá]lid|incorrecto|rechaz|denegad/.test(t)) ctx.slots.negativos = true;
  if (/partici[oó]n de equivalencia/.test(t)) ctx.slots.particiones = true;
  if (/representativ|valor(es)? de prueba/.test(t)) ctx.slots.representativos = true;
  if (/l[ií]mite|frontera|m[ií]nimo|m[aá]ximo/.test(t)) ctx.slots.limites = true;
  if (/cobertura|cubierto|sin cobertura/.test(t)) ctx.slots.cobertura = true;
  if (/claro|ambiguo|repetible|reproducible/.test(t)) { ctx.slots.claridad = true; ctx.slots.reproducibilidad = true; }
  if (/frecuente|cada iteraci[oó]n|regresi[oó]n/.test(t)) ctx.slots.frecuencia = true;
  if (/repite|repetitiv/.test(t)) ctx.slots.repeticion = true;
  if (/estable|inestable|cambia mucho|cambia frecuentemente/.test(t)) ctx.slots.estabilidad = true;
  if (/esfuerzo|coste|costo/.test(t)) ctx.slots.esfuerzo = true;
  if (/mantenimiento/.test(t)) ctx.slots.mantenimiento = true;
  if (/humana|manual|criterio humano|experiencia de usuario/.test(t)) ctx.slots.humana = true;
  if (/candidato|automatizable|seleccionar.*automat/.test(t)) ctx.slots.candidatos = true;
  if (/condici[oó]n(es)? de ejecuci[oó]n|configuraci[oó]n/.test(t)) ctx.slots.condiciones = true;
  if (/script|playwright|cypress|automatiz/.test(t)) ctx.slots.script = true;
  if (/ejecut[aoó]|corr[ií]|pas[oó]/.test(t)) ctx.slots.ejecucion = true;
  if (/aserc|assert|comprobaci[oó]n/.test(t)) ctx.slots.aserciones = true;
  if (/passed|failed|blocked|aprobada|fallida|bloqueada/.test(t)) ctx.slots.estado = true;
  if (/reproduc/.test(t)) ctx.slots.reproduccion = true;
  if (/log\b|consola|registro/.test(t)) ctx.slots.logs = true;
  if (/severidad|impacto|cr[ií]tico|alto|medio|bajo/.test(t)) ctx.slots.severidad = true;
  if (/regresi[oó]n/.test(t)) ctx.slots.regresion = true;
  if (/efecto|rompi[oó]|afect[aoó] otra/.test(t)) ctx.slots.efectos = true;
  if (/supuesto|asumir/.test(t)) ctx.assumptions.push(text.trim());
  if (ctx.slots.resultado || ctx.slots.estado) ctx.results.push(text.trim());
  if (ctx.slots.defecto) ctx.defects.push(text.trim());
  return ctx;
}
function subtaskState(ctx, task) {
  const list = SUBTASKS[task.id] || [];
  const done = list.filter(([, , slots]) => slots.every(s => hasSlot(s, ctx)));
  const current = list.find(([,,slots]) => !slots.every(s => hasSlot(s, ctx)));
  return {list,done,current};
}
function inferTask(text, ctx) {
  const t = String(text||'').toLowerCase();
  const explicitDesign = /genera|generar|muestra|mostrar|crea|crear|diseña|diseñar|casos de prueba|tests?|pruebas/.test(t);
  const explicitEvaluate = /fall[oó]|fall[aá]|error|defecto|bug|resultado inesperado|p[aá]gina en blanco|regresi[oó]n|reproduc/.test(t);
  const explicitAnalyze = /analiza|analizar|requisito|historia de usuario|criterio|regla de negocio|ambigüedad|ambiguedad/.test(t);
  const scored = TASKS.map(task => {
    const hits = task.signals.filter(re=>re.test(t)).length;
    const known = task.slots.filter(s=>hasSlot(s,ctx)).length;
    let score = hits*5 + known;
    if (task.id==='t1' && explicitAnalyze) score += 12;
    if (task.id==='t2' && explicitDesign) score += 16;
    if (task.id==='t3' && explicitEvaluate) score += 16;
    if (task.id==='t2' && !hasSlot('requisito',ctx)) score -= 3;
    if (task.id==='t3' && !hasSlot('casos',ctx)) score -= 3;
    if (ctx.task===task.id) score += 1;
    return {task,score,hits};
  }).sort((a,b)=>b.score-a.score);
  const best = scored[0], second = scored[1] || {score:0};
  if (!best.hits && !ctx.task) return {task:TASKS[0],score:0,hits:0,confidence:'baja',ambiguous:true};
  const margin = best.score - second.score;
  const confidence = best.score>=8 && margin>=3 ? 'alta' : best.score>=5 && margin>=2 ? 'media' : 'baja';
  return {task:best.task,score:best.score,hits:best.hits,confidence,ambiguous:confidence==='baja'};
}
function nextStep(task, ctx) {
  const hierarchy = subtaskState(ctx, task);
  if (task.id==='t1') {
    const missing = task.slots.find(s=>!hasSlot(s,ctx));
    if (missing) return {task,missing,subtask:hierarchy.current?.[0],question:SLOT_QUESTIONS[missing],next:`Pedir ${task.labels[missing]}`};
    ctx.completed = [...new Set([...(ctx.completed||[]),'t1'])];
    return {task,missing:null,subtask:'4.2',question:'Ya tengo historia, reglas y criterios. ¿Quieres que diseñemos los casos de prueba?',next:'Pasar a Tarea 2'};
  }
  if (task.id==='t2') {
    if (!hasSlot('requisito',ctx)) return {task:taskById('t1'),missing:'historia',subtask:'1.1',question:'Para diseñar casos necesito primero entender el requisito. ¿Qué funcionalidad quieres probar?',next:'Volver a Tarea 1',back:true};
    const missing = task.slots.find(s=>!hasSlot(s,ctx));
    if (missing) return {task,missing,subtask:hierarchy.current?.[0],question:SLOT_QUESTIONS[missing],next:`Pedir ${task.labels[missing]}`};
    ctx.completed = [...new Set([...(ctx.completed||[]),'t2'])];
    return {task,missing:null,subtask:'4.5',question:'Los casos están listos. ¿Los ejecutamos y registramos resultados?',next:'Pasar a Tarea 3'};
  }
  if (task.id==='t3') {
    if (!hasSlot('casos',ctx)) return {task:taskById('t2'),missing:'escenarios',subtask:'1.2',question:'Para evaluar un resultado necesito el caso y lo esperado. ¿Qué probaste y qué debería pasar?',next:'Volver a Tarea 2',back:true};
    const missing = task.slots.find(s=>!hasSlot(s,ctx));
    if (missing) return {task,missing,subtask:hierarchy.current?.[0],question:SLOT_QUESTIONS[missing],next:`Pedir ${task.labels[missing]}`};
    ctx.completed = [...new Set([...(ctx.completed||[]),'t3'])];
    return {task,missing:null,subtask:'4.4.2',question:'Tengo lo necesario para documentar el defecto. ¿Revisamos el borrador?',next:'Documentar el defecto'};
  }
  return {task,missing:null,question:'¿Qué quieres hacer ahora?',next:'Aclarar'};
}
function refreshInference() {
  const ctx = contextOf();
  if (!ctx) return;
  const step = nextStep(taskById(ctx.task) || TASKS[0], ctx);
  ctx.task = step.task.id;
  ctx.subtask = step.subtask || ctx.subtask;
  ctx.next = step.next;
  save();
  renderInference();
}
function buildGuidance(inference, step) {
  const task = step.task;
  const low = inference.confidence==='baja';
  const understood = low
    ? 'Todavía necesito conocer un poco mejor lo que quieres conseguir.'
    : task.id==='t1'
      ? 'Quieres entender qué debe hacer la funcionalidad y qué aspectos conviene comprobar.'
      : task.id==='t2'
        ? 'Quieres convertir la información disponible en pruebas concretas y revisables.'
        : 'Quieres comprobar un resultado, entender un fallo o verificar una corrección.';
  const known = [];
  if (hasSlot('historia', contextOf())) known.push('el objetivo o la funcionalidad que quieres revisar');
  if (hasSlot('reglas', contextOf())) known.push('algunas reglas de negocio');
  if (hasSlot('criterios', contextOf())) known.push('criterios para saber cuándo funciona');
  if (hasSlot('escenarios', contextOf())) known.push('escenarios que conviene probar');
  if (hasSlot('datos', contextOf())) known.push('datos de entrada');
  if (hasSlot('resultado', contextOf()) || hasSlot('resultados', contextOf())) known.push('un resultado observado o esperado');
  if (hasSlot('entorno', contextOf())) known.push('el entorno de prueba');
  if (hasSlot('evidencias', contextOf())) known.push('evidencias de la ejecución');
  const missing = step.missing
    ? task.labels[step.missing]
    : 'confirmar que esta información representa lo que necesitas';
  return {
    intro: low ? 'Gracias por compartirlo. Vamos a ordenar la información juntos.' : 'Perfecto, ya tengo una buena base para continuar.',
    understood, known, task, confidence:inference.confidence,
    missing,
    question: low ? '¿Qué quieres lograr: entender un requisito, diseñar pruebas o revisar un resultado?' : step.question,
    next: low ? 'Aclarar el objetivo' : step.next, back: !!step.back
  };
}
function renderGuidance(m) {
  const g = m.guidance; if (!g) return '';
  const known = g.known || [];
  return `<div class="guidance">
    <p class="guidance-intro">${escapeHTML(g.intro || 'Perfecto, ya tengo una buena base para empezar.')}</p>
    <h3>Entendí</h3><p>${escapeHTML(g.understood)}</p>
    ${known.length ? `<h3>Hasta ahora tenemos</h3><ul>${known.map(item=>`<li>${escapeHTML(item)}</li>`).join('')}</ul>` : ''}
    <h3>Para continuar necesito</h3><p>${escapeHTML(g.missing)}</p>
    <p class="guidance-question">${escapeHTML(g.question)}</p>
    <div class="guidance-actions"><button class="secondary" type="button" data-action="correct-task">Corregir la tarea</button></div>
  </div>`;
}
function renderInference() {
  const el = $('#inference'); if (!el) return;
  const ctx = chat?.context;
  if (!ctx?.task || !route.startsWith('chat/')) { el.hidden=true; el.innerHTML=''; return; }
  const task = taskById(ctx.task) || TASKS[0];
  const known = task.slots.filter(s=>hasSlot(s,ctx));
  const missing = task.slots.filter(s=>!hasSlot(s,ctx));
  const open = !!ctx.open;
  el.hidden = false;
  el.innerHTML = `<button class="inference-toggle" type="button" data-action="toggle-inference" aria-expanded="${open}" aria-controls="inference-body">
    <span class="inference-title">Contexto de la conversación</span>
    <span class="inference-summary">${known.length} datos identificados · ${missing.length} por aclarar</span>
    <span class="inference-chevron" aria-hidden="true">▾</span>
  </button>
  <div id="inference-body" class="inference-body"${open?'':' hidden'}>
    <p><b>Ya tenemos:</b> ${known.length?known.map(s=>task.labels[s]).join(', '):'todavía estamos empezando'}</p>
    <p><b>Necesito aclarar:</b> ${missing.length?missing.map(s=>task.labels[s]).join(', '):'nada por ahora'}</p>
    <p><b>Siguiente paso:</b> ${escapeHTML(ctx.next || 'Escríbeme lo que quieres lograr')}</p>
    ${ctx.assumptions.length ? `<p><b>Supuestos:</b> ${escapeHTML(ctx.assumptions.at(-1))}</p>` : ''}
    <p class="inference-hint">Si algo no coincide con lo que necesitas, dímelo y lo ajustamos.</p>
  </div>`;
}
function closeMenu() { $('#sidebar').classList.remove('open'); $('#scrim').hidden = true; $('#menu').setAttribute('aria-expanded','false'); }
function sidebar() {
  $('#project-count').textContent = state.projects.length;
  $('#project-list').innerHTML = state.projects.map(p=>`<a class="nav-item ${route===`project/${p.id}` || chat?.projectId===p.id?'active':''}" href="#project/${p.id}"><i class="project-icon" aria-hidden="true"></i><span>${escapeHTML(p.name)}</span><span class="project-arrow" aria-hidden="true">›</span></a>`).join('');
  const preset=`<a class="nav-item ${route==='shopeasy'?'active':''}" href="#shopeasy" title="Gestión de usuarios · Pruebas y seguimiento">◷ &nbsp;Gestión de usuarios · Pruebas y seguimiento</a>`;
  $('#history').innerHTML=preset+(state.chats.length ? state.chats.slice().reverse().map(c=>`<a class="nav-item ${chat?.id===c.id?'active':''}" href="#chat/${c.id}" title="${escapeHTML(c.title)}">◷ &nbsp;${escapeHTML(c.title)}</a>`).join('') : '');
}
function welcome() { return `<section class="welcome welcome-minimal"><div class="welcome-kicker"><span class="welcome-kicker-dot" aria-hidden="true"></span> Asistente de QA</div><h1>¿Qué necesitas <span>probar?</span></h1><p class="intro">Escribe una historia de usuario, un requisito o un fallo.</p></section>`; }
function newChat(projectId=null) {
  chat = {id:uid(),title:'Nueva conversación',projectId,messages:[],stage:null,cases:[],progress:[],context:{slots:{},task:null,subtask:null,confidence:null,next:null,open:false,completed:[],assumptions:[],questions:[],results:[],defects:[]}};
  state.chats.push(chat); save(); location.hash=`chat/${chat.id}`; route=`chat/${chat.id}`; render(); return chat;
}
function add(role,text,type='text',data={}) { chat.messages.push({id:uid(),role,text,type,...data}); save(); renderChat(); sidebar(); }
function assistant(text,type='text',data={}) { add('assistant',text,type,data); }
function ensureChat() { if (!chat) newChat(route.startsWith('project/')?route.split('/')[1]:null); }
function completed(activity) { const list=project()?.progress || chat.progress; if (!list.includes(activity)) list.push(activity); save(); }
const DEMO_AUTOMATION = [
  ['TC-01 · Registro válido','Automatizar','Repetible, frecuente y con resultado verificable. Usar datos únicos y limpiar las cuentas creadas.'],
  ['TC-02 · Límite de 7 caracteres','Automatizar','Regla estable; buen candidato para regresión en cada cambio.'],
  ['TC-03 · Sin número','Automatizar','Validación determinista, de bajo coste de mantenimiento.'],
  ['Claridad de los mensajes','Mantener manual','Requiere criterio humano sobre comprensión y experiencia de uso.']
];
const DEMO_RESULTS = [
  ['TC-01 · Registro válido','Passed','Cuenta creada según el resultado de ejemplo.'],
  ['TC-02 · Contraseña de 7 caracteres','Failed','Esperado: aviso de mínimo 8 caracteres. Obtenido: página en blanco.'],
  ['TC-03 · Sin número','Blocked','Entorno de pruebas no disponible. No confirma un defecto.']
];
function renderMessage(m) {
  if (m.role==='user') return `<article class="message user"><div class="user-bubble">${escapeHTML(m.text)}</div></article>`;
  let html = m.type==='guidance' ? renderGuidance(m) : `<p class="text-content">${escapeHTML(m.text)}</p>`;
  if (m.type==='start') html += actions([['Usar proyecto de demostración','demo'],['Prefiero compartir un documento','attach']]);
  if (m.type==='analyze') html += `<div class="callout">Fuente: HU-registro.md · Datos de demostración. No se consultó Jira.</div>${table(['Tipo','Hallazgo','Estado'],[['Regla','Registro mediante correo y contraseña',badge('Documentado','blue')],['Restricción','Mínimo 8 caracteres, una mayúscula y un número',badge('Documentado','blue')],['Ambigüedad','No se define el comportamiento con un correo ya registrado',badge('Falta información','amber')],['Ambigüedad','No se especifica una longitud máxima',badge('Falta información','amber')]])}<div class="callout warning">No asumiré reglas que no estén documentadas. Los escenarios de correo duplicado y longitud máxima quedarán pendientes de validación.</div><p>¿Quieres revisar los escenarios con las reglas que sí conocemos?</p>${actions([['Ver escenarios','scenarios',true],['Aclarar una regla','clarify']])}`;
  if (m.type==='scenarios') html += table(['Escenario','Técnica / tipo','Prioridad sugerida'],[['Registro con credenciales válidas','Positivo',badge('Alta','red')],['Contraseña de 7 caracteres','Valor límite inferior',badge('Media','amber')],['Contraseña de 8 caracteres','Valor límite válido',badge('Alta','red')],['Contraseña sin número','Partición inválida',badge('Media','amber')],['Correo ya registrado','Negativo · Regla pendiente',badge('Por confirmar','gray')]]) + `<p>Las prioridades son propuestas según riesgo. Puedes corregirlas en la conversación.</p>`+actions([['Generar casos de prueba','generate',true],['Revisar prioridades','priorities']]);
  if (m.type==='cases') html += renderCases(m);
  if (m.type==='automation') html += table(['Caso','Recomendación','Por qué'],DEMO_AUTOMATION.map(([name,recommendation,reason])=>[name,badge(recommendation,recommendation==='Automatizar'?'blue':'gray'),reason]))+`<div class="callout">Antes de implementarlas, confirma el framework, la estabilidad del entorno y la gestión de datos. No todo merece automatizarse.</div>`+actions([['Ver propuesta en Playwright','code'],['Evaluar resultados','results',true]]);
  if (m.type==='code') html += `<div class="callout warning">Ejemplo de demostración, no ejecutado. Ajusta URL, selectores y mensajes al producto real.</div><pre><code>${escapeHTML("import { test, expect } from '@playwright/test';\n\ntest('rechaza una contraseña de 7 caracteres', async ({ page }) => {\n  await page.goto('/registro');\n  await page.getByLabel('Correo').fill('qa@example.com');\n  await page.getByLabel('Contraseña', { exact: true }).fill('Abcdef1');\n  await page.getByRole('button', { name: 'Crear cuenta' }).click();\n  await expect(page.getByRole('alert')).toContainText('8 caracteres');\n});")}</code></pre>`;
  if (m.type==='results') html += `<div class="callout">Ejecución de ejemplo · Estos estados no provienen de un Test Manager real.</div>${table(['Caso','Estado','Evidencia'],DEMO_RESULTS.map(([name,status,evidence])=>[name,badge((status==='Passed'?'✓ ':status==='Failed'?'× ':'− ')+status,status==='Passed'?'blue':status==='Failed'?'red':'gray'),evidence]))}<p>1 de 3 pruebas aprobada, 1 fallida y 1 bloqueada. ¿El fallo de TC-02 se reproduce cada vez?</p>${actions([['Sí, siempre','repro'],['A veces','intermittent'],['Solo lo probé una vez','once']])}`;
  if (m.type==='defect') html += renderDefect(m) + actions([['Generar resumen de resultados','summary']]);
  if (m.type==='example-choice') html += actions([['Recorrer ejemplo de registro','demo',true],['Adjuntar documentación propia','attach']]);
  if (m.type==='summary') html += `<h3>Avance de la demostración</h3><ul><li>Requisitos: reglas de contraseña identificadas; correo duplicado y longitud máxima pendientes.</li><li>Casos: ${chat.cases.filter(c=>c.approved).length} de ${chat.cases.length} aprobados por ti.</li><li>Ejecución de ejemplo: 1 Passed, 1 Failed, 1 Blocked.</li><li>Defecto: borrador local, no creado en Jira.</li></ul><p>Siguiente paso: validar reglas con el equipo, desbloquear el entorno y repetir la regresión tras corregir el fallo.</p>`;
  const toolbar = m.type==='text'||m.type==='start'||m.type==='guidance' ? '' : `<div class="result-toolbar"><button type="button" class="secondary" data-action="copy" data-id="${m.id}">Copiar resultado</button><button type="button" class="secondary" data-action="export" data-id="${m.id}">Exportar .txt</button><button type="button" class="secondary" data-action="revise" data-id="${m.id}">Solicitar cambios</button>${m.type==='cases'?`<button type="button" class="secondary" data-action="csv">Exportar casos .csv</button>`:''}</div>`;
  return `<article class="message" data-message="${m.id}"><div class="assistant-layout"><span class="avatar" aria-hidden="true">✓</span><div class="assistant-content"><div class="assistant-name">QA Assistant ${m.type!=='text'&&m.type!=='start'&&m.type!=='guidance'?badge('Propuesta · Demostración','gray'):''}</div>${html}${toolbar}</div></div></article>`;
}
function demoGuidance(text) {
  const lower = text.toLowerCase();
  if (/sí|si|prepara|casos|diseña|diseñar/.test(lower)) {
    if (!chat.cases.length) {
      chat.cases=[
        {id:'TC-01',name:'Registro válido',data:'qa@example.com · Abcdefg1',expected:'La cuenta se crea correctamente.',approved:false},
        {id:'TC-02',name:'Contraseña menor al mínimo',data:'qa@example.com · Abcdef1',expected:'Se informa que debe tener al menos 8 caracteres.',approved:false},
        {id:'TC-03',name:'Contraseña en el límite mínimo',data:'qa@example.com · Abcdefg1',expected:'El registro continúa.',approved:false},
        {id:'TC-04',name:'Contraseña mayor al máximo',data:'qa@example.com · Abcdefghijklmno123456',expected:'Se informa que supera la longitud máxima.',approved:false},
        {id:'TC-05',name:'Contraseña sin mayúscula',data:'abcdefg1',expected:'Se informa que falta una mayúscula.',approved:false},
        {id:'TC-06',name:'Contraseña sin número',data:'Abcdefgh',expected:'Se informa que falta un número.',approved:false},
        {id:'TC-07',name:'Correo ya registrado',data:'correo-existente@example.com',expected:'Se muestra el mensaje de correo duplicado.',approved:false}
      ];
    }
    syncCases();
    assistant('Preparé una propuesta de casos de prueba con escenarios válidos, inválidos y valores límite. Revisa los datos y resultados esperados antes de aprobarlos.','cases');
    return true;
  }
  if (/automat|playwright|cypress/.test(lower)) { assistant('Los casos de validación de contraseña y correo son buenos candidatos para automatización porque repiten los mismos pasos y tienen resultados verificables. Antes de implementarlos conviene confirmar la estabilidad, los correos únicos, la limpieza de datos, el entorno y el mantenimiento de selectores. La comprensión de los mensajes conviene revisarla manualmente.','automation'); return true; }
  if (/fall[oó]|p[aá]gina en blanco|error|defecto|bug/.test(lower)) { assistant('Entiendo que existe una diferencia entre el resultado esperado y el obtenido. Para comprobarla necesito los pasos exactos, los datos utilizados, el navegador, el entorno y una captura o log. Primero descartaré problemas de datos y configuración; si se descartan, prepararé el reporte del defecto.','result-input'); return true; }
  if (/correcci[oó]n|arregl|fix|desarrollo/.test(lower)) { assistant('Para verificar la corrección: ejecuta nuevamente el caso original, confirma que aparezca el mensaje esperado y después prueba los casos relacionados. Si el error continúa, el defecto permanece abierto; si aparece otro efecto no deseado, se documenta por separado.','summary'); return true; }
  return false;
}
function renderCases(m) {
  const cases=chat.cases;
  return table(['ID / Objetivo','Datos','Resultado esperado','Estado','Revisión'],cases.map(c=>[`${c.id}<br>${escapeHTML(c.name)}`,escapeHTML(c.data),escapeHTML(c.expected),badge(c.approved?'✓ Aprobado':'Por revisar',c.approved?'blue':'amber'),button('Editar','edit-case',false,`data-case="${c.id}" data-id="${m.id}"`)+' '+button(c.approved?'Desaprobar':'Aprobar','approve-case',false,`data-case="${c.id}"`)]))+`<details><summary>Precondiciones y pasos de los casos</summary><p>Precondiciones: correo no registrado, formulario de registro abierto y entorno disponible.</p><ol><li>Ingresar un correo válido y no registrado.</li><li>Escribir la contraseña indicada en los datos de cada caso.</li><li>Pulsar «Crear cuenta».</li><li>Comparar el resultado con el esperado y guardar evidencia.</li></ol></details>${m.editCase?caseEditor(cases.find(c=>c.id===m.editCase),m.id):''}`+actions([['Aprobar todos','approve-all'],['Evaluar automatización','automation',true],['Evaluar resultados','results']]);
}
function caseEditor(c,id) { if(!c)return '';const m=chat.messages.find(m=>m.id===id);c={...c,...m.caseDrafts?.[c.id]};return `<form class="artifact" data-form="case" data-case="${c.id}" data-id="${id}"><h3>Editar ${c.id}</h3><label>Objetivo<input name="name" value="${escapeHTML(c.name)}" required></label><label>Datos de entrada<input name="data" value="${escapeHTML(c.data)}" required></label><label>Resultado esperado<textarea name="expected" required>${escapeHTML(c.expected)}</textarea></label><p class="draft-status">Borrador conservado localmente. Guarda los cambios para actualizar el caso.</p><div class="actions"><button class="primary" type="submit">Guardar cambios</button>${button('Descartar cambios','cancel-edit',false,`data-id="${id}"`)}</div></form>`; }
function renderDefect(m) { const d=m.defect; return `<div class="callout warning">Posible defecto reproducible según tu reporte. Pendiente de evidencias y validación humana; no se ha creado un ticket externo.</div><form class="artifact" data-form="defect" data-id="${m.id}"><h3>${m.approved?'✓ Borrador aprobado localmente':'Borrador de defecto · Revisa antes de aprobar'}</h3><label>Título<input name="title" value="${escapeHTML(d.title)}" required></label><label>Pasos de reproducción<textarea name="steps" required>${escapeHTML(d.steps)}</textarea></label><label>Esperado<textarea name="expected" required>${escapeHTML(d.expected)}</textarea></label><label>Obtenido<textarea name="actual" required>${escapeHTML(d.actual)}</textarea></label><label>Entorno y evidencia<textarea name="evidence">${escapeHTML(d.evidence)}</textarea></label><label>Severidad sugerida<select name="severity">${['Alta','Media','Baja'].map(s=>`<option ${d.severity===s?'selected':''}>${s}</option>`).join('')}</select></label><p>Alta: el fallo impide corregir los datos desde la interfaz. Prioridad sugerida: media; confirmar impacto con el equipo.</p><div class="actions"><button type="submit" class="primary">Guardar y aprobar borrador</button>${button('Preparar para Jira','jira-draft',false,`data-id="${m.id}"`)}</div></form>`; }
function renderChat() {
  if (!chat || !route.startsWith('chat/')) return;
  $('#page-title').textContent=chat.title;
  $('#content').innerHTML=chat.messages.length ? `<header class="chat-heading"><div><h1>${escapeHTML(chat.title)}</h1><p>${project()?escapeHTML(project().name)+' · ':''}Un mismo contexto, de la primera duda al resultado.</p></div></header><section aria-label="Conversación">${chat.messages.map(renderMessage).join('')}</section>` : welcome();
  $('#context').hidden=!project(); $('#context').innerHTML=project()?`<a href="#project/${project().id}">${escapeHTML(project().name)}</a> ${project().documents.length} fuente(s) de contexto`:'';
  requestAnimationFrame(()=>{ $('#viewport').scrollTop=$('#viewport').scrollHeight; });
  renderInference();
  showTestCases(chat.messages.some(m=>m.type==='cases') ? chat.cases : [], route);
  window.QATestPanel.setResults(['Caso','Estado','Evidencia / comparación'],
    chat.messages.some(m=>m.type==='results') ? DEMO_RESULTS : [], route,
    'Resultados de demostración, no una ejecución real. Compara lo esperado con lo obtenido antes de confirmar un defecto.');
  window.QATestPanel.setAutomation(['Caso','Recomendación','Por qué'],
    chat.messages.some(m=>m.type==='automation') ? DEMO_AUTOMATION : [], route,
    'Recomendaciones de demostración, no pruebas ejecutadas. Confirma entorno, datos y mantenimiento antes de automatizar.',
    DEMO_AUTOMATION.map(row=>row[1]==='Automatizar'));
}
function showTestCases(cases, contextKey) {
  window.QATestPanel.setCases(['ID','Objetivo','Datos','Resultado esperado','Estado'],
    (cases||[]).map(c=>[c.id,c.name,c.data,c.expected,c.status || (c.approved?'Aprobado':'Por revisar')]), contextKey);
}
function renderProject(p) {
  const cases=p.cases || [];
  return `<section><div class="eyebrow">CONTEXTO COMPARTIDO</div><div class="project-title"><div class="hero-icon" aria-hidden="true">▱</div><h1>${escapeHTML(p.name)}</h1>${p.id==='demo'?badge('Demostración','blue'):badge('Proyecto local','gray')}</div><p class="project-description">${escapeHTML(p.description)}</p><div class="actions">${button('Continuar conversación','project-chat',true,`data-project="${p.id}"`)}${button('Compartir documentación','project-attach',false,`data-project="${p.id}"`)}</div><section class="section"><h2>Tu recorrido de QA</h2><p>Puedes cambiar de actividad cuando quieras, sin perder el contexto.</p><div class="timeline">${[['analyze','Comprender y analizar'],['cases','Diseñar y preparar'],['results','Evaluar resultados']].map(([a,label],i)=>`<div class="timeline-item ${p.progress.includes(a)?'complete':''}"><b>${i+1}. ${label}</b><small>${p.progress.includes(a)?'Propuesta disponible':'Pendiente'}</small></div>`).join('')}</div></section><section class="section"><h2>Documentación y requisitos</h2><p>Estas fuentes acompañan la conversación.</p><div class="source-list">${p.documents.length?p.documents.map(d=>`<details><summary>${escapeHTML(d.name)} ${badge(d.text?'Texto disponible':'Archivo referenciado',d.text?'blue':'amber')}</summary><p class="text-content">${escapeHTML(d.text || 'Este formato no se interpreta en el prototipo. Pega su contenido como texto para revisarlo.')}</p></details>`).join(''):'<p class="empty-state">Todavía no hay documentación. Puedes adjuntarla o contarme cómo funciona tu aplicación.</p>'}</div></section><section class="section"><h2>Pruebas y decisiones</h2><p>${cases.length} casos propuestos · ${cases.filter(c=>c.approved).length} aprobados. Las propuestas requieren revisión humana.</p></section></section>`;
}
const FINAL_EXAMPLE = [
  ['user','Quiero probar el registro de usuarios de mi aplicación.'],
  ['assistant','Claro. Comparte la historia de usuario o descríbeme cómo debería funcionar el registro.'],
  ['user','El usuario debe registrarse con correo y contraseña. La contraseña necesita al menos 8 caracteres, una mayúscula y un número.'],
  ['assistant','He identificado estas reglas:<ul><li>El registro requiere correo y contraseña.</li><li>La contraseña debe tener al menos 8 caracteres.</li><li>Debe incluir una mayúscula y un número.</li></ul>¿Qué debería ocurrir cuando los datos son válidos?'],
  ['user','La cuenta debe crearse y mostrar un mensaje de confirmación.'],
  ['assistant','Perfecto. También necesito confirmar dos situaciones:<ul><li>¿Qué ocurre si el correo ya está registrado?</li><li>¿Existe una longitud máxima para la contraseña?</li></ul>'],
  ['user','Todavía no lo sé.'],
  ['assistant','De acuerdo. Las dejaré pendientes y continuaré con las reglas confirmadas.<br><br>He preparado estos escenarios:<ul><li>Registro con datos válidos.</li><li>Contraseña con 7 caracteres.</li><li>Contraseña con exactamente 8 caracteres.</li><li>Contraseña sin mayúscula.</li><li>Contraseña sin número.</li></ul>Revisa si representan correctamente el comportamiento esperado.'],
  ['user','Sí, son correctos.'],
  ['assistant','He preparado los casos de prueba:<table><thead><tr><th>Caso</th><th>Resultado esperado</th></tr></thead><tbody><tr><td>Registro válido</td><td>La cuenta se crea</td></tr><tr><td>Contraseña corta</td><td>Se muestra un mensaje de error</td></tr><tr><td>Mínimo válido</td><td>El registro continúa</td></tr><tr><td>Sin mayúscula o número</td><td>Se rechaza la contraseña</td></tr></tbody></table>¿Quieres revisar algún caso antes de continuar?'],
  ['user','No, están bien.'],
  ['assistant','Los casos repetitivos y con resultados verificables son buenos candidatos para automatización. La revisión de los mensajes debería mantenerse manual porque requiere valorar si son claros para el usuario.<br><br>Preparé una propuesta de prueba automatizada. No se ha ejecutado todavía.'],
  ['user','El entorno está disponible.'],
  ['assistant','Se ejecutaron los casos disponibles:<ul><li>Registro válido: aprobado.</li><li>Contraseña corta: fallido.</li><li>Contraseña sin mayúscula: aprobado.</li><li>Contraseña sin número: bloqueado porque faltan datos de prueba.</li></ul>¿El comportamiento del caso fallido se repite al intentarlo nuevamente?'],
  ['user','Sí. La página queda en blanco cada vez.'],
  ['assistant','El problema se reproduce con los mismos datos. He preparado un borrador del problema:<section class="example-defect"><strong>La página queda en blanco al introducir una contraseña de 7 caracteres</strong><p><b>Esperado:</b> mostrar un mensaje indicando que la contraseña debe tener al menos 8 caracteres.</p><p><b>Obtenido:</b> la página queda en blanco.</p><p><b>Estado:</b> Pendiente de revisión</p></section>Revísalo antes de guardarlo.'],
  ['user','Está correcto.'],
  ['assistant','El borrador se ha guardado localmente. Cuando exista una versión corregida, podrás volver a ejecutar este caso y revisar los casos relacionados.']
];
const FINAL_CASES = [
  ['TC-01','Registro válido','Correo válido y contraseña correcta','La cuenta se crea y aparece un mensaje de confirmación','Aprobado','blue'],
  ['TC-02','Contraseña corta','Contraseña de 7 caracteres','Se muestra un mensaje de error','Por revisar','amber'],
  ['TC-03','Sin mayúscula','Contraseña sin mayúscula','Se rechaza la contraseña','Aprobado','blue'],
  ['TC-04','Sin número','Contraseña sin número','Se rechaza la contraseña','Bloqueado','gray'],
  ['TC-05','Correo ya registrado','Correo existente','Se muestra un mensaje de correo duplicado','Pendiente','amber']
];
function showExampleResults() {
  window.QATestPanel.setResults(['Caso','Estado'],[
    ['TC-01 · Registro válido','Aprobado'],['TC-02 · Contraseña corta','Fallido'],
    ['TC-03 · Sin mayúscula','Aprobado'],['TC-04 · Sin número','Bloqueado']
  ],route,'Resultados precargados del ejemplo. La corrección del caso fallido todavía debe verificarse.');
}
function exampleCases() {
  return `<section class="example-cases" aria-labelledby="example-cases-title">
    <div class="example-cases-head"><div><h2 id="example-cases-title">Casos de prueba <span class="case-count">${FINAL_CASES.length}</span></h2><p>Revisa los casos antes de ejecutarlos.</p></div><span class="case-summary">2 aprobados · 2 pendientes · 1 bloqueado</span></div>
    <div class="example-case-list">${FINAL_CASES.map(([id,name,data,expected,status,kind]) => `<article class="example-case">
      <div class="example-case-main"><div class="example-case-title"><strong>${id} · ${name}</strong><span class="badge ${kind}">${status}</span></div><dl><div><dt>Datos</dt><dd>${data}</dd></div><div><dt>Resultado esperado</dt><dd>${expected}</dd></div></dl></div>
      <button type="button" class="secondary" data-example-edit="${id}">Editar</button>
    </article>`).join('')}</div>
  </section>`;
}
function exampleWorkspace() {
  return `<section class="example-workspace" aria-label="Resumen del trabajo">
    <button type="button" class="example-summary-toggle" aria-expanded="false" aria-controls="example-summary-content" data-example-summary-toggle><span aria-hidden="true">▦</span><span>Resumen</span><small>4 requisitos · 5 casos · 4 resultados · 1 defecto</small><b aria-hidden="true">⌄</b></button>
    <div id="example-summary-content" class="example-summary-content" hidden>
    <nav class="example-tabs" aria-label="Información disponible">
      <button type="button" class="example-tab active" data-example-tab="requirements">Requisitos <b>4</b></button>
      <button type="button" class="example-tab" data-example-tab="cases">Casos de prueba <b>5</b></button>
      <button type="button" class="example-tab" data-example-tab="results">Resultados <b>4</b></button>
      <button type="button" class="example-tab" data-example-tab="defects">Defectos <b>1</b></button>
    </nav>
    <section class="example-tab-panel" data-example-panel="requirements">
      <h2>Requisitos identificados</h2><ul class="example-checklist"><li>Registro con correo</li><li>Registro con contraseña</li><li>Mínimo de 8 caracteres</li><li>Una mayúscula y un número</li></ul>
      <h3>Pendientes de confirmar</h3><ul class="example-pending"><li>Longitud máxima de la contraseña</li><li>Comportamiento con correo ya registrado</li></ul>
      <div class="actions"><button type="button" class="secondary" data-example-compose="Quiero aclarar los requisitos pendientes del registro de usuarios.">Aclarar pendientes</button><button type="button" class="primary" data-example-compose="Quiero preparar casos de prueba para los requisitos confirmados del registro de usuarios.">Preparar casos</button></div>
    </section>
    <section class="example-tab-panel" data-example-panel="cases" hidden>${exampleCases()}</section>
    <section class="example-tab-panel" data-example-panel="results" hidden>
      <h2>Resultados de ejecución</h2><p class="example-result-summary"><span>✓ 2 aprobados</span><span>× 1 fallido</span><span>− 1 bloqueado</span></p>
      <ul class="example-result-list"><li><b>TC-01 · Registro válido</b><span class="badge blue">Aprobado</span></li><li><b>TC-02 · Contraseña corta</b><span class="badge red">Fallido</span></li><li><b>TC-03 · Sin mayúscula</b><span class="badge blue">Aprobado</span></li><li><b>TC-04 · Sin número</b><span class="badge gray">Bloqueado</span></li></ul>
      <div class="actions"><button type="button" class="secondary" data-example-compose="Quiero analizar el fallo del caso TC-02 porque la página queda en blanco.">Revisar fallo</button><button type="button" class="primary" data-example-compose="Quiero revisar los resultados de ejecución de los casos de registro.">Revisar resultados</button></div>
    </section>
    <section class="example-tab-panel" data-example-panel="defects" hidden>
      <h2>Defectos encontrados</h2><p>Hay un defecto pendiente de revisión.</p><div class="example-defect"><strong>La página queda en blanco al introducir una contraseña de 7 caracteres</strong><p><b>Estado:</b> Borrador</p></div>
      <div class="actions"><button type="button" class="secondary" data-example-compose="Quiero revisar el borrador del defecto de la contraseña corta.">Revisar defecto</button></div>
    </section>
    </div>
  </section>`;
}
function showExampleSummary() {
  const requirements=['Registro con correo','Registro con contraseña','Mínimo de 8 caracteres','Una mayúscula y un número'];
  const summary=document.createElement('div');
  summary.innerHTML=exampleWorkspace();
  summary.querySelector('[data-example-summary-toggle]').remove();
  summary.querySelector('#example-summary-content').hidden=false;
  window.QATestPanel.setRequirements(['ID','Requisito'],requirements.map((text,i)=>[`R${i+1}`,text]),route,
    'Requisitos y resumen del ejemplo. Los resultados y el defecto son datos de demostración.',summary);
  $('#context').innerHTML='';
  $('#context').hidden=true;
}
function renderFinalExample() {
  $('#page-title').textContent = 'Registro de usuarios';
  $('#context').hidden = true;
  $('#composer-area').hidden = false;
  $('#content').innerHTML = `<section class="final-example"><header class="chat-heading"><div><h1>Registro de usuarios</h1><p>Revisión del flujo de registro</p></div></header><section aria-label="Conversación">${FINAL_EXAMPLE.map(([role,text]) => role === 'user' ? `<article class="message user"><div class="user-bubble">${text}</div></article>` : `<article class="message"><div class="assistant-layout"><span class="avatar" aria-hidden="true">✓</span><div class="assistant-content"><div class="assistant-name">QA Assistant</div><div class="text-content">${text}</div></div></div></article>`).join('')}</section></section>`;
  showExampleSummary();
  $('#viewport').scrollTop = 0;
  showTestCases(FINAL_CASES.map(([id,name,data,expected,status])=>({id,name,data,expected,status})),route);
  showExampleResults();
  window.QATestPanel.setAutomation(['Ámbito','Recomendación','Motivo'],[
    ['Casos repetitivos','Candidatos a automatización','Resultados verificables.'],
    ['Claridad de los mensajes','Mantener manual','Requiere valoración humana.']
  ],route,'Recomendaciones del ejemplo, no automatizaciones ejecutadas.',[true,false]);
}
const WORKFLOW_EXAMPLE = [
  ['user','Quiero probar una aplicación.'],
  ['assistant','Para entender qué aplicación y qué funcionalidad quieres probar, adjunta el documento de requisitos o una historia de usuario.'],
  ['user','Adjunto: requisitos-registro.md','file'],
  ['assistant','He leído el documento requisitos-registro.md. He identificado la aplicación ShopEasy, una tienda online, y la funcionalidad Registro de usuarios. El usuario debe introducir nombre, correo y contraseña.'],
  ['assistant','Reglas confirmadas:<ul><li>El nombre es obligatorio.</li><li>El correo debe tener un formato válido.</li><li>La contraseña necesita al menos 8 caracteres, una mayúscula y un número.</li><li>El correo no puede estar registrado previamente.</li></ul>Resultados esperados:<ul><li>Con datos válidos se crea la cuenta.</li><li>El usuario accede a la tienda.</li><li>Un correo existente muestra un mensaje de error.</li></ul>'],
  ['assistant','No he encontrado una regla sobre la longitud máxima de la contraseña. ¿Quieres añadirla o continúo con lo documentado?'],
  ['user','Continúa con lo documentado.'],
  ['assistant','De acuerdo. No asumiré una longitud máxima. He preparado estos escenarios: registro correcto, nombre vacío, correo inválido, contraseña de 7 caracteres, contraseña sin mayúscula, contraseña sin número y correo ya registrado. ¿Quieres revisarlos?'],
  ['user','Esos escenarios son correctos.'],
  ['assistant','He preparado los casos de prueba y los resultados esperados. Revísalos antes de ejecutarlos.'],
  ['user','Los casos están revisados. El entorno y los datos están disponibles.'],
  ['assistant','Los casos están listos para ejecutarse. El resultado de la contraseña corta no coincide con lo esperado: la página queda en blanco. ¿Se reproduce al repetir los pasos?'],
  ['user','Sí, se reproduce siempre con los mismos datos.'],
  ['assistant','El comportamiento se reproduce y los datos son correctos. He preparado un borrador del defecto con los pasos, el resultado esperado, el resultado obtenido y la evidencia. Revísalo antes de guardarlo.']
];
function workflowVisual(text,index) {
  if (index===2) return `<div class="workflow-card file-card"><span class="file-card-icon">▤</span><div><strong>requisitos-registro.md</strong><small>Documento de requisitos analizado</small></div><span class="badge blue">Analizado</span></div><p class="workflow-question">¿Quieres que use este documento como fuente principal?</p>`;
  if (index===3) return `<div class="workflow-info-grid"><div class="workflow-card"><small>Aplicación</small><strong>ShopEasy</strong><span>Tienda online</span></div><div class="workflow-card"><small>Funcionalidad</small><strong>Registro de usuarios</strong><span>Crear una cuenta para comprar</span></div></div><p class="workflow-question">¿La aplicación y la funcionalidad son correctas?</p>`;
  if (index===4) return `<div class="workflow-result-block"><h3>Requisitos confirmados</h3><div class="workflow-check-grid"><span>✓ Nombre obligatorio</span><span>✓ Correo válido</span><span>✓ Mínimo de 8 caracteres</span><span>✓ Una mayúscula</span><span>✓ Un número</span><span>✓ Correo no repetido</span></div><h3>Pendiente de confirmar</h3><div class="workflow-pending">⚠ Longitud máxima de la contraseña</div><p class="workflow-question">¿Conoces la longitud máxima o la dejamos pendiente?</p></div>`;
  if (index===5) return `<div class="workflow-card warning-card"><strong>Regla pendiente</strong><span>No se ha definido la longitud máxima de la contraseña.</span><small>No se hará ninguna suposición.</small></div><p class="workflow-question">¿Quieres añadir esa regla o continúo con lo documentado?</p>`;
  if (index===8) return `<div class="workflow-scenarios"><h3>Escenarios preparados</h3><div class="scenario-grid"><span>✓ Registro correcto</span><span>✓ Nombre vacío</span><span>✓ Correo inválido</span><span>✓ Contraseña corta</span><span>✓ Sin mayúscula</span><span>✓ Sin número</span><span>✓ Correo registrado</span></div><p class="workflow-question">¿Quieres revisar estos escenarios o añadir alguno?</p></div>`;
  if (index===10) return `<div class="workflow-cases"><div class="workflow-case-summary"><strong>Casos de prueba preparados</strong><span>5 casos · Por revisar</span></div><div class="mini-case-list"><span>TC-01 · Registro válido</span><span>TC-02 · Contraseña corta</span><span>TC-03 · Sin mayúscula</span><span>TC-04 · Sin número</span><span>TC-05 · Correo registrado</span></div><p class="workflow-question">¿Quieres aprobar estos casos o modificar alguno?</p></div>`;
  if (index===12) return `<div class="workflow-results"><div class="metric pass"><b>2</b><span>Aprobados</span></div><div class="metric fail"><b>1</b><span>Fallido</span></div><div class="metric blocked"><b>1</b><span>Bloqueado</span></div><div class="workflow-failed-case">× TC-02 · La página queda en blanco</div><p class="workflow-question">¿El fallo se reproduce al repetir los pasos?</p></div>`;
  if (index===14) return `<div class="workflow-card defect-card"><div><small>Posible defecto · Reproducción confirmada</small><strong>La página queda en blanco con una contraseña de 7 caracteres</strong><span>Esperado: mostrar un mensaje de mínimo 8 caracteres.</span><span>Obtenido: página en blanco.</span></div><span class="badge amber">Borrador</span><p class="workflow-question">¿Quieres guardar este borrador o modificar algún dato?</p></div>`;
  return `<p class="workflow-short-text">${text}</p>`;
}
function renderWorkflowExample() {
  $('#page-title').textContent='Registro de usuarios';
  $('#composer-area').hidden=false;
  showExampleSummary();
  $('#content').innerHTML=`<section class="final-example workflow-example"><header class="chat-heading"><div><h1>Revisión asistida</h1><p>La información se construye a partir de los documentos compartidos</p></div></header><section aria-label="Conversación">${WORKFLOW_EXAMPLE.map(([role,text,type],index)=>role==='user'?`<article class="message user"><div class="user-bubble">${type==='file'?`<span class="example-file">▤ requisitos-registro.md</span>`:text}</div></article>`:`<article class="message"><div class="assistant-layout"><span class="avatar" aria-hidden="true">✓</span><div class="assistant-content"><div class="assistant-name">QA Assistant</div>${workflowVisual(text,index)}</div></div></article>`).join('')}</section></section>`;
  $('#message').placeholder='Escribe la siguiente información…';
  $('#message').value='';
  updateComposer();
  $('#viewport').scrollTop=0;
  showTestCases(FINAL_CASES.map(([id,name,data,expected,status])=>({id,name,data,expected,status})),route);
  showExampleResults();
}
const SHOP_EASY_SCENARIOS=[
  ['ES-01','Registro exitoso con datos válidos','Positivo','Por revisar'],
  ['ES-02','Registro fallido por campo nombre vacío','Negativo','Por revisar'],
  ['ES-03','Registro fallido por formato de correo inválido','Negativo','Por revisar'],
  ['ES-04','Registro fallido por contraseña insegura','Negativo','Por revisar'],
  ['ES-05','Registro fallido por correo ya registrado previamente','Negativo','Por revisar']
];
const SHOP_EASY_CASES=[
  ['TC-01','Registro exitoso con datos válidos','Nombre, correo nuevo y contraseña válida','La cuenta se crea y el usuario accede a la tienda','Diseñado'],
  ['TC-02','Nombre obligatorio','Nombre vacío y datos restantes válidos','Se muestra “El campo nombre es obligatorio”','Diseñado'],
  ['TC-03','Correo inválido','Correo con formato incorrecto','Se muestra “El formato del correo es inválido”','Diseñado'],
  ['TC-04','Contraseña insegura','Contraseña sin 8 caracteres, mayúscula o número','Se muestra el mensaje de validación correspondiente','Diseñado'],
  ['TC-05','Correo ya registrado','Correo existente y contraseña válida','Se muestra un mensaje de correo ya registrado','Diseñado']
];
function shopEasyTable(headers, rows) {
  return `<div class="shop-table-wrap"><table><thead><tr>${headers.map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map((cell,index)=>`<td>${index===row.length-1?`<span class="semantic-status status-${String(cell).toLowerCase().replace(/\s+/g,'-')}">${escapeHTML(cell)}</span>`:escapeHTML(cell)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function renderShopEasySummary() {
  const req=['El nombre es obligatorio.','El correo debe tener un formato válido.','La contraseña requiere al menos 8 caracteres, una mayúscula y un número.','El correo no puede estar registrado previamente.'];
  return `<section class="ai-summary shop-summary" aria-label="Resumen de QA"><button type="button" class="shop-summary-toggle" aria-expanded="false"><span>▦</span><b>Resumen QA</b><small>4 requisitos · 5 casos · 0 resultados · 0 defectos</small><i>⌄</i></button><div class="shop-summary-panel" hidden><section><h3>Requisitos <b>4</b></h3><ul>${req.map((r,i)=>`<li>${escapeHTML(r)}<button type="button" data-shop-edit="requisito ${i+1}">Editar</button><button type="button" data-shop-delete="requisito ${i+1}">Eliminar</button></li>`).join('')}</ul></section><section><h3>Casos de prueba <b>5</b></h3><ul>${SHOP_EASY_CASES.map(c=>`<li><span>${c[0]} · ${escapeHTML(c[1])}</span><button type="button" data-shop-edit="${c[0]}">Editar</button><button type="button" data-shop-delete="${c[0]}">Eliminar</button></li>`).join('')}</ul></section><section><h3>Resultados <b>0</b></h3><p>Aún no hay casos ejecutados.</p></section><section><h3>Defectos <b>0</b></h3><p>No hay defectos registrados.</p></section></div></section>`;
}
function renderShopEasy() {
  $('#page-title').textContent='Registro de usuarios · ShopEasy';
  $('#composer-area').hidden=false;
  const messages=[
    ['user','Hola tengo una serie de requisitos de como funciona mi aplicación'],
    ['assistant','¡Hola! Con gusto te ayudo a analizar los requisitos de tu aplicación para comenzar con el proceso de QA.<br><br>¿Podrías indicarme el nombre de la aplicación, la funcionalidad que deseas probar y compartir la historia de usuario o documento de requisitos?'],
    ['user','Aplicación: ShopEasy<br>Funcionalidad: Registro de usuarios<br><br>El usuario puede crear una cuenta para comprar productos.<br><br>Datos obligatorios: Nombre, Correo electrónico y Contraseña.<br><br>Reglas: el nombre es obligatorio, el correo debe tener un formato válido, la contraseña debe tener al menos 8 caracteres, una mayúscula y un número, y el correo no puede estar registrado previamente.<br><br>Criterios: con datos válidos se crea la cuenta, el usuario accede a la tienda y si el correo ya existe se muestra un mensaje de error.'],
    ['assistant',`He registrado la información de ShopEasy y he separado lo confirmado de lo pendiente.<div class="shop-context"><b>Aplicación</b><span>ShopEasy</span><b>Funcionalidad</b><span>Registro de usuarios</span></div>${shopEasyTable(['Información','Estado'],[['Nombre obligatorio','Confirmado'],['Correo con formato válido','Confirmado'],['Contraseña segura','Confirmado'],['Mensaje exacto de validación','Pendiente']])}<p>Te recomiendo definir mensajes claros como “El campo nombre es obligatorio” y “El formato del correo es inválido”. ¿Quieres usar esos mensajes?</p>`],
    ['user','Sí, quiero que me generes ahora casos de prueba'],
    ['assistant',`He registrado las asunciones sobre los mensajes y preparado los escenarios principales.${shopEasyTable(['ID','Escenario','Tipo','Estado'],SHOP_EASY_SCENARIOS)}<p>Los escenarios negativos cubren las validaciones documentadas. ¿Estás de acuerdo para generar los casos de prueba?</p>`],
    ['user','Sí estoy de acuerdo'],
    ['assistant',`Hemos avanzado al diseño de pruebas y redactado los casos detallados.${shopEasyTable(['ID','Caso','Datos','Resultado esperado','Estado'],SHOP_EASY_CASES)}<p>Revisa y aprueba estos casos antes de ejecutarlos.</p>`]
  ];
  $('#content').innerHTML=`<section class="final-example shop-easy-chat"><header class="chat-heading"><div><h1>Registro de usuarios</h1><p>ShopEasy · Revisión de requisitos y diseño de pruebas</p></div></header><section aria-label="Conversación">${messages.map(([role,text])=>role==='user'?`<article class="message user"><div class="user-bubble">${text}</div></article>`:`<article class="message"><div class="assistant-layout"><span class="avatar">✓</span><div class="assistant-content"><div class="assistant-name">QA Assistant</div><div class="text-content">${text}</div></div></div></article>`).join('')}</section></section>`;
  $('#context').innerHTML=renderShopEasySummary();
  $('#context').hidden=false;
  $('#message').placeholder='Escribe tu respuesta…';
  $('#message').value='';
  pendingFiles=[];
  renderAttachments();
  updateComposer();
  $('#viewport').scrollTop=0;
}
function submitShopEasy(text) {
  const value=String(text||'').trim();
  if(!value) return;
  const section=$('#content .shop-easy-chat section[aria-label="Conversación"]');
  if(!section) return;
  section.insertAdjacentHTML('beforeend',`<article class="message user"><div class="user-bubble">${escapeHTML(value)}</div></article><article class="message"><div class="assistant-layout"><span class="avatar">✓</span><div class="assistant-content"><div class="assistant-name">QA Assistant</div><div class="text-content">He recibido tu comentario. Lo tendré en cuenta para revisar los requisitos y los casos de prueba. ¿Qué elemento deseas modificar?</div></div></div></article>`);
  $('#message').value='';
  updateComposer();
  $('#viewport').scrollTop=$('#viewport').scrollHeight;
}
function render() {
  saveComposer();
  // Return the single composer to its footer before replacing the welcome.
  const composerWrap=document.querySelector('.composer-wrap');
  if(composerWrap) $('#composer-area').appendChild(composerWrap);
  $('#composer-area').classList.remove('composer-welcome');
  composerWrap?.classList.remove('welcome-composer');
  route=decodeURIComponent(location.hash.slice(1)) || 'home'; closeMenu();
  window.QATestPanel.reset(route);
  document.querySelector('.main').classList.toggle('guided-active',route==='shopeasy');
  chat=route.startsWith('chat/')?state.chats.find(c=>c.id===route.split('/')[1]):null;
  $('#composer-area').hidden=route==='home'||route==='example'||route==='workflow-example';
  $('#context').hidden=true;
  if(route==='example'){ renderFinalExample(); sidebar(); return; }
  if(route==='workflow-example'){ renderWorkflowExample(); sidebar(); return; }
  if(route==='shopeasy'){ $('#composer-area').hidden=false; GuidedQA.mount(); composerRoute=route; sidebar(); return; }
  if(route==='home'){ $('#content').innerHTML=welcome(); $('#page-title').textContent='Nueva conversación'; renderWelcomeComposer(); }
  else if(route.startsWith('project/')){ const p=state.projects.find(p=>p.id===route.split('/')[1]); if(!p){location.hash='home';return;} $('#content').innerHTML=renderProject(p); $('#page-title').textContent=p.name; $('#context').hidden=false; $('#context').innerHTML=`Proyecto: ${escapeHTML(p.name)} · ${p.documents.length} fuente(s)`; }
  else if(chat)renderChat();
  else{location.hash='home';return;}
  sidebar(); if(!chat)$('#viewport').scrollTop=0;
  renderInference();
  composerRoute=route;
  const draft=state.drafts?.[route];
  $('#message').value=draft?.text || '';
  pendingFiles=draft?.files || [];
  $('#attachment-status').hidden=true;
  renderAttachments();updateComposer();
  updateScrollBottom();
}
function renderWelcomeComposer() {
  const welcome = $('#content')?.querySelector('.welcome-minimal');
  const area=document.querySelector('#composer-area');
  const wrap=area?.querySelector('.composer-wrap');
  if (!welcome || !area || !wrap) return;
  area.hidden=false;
  area.classList.add('composer-welcome');
  wrap.classList.add('welcome-composer');
  if (!welcome.contains(wrap)) welcome.appendChild(wrap);
}
let welcomeAI = null;
function ensureWelcomeAI() {
  if (welcomeAI || !globalThis.QaAssistantAI) return welcomeAI;
  welcomeAI = globalThis.QaAssistantAI.create({
    endpoint: '/api/qa-assistant',
    local: false,
    onUpdate: renderWelcomeAIState
  });
  return welcomeAI;
}
function renderWelcomeAIState(current) {
  const host=$('#content')?.querySelector('.welcome-ai-conversation');
  if (!host) return;
  if ((current.messages||[]).length) activateWelcomeChat();
  const messages=(current.messages||[]).map(item=>{
    const body=`<div>${escapeHTML(item.content||item.text||'')}</div>`;
    const question=item.role==='assistant'&&item.question
      ? `<div class="welcome-ai-question">${escapeHTML(item.question)}</div>` : '';
    const artifacts=item.role==='assistant'&&item.artifacts
      ? renderWelcomeArtifacts(item.artifacts) : '';
    return `<article class="welcome-ai-message ${item.role}"><b>${item.role==='user'?'Tú':'QA Assistant'}</b>${body}${artifacts}${question}</article>`;
  }).join('');
  host.innerHTML=messages+
    (current.loading?'<p class="welcome-ai-loading">QA Assistant está preparando una respuesta…</p>':'')+
    (current.error?`<p class="welcome-ai-error">${escapeHTML(current.error)}</p>`:'');
  host.scrollTop=host.scrollHeight;
  const input=$('#message');
  const send=$('.composer .send');
  if (input) input.disabled=!!current.loading;
  if (send) send.disabled=!!current.loading || !input?.value.trim();
  renderWelcomeSummary(current);
  showTestCases((current.testCases||[]).map((item,i)=>({
    id:item.id||'TC-'+String(i+1).padStart(2,'0'),name:item.title||item.name||item.text||'Caso de prueba',data:item.data,expected:item.expected,status:item.status||'Por revisar'
  })),route);
  window.QATestPanel.setResults(['Caso','Esperado','Obtenido / reporte','Estado'],
    (current.executions||[]).map((item,i)=>typeof item==='string'
      ? [`E-${i+1}`,'No especificado',item,'Sin verificar']
      : [item.id||`E-${i+1}`,item.expected||'No especificado',item.obtained||item.result||item.text||'No especificado',item.status||'Sin verificar']),route,
    'Resultados registrados en la conversación. Revisa su evidencia; este asistente no ejecuta las pruebas.');
  const automation=current.automationCandidates||[];
  window.QATestPanel.setAutomation(['Referencia','Propuesta','Motivo','Estado'],
    automation.map((item,i)=>typeof item==='string'
      ? [`AUTO-${i+1}`,item,'No especificado','Propuesta sin ejecutar']
      : [item.id||`AUTO-${i+1}`,item.title||item.name||item.text||item.description||JSON.stringify(item),item.reason||'No especificado',item.status||'Propuesta sin ejecutar']),route,undefined,
    automation.map(item=>{
      if(typeof item==='object'&&typeof item.automated==='boolean') return item.automated;
      const status=typeof item==='string'?'':String(item.status||'').toLowerCase();
      const recommendation=typeof item==='string'?item:item.recommendation||item.title||item.name||item.text||'';
      return !['manual','not_automated','rejected','pending','pendiente'].includes(status) && !/manual|no automatiz/i.test(recommendation);
    }));
}
function renderWelcomeArtifacts(current) {
  const blocks=[];
  if(current.application||current.functionality) blocks.push(`<section class="welcome-ai-artifact"><h3>Contexto identificado</h3><div class="welcome-ai-facts">${current.application?`<div><small>Aplicación</small><strong>${escapeHTML(current.application)}</strong></div>`:''}${current.functionality?`<div><small>Funcionalidad</small><strong>${escapeHTML(current.functionality)}</strong></div>`:''}</div></section>`);
  if(current.requirements?.length||current.rules?.length||current.acceptanceCriteria?.length) blocks.push(`<section class="welcome-ai-artifact"><h3>Información identificada</h3><ul>${[...(current.requirements||[]),...(current.rules||[]),...(current.acceptanceCriteria||[])].slice(0,8).map(item=>`<li>${escapeHTML(typeof item==='string'?item:item.text||item.name||item.description||JSON.stringify(item))}</li>`).join('')}</ul></section>`);
  if(current.ambiguities?.length||current.assumptions?.length) blocks.push(`<section class="welcome-ai-artifact warning"><h3>Pendiente de confirmar</h3><ul>${[...(current.ambiguities||[]),...(current.assumptions||[])].slice(0,6).map(item=>`<li>${escapeHTML(typeof item==='string'?item:item.text||item.description||JSON.stringify(item))}</li>`).join('')}</ul></section>`);
  if(current.scenarios?.length) blocks.push(`<section class="welcome-ai-artifact"><h3>Escenarios preparados <span>${current.scenarios.length}</span></h3><div class="welcome-ai-table scenario-table"><div><b>ID</b><b>Escenario</b><b>Tipo</b><b>Estado</b></div>${current.scenarios.slice(0,12).map((item,i)=>{const value=typeof item==='string'?{text:item}:item;const title=value.title||value.name||value.text||'Escenario';const type=value.type||(/válid|exitos|correct/i.test(title)?'Positivo':'Negativo');return `<div><span>ES-${String(i+1).padStart(2,'0')}</span><span>${escapeHTML(title)}</span><span>${escapeHTML(type)}</span><span>${escapeHTML(value.status||'Por revisar')}</span></div>`}).join('')}</div></section>`);
  if(current.testCases?.length) blocks.push(`<section class="welcome-ai-artifact"><h3>Casos de prueba <span>${current.testCases.length}</span></h3><div class="welcome-ai-table"><div><b>ID</b><b>Caso</b><b>Estado</b></div>${current.testCases.slice(0,8).map((item,i)=>`<div><span>${escapeHTML(item.id||'TC-'+String(i+1).padStart(2,'0'))}</span><span>${escapeHTML(item.title||item.name||item.text||'Caso de prueba')}</span><span>${escapeHTML(item.status||'Por revisar')}</span></div>`).join('')}</div></section>`);
  if(current.executions?.length) blocks.push(`<section class="welcome-ai-artifact"><h3>Resultados <span>${current.executions.length}</span></h3><ul>${current.executions.slice(0,8).map(item=>`<li>${escapeHTML(typeof item==='string'?item:(item.id||'Caso')+' · '+(item.status||item.result||'Sin estado'))}</li>`).join('')}</ul></section>`);
  if(current.defects?.length) blocks.push(`<section class="welcome-ai-artifact warning"><h3>Defectos <span>${current.defects.length}</span></h3><ul>${current.defects.slice(0,6).map(item=>`<li>${escapeHTML(typeof item==='string'?item:item.title||item.description||item.text||'Defecto')}</li>`).join('')}</ul></section>`);
  return blocks.join('');
}
async function sendWelcomeAI(text) {
  if(globalThis.GuidedQA) {
    if(!String(text||'').trim()) return;
    GuidedQA.queue(text);
    $('#message').value='';
    location.hash='shopeasy';
    return;
  }
  const welcome=$('#content')?.querySelector('.welcome-minimal');
  if (!welcome) return;
  let host=welcome.querySelector('.welcome-ai-conversation');
  if (!host) {
    host=document.createElement('section');
    host.className='welcome-ai-conversation';
    host.setAttribute('aria-live','polite');
    welcome.appendChild(host);
  }
  const composer=document.querySelector('#composer');
  if (composer) {
    const textarea=composer.querySelector('textarea');
    const send=composer.querySelector('.send');
    textarea.value='';
    send.disabled=true;
  }
  try {
    activateWelcomeChat();
    await ensureWelcomeAI().send(text);
  } catch (error) {
    renderWelcomeAIState(ensureWelcomeAI().getState());
  }
}
function activateWelcomeChat() {
  const main=document.querySelector('.main');
  if (main.classList.contains('ai-chat-active')) return;
  main.classList.add('ai-chat-active');
  const welcome=$('#content')?.querySelector('.welcome-minimal');
  const wrap=document.querySelector('#composer-area .composer-wrap') ||
    welcome?.querySelector('.composer-wrap');
  if (wrap) document.querySelector('#composer-area').appendChild(wrap);
  if (wrap) wrap.classList.remove('welcome-composer');
  $('#composer-area').hidden=false;
  $('#composer-area').classList.remove('composer-welcome');
  $('#context').hidden=false;
  $('#message').placeholder='Escribe tu respuesta…';
  $('#message').focus();
}
function renderWelcomeSummary(current) {
  const context=$('#context');
  if (!context || !document.querySelector('.main.ai-chat-active')) return;
  const counts=[
    ['Requisitos', (current.requirements||[]).length+(current.rules||[]).length+(current.acceptanceCriteria||[]).length],
    ['Casos', (current.testCases||[]).length],
    ['Resultados', (current.executions||[]).length],
    ['Defectos', (current.defects||[]).length]
  ];
  const section=(title,items,empty)=>{
    const values=items||[];
    return `<section class="ai-summary-section"><h4>${title}<span>${items?.length||0}</span></h4>${values.length?`<ul>${values.map((item,index)=>`<li><span>${escapeHTML(typeof item==='string'?item:item.title||item.name||item.text||item.description||item.id||JSON.stringify(item))}</span><button type="button" data-summary-edit="${escapeHTML(title)}" data-summary-index="${index}">Editar</button></li>`).join('')}</ul>`:`<p>${empty}</p>`}</section>`;
  };
  const requirements=[...(current.requirements||[]),...(current.rules||[]),...(current.acceptanceCriteria||[])];
  const summary=counts.some(([,count])=>count) ? document.createElement('div') : null;
  if(summary) summary.innerHTML=`${section('Requisitos',requirements,'Todavía no hay requisitos.')} ${section('Casos de prueba',current.testCases,'Se crearán después de aprobar los escenarios.')} ${section('Resultados',current.executions,'Los casos aún no se han ejecutado.')} ${section('Defectos',current.defects,'No hay defectos registrados.')}`;
  window.QATestPanel.setRequirements(['ID','Requisito'],requirements.map((item,index)=>[
    typeof item==='object'&&item.id||`R${index+1}`,typeof item==='string'?item:item.title||item.name||item.text||item.description||JSON.stringify(item)
  ]),route,'Requisitos y resumen actual de QA. Usa Editar para preparar una solicitud en el mensaje.',summary);
  context.innerHTML='';
  context.hidden=true;
  summary?.querySelectorAll('[data-summary-edit]').forEach(button=>{
    button.onclick=()=>{
      const label=button.dataset.summaryEdit;
      const input=$('#message');
      input.value=`Quiero editar ${label.toLowerCase()} ${Number(button.dataset.summaryIndex)+1}: `;
      input.dispatchEvent(new Event('input'));
      window.QATestPanel.close();
      input.focus();
      input.setSelectionRange(input.value.length,input.value.length);
    };
  });
}
function updateScrollBottom() {
  const button=$('#scroll-bottom'), viewport=$('#viewport');
  if(!button||!viewport) return;
  const active=route.startsWith('chat/')||route==='example'||route==='workflow-example';
  const away=viewport.scrollHeight-viewport.scrollTop-viewport.clientHeight>120;
  button.hidden=!active||!away;
}
function startProject() { if(chat?.messages.length)newChat();else ensureChat();chat.stage='project-name';assistant('Comencemos con tu proyecto. Guardaré su contexto aquí para acompañarte en las distintas actividades de QA.\n\n¿Cómo se llama la aplicación o el proyecto que quieres probar?','start'); }
function demo() {
  let p=state.projects.find(p=>p.id==='demo'); if(!p){state.projects.push(initial().projects[0]);}
  newChat('demo'); chat.demo=true; chat.title='Ejemplo · Registro de usuarios';
  add('user','Quiero probar el registro de usuarios de una tienda.');
  assistant('Perfecto. Para empezar, cuéntame qué debería poder hacer el usuario y qué información debe introducir.');
  add('user','Como cliente quiero crear una cuenta con mi correo y contraseña para poder comprar en la tienda.');
  assistant('Entendí que el usuario debe crear una cuenta utilizando un correo y una contraseña.\n\nPara analizar correctamente la funcionalidad necesito conocer las reglas de cada campo. ¿Qué condiciones debe cumplir el correo y qué condiciones debe cumplir la contraseña?');
  add('user','El correo debe tener un formato válido. La contraseña debe tener entre 8 y 20 caracteres, una mayúscula y un número.');
  assistant('Hasta ahora tenemos estas reglas:\n\n• El correo debe tener un formato válido.\n• La contraseña debe tener entre 8 y 20 caracteres.\n• Debe incluir una letra mayúscula.\n• Debe incluir un número.\n\nPara completar el comportamiento esperado, necesito saber:\n\n• ¿Qué ocurre si el correo ya está registrado?\n• ¿Qué mensaje aparece si la contraseña no cumple una regla?\n• ¿La cuenta se crea automáticamente después de enviar el formulario?');
  add('user','Si el correo ya está registrado se muestra “El correo ya está registrado”. Si la contraseña no cumple, se muestra un mensaje debajo del campo. La cuenta se crea automáticamente si todo es válido.');
  assistant('Perfecto. Ahora el comportamiento principal está más claro:\n\n• Un correo nuevo permite continuar.\n• Un correo registrado muestra un mensaje de error.\n• Una contraseña inválida muestra el error debajo del campo.\n• Una contraseña válida permite crear la cuenta.\n\nTambién aparecen escenarios de registro válido, contraseña fuera de los límites, reglas incumplidas, correo inválido y correo ya registrado. ¿Quieres que prepare los casos de prueba?');
  add('user','Sí, prepara los casos de prueba.');
  chat.cases=[
    {id:'TC-01',name:'Registro válido',data:'qa@example.com · Abcdefg1',expected:'La cuenta se crea correctamente.',approved:false},
    {id:'TC-02',name:'Contraseña menor al mínimo',data:'qa@example.com · Abcdef1',expected:'Se informa que debe tener al menos 8 caracteres.',approved:false},
    {id:'TC-03',name:'Contraseña en el límite mínimo',data:'qa@example.com · Abcdefg1',expected:'El registro continúa.',approved:false},
    {id:'TC-04',name:'Contraseña mayor al máximo',data:'qa@example.com · Abcdefghijklmno123456',expected:'Se informa que supera la longitud máxima.',approved:false},
    {id:'TC-05',name:'Contraseña sin mayúscula',data:'abcdefg1',expected:'Se informa que falta una mayúscula.',approved:false},
    {id:'TC-06',name:'Contraseña sin número',data:'Abcdefgh',expected:'Se informa que falta un número.',approved:false},
    {id:'TC-07',name:'Correo ya registrado',data:'cliente-existente@example.com',expected:'Se muestra el mensaje de correo duplicado.',approved:false}
  ];
  syncCases(); completed('cases'); assistant('Preparé una propuesta de casos de prueba con escenarios válidos, inválidos y valores límite. Revisa los datos y resultados esperados antes de aprobarlos.','cases');
  add('user','Quiero automatizar los casos repetitivos con Playwright.');
  assistant('Los casos de validación de contraseña y correo son buenos candidatos para automatización porque repiten los mismos pasos y tienen resultados verificables. Antes de implementarlos conviene confirmar la estabilidad, los correos únicos, la limpieza de datos, el entorno y el mantenimiento de selectores. La comprensión de los mensajes conviene revisarla manualmente.','automation');
  add('user','Ejecuté el caso de contraseña de 7 caracteres. Esperaba un mensaje de validación, pero la página quedó en blanco. Ocurre en Chrome y se reproduce siempre.');
  assistant('Entiendo que existe una diferencia entre el resultado esperado y el obtenido.\n\nEsperado: el formulario debe mostrar un mensaje de validación y no crear la cuenta.\n\nObtenido: la página queda en blanco.\n\nPara comprobarla necesito los pasos exactos, los datos utilizados, la versión de Chrome, el entorno y una captura o log. Primero descartaré problemas de datos y configuración; si se descartan, prepararé el reporte del defecto.','results');
  add('user','Tengo los pasos y una captura. La cuenta no se creó.');
  assistant('Con la información disponible, el comportamiento parece un defecto reproducible.\n\nBorrador:\n\nTítulo: La página queda en blanco al usar una contraseña con menos de 8 caracteres.\n\nResultado esperado: el sistema debe mostrar un mensaje de validación.\n\nResultado obtenido: la página queda en blanco.\n\nSiguiente paso: revisar el reporte y determinar la severidad según el impacto. Después habrá que verificar la corrección y ejecutar las pruebas relacionadas.','defect',{defect:{title:'La página queda en blanco al usar una contraseña con menos de 8 caracteres.',steps:'Abrir el registro, introducir un correo válido, usar una contraseña de 7 caracteres y enviar el formulario.',expected:'Mostrar el mensaje de validación y no crear la cuenta.',actual:'La página queda en blanco.',evidence:'Captura disponible; navegador Chrome; la cuenta no fue creada.',severity:'Alta'}});
  add('user','Desarrollo entregó una corrección.');
  assistant('Para verificar la corrección:\n\n1. Ejecutar nuevamente el caso original.\n2. Confirmar que aparezca el mensaje esperado.\n3. Ejecutar los casos relacionados.\n4. Comprobar que el registro válido siga funcionando.\n5. Revisar que no haya efectos inesperados.\n\nSi el fallo continúa, el defecto permanece abierto; si aparece otro efecto no deseado, se documenta por separado.','summary');
  renderChat(); sidebar(); save();
}
function analyzeDemo() { demo(); }
function generateCases(force=false) {
  if(!state.skills.manual){assistant('El skill de diseño está desactivado. Puedes activarlo en Configuración y skills.');return;}
  if(!chat.demo && !force){assistant('Para diseñar casos necesito conocer las reglas y el resultado esperado. Pega el requisito o describe la funcionalidad.','example-choice');return;}
  if(!chat.cases.length)chat.cases=[{id:'TC-01',name:'Registro válido',data:'qa@example.com · Abcdefg1',expected:'La cuenta se crea correctamente.',approved:false},{id:'TC-02',name:'Contraseña menor al mínimo',data:'qa@example.com · Abcdef1',expected:'Se informa que la contraseña debe tener al menos 8 caracteres.',approved:false},{id:'TC-03',name:'Contraseña en el límite válido',data:'qa@example.com · Abcdefg1',expected:'El registro continúa porque cumple el mínimo.',approved:false},{id:'TC-04',name:'Contraseña sin número',data:'qa@example.com · Abcdefgh',expected:'Se informa que falta un número.',approved:false},{id:'TC-05',name:'Correo con formato inválido',data:'correo-invalido · Abcdefg1',expected:'Se informa que el correo no tiene un formato válido.',approved:false}];
  if(project())project().cases=chat.cases; completed('cases');assistant('Preparé una propuesta con particiones de equivalencia y valores límite. Revisa los datos y los resultados esperados antes de aprobar. Los mensajes exactos deben validarse con el equipo.','cases');
}
function results() {if(!state.skills.defects){assistant('El skill de resultados y defectos está desactivado. Puedes activarlo en Configuración.');return;}if(!chat.demo){chat.stage='result-input';assistant('Compararemos lo esperado con lo obtenido y revisaremos evidencia antes de hablar de un defecto.\n\n¿Qué prueba ejecutaste y cuál fue su resultado esperado y real?','example-choice');return;}completed('results');assistant('Voy a comparar los resultados del conjunto de ejemplo. Un fallo indica una diferencia; todavía debemos descartar problemas de datos, entorno o configuración.','results');}
function defect() {assistant('Prepararé un borrador editable con lo observado. Revisa los pasos, el entorno y el impacto antes de aprobarlo.','defect',{defect:{title:'Página en blanco al registrar una contraseña de 7 caracteres',steps:'1. Abrir el registro en Chrome.\n2. Ingresar un correo válido no registrado.\n3. Ingresar la contraseña Abcdef1.\n4. Pulsar Crear cuenta.',expected:'Permanecer en el formulario e informar el mínimo de 8 caracteres. No crear la cuenta.',actual:'La página queda en blanco, sin mensaje de validación.',evidence:'Chrome · versión y sistema operativo pendientes.\nAdjuntar captura o log y confirmar que no se creó la cuenta.',severity:'Alta'}});}
async function respond(text, files=[]) {
  const lower = String(text||'').toLowerCase();
  extractSlots(text, files);
  if (chat.demo && demoGuidance(text)) return;
  if(chat.stage==='project-name'){
    const p={id:uid(),name:text.slice(0,100),description:'',documents:[],progress:[],cases:[]};
    state.projects.push(p);chat.projectId=p.id;chat.title=`Proyecto: ${p.name}`;chat.stage='project-description';
    const c=contextOf();c.task='t1';c.next='Describir el proyecto';save();
    assistant(`He creado el proyecto local «${p.name}».\n\n¿Para qué sirve la aplicación y qué puede hacer su usuario principal?`);
    return;
  }
  if(chat.stage==='project-description'){
    project().description=text;chat.stage='project-docs';
    const c=contextOf();c.task='t1';c.next='Compartir una historia o ticket';save();
    assistant('Ya tenemos un punto de partida. No asumiré reglas a partir de esta descripción.\n\n¿Tienes una historia de usuario, un README o un ticket con criterios de aceptación que podamos revisar?');
    return;
  }
  if(chat.stage==='clarification'){
    chat.stage=null;
    const c=contextOf();c.task='t1';c.next='Confirmar criterios';save();
    assistant('Guardé tu aclaración en la conversación como información proporcionada por ti. En un proyecto real habría que contrastarla con la fuente del requisito.\n\n¿Qué criterio de aceptación quieres verificar primero?');
    return;
  }
  if(chat.stage==='result-input'){
    chat.stage='reproduction';
    const c=contextOf();c.task='t3';c.next='Comprobar si se reproduce';save();
    assistant('Conservo tu reporte como observación, no como defecto confirmado.\n\n¿Se reproduce al repetir los mismos pasos con los mismos datos?');
    return;
  }
  if(chat.stage==='reproduction'){
    chat.stage=null;
    const c=contextOf();c.task='t3';c.next='Pedir entorno y evidencias';save();
    assistant('Gracias. Antes de redactar el reporte necesitamos separar evidencia e hipótesis.\n\n¿Qué navegador, versión y entorno utilizaste? Puedes adjuntar el log o una captura como referencia; el prototipo no analiza imágenes.');
    return;
  }
  if(/crear proyecto|nuevo proyecto/.test(lower)){startProject();return;}
  const ctx = contextOf();
  const asksForCases = /genera|generar|muestra|mostrar|crea|crear|diseña|diseñar|casos de prueba|tests?|tabla/.test(lower);
  if (asksForCases) {
    ctx.slots.historia = true;
    ctx.slots.reglas = true;
    ctx.slots.criterios = true;
    ctx.slots.escenarios = true;
    ctx.slots.datos = true;
    ctx.slots.resultados = true;
    ctx.task = 't2';
    ctx.subtask = '1.1.1';
    ctx.next = 'Revisar los casos propuestos';
    save();
    generateCases(true);
    return;
  }
  const inference = inferTask(text, ctx);
  const step = nextStep(inference.task, ctx);
  ctx.task = step.task.id;
  ctx.confidence = inference.confidence;
  ctx.next = step.next;
  save();
  ctx.subtask = step.subtask || ctx.subtask;
  const g = buildGuidance(inference, step);
  g.subtask = step.subtask || ctx.subtask;
  g.done = subtaskState(ctx, step.task).done.length;
  g.total = subtaskState(ctx, step.task).list.length;
  assistant(g.understood, 'guidance', {guidance:g});
}

async function submitMessage(text) {
  if (busy || (!text.trim() && !pendingFiles.length)) return;
  const files=pendingFiles.slice();
  pendingFiles=[];
  $('#message').value='';
  saveComposer();
  ensureChat();
  let content=text.trim();
  if (files.length) {
    content+=(content?'\n\n':'')+files.map(f=>`Adjunto: ${f.name}${f.text?'\n'+f.text:' (contenido no interpretado en el prototipo)'}`).join('\n\n');
    if (project()) project().documents.push(...files);
  }
  add('user',content);
  if (chat.title==='Nueva conversación') chat.title=text.trim().slice(0,55)||'Documentación compartida';
  renderAttachments();
  $('#attachment-status').hidden=true;
  busy=true;
  updateComposer();
  try { await respond(text.trim() || 'Comparto documentación para revisar requisitos.', files); }
  finally { busy=false;updateComposer();save();sidebar(); }
}
function handleAction(action,el) {
  if(action==='new'){newChat();$('#message').focus();return;}
  if(action==='toggle-inference'){
    const ctx=contextOf(); if(ctx){ctx.open=!ctx.open;save();renderInference();}
    return;
  }
  if(action==='correct-task'){
    const ctx=contextOf();
    if(ctx){ctx.task=null;ctx.confidence='baja';ctx.next='Aclarar el objetivo';save();renderInference();}
    assistant('Ajustemos la interpretación. Escribe qué quieres lograr con tus palabras; por ejemplo: entender un requisito, diseñar casos o revisar un fallo.');
    return;
  }
  if(action==='start'){startProject();return;}
  if(action==='demo'){demo();return;}
  if(action==='attach'){ $('#file').click();return; }
  if(action==='backup'){download('qa-assistant-espacio.json',JSON.stringify(state,null,2),'application/json');return;}
  if(action.startsWith('project-')){const id=el.dataset.project;const previous=state.chats.findLast(c=>c.projectId===id);if(previous){chat=previous;location.hash=`chat/${chat.id}`;route=`chat/${chat.id}`;render();}else newChat(id);if(action==='project-chat')return;if(action==='project-attach'){$('#file').click();return;}action=action.replace('project-','');}
  ensureChat();
  const m=el?.dataset.id?chat.messages.find(m=>m.id===el.dataset.id):null;
  if(action==='beginner'){submitMessage('No sé por dónde empezar a probar mi aplicación.');return;}
  if(action==='analyze'){if(project()?.id==='demo'){chat.demo=true;analyzeDemo();}else{chat.stage='requirement';const ctx=contextOf();ctx.task='t1';ctx.next='Compartir una historia o ticket';save();assistant('Revisaré el propósito, las reglas y los criterios de aceptación; después separaremos las dudas de los escenarios.\n\nComparte una historia de usuario o pega la descripción del ticket. Si solo tienes el enlace, necesitaré también su contenido.','example-choice');}return;}
  if(action==='cases'){if(project()?.id==='demo')chat.demo=true;generateCases(true);return;}
  if(action==='generate'){generateCases(true);return;}
  if(action==='scenarios'){assistant('Propongo comenzar por el registro y las validaciones de contraseña. Los escenarios no documentados quedan señalados, no se convierten en requisitos.','scenarios');return;}
  if(action==='clarify'){chat.stage='clarification';assistant('¿Qué regla quieres aclarar y cuál es su fuente?');return;}
  if(action==='priorities'){chat.stage='clarification';assistant('La prioridad se basa en impacto y probabilidad. ¿Qué escenario cambiarías y por qué?');return;}
  if(action==='automation'){if(!chat.demo){assistant('Para decidir qué automatizar necesitamos saber frecuencia, estabilidad, mantenimiento y si el resultado requiere criterio humano.\n\n¿Qué prueba repites con más frecuencia?','example-choice');return;}assistant('Voy a valorar repetibilidad, frecuencia, estabilidad y coste. Estas recomendaciones son revisables, no una decisión automática.','automation');return;}
  if(action==='code'){assistant('Esta es una propuesta de prueba con Playwright, usando selectores accesibles. Es un ejemplo de referencia, no una prueba ejecutada.','code');return;}
  if(action==='results'){if(project()?.id==='demo')chat.demo=true;results();return;}
  if(action==='repro'){add('user','Sí, el fallo de la demostración se reproduce siempre.');defect();return;}
  if(action==='intermittent'||action==='once'){add('user',action==='once'?'Solo lo probé una vez.':'El fallo es intermitente.');assistant('No podemos confirmar aún la reproducibilidad. Repite los pasos con el mismo entorno y registra cuándo falla. Verifica también consola, red y datos antes de atribuirlo al producto.\n\n¿Qué error aparece en la consola?');return;}
  if(action==='edit-case'){m.editCase=el.dataset.case;save();renderChat();return;}
  if(action==='cancel-edit'){if(m.caseDrafts)delete m.caseDrafts[m.editCase];delete m.editCase;save();renderChat();return;}
  if(action==='approve-case'){const c=chat.cases.find(c=>c.id===el.dataset.case);c.approved=!c.approved;syncCases();renderChat();return;}
  if(action==='approve-all'){chat.cases.forEach(c=>c.approved=true);syncCases();renderChat();notify('Casos aprobados localmente. No se ejecutaron pruebas.');return;}
  if(action==='jira-draft'){assistant('No hay conexión con Jira. Primero guarda los cambios del borrador; luego puedes copiarlo o exportarlo para revisarlo con tu equipo. No se ha creado ningún ticket externo.');return;}
  if(action==='summary'){assistant('Este resumen distingue propuestas, decisiones y verificaciones pendientes.','summary');return;}
  if(action==='revise'){chat.stage='clarification';assistant('¿Qué parte del resultado quieres corregir? Indica el caso o la regla y el cambio esperado.');$('#message').focus();return;}
  if(action==='copy'||action==='export'){const node=document.querySelector(`[data-message="${m.id}"] .assistant-content`);const clone=node.cloneNode(true);clone.querySelectorAll('.actions,.result-toolbar').forEach(n=>n.remove());clone.querySelectorAll('input,textarea,select').forEach(n=>n.replaceWith(document.createTextNode(n.value)));const text=clone.innerText;if(action==='export')download('qa-resultado.txt',text);else copy(text);return;}
  if(action==='csv'){const rows=[['ID','Objetivo','Datos','Esperado','Estado'],...chat.cases.map(c=>[c.id,c.name,c.data,c.expected,c.approved?'Aprobado':'Por revisar'])];download('qa-casos.csv','\uFEFF'+rows.map(row=>row.map(v=>'"'+String(v).replace(/^[=+@-]/,"'$&").replace(/"/g,'""')+'"').join(',')).join('\r\n'),'text/csv;charset=utf-8');}
}
function syncCases(){if(project())project().cases=chat.cases;save();}
function download(name,text,type='text/plain;charset=utf-8'){const url=URL.createObjectURL(new Blob([text],{type}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);notify('Archivo exportado.');}
async function copy(text){try{await navigator.clipboard.writeText(text);notify('Resultado copiado.');}catch{notify('El navegador no permite copiar. Puedes exportar el resultado como .txt.');}}
function renderAttachments(){$('#attachments').innerHTML=pendingFiles.map((f,i)=>`<span class="attachment">${escapeHTML(f.name)} · ${f.text?'Texto disponible':'Solo referencia; pega el contenido'}<button type="button" data-remove="${i}" aria-label="Quitar ${escapeHTML(f.name)}">×</button></span>`).join('');}
function updateComposer(){$('.send').disabled=busy||(!$('#message').value.trim()&&!pendingFiles.length);$('#message').style.height='auto';$('#message').style.height=Math.min(150,Math.max(49,$('#message').scrollHeight))+'px';}
document.addEventListener('click',e=>{const remove=e.target.closest('[data-remove]');if(remove){pendingFiles.splice(Number(remove.dataset.remove),1);renderAttachments();updateComposer();saveComposer();return;}const el=e.target.closest('[data-action]');if(el){if(busy){notify('Espera a que termine la respuesta.');return;}handleAction(el.dataset.action,el);}});
document.addEventListener('click',e=>{
  const isExample=route==='example'||route==='workflow-example';
  if (route === 'shopeasy') {
    const toggle=e.target.closest('.shop-summary-toggle');
    if(toggle){const panel=toggle.nextElementSibling;const open=toggle.getAttribute('aria-expanded')==='true';toggle.setAttribute('aria-expanded',String(!open));panel.hidden=open;return;}
    const edit=e.target.closest('[data-shop-edit]');
    if(edit){$('#message').value=`Quiero editar ${edit.dataset.shopEdit}: `;updateComposer();$('#message').focus();return;}
    const remove=e.target.closest('[data-shop-delete]');
    if(remove && confirm(`¿Eliminar ${remove.dataset.shopDelete}?`)){remove.closest('li')?.remove();notify('Elemento eliminado del resumen.');return;}
  }
  const summaryToggle=e.target.closest('[data-example-summary-toggle]');
  if (summaryToggle && route === 'example') {
    const content=document.getElementById('example-summary-content');
    const open=summaryToggle.getAttribute('aria-expanded')==='true';
    summaryToggle.setAttribute('aria-expanded',String(!open));
    content.hidden=open;
    return;
  }
  const tab=e.target.closest('[data-example-tab]');
  if (tab && isExample) {
    const name=tab.dataset.exampleTab;
    document.querySelectorAll('[data-example-tab]').forEach(b=>b.classList.toggle('active',b===tab));
    document.querySelectorAll('[data-example-panel]').forEach(p=>p.hidden=p.dataset.examplePanel!==name);
    return;
  }
  const compose=e.target.closest('[data-example-compose]');
  if (compose && isExample) {
    window.QATestPanel.close();
    $('#message').value=compose.dataset.exampleCompose;
    updateComposer();
    $('#message').focus();
    $('#message').setSelectionRange($('#message').value.length,$('#message').value.length);
    const toggle=document.querySelector('[data-example-summary-toggle]');
    const content=document.getElementById('example-summary-content');
    if (toggle && content) {
      toggle.setAttribute('aria-expanded','false');
      content.hidden=true;
    }
    return;
  }
  const edit=e.target.closest('[data-example-edit]');
  if (!edit || !isExample) return;
  window.QATestPanel.close();
  const id=edit.dataset.exampleEdit;
  const item=FINAL_CASES.find(c=>c[0]===id);
  if (!item) return;
  const prompt=`Quiero modificar el caso ${item[0]} · ${item[1]}. Datos actuales: ${item[2]}. Resultado esperado actual: ${item[3]}. Quiero cambiar: `;
  $('#message').value=prompt;
  updateComposer();
  $('#message').focus();
  $('#message').setSelectionRange(prompt.length,prompt.length);
  const toggle=document.querySelector('[data-example-summary-toggle]');
  const content=document.getElementById('example-summary-content');
  if (toggle && content) {
    toggle.setAttribute('aria-expanded','false');
    content.hidden=true;
  }
  notify('Describe el cambio y envíalo desde el campo de mensaje.');
});
document.addEventListener('click',e=>{
  if (route !== 'example' || e.target.closest('.example-workspace')) return;
  const toggle=document.querySelector('[data-example-summary-toggle]');
  const content=document.getElementById('example-summary-content');
  if (toggle && content) {
    toggle.setAttribute('aria-expanded','false');
    content.hidden=true;
  }
});
document.addEventListener('submit',e=>{if(e.target.id==='composer'){e.preventDefault();if(route==='shopeasy'){submitShopEasy($('#message').value);return;}if(route==='home'&&globalThis.QaAssistantAI){sendWelcomeAI($('#message').value);return;}submitMessage($('#message').value);return;}const form=e.target.closest('[data-form]');if(!form)return;e.preventDefault();const data=new FormData(form);const m=chat.messages.find(m=>m.id===form.dataset.id);if(form.dataset.form==='case'){const c=chat.cases.find(c=>c.id===form.dataset.case);c.name=data.get('name');c.data=data.get('data');c.expected=data.get('expected');c.approved=false;if(m.caseDrafts)delete m.caseDrafts[c.id];delete m.editCase;syncCases();notify('Caso actualizado. Requiere una nueva aprobación.');}else{m.defect=Object.fromEntries(data);m.approved=true;save();notify('Borrador aprobado localmente. No se ha enviado a Jira.');}renderChat();});
document.addEventListener('input', e => {
  const form=e.target.closest('[data-form]');
  if (!form || !chat || !e.target.name) return;
  const m=chat.messages.find(m=>m.id===form.dataset.id);
  if (form.dataset.form==='case') {
    m.caseDrafts ??= {};
    m.caseDrafts[form.dataset.case] ??= {};
    m.caseDrafts[form.dataset.case][e.target.name]=e.target.value;
  } else {
    m.defect[e.target.name]=e.target.value;
    m.approved=false;
    form.querySelector('h3').textContent='Borrador actualizado · Pendiente de aprobación';
  }
  save();
});
$('#message').addEventListener('input',()=>{updateComposer();saveComposer();});
$('#message').addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing){e.preventDefault();if(route==='shopeasy')submitShopEasy(e.target.value);else if(route==='home'&&globalThis.QaAssistantAI)sendWelcomeAI(e.target.value);else submitMessage(e.target.value);}});
$('#attach').addEventListener('click',()=>$('#file').click());
$('#file').addEventListener('change',async e=>{const issues=[];for(const f of e.target.files){if(f.size>1024*1024){issues.push(`No se adjuntó ${f.name}: supera el límite de 1 MB. Reduce su tamaño y vuelve a intentarlo.`);continue;}let text='';if(/\.(txt|md|csv|json|log|html)$/i.test(f.name)){try{text=await f.text();}catch{issues.push(`No se pudo leer ${f.name}. Prueba de nuevo o pega su contenido.`);continue;}}else issues.push(`${f.name}: solo se adjunta la referencia. Pega el contenido para revisarlo.`);pendingFiles.push({name:f.name,text});}e.target.value='';$('#attachment-status').textContent=issues.map(s=>'⚠ '+s).join('\n');$('#attachment-status').hidden=!issues.length;renderAttachments();updateComposer();saveComposer();$('#message').focus();});
$('#menu').addEventListener('click',()=>{const open=!$('#sidebar').classList.contains('open');$('#sidebar').classList.toggle('open',open);$('#scrim').hidden=!open;$('#menu').setAttribute('aria-expanded',String(open));if(open)$('#sidebar a').focus();});
$('#scrim').addEventListener('click',closeMenu);
document.addEventListener('keydown',e=>{if(e.key==='Escape'){closeMenu();$('#menu').focus();}if((e.ctrlKey||e.metaKey)&&e.key==='k'){e.preventDefault();if(!busy)handleAction('new');}});
$('#viewport').addEventListener('scroll',updateScrollBottom,{passive:true});
$('#scroll-bottom').addEventListener('click',()=>{$('#viewport').scrollTo({top:$('#viewport').scrollHeight,behavior:'smooth'});});
window.addEventListener('hashchange',render);
if (location.hash === '#example') renderFinalExample();
render();
