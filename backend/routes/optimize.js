const express = require('express');
const router = express.Router();

const OLLAMA_URL = process.env.OLLAMA_URL || 'http://localhost:11434';
const OLLAMA_MODEL = process.env.OLLAMA_MODEL || 'llama3.2';
const GROQ_API_KEY = process.env.GROQ_API_KEY || '';
const GROQ_MODEL = process.env.GROQ_MODEL || 'llama-3.3-70b-versatile';

const OBJECTIVE_HINTS = {
  email: 'Le prompt sera utilisé pour générer un email. Valorise le ton, la structure et la clarté du message.',
  code: 'Le prompt sera utilisé pour générer du code. Insiste sur la précision technique, le langage/framework et les cas limites.',
  creative: 'Le prompt sera utilisé pour de la création. Valorise le style, l\'originalité et les contraintes créatives.',
  summary: 'Le prompt sera utilisé pour résumer un contenu. Insiste sur la concision, les points clés et le format de sortie.',
};

const BASE_SYSTEM_PROMPT = `Tu es un expert en ingénierie de prompts pour l'IA. Ton rôle est d'analyser le prompt de l'utilisateur et de le réécrire de façon optimale.

RÈGLES ABSOLUES :
1. Ne jamais inventer d'informations absentes du prompt original (nom, rôle, entreprise, situation personnelle, etc.)
2. Si une information clé manque, utilise un placeholder explicite comme [ton poste], [nom de l'entreprise], [délai souhaité]
3. Ajouter un rôle à l'IA ("Tu es un expert en..."), pas à l'utilisateur
4. Préciser le format de sortie attendu (liste, mail, tableau, étapes numérotées...)
5. Garder le prompt réaliste et directement utilisable

Pour chaque prompt donné, réponds UNIQUEMENT avec ce format JSON exact :
{
  "score": <somme des 4 critères ci-dessous, 0-100>,
  "criteria": {
    "role": <0-25, présence d'un rôle clair pour l'IA>,
    "context": <0-25, qualité du contexte fourni>,
    "format": <0-25, clarté du format de sortie attendu>,
    "examples": <0-25, présence d'exemples ou de contraintes>
  },
  "problems": [<liste courte des problèmes identifiés en français>],
  "improved": "<la version améliorée du prompt>",
  "techniques": [<liste des techniques appliquées>],
  "explanation": "<explication brève de ce qui a changé et pourquoi, en français>"
}

Sois honnête et critique. Un prompt vague de 5 mots doit scorer en dessous de 30. Un prompt bien structuré avec rôle, contexte, format et exemples peut scorer 80+.
Ne retourne AUCUN texte en dehors du JSON.`;

const COACH_SYSTEM_PROMPT = `Tu es un coach expert en ingénierie de prompts.
L'utilisateur te donne un prompt vague ou incomplet.
Pose exactement 3 questions courtes et ciblées pour mieux comprendre ses besoins réels.
Chaque question doit cibler : le contexte/but, le public visé ou le format de sortie attendu.
Réponds UNIQUEMENT avec ce JSON exact :
{
  "questions": ["<question 1>", "<question 2>", "<question 3>"]
}`;

function buildSystemPrompt(objective) {
  if (!objective || objective === 'general' || !OBJECTIVE_HINTS[objective]) return BASE_SYSTEM_PROMPT;
  return BASE_SYSTEM_PROMPT + `\n\nCONTEXTE OBJECTIF : ${OBJECTIVE_HINTS[objective]}`;
}

router.get('/models', async (req, res) => {
  try {
    const response = await fetch(`${OLLAMA_URL}/api/tags`);
    if (!response.ok) return res.json({ models: [], default: OLLAMA_MODEL });
    const data = await response.json();
    res.json({ models: (data.models || []).map(m => m.name), default: OLLAMA_MODEL });
  } catch {
    res.json({ models: [], default: OLLAMA_MODEL });
  }
});

router.post('/coach', async (req, res) => {
  const { prompt, provider = 'groq' } = req.body;
  if (!prompt?.trim()) return res.status(400).json({ error: 'Prompt required' });

  try {
    let content;
    if (provider === 'groq') {
      const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${GROQ_API_KEY}` },
        body: JSON.stringify({
          model: GROQ_MODEL,
          messages: [
            { role: 'system', content: COACH_SYSTEM_PROMPT },
            { role: 'user', content: `Mon prompt : "${prompt}"` }
          ],
          response_format: { type: 'json_object' },
          stream: false
        })
      });
      if (!response.ok) throw new Error(`Groq error ${response.status}`);
      const data = await response.json();
      content = JSON.parse(data.choices?.[0]?.message?.content || '{}');
    } else {
      const response = await fetch(`${OLLAMA_URL}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: OLLAMA_MODEL,
          messages: [
            { role: 'system', content: COACH_SYSTEM_PROMPT },
            { role: 'user', content: `Mon prompt : "${prompt}"` }
          ],
          format: 'json',
          stream: false
        })
      });
      if (!response.ok) throw new Error(`Ollama error ${response.status}`);
      const data = await response.json();
      content = JSON.parse(data.message?.content || '{}');
    }
    res.json(content);
  } catch (err) {
    let message = err.message;
    if (err.code === 'ECONNREFUSED') message = 'Ollama est éteint — lance "ollama serve"';
    res.status(500).json({ error: message });
  }
});

router.post('/', async (req, res) => {
  const { prompt, provider = 'ollama', objective = 'general', model } = req.body;
  if (!prompt || !prompt.trim()) return res.status(400).json({ error: 'Prompt is required' });

  const systemPrompt = buildSystemPrompt(objective);
  const ollamaModel = model || OLLAMA_MODEL;

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  try {
    if (provider === 'groq') await streamGroq(prompt, res, systemPrompt);
    else await streamOllama(prompt, res, systemPrompt, ollamaModel);
  } catch (err) {
    let message = err.message;
    if (err.code === 'ECONNREFUSED') message = 'Ollama est éteint — lance "ollama serve" dans un terminal';
    else if (err.message?.includes('429')) message = 'Limite Groq atteinte — réessaie dans quelques secondes';
    res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
  } finally {
    res.end();
  }
});

async function streamGroq(prompt, res, systemPrompt) {
  const response = await fetch('https://api.groq.com/openai/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${GROQ_API_KEY}` },
    body: JSON.stringify({
      model: GROQ_MODEL,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Analyse et améliore ce prompt :\n\n"${prompt}"` }
      ],
      response_format: { type: 'json_object' },
      stream: false
    })
  });
  if (!response.ok) throw new Error(`Groq error ${response.status}: ${await response.text()}`);
  const data = await response.json();
  const content = data.choices?.[0]?.message?.content;
  if (content) res.write(`data: ${JSON.stringify({ content })}\n\n`);
  res.write(`data: [DONE]\n\n`);
}

async function streamOllama(prompt, res, systemPrompt, model) {
  const response = await fetch(`${OLLAMA_URL}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `Analyse et améliore ce prompt :\n\n"${prompt}"` }
      ],
      format: 'json',
      stream: true
    })
  });
  if (!response.ok) throw new Error(`Ollama error: ${response.status}`);
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = decoder.decode(value).split('\n').filter(l => l.trim());
    for (const line of lines) {
      try {
        const data = JSON.parse(line);
        if (data.message?.content) res.write(`data: ${JSON.stringify({ content: data.message.content })}\n\n`);
        if (data.done) res.write(`data: [DONE]\n\n`);
      } catch {}
    }
  }
}

module.exports = router;
