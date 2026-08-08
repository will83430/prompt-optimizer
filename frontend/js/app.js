// ============ TEMPLATES ============
const TEMPLATES = [
  { cat: '📧 Email pro', items: [
    { label: 'Mail de résiliation', prompt: 'Aide-moi à rédiger un mail de résiliation' },
    { label: 'Demande d\'augmentation', prompt: 'Aide-moi à demander une augmentation à mon patron' },
    { label: 'Mail de relance', prompt: 'Rédige un mail de relance professionnel pour un client' },
  ]},
  { cat: '💻 Code', items: [
    { label: 'Expliquer du code', prompt: 'Explique ce code en détail' },
    { label: 'Déboguer', prompt: 'Aide-moi à déboguer ce problème' },
    { label: 'Refactoriser', prompt: 'Refactorise ce code pour le rendre plus propre et lisible' },
  ]},
  { cat: '✍️ Créatif', items: [
    { label: 'Article de blog', prompt: 'Rédige un article de blog sur' },
    { label: 'Brainstorming', prompt: 'Génère des idées créatives pour' },
  ]},
  { cat: '📋 Résumé', items: [
    { label: 'Résumer un texte', prompt: 'Résume ce texte de façon concise' },
    { label: 'Points clés', prompt: 'Extrais les 5 points clés de ce texte' },
  ]},
];

const TECHNIQUE_TIPS = {
  'Role prompting': 'Donner un rôle expert à l\'IA améliore la qualité et la précision des réponses',
  'Few-shot learning': 'Des exemples concrets guident l\'IA vers le format et la qualité attendus',
  'Chain of thought': 'Raisonnement étape par étape pour les problèmes complexes',
  'Format structuré': 'Préciser le format (liste, tableau...) rend la réponse directement utilisable',
  'Contexte enrichi': 'Plus de contexte = réponse plus personnalisée et pertinente',
  'Contraintes claires': 'Définir des limites (longueur, ton, style) guide précisément l\'IA',
  'Placeholders': 'Les [variables] permettent de réutiliser et adapter le prompt facilement',
  'Instruction directe': 'Un verbe d\'action clair (rédige, analyse, compare...) structure la demande',
  'Tone specification': 'Préciser le ton (formel, amical, neutre...) adapte le style de réponse',
  'Output format': 'Spécifier explicitement le format de sortie attendu',
  'Task decomposition': 'Décomposer une tâche complexe en sous-étapes claires',
  'Persona': 'Définir un persona expert améliore la cohérence des réponses',
};

// ============ STATE ============
let selectedProvider = 'groq';
let selectedObjective = 'general';
let selectedOllamaModel = null;
let lastResult = null;
let originalPromptForDiff = '';
let versionHistory = [];
let currentVersion = -1;
let diffVisible = false;

const HISTORY_KEY = 'prompt-optimizer-history';
const FAV_KEY = 'prompt-optimizer-favorites';
const THEME_KEY = 'prompt-optimizer-theme';
const MAX_HISTORY = 10;
const MAX_FAVS = 20;

// ============ DOM REFS ============
const btn = document.getElementById('optimize-btn');
const compareBtn = document.getElementById('compare-btn');
const input = document.getElementById('prompt-input');
const outputSection = document.getElementById('output-section');
const compareSection = document.getElementById('compare-section');
const loadingEl = document.getElementById('loading');
const loadingText = document.getElementById('loading-text');
const errorEl = document.getElementById('error-msg');
const improvedTextEl = document.getElementById('improved-text');

// ============ INIT ============
initTheme();
renderHistory();
renderFavorites();
renderTemplates();
loadFromHash();

// ============ THEME ============
function initTheme() {
  const saved = localStorage.getItem(THEME_KEY);
  if (saved === 'light') applyTheme('light');
}

function applyTheme(mode) {
  const btn = document.getElementById('theme-btn');
  if (mode === 'light') {
    document.body.classList.add('light-mode');
    btn.textContent = '🌙';
    btn.title = 'Mode sombre';
  } else {
    document.body.classList.remove('light-mode');
    btn.textContent = '☀️';
    btn.title = 'Mode clair';
  }
}

document.getElementById('theme-btn').addEventListener('click', () => {
  const isLight = document.body.classList.toggle('light-mode');
  const mode = isLight ? 'light' : 'dark';
  localStorage.setItem(THEME_KEY, mode);
  applyTheme(mode);
});

// ============ PROVIDER TOGGLE ============
document.querySelectorAll('.provider-btn').forEach(b => {
  b.addEventListener('click', () => {
    document.querySelectorAll('.provider-btn').forEach(x => x.classList.remove('active'));
    b.classList.add('active');
    selectedProvider = b.dataset.provider;
    const modelSelector = document.getElementById('model-selector');
    if (selectedProvider === 'ollama') { modelSelector.style.display = 'block'; fetchOllamaModels(); }
    else modelSelector.style.display = 'none';
  });
});

