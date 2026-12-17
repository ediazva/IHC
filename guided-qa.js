/* Authored local conversation. No model, attachment analysis or external integration. */
(function () {
  'use strict';
  const $=selector=>document.querySelector(selector);
  const esc=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const chip=(text,tone='pending')=>`<span class="gq-chip ${tone}">${esc(text)}</span>`;
  const table=(headers,rows)=>`<div class="gq-table" tabindex="0" role="region" aria-label="${esc(headers.join(', '))}"><table><thead><tr>${headers.map(h=>`<th scope="col">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(row=>`<tr>${row.map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const edit=id=>`<button type="button" class="gq-edit" data-gq-edit="${esc(id)}" aria-label="Editar ${esc(id)}">✎ Editar</button>`;
  const why=(title,text)=>`<aside class="gq-feedback"><strong>✦ ${title}</strong><p>${text}</p></aside>`;
  const file=name=>`<button type="button" class="gq-file" data-gq-file="${esc(name)}">📎 ${esc(name)} <small>Ver referencia</small></button>`;
  const requirements=[
    ['R1','El sistema debe permitir el inicio de sesión mediante correo y contraseña.','Permitir el acceso con credenciales válidas y rechazar las incorrectas.','—'],
    ['R2','El sistema debe mantener trazas de auditoría.','Registrar las acciones realizadas en el sistema.','¿Qué acciones y datos se registran?'],
    ['R3','El sistema debe bloquear una cuenta después de varios intentos fallidos.','Bloquear la cuenta tras varios intentos fallidos.','¿Cuántos intentos? ¿Durante cuánto tiempo?'],
    ['R4','El administrador debe poder registrar usuarios.','Permitir al administrador crear usuarios.','¿Qué campos son obligatorios?'],
    ['R5','No se permiten correos electrónicos duplicados.','Rechazar el registro de un correo existente.','—'],
    ['R6','Las contraseñas deben tener al menos 8 caracteres.','Rechazar contraseñas menores de 8 caracteres.','—'],
    ['R7','El usuario debe poder recuperar su contraseña mediante correo electrónico.','Enviar instrucciones de recuperación al correo del usuario.','¿Cómo se valida la recuperación?'],
    ['R8','El sistema debe cerrar automáticamente las sesiones inactivas.','Cerrar la sesión después de un periodo de inactividad.','¿Después de cuánto tiempo?']
  ];
  const cases=[
    ['CP01','R1','Credenciales correctas','Acceso permitido.','Positivo'],
    ['CP02','R1','Contraseña incorrecta','Acceso rechazado.','Negativo'],
    ['CP03','R3','4 intentos fallidos','Cuenta habilitada.','Límite'],
    ['CP04','R3','5 intentos fallidos','Cuenta bloqueada.','Límite'],
    ['CP05','R3','Credenciales válidas durante el bloqueo','Acceso rechazado.','Negativo'],
    ['CP06','R3','Acceso tras 15 minutos de bloqueo','Acceso permitido.','Límite'],
    ['CP07','R3','4 fallos, un acceso exitoso y otro fallo','Cuenta habilitada.','Positivo'],
    ['CP08','R5','Registrar un correo existente','Registro rechazado.','Negativo'],
    ['CP09','R6','Contraseña de 7 caracteres','Contraseña rechazada por longitud.','Límite'],
    ['CP10','R6','Contraseña de 8 caracteres','Cumple la longitud mínima.','Límite'],
    ['CP11','R6','Contraseña de 9 caracteres','Cumple la longitud mínima.','Límite']
  ];
  const results=cases.map(c=>({
    id:c[0],expected:c[3],
    obtained:c[0]==='CP03'?'Cuenta bloqueada.':c[0]==='CP09'?'Contraseña aceptada.':c[0]==='CP07'?'No ejecutado.':c[3],
    state:c[0]==='CP07'?'Pendiente':['CP03','CP09'].includes(c[0])?'Fallido':'Aprobado'
  }));
  const defects=[
    {id:'DEF-01',title:'Bloqueo de cuenta al cuarto intento fallido',requirement:'R3',test:'CP03',severity:'Media',
      steps:['Utilizar una cuenta nueva y habilitada.','Ingresar una contraseña incorrecta cuatro veces consecutivas.','Comprobar el estado de la cuenta.'],
      expected:'La cuenta permanece habilitada hasta el quinto intento fallido.',obtained:'La cuenta se bloquea al cuarto intento.',
      impact:'El usuario pierde un intento de acceso permitido.',evidence:'bloqueo_cuarto_intento.png'},
    {id:'DEF-02',title:'Registro de contraseñas inferiores a 8 caracteres',requirement:'R6',test:'CP09',severity:'Alta',
      steps:['Acceder al registro de usuarios como administrador.','Completar los campos obligatorios con datos válidos.','Ingresar una contraseña de 7 caracteres.','Confirmar el registro.'],
      expected:'El sistema rechaza la contraseña.',obtained:'El sistema registra al usuario.',
      impact:'Se incumple la política de longitud mínima de contraseñas.',evidence:'registro_password.png'}
  ];
  const report=d=>`<section class="gq-artifact"><div class="gq-report-heading"><h3>${d.id} · ${d.title}</h3>${edit(d.id)}</div>${table(['Campo','Información'],[
    ['Requisito',d.requirement],['Caso de prueba',d.test],['Entorno','Desarrollo'],['Severidad sugerida',chip(d.severity,d.severity==='Alta'?'danger':'pending')],['Estado',chip('Borrador')]
  ])}<h4>Pasos para reproducir</h4><ol>${d.steps.map(s=>`<li>${s}</li>`).join('')}</ol><p><b>Esperado:</b> ${d.expected}</p><p><b>Obtenido:</b> ${d.obtained}</p><p><b>Impacto:</b> ${d.impact}</p>${file(d.evidence)}</section>`;
  const statusChip=state=>chip(`${state==='Aprobado'?'✓':state==='Fallido'?'×':'○'} ${state}`,state==='Aprobado'?'success':state==='Fallido'?'danger':'pending');
  const pendingTable=()=>table(['Pendiente','Motivo'],[
    ['CP07','Falta comprobar el reinicio del contador.'],
    ['R2, R4, R7 y R8','Faltan criterios de aceptación.'],
    ['DEF-01 y DEF-02','Se necesita una versión corregida para verificar las soluciones.']
  ]);
  // Messages are snapshots: later edits to the summary never rewrite earlier turns.
  const conversation=[
    ['user','Me asignaron realizar las pruebas de un sistema de gestión de usuarios. Soy nuevo en el proyecto y no sé por dónde empezar.'],
    ['assistant','¿Tienes una lista de requisitos o alguna historia de usuario para empezar a identificar qué debemos probar?'],
    ['user',`Sí, tengo estos requisitos.<ul>${requirements.map(r=>`<li><b>${r[0]}.</b> ${r[1]}</li>`).join('')}</ul>`],
    ['assistant',`Así interpreto los requisitos que compartiste.${table(['ID','Comportamiento esperado','Información pendiente','Acción'],requirements.map(r=>[r[0],r[2],r[3],edit(r[0])]))}<p>Si algo no refleja lo que necesitas, dime con tus propias palabras qué requisito quieres aclarar o corregir. También puedes usar <b>✎ Editar</b>; mantendremos las dudas pendientes.</p>${why('Por qué podemos avanzar parcialmente','R1, R5 y R6 permiten proponer escenarios. R2, R4, R7 y R8 necesitan aclaraciones; tenerlos en la lista no significa que estén cubiertos. R3 requiere precisar sus límites.')}<p>¿Continuamos con el diseño de pruebas para los requisitos claros o prefieres aclarar alguno antes?</p>`],
    ['user','El requisito R3 está incompleto. La cuenta se bloquea después de 5 intentos fallidos consecutivos durante 15 minutos.'],
    ['assistant',`Actualicé R3 con estas condiciones.${table(['Condición','Comportamiento esperado'],[
      ['4 intentos fallidos','La cuenta permanece habilitada.'],['5 intentos fallidos consecutivos','La cuenta se bloquea.'],
      ['Durante los 15 minutos','Se impide el acceso.'],['Al finalizar los 15 minutos','La cuenta vuelve a estar habilitada.']
    ])}<p><b>Duda pendiente:</b> falta confirmar si un inicio de sesión exitoso reinicia el contador. El caso de reinicio no se dará por definido hasta conocer esa regla.</p><p>¿Diseñamos las pruebas con los límites confirmados de R3 o prefieres completar primero la regla de reinicio?</p>`],
    ['user','Sí, el inicio de sesión exitoso reinicia el contador. Diseñemos las pruebas.'],
    ['assistant',`Incluí escenarios positivos, negativos y de límite.${table(['Caso','Requisito','Escenario','Tipo','Resultado esperado','Acción'],cases.map(c=>[c[0],c[1],c[2],chip(c[4],c[4]==='Positivo'?'success':c[4]==='Negativo'?'danger':'pending'),c[3],edit(c[0])]))}${why('¿Por qué probar 7, 8 y 9 caracteres?','Permite comprobar el límite establecido en R6 y detectar errores justo antes o después de ese valor. Esta técnica se llama análisis de valores límite.')}<p><b>Cobertura de requisitos</b></p><ul><li>Con casos definidos: R1, R3, R5 y R6.</li><li>Con información pendiente: R2, R4, R7 y R8.</li></ul><p>Para ejecutar las pruebas necesitamos un entorno y datos de prueba.</p><p>¿Tienes acceso al entorno de pruebas para preparar la ejecución?</p>`],
    ['user','Sí, tengo acceso al entorno de desarrollo y una cuenta de administrador.'],
    ['assistant',`Con el acceso disponible podemos preparar estos datos.${table(['Dato de prueba','Uso','Disponibilidad'],[
      ['Cuenta de administrador','Registrar usuarios',chip('Disponible','success')],
      ['Usuario de prueba habilitado','Probar inicio de sesión y bloqueo',chip('Pendiente')],
      ['Correo previamente registrado','Comprobar duplicados',chip('Pendiente')],
      ['Contraseñas de 7, 8 y 9 caracteres','Comprobar longitud mínima',chip('Por preparar')]
    ])}<p>Trabajaremos en desarrollo: confirma que está permitido crear usuarios y bloquear cuentas allí. Para evitar bloquear la cuenta de administrador, utilizaremos un usuario independiente.</p><p>¿Dispones de ese usuario para comenzar con CP01?</p>`],
    ['user','Ya tengo un usuario de prueba. Su correo es prueba@ejemplo.com y conozco su contraseña.'],
    ['assistant',`Podemos utilizar ese usuario para CP01–CP07 y su correo para CP08. Antes de cada caso de bloqueo, restablece la cuenta y el contador para no mezclar intentos.<section class="gq-artifact"><h3>CP01 · Inicio de sesión con credenciales correctas</h3><p>Requisito asociado: R1.</p>${table(['Paso','Acción'],[
      ['1','Abrir la pantalla de inicio de sesión.'],['2','Ingresar <code>prueba@ejemplo.com</code>.'],['3','Ingresar la contraseña correcta, sin compartirla en el chat.'],['4','Pulsar «Iniciar sesión».']
    ])}<p><b>Resultado esperado:</b> el usuario accede al sistema.</p><p><b>Resultado obtenido:</b> pendiente en este momento.</p><div class="gq-inline-actions"><button type="button" data-gq-draft="Quiero adjuntar una evidencia a CP01: ">Adjuntar evidencia</button><button type="button" data-gq-draft="Ejecuté CP01. El resultado obtenido fue: ">Registrar resultado</button></div></section><p>¿Qué ocurrió al iniciar sesión?</p>`],
    ['user',`Ingresé correctamente. Te adjunto una captura.<p>${file('inicio_sesion.png')}</p>`],
    ['assistant',`${table(['Caso','Esperado','Obtenido','Estado'],[['CP01','Acceso permitido','Acceso permitido',statusChip('Aprobado')]])}${file('inicio_sesion.png')}<p>Según el resultado que compartiste, coincide con R1 para credenciales válidas.</p><h3>CP02 · Contraseña incorrecta</h3><ol><li>Cierra la sesión.</li><li>Ingresa el mismo correo.</li><li>Introduce una contraseña incorrecta.</li><li>Pulsa «Iniciar sesión».</li></ol><p><b>Resultado esperado:</b> acceso rechazado.</p><p>¿El sistema rechazó el acceso?</p>`],
    ['user',`Sí. También ejecuté los demás casos y tengo los resultados en este archivo.<p>${file('resultados_pruebas.xlsx')}</p>`],
    ['assistant',`Estos son los resultados registrados en el recorrido, comparados con lo esperado. El archivo es una referencia precargada; no se ha leído un Excel desde esta interfaz.${table(['Caso','Esperado','Obtenido','Estado'],results.map(r=>[r.id,r.expected,r.obtained,statusChip(r.state)]))}<p class="gq-result-count"><b>8 aprobados · 2 fallidos · 1 pendiente</b></p><p>Encontré dos diferencias en los datos registrados:</p><ul><li><b>CP03.</b> La cuenta se bloqueó antes del límite establecido.</li><li><b>CP09.</b> Se aceptó una contraseña menor de 8 caracteres.</li></ul><p>CP04 confirma el estado bloqueado al quinto intento, pero no demuestra cuándo comenzó el bloqueo. Si se ejecutó sin restablecer la cuenta tras CP03, debe repetirse de forma aislada.</p><p>¿Analizamos los fallos de CP03 y CP09?</p>`],
    ['user','Sí.'],
    ['assistant',`<h3>CP03 · Bloqueo anticipado de la cuenta</h3>${table(['','Detalle'],[
      ['Requisito','R3'],['Esperado','Bloqueo al quinto intento fallido consecutivo.'],['Obtenido','Cuenta bloqueada al cuarto intento.'],
      ['Diferencia','El bloqueo ocurrió antes de lo establecido.'],['Posibles causas','Contador con intentos anteriores o límite configurado incorrectamente.']
    ])}<h3>CP09 · Contraseña inferior al mínimo permitido</h3>${table(['','Detalle'],[
      ['Requisito','R6'],['Esperado','Rechazar contraseñas de 7 caracteres.'],['Obtenido','Contraseña aceptada.'],
      ['Diferencia','Se permitió un carácter menos del mínimo.'],['Posibles causas','Validación de longitud incorrecta o ausente.']
    ])}<p>Las causas todavía son hipótesis. Para documentar los defectos necesitamos comprobar si se pueden reproducir.</p>${why('Por qué repetir antes de reportar','Repetir con datos controlados ayuda a descartar intentos anteriores. No confirma por sí solo la causa técnica del fallo.')}<p>¿Repetimos ambos casos con evidencias para continuar con el análisis y preparar los reportes?</p>`],
    ['user',`Repetí CP03 con una cuenta nueva y volvió a bloquearse al cuarto intento. En CP09 también pude registrar una contraseña de 7 caracteres.<p>${file('bloqueo_cuarto_intento.png')}${file('registro_password.png')}</p>`],
    ['assistant',`Según tu reporte, ambos fallos se reprodujeron. En CP03, una cuenta nueva reduce la posibilidad de intentos anteriores. Preparé estos borradores; la causa técnica sigue pendiente de revisión.${defects.map(report).join('')}<p>La severidad propuesta se basa en el impacto descrito y queda sujeta a los criterios de tu equipo.</p><p>¿Preparamos ambos reportes para tu herramienta de seguimiento?</p>`],
    ['user','Sí, utilizamos Jira.'],
    ['assistant',`Los reportes están preparados para Jira, pero todavía no se han registrado.${table(['Defecto','Severidad sugerida','Evidencia','Estado'],defects.map(d=>[d.id,chip(d.severity,d.severity==='Alta'?'danger':'pending'),`Referencia: ${file(d.evidence)}`,chip('Listo para revisión','info')]))}<div class="gq-inline-actions"><button type="button" data-gq-jira>Conectar Jira</button><button type="button" data-gq-export>Exportar reportes</button></div><p>Quedan pendientes las siguientes verificaciones.</p>${pendingTable()}<p>No hay conexión con Jira en esta interfaz. Puedes exportar los borradores y registrarlos en tu herramienta, vinculando los casos y las evidencias reales. La verificación de las soluciones esperará a que exista una versión corregida.</p><p>¿Revisamos los reportes para dejarlos listos para su registro manual o prefieres corregir algún dato antes?</p>`]
  ];
  const storageKey='qa-guided-user-management-v2';
  let saved={};
  try {saved=JSON.parse(localStorage.getItem(storageKey))||{};}catch {}
  let queued='', panel='', editing=null;
  const entries=Array.isArray(saved.entries)?saved.entries:[];
  const items=Array.isArray(saved.items)?saved.items:[
    ...requirements.map(r=>({id:r[0],group:'Requisitos',text:r[0]==='R3'?'Bloqueo tras 5 intentos consecutivos durante 15 minutos; un acceso exitoso reinicia el contador.':`${r[2]}${r[3]==='—'?'':` Pendiente: ${r[3]}`}`})),
    ...cases.map(c=>({id:c[0],group:'Casos',text:`${c[1]} · ${c[2]} · ${c[3]}`})),
    ...results.map(r=>({id:`E-${r.id}`,group:'Resultados',text:`${r.id} · ${r.state} · Obtenido: ${r.obtained}`})),
    ...defects.map(d=>({id:d.id,group:'Defectos',text:`${d.title} · Severidad sugerida: ${d.severity} · Borrador pendiente de revisión.`}))
  ];
  function message(role,html){
    if(role==='assistant'){
      const questions=[...html.matchAll(/<p>(¿[^<]*\?)<\/p>/g)];
      const last=questions[questions.length-1];
      if(last){
        html=html.slice(0,last.index)+`<div class="gq-final-question"><strong>${last[1]}</strong></div>`+html.slice(last.index+last[0].length);
      }else if(/^¿[^<]*\?$/.test(html)){
        html=`<div class="gq-final-question"><strong>${html}</strong></div>`;
      }
    }
    return `<article class="gq-message ${role}">${role==='assistant'?'<span class="gq-author">QA Assistant</span>':''}<div>${html}</div></article>`;
  }
  const status=text=>{$('#gq-status').textContent=text;};
  function save(){try {localStorage.setItem(storageKey,JSON.stringify({entries,items,decision:saved.decision,automationVisible:saved.automationVisible}));}catch {status('No se pudieron guardar los cambios en este navegador.');}}
  function draft(text){
    window.QATestPanel.close();
    $('#message').value=text;
    $('#message').dispatchEvent(new Event('input'));
    $('#message').focus();
    $('#message').setSelectionRange(text.length,text.length);
    panel='';workspace();
  }
  function updateSidePanels(){
    const summary=document.createElement('div');
    summary.innerHTML=['Requisitos','Casos','Resultados','Defectos'].map(group=>`<section><h3>${group} · ${items.filter(i=>i.group===group).length}</h3>${items.filter(i=>i.group===group).map(i=>`<div class="gq-summary-item"><span><b>${esc(i.id)}</b> ${esc(i.text)}</span>${edit(i.id)}<button type="button" data-gq-delete="${esc(i.id)}">Eliminar</button></div>`).join('')||'<p>Sin elementos.</p>'}</section>`).join('');
    window.QATestPanel.setRequirements(['ID','Requisito'],items.filter(item=>item.group==='Requisitos').map(item=>[item.id,item.text]),
      'shopeasy','Requisitos y resumen editable de QA. El historial conserva las versiones anteriores.',summary);
    window.QATestPanel.setCases(['Caso','Requisito','Escenario','Tipo','Resultado esperado'],
      items.filter(item=>item.group==='Casos').map(item=>{
        const original=cases.find(c=>c[0]===item.id);
        const unchanged=original && item.text===`${original[1]} · ${original[2]} · ${original[3]}`;
        return [item.id,unchanged?original[1]:'Por revisar',unchanged?original[2]:item.text,
          unchanged?original[4]:'Por revisar',unchanged?original[3]:'Pendiente de revisar tras la modificación'];
      }),'shopeasy');
    window.QATestPanel.setResults(['Caso','Esperado','Obtenido / reporte','Estado'],
      items.filter(item=>item.group==='Resultados').map(item=>{
        const original=results.find(r=>`E-${r.id}`===item.id);
        const unchanged=original && item.text===`${original.id} · ${original.state} · Obtenido: ${original.obtained}`;
        return [original?.id||item.id,original?.expected||'No especificado',unchanged?original.obtained:item.text,
          unchanged?original.state:'Por revisar'];
      }),'shopeasy','Resultados precargados del recorrido. Evidencias referenciadas, no inspeccionadas. CP04 requiere revisión si compartió contador con CP03; las correcciones aún no se han verificado.');
    const hasAutomation=saved.automationVisible || saved.decision || entries.some(entry=>entry.reply?.includes('Registra tu decisión en Verificación.'));
    const manual=saved.decision==='Manual';
    window.QATestPanel.setAutomation(['Ámbito','Recomendación / decisión','Condiciones','Estado'],hasAutomation?[
      ['Contraseña y bloqueo',manual?'Mantener manual (decisión del usuario)':'Candidatos por repetibilidad','Datos controlados, reinicio del contador y entorno estable.','Propuesta sin ejecutar'],
      ['Decisión del usuario',saved.decision||'Pendiente','Decisión global; no aprueba cada caso por separado.','No se ejecutaron pruebas automáticas']
    ]:[],'shopeasy','Recomendaciones del recorrido y tu decisión guardada. La severidad requiere valoración humana.',
      [!manual,saved.decision==='Candidata a automatización']);
  }
  function workspace(){
    updateSidePanels();
    $('#context').innerHTML=`<div class="gq-workspace"><div class="gq-tools"><button type="button" data-gq-panel="checks" aria-expanded="${panel==='checks'}" aria-controls="gq-panel">☑ Verificación</button><button type="button" data-gq-panel="help" aria-expanded="${panel==='help'}" aria-controls="gq-panel">✎ Ayúdame a pedirlo</button></div><div id="gq-panel" class="gq-panel" ${panel?'':'hidden'}>${
      panel==='checks'?`<h3>Qué permite avanzar</h3><ul><li>✓ R1, R3, R5 y R6 tienen escenarios y resultados esperados.</li><li>✓ Entorno de desarrollo y usuario de prueba disponibles según el relato.</li><li>✓ Resultados registrados: 8 aprobados, 2 fallidos y 1 pendiente.</li><li>✓ Repetición de CP03 y CP09 reportada por el usuario.</li><li>⚠ Evidencias referenciadas, no inspeccionadas por esta interfaz.</li><li>⚠ CP04 debe revisarse si compartió contador con CP03.</li><li>○ Registro externo y verificación de correcciones aún no disponibles.</li></ul>${pendingTable()}<h3>Manual o automatizada</h3><p>Los límites de contraseña y bloqueo son candidatos si hay datos controlados, reinicio del contador y un entorno estable. La severidad requiere evaluación humana.</p><label>Tu decisión <select id="gq-decision"><option>Pendiente</option><option>Manual</option><option>Candidata a automatización</option></select></label><small>Una recomendación no significa que se hayan ejecutado pruebas automatizadas. Si editas requisitos, hay que volver a revisar los casos relacionados.</small>`:
      panel==='help'?`<h3>Describe lo que quieres comprobar</h3><p>Incluye el requisito, lo esperado y la información que falta. Nunca compartas contraseñas.</p><blockquote>Quiero revisar CP03 de R3. Espero que la cuenta siga habilitada tras 4 fallos. Ayúdame a definir precondiciones, pasos y datos para aislar el contador.</blockquote><button type="button" data-gq-draft="Quiero revisar CP03 de R3. Espero que la cuenta siga habilitada tras 4 fallos. Ayúdame a definir precondiciones, pasos y datos para aislar el contador.">Usar esta solicitud</button>`:''}</div></div>`;
    if(panel==='checks'){
      $('#gq-decision').value=saved.decision||'Pendiente';
      $('#gq-decision').onchange=event=>{saved.decision=event.target.value;save();updateSidePanels();status('Decisión guardada. No se ha ejecutado ninguna prueba.');};
    }
  }
  function mount(){
    $('.main').classList.add('guided-active');
    $('#page-title').textContent='Gestión de usuarios · Pruebas y seguimiento';
    $('#inference').hidden=true;
    $('#content').innerHTML=`<section class="gq-chat"><header class="chat-heading"><div><h1>Pruebas del sistema de gestión de usuarios</h1><p>Requisitos, casos y seguimiento en una misma conversación</p></div></header><section aria-label="Conversación">${conversation.map(m=>message(...m)).join('')}${entries.map(e=>message('user',esc(e.text))+message('assistant',esc(e.reply)+(e.question?`<p>${esc(e.question)}</p>`:''))).join('')}</section><p id="gq-status" class="gq-status" role="status"></p></section>`;
    $('#composer-area').hidden=false;$('#context').hidden=false;$('#message').disabled=false;
    $('#message').placeholder='Escribe una duda o usa “Ayúdame a pedirlo”…';$('#message').value='';
    $('#attach').hidden=true;$('.send').disabled=true;
    workspace();
    if(queued){const text=queued;queued='';send(text);}
  }
  function send(text){
    text=String(text||'').trim();if(!text)return;
    let reply='Tu comentario queda guardado, sin cambiar los requisitos ni dar tareas por completadas. Puedes decirme qué dato necesitas aclarar; mantendremos pendientes las comprobaciones que aún faltan.';
    let question='¿Revisamos los reportes para continuar con su registro manual o prefieres corregir algún dato antes?';
    if(editing){
      const item=items.find(i=>i.id===editing);
      if(item){
        item.text=text;
        reply=`Guardé tu propuesta para ${item.id} en el resumen; no la doy por validada. El historial conserva la versión anterior.`;
        question=item.group==='Requisitos'
          ?'¿Revisamos los casos afectados por este requisito antes de volver a ejecutarlos?'
          :item.group==='Casos'
            ?'¿Revisamos los pasos y el resultado esperado del caso antes de preparar su ejecución?'
            :item.group==='Resultados'
              ?'¿Comparamos este resultado con lo esperado para continuar con el análisis de fallos?'
              :'¿Revisamos el reporte actualizado para dejarlo listo para su registro manual?';
      }
      editing=null;
    }else if(/jira/i.test(text)) reply='No hay conexión con Jira. Los borradores pueden exportarse para registrarlos manualmente; no se ha creado ningún ticket.';
    else if(/automat|manual/i.test(text)){saved.automationVisible=true;reply='Los casos repetitivos son candidatos si el entorno es estable y se pueden restablecer las cuentas. La severidad y el impacto requieren revisión humana. Registra tu decisión en Verificación.';}
    else if(/bug|defecto|fall|error/i.test(text)) reply='CP03 y CP09 presentan diferencias reproducidas según el relato. Las causas siguen siendo hipótesis. Revisa pasos, entorno y evidencias antes de registrar DEF-01 y DEF-02.';
    else if(/caso|pasos|prueba/i.test(text)) reply='Para CP03 necesitas una cuenta habilitada sin intentos anteriores. Usa pasos reproducibles y compara el estado tras 4 y 5 fallos. CP07 sigue pendiente y R2, R4, R7 y R8 necesitan aclaraciones.';
    else if(/contradic|contradice|incompatible/i.test(text)){
      reply='Hay una posible contradicción que debemos registrar. No elegiré una versión como correcta sin confirmación; los casos afectados deben quedar pendientes.';
      question='¿Puedes indicar las dos reglas que se contradicen para determinar con qué alcance podemos continuar el diseño?';
    }
    else if(/requisito|document|hola|empezar/i.test(text)){
      reply='R1, R3, R5 y R6 tienen casos en este recorrido. R2, R4, R7 y R8 siguen pendientes de aclaración. Dime con tus propias palabras si necesitas corregir una interpretación; no supondremos información que no has confirmado.';
      question='¿Retomamos el diseño de los casos con requisitos claros o prefieres aclarar alguno antes?';
    }
    entries.push({text,reply,question});save();mount();$('#message').focus();$('#viewport').scrollTop=$('#viewport').scrollHeight;
  }
  function exportReports(){
    const text=defects.map(d=>`${d.id} · ${d.title}\nRequisito: ${d.requirement}\nCaso: ${d.test}\nEntorno: Desarrollo\nSeveridad sugerida: ${d.severity}\nEstado: Borrador\n\nPasos:\n${d.steps.map((s,i)=>`${i+1}. ${s}`).join('\n')}\nEsperado: ${d.expected}\nObtenido: ${d.obtained}\nImpacto: ${d.impact}\nEvidencia referenciada (archivo no incluido): ${d.evidence}\nResumen editable actual: ${items.find(i=>i.id===d.id)?.text||'Eliminado del resumen'}\n`).join('\n---\n\n');
    const url=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='reportes-gestion-usuarios.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    status('Borradores exportados. Los archivos de evidencia deben adjuntarse por separado. No se crearon tickets en Jira.');
  }
  document.addEventListener('submit',event=>{
    if(location.hash!=='#shopeasy'||event.target.id!=='composer')return;
    event.preventDefault();event.stopImmediatePropagation();send($('#message').value);
  },true);
  document.addEventListener('keydown',event=>{
    if(location.hash!=='#shopeasy'||event.target.id!=='message'||event.key!=='Enter'||event.shiftKey||event.isComposing)return;
    event.preventDefault();event.stopImmediatePropagation();send(event.target.value);
  },true);
  document.addEventListener('click',event=>{
    if(location.hash!=='#shopeasy')return;
    const target=event.target.closest('button');if(!target)return;
    if(target.dataset.gqPanel){panel=panel===target.dataset.gqPanel?'':target.dataset.gqPanel;if(panel==='checks'){saved.automationVisible=true;save();}workspace();}
    if(target.dataset.gqDraft){editing=null;draft(target.dataset.gqDraft);}
    if(target.dataset.gqFile){status(`${target.dataset.gqFile} es una referencia precargada. No hay un archivo real adjunto para abrir ni se ha analizado su contenido.`);}
    if(target.hasAttribute('data-gq-jira'))status('Conexión con Jira no disponible. Exporta los reportes para registrarlos manualmente.');
    if(target.hasAttribute('data-gq-export'))exportReports();
    if(target.dataset.gqDelete){const item=items.find(i=>i.id===target.dataset.gqDelete);if(item&&confirm(`¿Eliminar ${item.id} del resumen? El historial conservará la versión original.`)){items.splice(items.indexOf(item),1);if(editing===item.id)editing=null;save();workspace();status('Elemento eliminado del resumen; el historial no ha cambiado.');}}
    if(target.dataset.gqEdit){
      const item=items.find(i=>i.id===target.dataset.gqEdit);
      if(!item){status('Este elemento fue eliminado del resumen. El mensaje original se conserva como historial.');return;}
      editing=item.id;
      draft(item.id==='R3'?'El requisito R3 está incompleto. Falta especificar la cantidad de intentos fallidos y la duración del bloqueo.':`Quiero modificar ${item.id}. Información actual: ${item.text}\nCambio solicitado: `);
    }
  });
  window.addEventListener('hashchange',()=>{if(location.hash!=='#shopeasy')$('#attach').hidden=false;});
  window.GuidedQA={mount,queue:text=>{queued=String(text);},preparePrompt:text=>{editing=null;draft(text);}};
})();
