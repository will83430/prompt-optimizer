const btn = document.getElementById('optimize-btn');
const input = document.getElementById('prompt-input');
const outputSection = document.getElementById('output-section');
const loadingEl = document.getElementById('loading');
const errorEl = document.getElementById('error-msg');

btn.addEventListener('click', optimize);
input.addEventListener('keydown', e => {
  if (e.ctrlKey && e.key === 'Enter') optimize();
});

document.getElementById('copy-btn').addEventListener('click', () => {
  const text = document.getElementById('improved-text').textContent;
  navigator.clipboard.writeText(text).then(() => {
    const btn = document.getElementById('copy-btn');
    btn.textContent = 'Copié ✓';
    setTimeout(() => btn.textContent = 'Copier', 2000);
  });
});

async function optimize() {
  const prompt = input.value.trim();
  if (!prompt) return;

  outputSection.style.display = 'none';
  errorEl.style.display = 'none';
  loadingEl.style.display = 'flex';
  btn.disabled = true;

  let raw = '';

  try {
    const response = await fetch('/api/optimize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt })
    });

    const reader = response.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      const chunk = decoder.decode(value);
      const lines = chunk.split('\n').filter(l => l.startsWith('data: '));

      for (const line of lines) {
        const data = line.slice(6);
        if (data === '[DONE]') break;
        try {
          const parsed = JSON.parse(data);
          if (parsed.error) throw new Error(parsed.error);
          if (parsed.content) raw += parsed.content;
        } catch {}
      }
    }

    const result = parseResult(raw);
    renderResult(result);

  } catch (err) {
    errorEl.textContent = `Erreur : ${err.message}`;
    errorEl.style.display = 'block';
  } finally {
    loadingEl.style.display = 'none';
    btn.disabled = false;
  }
}

function parseResult(raw) {
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Réponse invalide du modèle');
  return JSON.parse(match[0]);
}

function renderResult(data) {
  const score = data.score ?? 0;
  const scoreEl = document.getElementById('score-value');
  const circleEl = document.getElementById('score-circle');

  scoreEl.textContent = score;
  circleEl.className = 'score-circle ' + (score < 35 ? 'low' : score < 65 ? 'medium' : 'high');

  const problemsList = document.getElementById('problems-list');
  problemsList.innerHTML = (data.problems || []).map(p => `<li>${p}</li>`).join('');

  document.getElementById('improved-text').textContent = data.improved || '';

  const tagsEl = document.getElementById('techniques-tags');
  tagsEl.innerHTML = (data.techniques || []).map(t => `<span class="tag">${t}</span>`).join('');

  document.getElementById('explanation-text').textContent = data.explanation || '';

  outputSection.style.display = 'flex';
}