// ============ OBJECTIVE CHIPS ============
document.querySelectorAll('.obj-chip').forEach(chip => {
  chip.addEventListener('click', () => {
    document.querySelectorAll('.obj-chip').forEach(c => c.classList.remove('active'));
    chip.classList.add('active');
    selectedObjective = chip.dataset.obj;
  });
});

// ============ OLLAMA MODEL SELECTOR ============
async function fetchOllamaModels() {
  const select = document.getElementById('ollama-model-select');
  try {
    const res = await fetch('/api/optimize/models');
    const data = await res.json();
    const models = data.models || [];
    if (!models.length) { select.innerHTML = '<option value="">Aucun modèle trouvé</option>'; return; }
    select.innerHTML = models.map(m => `<option value="${m}" ${m === data.default ? 'selected' : ''}>${m}</option>`).join('');
    selectedOllamaModel = select.value;
    select.addEventListener('change', () => { selectedOllamaModel = select.value; });
  } catch { select.innerHTML = '<option value="">Erreur de connexion Ollama</option>'; }
}

// ============ LIVE SCORE + TOKEN COUNTER ============
let liveScoreTimeout = null;
input.addEventListener('input', () => {
  updateTokenCounter();
  clearTimeout(liveScoreTimeout);
  liveScoreTimeout = setTimeout(() => {
    const score = quickScore(input.value);
    const fill = document.getElementById('live-score-fill');
    const val = document.getElementById('live-score-val');
    fill.style.width = score + '%';
    fill.style.background = score < 35 ? 'var(--danger)' : score < 65 ? 'var(--warning)' : 'var(--success)';
    val.textContent = score;
    val.style.color = score < 35 ? 'var(--danger)' : score < 65 ? 'var(--warning)' : 'var(--success)';
  }, 200);
});

function updateTokenCounter() {
  const tokens = estimateTokens(input.value);
  const el = document.getElementById('token-counter');
  el.textContent = `~${tokens} token${tokens > 1 ? 's' : ''}`;
  el.className = 'token-counter' + (tokens > 3000 ? ' over' : tokens > 1500 ? ' warn' : '');
}

function estimateTokens(text) {
  if (!text.trim()) return 0;
  return Math.round(text.trim().split(/\s+/).length * 1.35);
}

function quickScore(text) {
  if (!text.trim()) return 0;
  const lower = text.toLowerCase();
  let role = 0, context = 0, format = 0, examples = 0;
  if (/\b(tu es|en tant que|act as|you are|expert en|spécialiste|joue le rôle)\b/.test(lower)) role = 20;
  else if (/\b(aide|help|explique|rédige|génère|analyse|crée)\b/.test(lower)) role = 8;
  const len = text.trim().length;
  if (len > 200) context = 25; else if (len > 100) context = 15; else if (len > 50) context = 8; else context = Math.floor(len / 6);
  if (/\b(liste|tableau|étapes|bullet|numéroté|format|mail|email|rapport|paragraphe|résumé)\b/.test(lower)) format = 20;
  else if (/\b(rédige|écris|crée|génère)\b/.test(lower)) format = 8;
  if (/\b(exemple|par exemple|comme|tel que|e\.g\.)\b/.test(lower)) examples = 20;
  else if (/["«][^"»]{5,}["»]/.test(text)) examples = 15;
  else if (/\b(contrainte|condition|règle|critère)\b/.test(lower)) examples = 10;
  return Math.min(100, role + context + format + examples);
}

// ============ KEYBOARD SHORTCUTS ============
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') {
    closeAllPanelsExcept(null);
    document.getElementById('stats-modal').style.display = 'none';
  }
  if (e.altKey && e.key === 'ArrowLeft') navVersion(-1);
  if (e.altKey && e.key === 'ArrowRight') navVersion(1);
  if (e.altKey && e.key.toLowerCase() === 'd') {
    if (outputSection.style.display !== 'none') toggleDiff();
  }
});

// ============ EVENT LISTENERS ============
btn.addEventListener('click', optimize);
compareBtn.addEventListener('click', compareProviders);
input.addEventListener('keydown', e => { if (e.ctrlKey && e.key === 'Enter') optimize(); });

document.getElementById('copy-btn').addEventListener('click', () => {
  navigator.clipboard.writeText(improvedTextEl.textContent).then(() => {
    const copyBtn = document.getElementById('copy-btn');
    copyBtn.textContent = 'Copié ✓';
    setTimeout(() => copyBtn.textContent = 'Copier', 2000);
  });
});

document.getElementById('reoptimize-btn').addEventListener('click', () => {
  input.value = improvedTextEl.textContent;
  updateTokenCounter();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  optimize();
});

