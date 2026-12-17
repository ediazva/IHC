(function () {
  'use strict';

  const rail = document.getElementById('test-cases-rail');
  const panel = document.getElementById('context-panel');
  const table = panel.querySelector('table');
  const scroller = panel.querySelector('.test-cases-table');
  const groups = {
    cases: { id: 'test-cases', title: 'Casos de prueba', noun: 'casos de prueba',
      hint: 'Consulta las pruebas sin buscar la tabla en el chat. Desplázala para ver todas las columnas y usa los controles de la conversación para editar.' },
    results: { id: 'test-results', title: 'Resultados y verificación', noun: 'resultados de pruebas',
      hint: 'Compara lo esperado con lo obtenido. Los resultados pendientes o sin evidencia no confirman una verificación.' },
    automation: { id: 'test-automation', title: 'Automatización', noun: 'elementos de automatización',
      hint: 'Consulta las recomendaciones y condiciones antes de automatizar. Una propuesta no significa que se haya ejecutado.' }
  };
  Object.values(groups).forEach(group => {
    group.toggle = document.getElementById(`${group.id}-toggle`);
    group.count = document.getElementById(`${group.id}-count`);
    group.rows = [];
  });
  let context = null;
  let active = null;

  function preparePrompt(kind, values) {
    const input = document.getElementById('message');
    if (!input || input.disabled || input.readOnly) return;
    const group = groups[kind];
    const subject = kind === 'cases' ? 'esta prueba' : 'este resultado de prueba';
    const details = values.slice(1).map((value, index) =>
      value == null || String(value).trim() === '' ? '' : `${group.headers[index + 1]}: ${value}`
    ).filter(Boolean);
    const question = kind === 'cases'
      ? 'Ayúdame a revisar los pasos, los datos y el resultado esperado.'
      : 'Ayúdame a comparar lo esperado con lo obtenido y señala qué falta verificar.';
    const prompt = [`Quiero revisar ${subject}: ${values[0]}.`, ...details, question].join('\n');
    const text = input.value.trim() ? `${input.value.trimEnd()}\n\n${prompt}` : prompt;
    close();
    if (location.hash === '#shopeasy') {
      window.GuidedQA.preparePrompt(text);
    } else {
      input.value = text;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
      input.setSelectionRange(text.length, text.length);
    }
    document.getElementById('live').textContent = 'Consulta preparada en el mensaje. Revísala antes de enviarla.';
  }

  function renderGroup(kind) {
    const group = groups[kind];
    const heading = document.createElement('tr');
    group.headers.forEach(label => {
      const cell = document.createElement('th');
      cell.scope = 'col';
      cell.textContent = label;
      heading.appendChild(cell);
    });
    table.tHead.replaceChildren(heading);
    const body = document.createDocumentFragment();
    group.rows.forEach(values => {
      const row = document.createElement('tr');
      const selectable = kind === 'cases' || kind === 'results';
      if (selectable) {
        row.dataset.promptKind = kind;
        row.addEventListener('click', () => preparePrompt(kind, values));
      }
      values.forEach((value, index) => {
        const cell = document.createElement('td');
        if (selectable && index === 0) {
          const button = document.createElement('button');
          button.type = 'button';
          button.className = 'qa-row-prompt';
          button.textContent = String(value ?? '');
          button.setAttribute('aria-label', `Preparar consulta sobre ${kind === 'cases' ? 'la prueba' : 'el resultado'} ${value}`);
          button.title = 'Preparar un mensaje con estos datos, sin enviarlo';
          button.disabled = !!document.getElementById('message')?.disabled;
          cell.appendChild(button);
        } else cell.textContent = String(value ?? '');
        row.appendChild(cell);
      });
      body.appendChild(row);
    });
    table.tBodies[0].replaceChildren(body);
    document.getElementById('test-cases-title').textContent = group.title;
    document.getElementById('context-close').setAttribute('aria-label', `Cerrar ${group.title.toLowerCase()}`);
    panel.querySelector('.test-cases-hint').textContent = (group.description || group.hint) +
      (kind === 'automation' ? '' : ' Pulsa una fila para preparar el mensaje, sin enviarlo.');
    scroller.setAttribute('aria-label', `Tabla lateral: ${group.title}`);
  }

  function open(kind) {
    if (!groups[kind].rows.length) return;
    const changed = active !== kind;
    active = kind;
    renderGroup(kind);
    panel.hidden = false;
    Object.entries(groups).forEach(([key, group]) => group.toggle.setAttribute('aria-expanded', String(key === kind)));
    if (changed) scroller.scrollTo(0, 0);
  }

  function close(restoreFocus = false) {
    panel.hidden = true;
    Object.values(groups).forEach(group => group.toggle.setAttribute('aria-expanded', 'false'));
    if (restoreFocus && active && !groups[active].toggle.hidden) groups[active].toggle.focus();
  }

  Object.entries(groups).forEach(([kind, group]) => {
    group.toggle.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse') open(kind);
    });
    group.toggle.addEventListener('click', event => {
      // Mouse opens on hover; touch and keyboard can toggle without hovering.
      if ((event.detail === 0 || matchMedia('(hover: none)').matches) && !panel.hidden && active === kind) close();
      else open(kind);
    });
  });
  rail.addEventListener('pointerleave', event => {
    if (event.pointerType === 'mouse' && !panel.contains(document.activeElement)) close();
  });
  document.getElementById('context-close').addEventListener('click', () => close(true));
  rail.addEventListener('focusout', event => {
    if (!rail.contains(event.relatedTarget) && !rail.matches(':hover')) close();
  });
  document.addEventListener('pointerdown', event => {
    if (!panel.hidden && !rail.contains(event.target)) close();
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || panel.hidden) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    close(panel.contains(document.activeElement));
  }, true);

  function reset(contextKey) {
    close();
    active = null;
    context = contextKey;
    Object.values(groups).forEach(group => {
      group.rows = [];
      group.toggle.hidden = true;
      group.count.textContent = '0';
    });
    rail.hidden = true;
    table.tHead.replaceChildren();
    table.tBodies[0].replaceChildren();
    scroller.scrollTo(0, 0);
  }

  function setGroup(kind, headers, rows, contextKey, description) {
    if (context !== contextKey) reset(contextKey);
    const group = groups[kind];
    group.headers = headers;
    group.rows = rows;
    group.description = description;
    group.toggle.hidden = !rows.length;
    group.toggle.setAttribute('aria-label', `Ver ${rows.length} ${group.noun}`);
    group.count.textContent = rows.length;
    rail.hidden = !Object.values(groups).some(item => item.rows.length);
    if (active === kind) {
      if (!rows.length) close();
      renderGroup(kind);
    } else if (kind === 'cases' && active === null) {
      renderGroup(kind);
    }
  }

  window.QATestPanel = {
    reset,
    setCases: (...args) => setGroup('cases', ...args),
    setResults: (...args) => setGroup('results', ...args),
    setAutomation: (...args) => setGroup('automation', ...args)
  };
})();
