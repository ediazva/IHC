/*!
 * qa-assistant-ai.js
 * Cliente frontend para un asistente QA conectado a un endpoint compatible
 * con OpenAI. No contiene ni debe contener claves secretas.
 *
 * Uso:
 *   const qa = QaAssistantAI.create({
 *     endpoint: '/api/qa-assistant',
 *     onUpdate: renderState
 *   });
 *   qa.send('Quiero revisar el registro de usuarios');
 */
(function (global) {
  'use strict';

  var VERSION = '0.1.0';
  var PHASES = ['requirements', 'test-design', 'execution', 'defects'];
  var STATUS = {
    confirmed: 'confirmed',
    pending: 'pending',
    approved: 'approved',
    toReview: 'to_review',
    passed: 'passed',
    failed: 'failed',
    blocked: 'blocked',
    draft: 'draft'
  };

  function clone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function initialState() {
    return {
      phase: 'requirements',
      application: null,
      functionality: null,
      documents: [],
      requirements: [],
      rules: [],
      acceptanceCriteria: [],
      ambiguities: [],
      assumptions: [],
      scenarios: [],
      testCases: [],
      automationCandidates: [],
      executions: [],
      defects: [],
      messages: [],
      currentQuestion: null,
      loading: false,
      error: null
    };
  }

  function create(options) {
    options = options || {};
    var state = initialState();
    var endpoint = options.endpoint || '/api/qa-assistant';
    var local = options.local === true;
    var headers = options.headers || {};
    var onUpdate = typeof options.onUpdate === 'function' ? options.onUpdate : function () {};

    function emit() {
      onUpdate(clone(state));
    }

    function prerequisites(nextPhase) {
      if (nextPhase === 'test-design') {
        return state.requirements.length > 0 &&
          state.acceptanceCriteria.length > 0 &&
          state.scenarios.length > 0;
      }
      if (nextPhase === 'execution') {
        return state.testCases.length > 0 &&
          state.testCases.every(function (item) {
            return item.status === STATUS.approved || item.status === STATUS.toReview;
          });
      }
      if (nextPhase === 'defects') {
        return state.executions.some(function (item) {
          return item.status === STATUS.failed;
        });
      }
      return true;
    }

    function canAdvance(nextPhase) {
      var current = PHASES.indexOf(state.phase);
      var next = PHASES.indexOf(nextPhase);
      return next >= 0 && next <= current + 1 && prerequisites(nextPhase);
    }

    function validatePatch(patch) {
      if (!patch || typeof patch !== 'object') {
        throw new Error('La respuesta del asistente no contiene un objeto válido.');
      }
      if (patch.phase && PHASES.indexOf(patch.phase) === -1) {
        throw new Error('La fase recibida no es válida.');
      }
      if (patch.phase && patch.phase !== state.phase && !canAdvance(patch.phase)) {
        throw new Error('La respuesta intenta avanzar sin cumplir los requisitos previos.');
      }
    }

    function applyPatch(patch, userText, userAlreadyAdded) {
      validatePatch(patch);
      if (patch.phase) state.phase = patch.phase;
      ['application', 'functionality', 'documents', 'requirements', 'rules',
        'acceptanceCriteria', 'ambiguities', 'assumptions', 'scenarios',
        'testCases', 'automationCandidates', 'executions', 'defects']
        .forEach(function (key) {
          if (patch[key] !== undefined) state[key] = clone(patch[key]);
        });
      if (Array.isArray(patch.messages)) {
        var previousMessages = state.messages;
        state.messages = clone(patch.messages).map(function (message) {
          var previous = previousMessages.find(function (item) {
            return item.role === message.role && item.content === message.content;
          });
          return previous && previous.artifacts
            ? Object.assign(message, {
                artifacts: clone(previous.artifacts),
                question: previous.question
              })
            : message;
        });
      } else {
        if (!userAlreadyAdded) state.messages.push({ role: 'user', content: userText });
        if (patch.message) {
          state.messages.push({ role: 'assistant', content: patch.message });
        }
      }
      if (patch.currentQuestion !== undefined) {
        state.currentQuestion = patch.currentQuestion;
      } else if (patch.question !== undefined) {
        state.currentQuestion = patch.question;
      }
      var lastAssistant = null;
      for (var index = state.messages.length - 1; index >= 0; index -= 1) {
        if (state.messages[index].role === 'assistant') {
          lastAssistant = state.messages[index];
          break;
        }
      }
      if (lastAssistant) {
        lastAssistant.artifacts = {
          application: state.application,
          functionality: state.functionality,
          requirements: clone(state.requirements),
          rules: clone(state.rules),
          acceptanceCriteria: clone(state.acceptanceCriteria),
          ambiguities: clone(state.ambiguities),
          assumptions: clone(state.assumptions),
          scenarios: clone(state.scenarios),
          testCases: clone(state.testCases),
          executions: clone(state.executions),
          defects: clone(state.defects)
        };
        var question = state.currentQuestion;
        var answer = String(lastAssistant.content || '').replace(/\s+/g, ' ').trim();
        if (question && !answer.includes(String(question).replace(/\s+/g, ' ').trim())) {
          lastAssistant.question = question;
        }
      }
      state.error = null;
    }

    function systemPrompt() {
      return [
        'Eres un asistente para un QA Junior recién graduado.',
        'Guías una conversación breve y haces una sola pregunta concreta cada vez.',
        'Respeta estrictamente este orden: requisitos, diseño de pruebas, ejecución y defectos.',
        'No avances si faltan precondiciones. Si falta información, pregunta y registra el pendiente.',
        'No inventes aplicación, funcionalidad, requisitos, resultados, evidencias ni defectos.',
        'Si un documento contradice otro, informa la contradicción y pide aclaración.',
        'Devuelve únicamente JSON válido, sin Markdown, con esta forma:',
        JSON.stringify({
          message: 'respuesta breve',
          question: 'una única pregunta para el usuario',
          phase: 'requirements',
          application: null,
          functionality: null,
          documents: [],
          requirements: [],
          rules: [],
          acceptanceCriteria: [],
          ambiguities: [],
          assumptions: [],
          scenarios: [],
          testCases: [],
          automationCandidates: [],
          executions: [],
          defects: []
        })
      ].join('\n');
    }

    function requestBody(userText) {
      return {
        state: state,
        messages: state.messages.slice(-12),
        message: userText
      };
    }

    function localReply(userText) {
      var text = userText.toLowerCase();
      var patch = {
        message: '',
        question: '',
        phase: state.phase,
        application: state.application,
        functionality: state.functionality,
        documents: state.documents,
        requirements: state.requirements,
        rules: state.rules,
        acceptanceCriteria: state.acceptanceCriteria,
        ambiguities: state.ambiguities,
        assumptions: state.assumptions,
        scenarios: state.scenarios,
        testCases: state.testCases,
        automationCandidates: state.automationCandidates,
        executions: state.executions,
        defects: state.defects
      };
      if (!state.application) {
        patch.message = 'Para comenzar necesito identificar la aplicación y la funcionalidad.';
        patch.question = '¿Cuál es el nombre de la aplicación y qué funcionalidad quieres probar?';
      } else if (!state.requirements.length) {
        patch.message = 'He recibido la información inicial. Necesito conocer las reglas y el resultado esperado.';
        patch.question = '¿Qué debe ocurrir cuando la funcionalidad funciona correctamente?';
      } else if (!state.scenarios.length) {
        patch.message = 'Ya puedo preparar escenarios positivos, negativos y de límite.';
        patch.scenarios = [{ text: 'Escenario con datos válidos' }, { text: 'Escenario con datos inválidos' }];
        patch.question = '¿Quieres añadir algún escenario antes de preparar los casos?';
      } else if (!state.testCases.length) {
        patch.message = 'He preparado casos basados en los escenarios confirmados.';
        patch.testCases = patch.scenarios.map(function (item, index) {
          return { id: 'TC-' + String(index + 1).padStart(2, '0'), title: item.text, data: 'Datos definidos por el usuario', expected: 'El resultado coincide con el requisito', status: 'to_review' };
        });
        patch.question = '¿Quieres aprobar estos casos o modificar alguno?';
      } else {
        patch.message = 'He registrado tu respuesta y mantengo el análisis en la fase actual.';
        patch.question = '¿Qué información quieres añadir o corregir?';
      }
      if (/registro|login|inicio|compra|pago|perfil/.test(text) && !state.functionality) {
        patch.functionality = text;
      }
      if (!state.application && text.length > 2 && !/quiero|probar|aplicaci[oó]n/.test(text)) {
        patch.application = userText.trim();
      }
      return patch;
    }

    async function send(userText) {
      var text = String(userText || '').trim();
      if (!text || state.loading) return clone(state);
      state.messages.push({ role: 'user', content: text });
      state.loading = true;
      state.error = null;
      emit();
      try {
        if (local) {
          applyPatch(localReply(text), text);
          return clone(state);
        }
        var response = await fetch(endpoint, {
          method: 'POST',
          headers: Object.assign({ 'Content-Type': 'application/json' }, headers),
          body: JSON.stringify(requestBody(text))
        });
        if (!response.ok) throw new Error('El servicio de IA respondió con HTTP ' + response.status + '.');
        var payload = await response.json();
        var content = payload.output_text ||
          (payload.choices && payload.choices[0] && payload.choices[0].message &&
            payload.choices[0].message.content) ||
          payload;
        if (typeof content === 'string') content = JSON.parse(content);
        applyPatch(content, text, true);
        return clone(state);
      } catch (error) {
        state.error = error.message || 'No se pudo obtener una respuesta.';
        throw error;
      } finally {
        state.loading = false;
        emit();
      }
    }

    function addDocument(file) {
      if (!file) return;
      state.documents.push({
        name: file.name,
        type: file.type || 'text/plain',
        status: STATUS.pending
      });
      emit();
    }

    function reset() {
      state = initialState();
      emit();
    }

    return {
      version: VERSION,
      getState: function () { return clone(state); },
      send: send,
      addDocument: addDocument,
      reset: reset,
      canAdvance: canAdvance,
      prerequisites: prerequisites,
      renderArtifact: renderArtifact
    };
  }

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (char) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char];
    });
  }

  function renderArtifact(artifact) {
    if (!artifact) return '';
    var items = Array.isArray(artifact.items) ? artifact.items : [];
    var rows = items.map(function (item) {
      return '<tr>' + Object.keys(item).map(function (key) {
        return '<td>' + esc(item[key]) + '</td>';
      }).join('') + '</tr>';
    }).join('');
    return '<section class="qa-artifact">' +
      '<header><h2>' + esc(artifact.title || 'Resultado') + '</h2>' +
      '<span>' + items.length + '</span></header>' +
      '<div class="qa-artifact-body"><table><tbody>' + rows + '</tbody></table></div>' +
      '</section>';
  }

  global.QaAssistantAI = {
    version: VERSION,
    create: create,
    renderArtifact: renderArtifact
  };
})(typeof window !== 'undefined' ? window : this);