document.getElementById('export-btn').addEventListener('click', () => { if (lastResult) exportResult(lastResult); });
document.getElementById('fav-btn').addEventListener('click', () => { if (lastResult) toggleFavorite(lastResult, input.value.trim()); });
document.getElementById('share-btn').addEventListener('click', sharePrompt);
document.getElementById('diff-toggle').addEventListener('click', toggleDiff);
document.getElementById('version-prev').addEventListener('click', () => navVersion(-1));
document.getElementById('version-next').addEventListener('click', () => navVersion(1));
document.getElementById('stats-btn').addEventListener('click', showStats);
document.getElementById('stats-close').addEventListener('click', () => { document.getElementById('stats-modal').style.display = 'none'; });
document.getElementById('stats-modal').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.style.display = 'none'; });

document.getElementById('history-toggle').addEventListener('click', () => {
  const list = document.getElementById('history-list');
  closeAllPanelsExcept(list);
  list.style.display = list.style.display === 'none' ? 'block' : 'none';
});

document.getElementById('favorites-toggle').addEventListener('click', () => {
  const list = document.getElementById('favorites-list');
  closeAllPanelsExcept(list);
  list.style.display = list.style.display === 'none' ? 'block' : 'none';
});

document.getElementById('templates-toggle').addEventListener('click', () => {
  const list = document.getElementById('templates-list');
  closeAllPanelsExcept(list);
  list.style.display = list.style.display === 'none' ? 'block' : 'none';
});

document.addEventListener('click', e => {
  if (!e.target.closest('.top-panels')) closeAllPanelsExcept(null);
});

function closeAllPanelsExcept(keep) {
  ['history-list', 'favorites-list', 'templates-list'].forEach(id => {
    const el = document.getElementById(id);
    if (el !== keep) el.style.display = 'none';
  });
}

// ============ COACH MODE ============
document.getElementById('coach-btn').addEventListener('click', startCoach);
document.getElementById('coach-close').addEventListener('click', () => {
  document.getElementById('coach-panel').style.display = 'none';
});
document.getElementById('coach-generate-btn').addEventListener('click', generateFromCoach);

async function startCoach() {
  const prompt = input.value.trim();
  if (!prompt) { input.focus(); return; }

  const coachPanel = document.getElementById('coach-panel');
  const questionsEl = document.getElementById('coach-questions');
  const generateBtn = document.getElementById('coach-generate-btn');

  questionsEl.innerHTML = '<div style="color:var(--text-muted);font-size:0.9rem;padding:0.5rem 0">⏳ L\'IA analyse ton prompt...</div>';
  generateBtn.disabled = true;
  coachPanel.style.display = 'block';
  coachPanel.scrollIntoView({ behavior: 'smooth', block: 'nearest' });

  try {
    const res = await fetch('/api/optimize/coach', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, provider: selectedProvider })
    });
    const data = await res.json();
    if (data.error) throw new Error(data.error);
    const questions = data.questions || [];
    if (!questions.length) throw new Error('Pas de questions reçues');

    questionsEl.innerHTML = questions.map((q, i) => `
      <div class="coach-question">
        <label>${i + 1}. ${q}</label>
        <input type="text" class="coach-answer" data-idx="${i}" placeholder="Ta réponse..." />
      </div>
    `).join('');

    const answers = questionsEl.querySelectorAll('.coach-answer');
    answers.forEach(a => a.addEventListener('input', () => {
      const filled = [...answers].every(x => x.value.trim().length > 0);
      generateBtn.disabled = !filled;
    }));

  } catch (err) {
    questionsEl.innerHTML = `<div style="color:var(--danger);font-size:0.9rem">${err.message}</div>`;
  }
}

async function generateFromCoach() {
  const originalPrompt = input.value.trim();
  const answers = document.querySelectorAll('.coach-answer');
  const questions = document.querySelectorAll('.coach-question label');

  const context = [...answers].map((a, i) => {
    const q = questions[i]?.textContent?.replace(/^\d+\.\s*/, '') || '';
    return `- ${q} → ${a.value.trim()}`;
  }).join('\n');

  const enrichedPrompt = `${originalPrompt}\n\nContexte supplémentaire :\n${context}`;
  input.value = enrichedPrompt;
  updateTokenCounter();
  document.getElementById('coach-panel').style.display = 'none';
  optimize();
}

