import express from 'express';
import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 3000);
const root = path.dirname(fileURLToPath(import.meta.url));

app.use(express.json({ limit: '4mb' }));
app.use(express.static(root));

const phases = ['requirements', 'test-design', 'execution', 'defects'];

const schema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    message: { type: 'string' },
    question: { type: 'string' },
    phase: { type: 'string', enum: phases },
    application: { type: ['string', 'null'] },
    functionality: { type: ['string', 'null'] },
    documents: { type: 'array', items: { type: 'object' } },
    requirements: { type: 'array', items: { type: 'object' } },
    rules: { type: 'array', items: { type: 'object' } },
    acceptanceCriteria: { type: 'array', items: { type: 'object' } },
    ambiguities: { type: 'array', items: { type: 'object' } },
    assumptions: { type: 'array', items: { type: 'object' } },
    scenarios: { type: 'array', items: { type: 'object' } },
    testCases: { type: 'array', items: { type: 'object' } },
    automationCandidates: { type: 'array', items: { type: 'object' } },
    executions: { type: 'array', items: { type: 'object' } },
    defects: { type: 'array', items: { type: 'object' } }
  },
  required: [
    'message', 'question', 'phase', 'application', 'functionality',
    'documents', 'requirements', 'rules', 'acceptanceCriteria',
    'ambiguities', 'assumptions', 'scenarios', 'testCases',
    'automationCandidates', 'executions', 'defects'
  ]
};

const instructions = `
Eres un asistente de IA para ayudar a un QA Junior recién graduado.
Debes conversar en español, ser claro y hacer una sola pregunta concreta cada vez.

Orden obligatorio:
1. Comprender y analizar requisitos.
2. Diseñar y preparar pruebas.
3. Evaluar resultados y defectos.

No inventes la aplicación, la funcionalidad, los requisitos, los criterios,
los resultados, las evidencias ni los defectos. Si el usuario dice que quiere
probar una aplicación pero no aporta contexto, pregunta por el documento,
historia de usuario, nombre de la aplicación y funcionalidad.

Un documento adjunto es una fuente, no una confirmación automática. Extrae
únicamente lo que contiene y marca como pendiente lo que no esté definido.
Si hay contradicciones, pregunta cuál fuente debe prevalecer.

No diseñes casos hasta tener requisitos, criterios de aceptación y escenarios.
No ejecutes casos hasta que existan casos revisados, entorno y datos.
No documentes un defecto hasta que haya un resultado inesperado, pasos,
evidencia y una comprobación de reproducción o intermitencia.

Si falta una precondición, mantén la fase actual y pregunta por ella.
Si el usuario modifica un requisito, vuelve a requirements.
Si faltan casos o están mal diseñados, vuelve a test-design.

Devuelve solo un objeto JSON que cumpla exactamente el esquema recibido.
La propiedad message debe ser breve. La propiedad question debe contener
la siguiente pregunta para el usuario. No devuelvas HTML ni Markdown.
Mantén las listas simples: cada requisito, regla, escenario o defecto debe
ser un objeto con una propiedad "text"; cada caso de prueba debe usar
"id", "title", "data", "expected" y "status"; cada resultado debe usar
"id", "status" y "detail". No añadas propiedades innecesarias.
`;

function validState(state) {
  return state && typeof state === 'object' ? state : {};
}

app.post('/api/qa-assistant', async (req, res) => {
  if (!process.env.GEMINI_API_KEY) {
    return res.status(500).json({
      error: 'Falta GEMINI_API_KEY. Añádela al archivo .env.'
    });
  }

  const { state, messages, message } = req.body || {};
  if (!String(message || '').trim()) {
    return res.status(400).json({ error: 'El mensaje no puede estar vacío.' });
  }

  try {
    const contents = [
      { role: 'user', parts: [{ text: instructions }] },
      { role: 'model', parts: [{ text: 'Entendido.' }] },
      { role: 'user', parts: [{ text: `Estado actual:\n${JSON.stringify(validState(state))}` }] },
      ...(Array.isArray(messages) ? messages.slice(-12).map(item => ({
        role: item.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: String(item.content || '') }]
      })) : []),
      { role: 'user', parts: [{ text: String(message).trim() }] }
    ];
    const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
    const baseUrl = process.env.GEMINI_BASE_URL ||
      'https://generativelanguage.googleapis.com/v1beta';
    const response = await fetch(
      `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': process.env.GEMINI_API_KEY
        },
        body: JSON.stringify({
          contents,
          generationConfig: {
            temperature: 0.2,
            responseMimeType: 'application/json'
          }
        })
      }
    );
    const payload = await response.json();
    if (!response.ok) {
      throw new Error(payload.error?.message || `Gemini respondió HTTP ${response.status}.`);
    }
    const content = payload.candidates?.[0]?.content?.parts
      ?.map(part => part.text || '').join('').trim();
    if (!content) throw new Error('Gemini no devolvió contenido.');
    res.json(JSON.parse(content));
  } catch (error) {
    console.error('[qa-assistant]', error);
    res.status(502).json({
      error: 'No se pudo obtener una respuesta de Gemini.',
      detail: process.env.NODE_ENV === 'development' ? error.message : undefined
    });
  }
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, geminiConfigured: Boolean(process.env.GEMINI_API_KEY) });
});

app.listen(port, () => {
  console.log(`QA Assistant: http://localhost:${port}`);
});
