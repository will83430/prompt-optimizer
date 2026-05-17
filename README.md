# ⚡ Prompt Optimizer

> Transforme tes prompts médiocres en prompts puissants grâce à un LLM local (Ollama).

## Stack

- **Frontend** : HTML / CSS / JS vanilla
- **Backend** : Node.js + Express
- **IA** : Ollama (llama3.2 par défaut)

## Prérequis

- [Node.js](https://nodejs.org) 18+
- [Ollama](https://ollama.ai) installé avec `llama3.2` (`ollama pull llama3.2`)

## Démarrage

```bash
npm install
npm run dev
```

Ouvre [http://localhost:3000](http://localhost:3000)

## Fonctionnalités

- Score du prompt (0–100) avec indicateur visuel
- Détection des problèmes
- Version améliorée avec copie en un clic
- Techniques appliquées (tags)
- Explication des changements
- Streaming en temps réel

## Configuration

Copie `.env.example` en `.env` et ajuste :

```
PORT=3000
OLLAMA_URL=http://localhost:11434
OLLAMA_MODEL=llama3.2
```