// ============ SINGLE OPTIMIZE ============
async function optimize() {
  const prompt = input.value.trim();
  if (!prompt) return;

  originalPromptForDiff = prompt;
  resetUI();
  loadingText.textContent = 'Analyse en cours...';
  loadingEl.style.display = 'flex';
  setButtons(true);

  let raw = '';
  let streamingStarted = false;

  try {
    const response = await fetch('/api/optimize', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt, provider: selectedProvider, objective: selectedObjective, model: selectedOllamaModel })
    });

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let isDone = false;

    while (!isDone) {
      const { done, value } = await reader.read();
      if (done) break;
      const lines = decoder.decode(value).split('\n').filter(l => l.startsWith('data: '));
      for (const line of lines) {
        const data = line.slice(6);
        if (data === '[DONE]') { isDone = true; break; }
        try {
          const parsed = JSON.parse(data);
          if (parsed.error) throw new Error(parsed.error);
          if (parsed.content) {
            raw += parsed.content;
            const partial = extractPartialImproved(raw);
            if (partial !== null) {
              if (!streamingStarted) {
                streamingStarted = true;
                loadingEl.style.display = 'none';
                initStreamingUI();
              }
              improvedTextEl.textContent = partial;
            }
          }
        } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
      }
    }

    const result = parseResult(raw);
    renderResult(result, true);
    saveToHistory(prompt, selectedProvider, result);

  } catch (err) {
    errorEl.textContent = `Erreur : ${err.message}`;
    errorEl.style.display = 'block';
  } finally {
    loadingEl.style.display = 'none';
    setButtons(false);
  }
}

// ============ COMPARE MODE ============
async function compareProviders() {
  const prompt = input.value.trim();
  if (!prompt) return;
  resetUI();
  loadingText.textContent = 'Comparaison en cours...';
  loadingEl.style.display = 'flex';
  setButtons(true);
  try {
    const [ollamaResult, groqResult] = await Promise.all([
      fetchResult(prompt, 'ollama'),
      fetchResult(prompt, 'groq')
    ]);
    renderComparison(ollamaResult, groqResult);
    saveToHistory(prompt, 'compare', {
      score: Math.max(ollamaResult.score ?? 0, groqResult.score ?? 0),
      ollama: ollamaResult, groq: groqResult
    });
  } catch (err) {
    errorEl.textContent = `Erreur : ${err.message}`;
    errorEl.style.display = 'block';
  } finally {
    loadingEl.style.display = 'none';
    setButtons(false);
  }
}

async function fetchResult(prompt, provider) {
  const response = await fetch('/api/optimize', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, provider, objective: selectedObjective })
  });
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let raw = '';
  let isDone = false;
  while (!isDone) {
    const { done, value } = await reader.read();
    if (done) break;
    const lines = decoder.decode(value).split('\n').filter(l => l.startsWith('data: '));
    for (const line of lines) {
      const data = line.slice(6);
      if (data === '[DONE]') { isDone = true; break; }
      try {
        const parsed = JSON.parse(data);
        if (parsed.error) throw new Error(parsed.error);
        if (parsed.content) raw += parsed.content;
      } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
    }
  }
  return parseResult(raw);
}

// ============ UI HELPERS ============
function resetUI() {
  outputSection.style.display = 'none';
  compareSection.style.display = 'none';
  errorEl.style.display = 'none';
  document.querySelector('.container').classList.remove('compare-active');
  diffVisible = false;
  document.getElementById('diff-view').style.display = 'none';
  improvedTextEl.style.display = 'block';
  const dt = document.getElementById('diff-toggle');
  dt.textContent = 'Diff'; dt.classList.remove('active');
}

function setButtons(disabled) { btn.disabled = disabled; compareBtn.disabled = disabled; }

function initStreamingUI() {
  document.getElementById('score-value').textContent = '--';
  document.getElementById('score-circle').className = 'score-circle';
  document.getElementById('criteria-bars').innerHTML = '';
  document.getElementById('problems-list').innerHTML = '';
  improvedTextEl.textContent = '';
  improvedTextEl.classList.add('streaming');
  document.getElementById('techniques-tags').innerHTML = '';
  document.getElementById('explanation-text').textContent = '';
  outputSection.style.display = 'flex';
}

// ============ RENDERING ============
function renderResult(data, pushToVersion = true) {
  lastResult = data;
  if (pushToVersion) pushVersion(data);
  const score = data.score ?? 0;
  animateScore(score, document.getElementById('score-circle'), document.getElementById('score-value'));
  if (data.criteria) renderCriteriaBars(data.criteria, document.getElementById('criteria-bars'));
  document.getElementById('problems-list').innerHTML = (data.problems || []).map(p => `<li>${p}</li>`).join('');
  improvedTextEl.classList.remove('streaming');
  renderEditablePlaceholders(data.improved || '', improvedTextEl);
  document.getElementById('techniques-tags').innerHTML = (data.techniques || []).map(t => {
    const tip = TECHNIQUE_TIPS[t] || '';
    return `<span class="tag" ${tip ? `data-tooltip="${tip.replace(/"/g, '&quot;')}"` : ''}>${t}</span>`;
  }).join('');
  document.getElementById('explanation-text').textContent = data.explanation || '';
  updateFavBtn();
  outputSection.style.display = 'flex';
}

