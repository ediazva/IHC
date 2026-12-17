(function () {
  'use strict';

  const rail = document.getElementById('test-cases-rail');
  const panel = document.getElementById('context-panel');
  const table = panel.querySelector('table');
  const scroller = panel.querySelector('.test-cases-table');
  const summary = panel.querySelector('.qa-requirements-summary');
  const groups = {
    requirements: { id: 'test-requirements', title: 'Requisitos', noun: 'requisitos',
      hint: 'Revisa los requisitos y el resumen de QA. Las modificaciones del resumen no reescriben el historial de la conversación.' },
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

  function preparePrompt(kind, values, destination) {
    const input = document.getElementById('message');
    if (!input || input.disabled || input.readOnly) return;
    const group = groups[kind];
    const subject = kind === 'cases' ? 'esta prueba' : 'este resultado de prueba';
    const details = values.slice(1).map((value, index) =>
      value == null || String(value).trim() === '' ? '' : `${group.headers[index + 1]}: ${value}`
    ).filter(Boolean);
    const question = kind === 'cases'
      ? 'Ayúdame a revisar los pasos, los datos y el resultado esperado.'
      : kind === 'automation'
        ? 'Revisa este cambio y las condiciones necesarias. No ejecutes pruebas ni des la automatización por implementada.'
        : 'Ayúdame a comparar lo esperado con lo obtenido y señala qué falta verificar.';
    const request = kind === 'automation'
      ? `Quiero cambiar ${values[0]} a ${destination}.`
      : `Quiero revisar ${subject}: ${values[0]}.`;
    const prompt = [request, ...details, question].join('\n');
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
    scroller.hidden = !!group.summary;
    summary.hidden = !group.summary;
    summary.replaceChildren(...(group.summary ? [group.summary] : []));
    summary.setAttribute('aria-label', `Contenido de ${group.title}`);
    const heading = document.createElement('tr');
    (group.summary ? [] : group.headers).forEach(label => {
      const cell = document.createElement('th');
      cell.scope = 'col';
      cell.textContent = label;
      heading.appendChild(cell);
    });
    table.tHead.replaceChildren(heading);
    const body = document.createDocumentFragment();
    (group.summary ? [] : group.rows).forEach(values => {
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
      (kind === 'automation' ? ' Pulsa una fila para solicitar el cambio al otro grupo en el mensaje, sin enviarlo.' :
        kind === 'cases' || kind === 'results' ? ' Pulsa una fila para preparar el mensaje, sin enviarlo.' : '');
    scroller.setAttribute('aria-label', `Tabla lateral: ${group.title}`);
  }

  function open(kind) {
    if (groups[kind].toggle.hidden) return;
    const changed = active !== kind;
    active = kind;
    renderGroup(kind);
    panel.hidden = false;
    Object.entries(groups).forEach(([key, group]) => group.toggle.setAttribute('aria-expanded', String(key === kind)));
    if (changed) {
      scroller.scrollTo(0, 0);
      summary.scrollTo(0, 0);
    }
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
      group.summary = null;
      group.toggle.hidden = true;
      group.count.textContent = '0';
    });
    rail.hidden = true;
    table.tHead.replaceChildren();
    table.tBodies[0].replaceChildren();
    summary.replaceChildren();
    scroller.scrollTo(0, 0);
  }

  function setGroup(kind, headers, rows, contextKey, description, summaryNode) {
    if (context !== contextKey) reset(contextKey);
    const group = groups[kind];
    group.headers = headers;
    group.rows = rows;
    group.description = description;
    group.summary = summaryNode;
    group.toggle.hidden = !rows.length && !summaryNode;
    group.toggle.setAttribute('aria-label', `Ver ${rows.length} ${group.noun}`);
    group.count.textContent = rows.length;
    rail.hidden = !Object.values(groups).some(item => item.rows.length || item.summary);
    if (active === kind) {
      if (group.toggle.hidden) close();
      renderGroup(kind);
    } else if (kind === 'cases' && active === null) {
      renderGroup(kind);
    }
  }

  function setAutomation(headers, rows, contextKey, description, automated = []) {
    const content = rows.length ? document.createElement('div') : null;
    if (content) {
      content.className = 'qa-automation-groups';
      [
        ['Automatizadas', true, 'Seleccionadas o propuestas para automatizar. No implica que estén implementadas o ejecutadas.'],
        ['No automatizadas', false, 'Pruebas manuales, pendientes o sin confirmación de automatización.']
      ].forEach(([title, selected, detail]) => {
        const values = rows.filter((_, index) => Boolean(automated[index]) === selected);
        const section = document.createElement('section');
        section.setAttribute('aria-label', title);
        const heading = document.createElement('h3');
        heading.textContent = `${title} · ${values.length}`;
        const note = document.createElement('p');
        note.className = 'qa-automation-description';
        note.textContent = detail;
        section.append(heading, note);
        if (values.length) {
          const wrapper = document.createElement('div');
          wrapper.className = 'test-cases-table';
          wrapper.tabIndex = 0;
          wrapper.setAttribute('role', 'region');
          wrapper.setAttribute('aria-label', `Tabla: ${title}`);
          const groupedTable = document.createElement('table');
          const header = groupedTable.createTHead().insertRow();
          headers.forEach(label => {
            const cell = document.createElement('th');
            cell.scope = 'col';
            cell.textContent = label;
            header.appendChild(cell);
          });
          const body = groupedTable.createTBody();
          values.forEach(row => {
            const tr = body.insertRow();
            const destination = selected ? 'no automatizada' : 'automatizada';
            tr.dataset.promptKind = 'automation';
            tr.title = `Preparar cambio a ${destination}, sin enviarlo`;
            tr.addEventListener('click', () => preparePrompt('automation', row, destination));
            row.forEach((value, index) => {
              const cell = tr.insertCell();
              if (index === 0) {
                const button = document.createElement('button');
                button.type = 'button';
                button.className = 'qa-row-prompt';
                button.textContent = String(value ?? '');
                button.setAttribute('aria-label', `Preparar cambio de ${value} a ${destination}`);
                button.disabled = !!document.getElementById('message')?.disabled;
                cell.appendChild(button);
              } else cell.textContent = String(value ?? '');
            });
          });
          wrapper.appendChild(groupedTable);
          section.appendChild(wrapper);
        } else {
          const empty = document.createElement('p');
          empty.className = 'qa-automation-empty';
          empty.textContent = 'No hay elementos en este grupo.';
          section.appendChild(empty);
        }
        content.appendChild(section);
      });
    }
    setGroup('automation', headers, rows, contextKey, description, content);
  }

  window.QATestPanel = {
    close,
    reset,
    setRequirements: (...args) => setGroup('requirements', ...args),
    setCases: (...args) => setGroup('cases', ...args),
    setResults: (...args) => setGroup('results', ...args),
    setAutomation
  };
})();