function animateScore(target, circleEl, valueEl) {
  circleEl.className = 'score-circle animating';
  let current = 0;
  const increment = target / 30;
  const interval = setInterval(() => {
    current = Math.min(current + increment, target);
    valueEl.textContent = Math.round(current);
    if (Math.round(current) >= target) {
      clearInterval(interval);
      circleEl.className = 'score-circle ' + (target < 35 ? 'low' : target < 65 ? 'medium' : 'high');
    }
  }, 20);
}

function renderComparison(ollamaData, groqData) {
  document.querySelector('.container').classList.add('compare-active');
  const ollamaCol = document.getElementById('compare-ollama');
  const groqCol = document.getElementById('compare-groq');
  ollamaCol.innerHTML = '<div class="compare-header">🖥 Ollama (local)</div>';
  groqCol.innerHTML = '<div class="compare-header">☁ Groq (cloud)</div>';
  ollamaCol.appendChild(createResultEl(ollamaData));
  groqCol.appendChild(createResultEl(groqData));
  compareSection.style.display = 'grid';
}

function createResultEl(data) {
  const score = data.score ?? 0;
  const colorClass = score < 35 ? 'low' : score < 65 ? 'medium' : 'high';
  const wrap = document.createElement('div');
  wrap.className = 'compare-result';

  const scoreBlock = document.createElement('div');
  scoreBlock.className = 'score-block';
  scoreBlock.innerHTML = `
    <div class="score-left">
      <div class="score-label">Score</div>
      <div class="score-circle ${colorClass}"><span>${score}</span></div>
    </div>
    <div class="criteria-bars"></div>`;
  if (data.criteria) renderCriteriaBars(data.criteria, scoreBlock.querySelector('.criteria-bars'));
  wrap.appendChild(scoreBlock);

  const problems = document.createElement('div');
  problems.className = 'problems-block';
  problems.innerHTML = `<h3>🔍 Problèmes</h3><ul>${(data.problems || []).map(p => `<li>${p}</li>`).join('')}</ul>`;
  wrap.appendChild(problems);

  const improved = document.createElement('div');
  improved.className = 'improved-block';
  const hdr = document.createElement('div');
  hdr.className = 'improved-header';
  hdr.innerHTML = '<h3>✨ Prompt amélioré</h3>';
  const diffBtn = document.createElement('button');
  diffBtn.className = 'diff-toggle-btn';
  diffBtn.textContent = 'Diff';
  hdr.appendChild(diffBtn);
  improved.appendChild(hdr);
  const improvedEl = document.createElement('div');
  improvedEl.className = 'improved-text';
  renderEditablePlaceholders(data.improved || '', improvedEl);
  improved.appendChild(improvedEl);
  const diffEl = document.createElement('div');
  diffEl.className = 'diff-view';
  diffEl.style.display = 'none';
  improved.appendChild(diffEl);
  let colDiffVisible = false;
  diffBtn.addEventListener('click', () => {
    if (!colDiffVisible) {
      renderDiff(originalPromptForDiff, improvedEl.textContent, diffEl);
      diffEl.style.display = 'block'; improvedEl.style.display = 'none';
      diffBtn.textContent = 'Texte'; diffBtn.classList.add('active'); colDiffVisible = true;
    } else {
      diffEl.style.display = 'none'; improvedEl.style.display = 'block';
      diffBtn.textContent = 'Diff'; diffBtn.classList.remove('active'); colDiffVisible = false;
    }
  });
  const cBtn = document.createElement('button');
  cBtn.className = 'copy-btn'; cBtn.textContent = 'Copier';
  cBtn.addEventListener('click', () => {
    navigator.clipboard.writeText(improvedEl.textContent).then(() => {
      cBtn.textContent = 'Copié ✓'; setTimeout(() => cBtn.textContent = 'Copier', 2000);
    });
  });
  improved.appendChild(cBtn);
  wrap.appendChild(improved);

  const tech = document.createElement('div');
  tech.className = 'techniques-block';
  tech.innerHTML = `<h3>🛠 Techniques</h3><div class="tags">${(data.techniques || []).map(t => {
    const tip = TECHNIQUE_TIPS[t] || '';
    return `<span class="tag" ${tip ? `data-tooltip="${tip.replace(/"/g, '&quot;')}"` : ''}>${t}</span>`;
  }).join('')}</div>`;
  wrap.appendChild(tech);

  const exp = document.createElement('div');
  exp.className = 'explanation-block';
  exp.innerHTML = `<h3>💡 Explication</h3><p>${data.explanation || ''}</p>`;
  wrap.appendChild(exp);

  return wrap;
}

function renderCriteriaBars(criteria, container) {
  const labels = { role: 'Rôle IA', context: 'Contexte', format: 'Format', examples: 'Exemples' };
  container.innerHTML = Object.entries(criteria).map(([key, val]) => {
    const pct = Math.min(100, Math.round((val / 25) * 100));
    return `<div class="criteria-bar">
      <span class="criteria-label">${labels[key] || key}</span>
      <div class="criteria-track"><div class="criteria-fill" style="width:${pct}%"></div></div>
      <span class="criteria-val" style="${val > 25 ? 'color:var(--warning)' : ''}">${val}/25</span>
    </div>`;
  }).join('');
}

function renderEditablePlaceholders(text, container) {
  container.innerHTML = '';
  text.split(/(\[[^\]]+\])/g).forEach(part => {
    if (/^\[[^\]]+\]$/.test(part)) {
      const span = document.createElement('span');
      span.className = 'placeholder'; span.contentEditable = 'true'; span.textContent = part;
      span.addEventListener('focus', () => { if (span.textContent === part) span.textContent = ''; });
      span.addEventListener('blur', () => { if (!span.textContent.trim()) span.textContent = part; });
      container.appendChild(span);
    } else { container.appendChild(document.createTextNode(part)); }
  });
}

// ============ DIFF ============
function toggleDiff() {
  const diffView = document.getElementById('diff-view');
  const toggleBtn = document.getElementById('diff-toggle');
  if (!diffVisible) {
    renderDiff(originalPromptForDiff, improvedTextEl.textContent, diffView);
    diffView.style.display = 'block'; improvedTextEl.style.display = 'none';
    toggleBtn.textContent = 'Texte'; toggleBtn.classList.add('active'); diffVisible = true;
  } else {
    diffView.style.display = 'none'; improvedTextEl.style.display = 'block';
    toggleBtn.textContent = 'Diff'; toggleBtn.classList.remove('active'); diffVisible = false;
  }
}

function renderDiff(original, improved, container) {
  const tokens = computeDiff(original, improved);
  container.innerHTML = tokens.map(t => {
    const escaped = escapeHtml(t.text);
    if (t.type === 'add') return `<span class="diff-add">${escaped}</span>`;
    if (t.type === 'del') return `<span class="diff-del">${escaped}</span>`;
    return escaped;
  }).join('');
}

function computeDiff(original, improved) {
  const orig = tokenize(original), imp = tokenize(improved);
  const m = orig.length, n = imp.length;
  const dp = Array(m + 1).fill(null).map(() => Array(n + 1).fill(0));
  for (let i = 1; i <= m; i++)
    for (let j = 1; j <= n; j++)
      dp[i][j] = orig[i-1] === imp[j-1] ? dp[i-1][j-1] + 1 : Math.max(dp[i-1][j], dp[i][j-1]);
  const result = [];
  let i = m, j = n;
  while (i > 0 || j > 0) {
    if (i > 0 && j > 0 && orig[i-1] === imp[j-1]) { result.unshift({ type: 'eq', text: orig[i-1] }); i--; j--; }
    else if (j > 0 && (i === 0 || dp[i][j-1] >= dp[i-1][j])) { result.unshift({ type: 'add', text: imp[j-1] }); j--; }
    else { result.unshift({ type: 'del', text: orig[i-1] }); i--; }
  }
  return result;
}

function tokenize(text) { return text.split(/(\s+)/).filter(Boolean); }
function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');
}

// ============ VERSION HISTORY ============
function pushVersion(data) {
  versionHistory = versionHistory.slice(0, currentVersion + 1);
  versionHistory.push(data);
  currentVersion = versionHistory.length - 1;
  updateVersionNav();
}

function updateVersionNav() {
  document.getElementById('version-prev').disabled = currentVersion <= 0;
  document.getElementById('version-next').disabled = currentVersion >= versionHistory.length - 1;
  document.getElementById('version-label').textContent =
    versionHistory.length > 1 ? `v${currentVersion + 1}/${versionHistory.length}` : 'v1';
}

function navVersion(delta) {
  const newVer = currentVersion + delta;
  if (newVer < 0 || newVer >= versionHistory.length) return;
  currentVersion = newVer;
  renderResult(versionHistory[currentVersion], false);
  updateVersionNav();
}

// ============ FAVORITES ============
function loadFavorites() { try { return JSON.parse(localStorage.getItem(FAV_KEY) || '[]'); } catch { return []; } }

function isFavorite() {
  if (!lastResult) return false;
  const prompt = input.value.trim();
  return loadFavorites().some(f => f.prompt === prompt && f.result.improved === lastResult.improved);
}

function toggleFavorite(result, prompt) {
  let favs = loadFavorites();
  const idx = favs.findIndex(f => f.prompt === prompt && f.result.improved === result.improved);
  if (idx >= 0) favs.splice(idx, 1);
  else { favs.unshift({ id: Date.now(), prompt: prompt.slice(0, 80), result }); if (favs.length > MAX_FAVS) favs.pop(); }
  localStorage.setItem(FAV_KEY, JSON.stringify(favs));
  renderFavorites(); updateFavBtn();
}

function updateFavBtn() {
  const favBtn = document.getElementById('fav-btn');
  if (isFavorite()) { favBtn.textContent = '★ Favoris'; favBtn.classList.add('fav-active'); }
  else { favBtn.textContent = '☆ Favoris'; favBtn.classList.remove('fav-active'); }
}

function renderFavorites() {
  const favs = loadFavorites();
  document.getElementById('favorites-badge').textContent = favs.length;
  const list = document.getElementById('favorites-list');
  if (!favs.length) { list.innerHTML = '<div class="history-empty">Aucun favori</div>'; return; }
  list.innerHTML = favs.map(item => `
    <div class="history-item fav-item" data-id="${item.id}">
      <span class="history-provider" style="color:var(--warning)">★</span>
      <span class="history-prompt">${item.prompt}</span>
      <span class="history-score">${item.result.score ?? 0}</span>
    </div>`).join('');
  list.querySelectorAll('.fav-item').forEach(el => {
    el.addEventListener('click', () => {
      const item = favs.find(f => f.id === parseInt(el.dataset.id));
      if (!item) return;
      input.value = item.prompt; originalPromptForDiff = item.prompt;
      updateTokenCounter(); resetUI(); renderResult(item.result, true); list.style.display = 'none';
    });
  });
}

// ============ STATS DASHBOARD ============
function showStats() {
  const history = loadHistory();
  const body = document.getElementById('stats-body');

  if (!history.length) {
    body.innerHTML = '<div class="stat-empty">Aucune statistique disponible.<br>Lance quelques optimisations d\'abord !</div>';
    document.getElementById('stats-modal').style.display = 'flex';
    return;
  }

  const scores = history.filter(h => h.provider !== 'compare').map(h => h.score).filter(s => s > 0);
  const avg = scores.length ? Math.round(scores.reduce((a, b) => a + b, 0) / scores.length) : 0;
  const best = scores.length ? Math.max(...scores) : 0;
  const providers = { ollama: 0, groq: 0, compare: 0 };
  history.forEach(h => { providers[h.provider] = (providers[h.provider] || 0) + 1; });

  const techCount = {};
  history.forEach(h => {
    (h.result?.techniques || []).forEach(t => { techCount[t] = (techCount[t] || 0) + 1; });
  });
  const topTech = Object.entries(techCount).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const maxTech = topTech[0]?.[1] || 1;

  const sparkline = renderSparkline(scores.slice(0, 10).reverse());

  body.innerHTML = `
    <div>
      <div class="stat-grid">
        <div class="stat-card">
          <div class="stat-card-val">${history.length}</div>
          <div class="stat-card-label">Optimisations</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-val" style="color:${avg < 35 ? 'var(--danger)' : avg < 65 ? 'var(--warning)' : 'var(--success)'}">${avg}</div>
          <div class="stat-card-label">Score moyen</div>
        </div>
        <div class="stat-card">
          <div class="stat-card-val" style="color:var(--success)">${best}</div>
          <div class="stat-card-label">Meilleur score</div>
        </div>
      </div>
    </div>

    ${scores.length > 1 ? `
    <div>
      <div class="stat-section-title">📈 Évolution des scores</div>
      <div class="stat-sparkline">${sparkline}</div>
    </div>` : ''}

    ${topTech.length ? `
    <div>
      <div class="stat-section-title">🛠 Techniques les plus utilisées</div>
      ${topTech.map(([name, count]) => `
        <div class="stat-bar-row">
          <span class="stat-bar-label">${name}</span>
          <div class="stat-bar-track"><div class="stat-bar-fill" style="width:${Math.round((count/maxTech)*100)}%"></div></div>
          <span class="stat-bar-count">${count}x</span>
        </div>`).join('')}
    </div>` : ''}

    <div>
      <div class="stat-section-title">🤖 Répartition des providers</div>
      <div class="stat-providers">
        ${providers.groq ? `<span class="stat-provider-chip">☁ Groq : ${providers.groq}</span>` : ''}
        ${providers.ollama ? `<span class="stat-provider-chip">🖥 Ollama : ${providers.ollama}</span>` : ''}
        ${providers.compare ? `<span class="stat-provider-chip">⚡⚡ Compare : ${providers.compare}</span>` : ''}
      </div>
    </div>
  `;

  document.getElementById('stats-modal').style.display = 'flex';
}

function renderSparkline(scores) {
  if (scores.length < 2) return '';
  const W = 460, H = 50;
  const max = 100, min = 0;
  const pts = scores.map((s, i) => {
    const x = (i / (scores.length - 1)) * W;
    const y = H - ((s - min) / (max - min)) * H;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(' ');
  const avgScore = Math.round(scores.reduce((a,b) => a+b, 0) / scores.length);
  const color = avgScore < 35 ? 'var(--danger)' : avgScore < 65 ? 'var(--warning)' : 'var(--success)';
  return `<svg width="100%" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="height:${H}px">
    <polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round"/>
    ${scores.map((s, i) => {
      const x = (i / (scores.length - 1)) * W;
      const y = H - ((s - min) / (max - min)) * H;
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3" fill="${color}"/>`;
    }).join('')}
  </svg>`;
}

// ============ SHARE ============
function sharePrompt() {
  const prompt = input.value.trim();
  if (!prompt) return;
  try {
    const encoded = btoa(unescape(encodeURIComponent(prompt)));
    const url = `${window.location.origin}${window.location.pathname}#p=${encoded}`;
    navigator.clipboard.writeText(url).then(() => {
      const shareBtn = document.getElementById('share-btn');
      shareBtn.textContent = 'Lien copié ✓';
      setTimeout(() => shareBtn.textContent = '🔗 Lien', 2000);
    });
  } catch { alert('Impossible de générer le lien'); }
}

function loadFromHash() {
  const match = window.location.hash.match(/#p=(.+)/);
  if (match) { try { input.value = decodeURIComponent(escape(atob(match[1]))); updateTokenCounter(); } catch {} }
}

// ============ EXPORT ============
function exportResult(data) {
  const md = [
    `# Prompt Optimizer — Résultat\n`,
    `## Score : ${data.score ?? 0}/100\n`,
    `## Problèmes détectés\n${(data.problems || []).map(p => `- ${p}`).join('\n')}\n`,
    `## Prompt amélioré\n\`\`\`\n${data.improved || ''}\n\`\`\`\n`,
    `## Techniques appliquées\n${(data.techniques || []).map(t => `- ${t}`).join('\n')}\n`,
    `## Explication\n${data.explanation || ''}`
  ].join('\n');
  const filename = `prompt-optimise-${Date.now()}.md`;
  if (window.electronAPI) {
    window.electronAPI.exportFile(md, filename);
  } else {
    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = filename; a.click();
    URL.revokeObjectURL(url);
  }
}

// ============ TEMPLATES ============
function renderTemplates() {
  const list = document.getElementById('templates-list');
  list.innerHTML = TEMPLATES.map(cat => `
    <div class="template-cat-label">${cat.cat}</div>
    ${cat.items.map(item => `<div class="template-item" data-prompt="${item.prompt.replace(/"/g, '&quot;')}">${item.label}</div>`).join('')}
  `).join('');
  list.querySelectorAll('.template-item').forEach(el => {
    el.addEventListener('click', () => { input.value = el.dataset.prompt; updateTokenCounter(); list.style.display = 'none'; input.focus(); });
  });
}

// ============ HISTORY ============
function saveToHistory(prompt, provider, result) {
  const history = loadHistory();
  history.unshift({ id: Date.now(), prompt: prompt.slice(0, 80), provider, score: result.score ?? 0, result });
  if (history.length > MAX_HISTORY) history.pop();
  localStorage.setItem(HISTORY_KEY, JSON.stringify(history));
  renderHistory();
}

function loadHistory() { try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || '[]'); } catch { return []; } }

function renderHistory() {
  const history = loadHistory();
  document.getElementById('history-badge').textContent = history.length;
  const list = document.getElementById('history-list');
  if (!history.length) { list.innerHTML = '<div class="history-empty">Aucun historique</div>'; return; }
  const icon = p => p === 'compare' ? '⚡⚡' : p === 'groq' ? '☁' : '🖥';
  list.innerHTML = history.map(item => `
    <div class="history-item" data-id="${item.id}">
      <span class="history-provider">${icon(item.provider)}</span>
      <span class="history-prompt">${item.prompt}</span>
      <span class="history-score">${item.score}</span>
    </div>`).join('');
  list.querySelectorAll('.history-item').forEach(el => {
    el.addEventListener('click', () => {
      const item = history.find(h => h.id === parseInt(el.dataset.id));
      if (!item) return;
      input.value = item.prompt; originalPromptForDiff = item.prompt; updateTokenCounter();
      resetUI();
      if (item.provider === 'compare') renderComparison(item.result.ollama, item.result.groq);
      else renderResult(item.result, true);
      list.style.display = 'none';
    });
  });
}

// ============ UTILS ============
function extractPartialImproved(raw) {
  const complete = raw.match(/"improved"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (complete) return unescapeJson(complete[1]);
  const partial = raw.match(/"improved"\s*:\s*"((?:[^"\\]|\\.)*)/);
  if (partial) return unescapeJson(partial[1]);
  return null;
}

function unescapeJson(s) {
  return s.replace(/\\n/g, '\n').replace(/\\t/g, '\t').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
}

function parseResult(raw) {
  const codeBlock = raw.match(/```(?:json)?\s*(\{[\s\S]*?\})\s*```/);
  if (codeBlock) { try { return JSON.parse(codeBlock[1]); } catch {} }
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('Réponse invalide du modèle');
  try { return JSON.parse(match[0]); } catch { throw new Error('Réponse invalide du modèle'); }
}
