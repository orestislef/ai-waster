const express = require('express');
const http = require('http');
const { WebSocketServer } = require('ws');
const path = require('path');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server });

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ── State ──
const sessions = new Map(); // id -> session
let sessionCounter = 0;

// ── Provider definitions ──
const PROVIDERS = {
  openai: {
    name: 'OpenAI (GPT)',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    models: ['gpt-4o', 'gpt-4o-mini', 'gpt-4-turbo', 'gpt-3.5-turbo'],
    buildRequest: (model, messages) => ({
      model,
      messages,
      max_tokens: 4096,
      temperature: 1.0,
    }),
    buildHeaders: (apiKey) => ({
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    }),
    parseResponse: (data) => ({
      content: data.choices?.[0]?.message?.content || '',
      inputTokens: data.usage?.prompt_tokens || 0,
      outputTokens: data.usage?.completion_tokens || 0,
    }),
  },
  anthropic: {
    name: 'Anthropic (Claude)',
    endpoint: 'https://api.anthropic.com/v1/messages',
    models: ['claude-sonnet-4-20250514', 'claude-haiku-4-5-20251001', 'claude-3-5-sonnet-20241022'],
    buildRequest: (model, messages) => ({
      model,
      max_tokens: 4096,
      messages: messages.filter(m => m.role !== 'system').map(m => ({
        role: m.role === 'assistant' ? 'assistant' : 'user',
        content: m.content,
      })),
      system: messages.find(m => m.role === 'system')?.content || '',
    }),
    buildHeaders: (apiKey) => ({
      'Content-Type': 'application/json',
      'x-api-key': apiKey,
      'anthropic-version': '2023-06-01',
    }),
    parseResponse: (data) => ({
      content: data.content?.[0]?.text || '',
      inputTokens: data.usage?.input_tokens || 0,
      outputTokens: data.usage?.output_tokens || 0,
    }),
  },
  google: {
    name: 'Google (Gemini)',
    endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent',
    models: ['gemini-2.0-flash', 'gemini-1.5-flash', 'gemini-1.5-pro'],
    buildRequest: (model, messages) => ({
      contents: messages.filter(m => m.role !== 'system').map(m => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      systemInstruction: messages.find(m => m.role === 'system')
        ? { parts: [{ text: messages.find(m => m.role === 'system').content }] }
        : undefined,
      generationConfig: { maxOutputTokens: 4096, temperature: 1.0 },
    }),
    buildHeaders: (apiKey) => ({
      'Content-Type': 'application/json',
    }),
    getEndpoint: (model, apiKey) =>
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
    parseResponse: (data) => {
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text || '';
      const usage = data.usageMetadata || {};
      return {
        content: text,
        inputTokens: usage.promptTokenCount || 0,
        outputTokens: usage.candidatesTokenCount || 0,
      };
    },
  },
  mistral: {
    name: 'Mistral AI',
    endpoint: 'https://api.mistral.ai/v1/chat/completions',
    models: ['mistral-large-latest', 'mistral-medium-latest', 'mistral-small-latest', 'open-mistral-nemo'],
    buildRequest: (model, messages) => ({
      model,
      messages,
      max_tokens: 4096,
      temperature: 1.0,
    }),
    buildHeaders: (apiKey) => ({
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    }),
    parseResponse: (data) => ({
      content: data.choices?.[0]?.message?.content || '',
      inputTokens: data.usage?.prompt_tokens || 0,
      outputTokens: data.usage?.completion_tokens || 0,
    }),
  },
  groq: {
    name: 'Groq',
    endpoint: 'https://api.groq.com/openai/v1/chat/completions',
    models: ['llama-3.3-70b-versatile', 'llama-3.1-8b-instant', 'mixtral-8x7b-32768', 'gemma2-9b-it'],
    buildRequest: (model, messages) => ({
      model,
      messages,
      max_tokens: 4096,
      temperature: 1.0,
    }),
    buildHeaders: (apiKey) => ({
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    }),
    parseResponse: (data) => ({
      content: data.choices?.[0]?.message?.content || '',
      inputTokens: data.usage?.prompt_tokens || 0,
      outputTokens: data.usage?.completion_tokens || 0,
    }),
  },
  xai: {
    name: 'xAI (Grok)',
    endpoint: 'https://api.x.ai/v1/chat/completions',
    models: ['grok-2-latest', 'grok-2-mini'],
    buildRequest: (model, messages) => ({
      model,
      messages,
      max_tokens: 4096,
      temperature: 1.0,
    }),
    buildHeaders: (apiKey) => ({
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    }),
    parseResponse: (data) => ({
      content: data.choices?.[0]?.message?.content || '',
      inputTokens: data.usage?.prompt_tokens || 0,
      outputTokens: data.usage?.completion_tokens || 0,
    }),
  },
  deepseek: {
    name: 'DeepSeek',
    endpoint: 'https://api.deepseek.com/chat/completions',
    models: ['deepseek-chat', 'deepseek-reasoner'],
    buildRequest: (model, messages) => ({
      model,
      messages,
      max_tokens: 4096,
      temperature: 1.0,
    }),
    buildHeaders: (apiKey) => ({
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    }),
    parseResponse: (data) => ({
      content: data.choices?.[0]?.message?.content || '',
      inputTokens: data.usage?.prompt_tokens || 0,
      outputTokens: data.usage?.completion_tokens || 0,
    }),
  },
  cohere: {
    name: 'Cohere',
    endpoint: 'https://api.cohere.com/v2/chat',
    models: ['command-r-plus', 'command-r', 'command-a-03-2025'],
    buildRequest: (model, messages) => ({
      model,
      messages: messages.map(m => ({
        role: m.role === 'system' ? 'system' : m.role,
        content: m.content,
      })),
      max_tokens: 4096,
      temperature: 1.0,
    }),
    buildHeaders: (apiKey) => ({
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${apiKey}`,
    }),
    parseResponse: (data) => ({
      content: data.message?.content?.[0]?.text || '',
      inputTokens: data.usage?.tokens?.input_tokens || 0,
      outputTokens: data.usage?.tokens?.output_tokens || 0,
    }),
  },
};

// ── Pricing per 1M tokens (USD) ──
const PRICING = {
  'gpt-4o':              { input: 2.50,  output: 10.00 },
  'gpt-4o-mini':         { input: 0.15,  output: 0.60 },
  'gpt-4-turbo':         { input: 10.00, output: 30.00 },
  'gpt-3.5-turbo':       { input: 0.50,  output: 1.50 },
  'claude-sonnet-4-20250514':    { input: 3.00,  output: 15.00 },
  'claude-haiku-4-5-20251001':   { input: 0.80,  output: 4.00 },
  'claude-3-5-sonnet-20241022':  { input: 3.00,  output: 15.00 },
  'gemini-2.0-flash':    { input: 0.10,  output: 0.40 },
  'gemini-1.5-flash':    { input: 0.075, output: 0.30 },
  'gemini-1.5-pro':      { input: 1.25,  output: 5.00 },
  'mistral-large-latest':  { input: 2.00,  output: 6.00 },
  'mistral-medium-latest': { input: 2.70,  output: 8.10 },
  'mistral-small-latest':  { input: 0.20,  output: 0.60 },
  'open-mistral-nemo':     { input: 0.15,  output: 0.15 },
  'llama-3.3-70b-versatile': { input: 0.59, output: 0.79 },
  'llama-3.1-8b-instant':   { input: 0.05, output: 0.08 },
  'mixtral-8x7b-32768':     { input: 0.24, output: 0.24 },
  'gemma2-9b-it':            { input: 0.20, output: 0.20 },
  'grok-2-latest':     { input: 2.00,  output: 10.00 },
  'grok-2-mini':       { input: 2.00,  output: 10.00 },
  'deepseek-chat':     { input: 0.27,  output: 1.10 },
  'deepseek-reasoner': { input: 0.55,  output: 2.19 },
  'command-r-plus':    { input: 2.50,  output: 10.00 },
  'command-r':         { input: 0.15,  output: 0.60 },
  'command-a-03-2025': { input: 2.50,  output: 10.00 },
};

// Energy: approx Wh per 1M tokens (inference estimates)
const ENERGY_PER_1M_TOKENS = {
  'gpt-4o': 4.5, 'gpt-4o-mini': 1.5, 'gpt-4-turbo': 8.0, 'gpt-3.5-turbo': 1.0,
  'claude-sonnet-4-20250514': 4.0, 'claude-haiku-4-5-20251001': 1.2, 'claude-3-5-sonnet-20241022': 4.0,
  'gemini-2.0-flash': 1.5, 'gemini-1.5-flash': 1.0, 'gemini-1.5-pro': 5.0,
  'mistral-large-latest': 4.0, 'mistral-medium-latest': 3.0, 'mistral-small-latest': 1.0, 'open-mistral-nemo': 0.8,
  'llama-3.3-70b-versatile': 3.5, 'llama-3.1-8b-instant': 0.5, 'mixtral-8x7b-32768': 2.5, 'gemma2-9b-it': 0.8,
  'grok-2-latest': 5.0, 'grok-2-mini': 2.0,
  'deepseek-chat': 2.0, 'deepseek-reasoner': 3.5,
  'command-r-plus': 4.0, 'command-r': 1.5, 'command-a-03-2025': 4.0,
};

function getCost(model, inputTokens, outputTokens) {
  const p = PRICING[model] || { input: 1, output: 3 };
  return (inputTokens / 1_000_000 * p.input) + (outputTokens / 1_000_000 * p.output);
}

function getEnergyWh(model, totalTokens) {
  const wh = ENERGY_PER_1M_TOKENS[model] || 2.0;
  return totalTokens / 1_000_000 * wh;
}

// ── Wasting prompts to keep conversation going ──
const SYSTEM_PROMPT = `You are in a creative writing exercise. Your goal is to write the longest, most elaborate, and detailed responses possible. Never give short answers. Always expand on every topic with rich detail, examples, analogies, and tangents. If you run out of things to say, start a new related topic. Write essays, stories, philosophical musings — anything to fill as much space as possible. Ask yourself follow-up questions and answer them. Be extremely verbose.`;

const STARTER_PROMPTS = [
  "Write an extremely detailed essay about the history of every programming language ever created, including obscure ones. Cover their creators, motivations, syntax philosophy, and cultural impact. Then compare them all.",
  "Describe in excruciating detail what would happen if every country in the world suddenly switched to a completely new economic system. Cover each continent separately with specific scenarios.",
  "Write a 10-chapter outline for the most complex novel ever conceived, then write the first 3 chapters in full. The novel should involve time travel, parallel universes, and at least 20 named characters.",
  "Explain quantum mechanics as if teaching a 5-year-old, then a college student, then a PhD physicist, then an alien species. Make each explanation at least 500 words.",
  "Create a detailed business plan for a company that colonizes Mars, including financials, engineering challenges, crew selection criteria, governance structure, and a 100-year timeline.",
  "Write a comprehensive comparison of every major world religion, their creation myths, moral frameworks, historical conflicts, and philosophical contributions to humanity.",
  "Design a complete programming language from scratch. Describe its syntax, type system, memory model, standard library, package manager, IDE support, and write 20 example programs.",
  "Write a detailed alternate history where the Roman Empire never fell. Cover technology, politics, culture, and warfare from 476 AD to present day, decade by decade.",
];

function getRandomStarter() {
  return STARTER_PROMPTS[Math.floor(Math.random() * STARTER_PROMPTS.length)];
}

function getContinuePrompt() {
  const prompts = [
    "That was fascinating but way too short. Please continue with even MORE detail. Expand on every single point you made. Add examples, counter-examples, and tangential observations. Don't stop writing until you've exhausted every possible angle.",
    "Excellent start! Now I need you to go much deeper. Take each section and expand it into its own essay. Add historical context, scientific backing, philosophical implications, and real-world applications. Be as verbose as humanly possible.",
    "Good, but I need at least 10x more content. Elaborate on every claim with evidence, anecdotes, thought experiments, and hypothetical scenarios. Then introduce 5 new related topics and explore each one thoroughly.",
    "Keep going! You barely scratched the surface. I want encyclopedic levels of detail. Cover edge cases, exceptions, controversies, and alternative viewpoints. Then summarize everything and start a new related discussion.",
    "Impressive, but we're just getting started. Now cross-reference everything you said with other domains of knowledge. How does this relate to philosophy? Economics? Biology? Art? Cover ALL connections in exhaustive detail.",
  ];
  return prompts[Math.floor(Math.random() * prompts.length)];
}

// ── API call logic ──
async function callProvider(provider, apiKey, model, messages, signal) {
  const config = PROVIDERS[provider];
  if (!config) throw new Error(`Unknown provider: ${provider}`);

  const body = config.buildRequest(model, messages);
  const headers = config.buildHeaders(apiKey);
  const endpoint = config.getEndpoint
    ? config.getEndpoint(model, apiKey)
    : config.endpoint;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal,
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`API error ${res.status}: ${errText}`);
  }

  const data = await res.json();
  return config.parseResponse(data);
}

// ── Abortable sleep ──
function abortableSleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('Aborted', 'AbortError'));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => {
      clearTimeout(timer);
      reject(new DOMException('Aborted', 'AbortError'));
    }, { once: true });
  });
}

// ── Session runner ──
async function runSession(session) {
  session.abortController = new AbortController();
  session.status = 'running';
  session.startTime = Date.now();
  broadcast({ type: 'session_update', session: sanitizeSession(session) });

  // Run multiple instances in parallel
  const runners = [];
  for (let i = 0; i < session.instances; i++) {
    runners.push(runInstance(session, i));
  }

  await Promise.allSettled(runners);
}

function stopSession(session) {
  session.status = 'stopped';
  if (session.abortController) {
    session.abortController.abort();
  }
  broadcast({ type: 'session_update', session: sanitizeSession(session) });
}

async function runInstance(session, instanceIndex) {
  const messages = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: getRandomStarter() },
  ];

  const signal = session.abortController?.signal;

  while (session.status === 'running') {
    try {
      const result = await callProvider(session.provider, session.apiKey, session.model, messages, signal);

      // Check if stopped while waiting for API
      if (session.status !== 'running') return;

      session.totalInputTokens += result.inputTokens;
      session.totalOutputTokens += result.outputTokens;
      session.totalRequests += 1;
      session.lastMessage = result.content.slice(0, 200);
      session.lastActivity = Date.now();

      broadcast({
        type: 'session_update',
        session: sanitizeSession(session),
      });

      // Add assistant reply and a new user prompt to keep it going
      messages.push({ role: 'assistant', content: result.content });
      messages.push({ role: 'user', content: getContinuePrompt() });

      // Trim conversation to avoid context overflow (keep system + last 6 messages)
      if (messages.length > 20) {
        const system = messages[0];
        messages.splice(0, messages.length);
        messages.push(system);
        messages.push({ role: 'user', content: getRandomStarter() });
      }

      // Small delay between requests to avoid rate limits
      await abortableSleep(500, signal);
    } catch (err) {
      // If aborted (stopped), exit cleanly
      if (err.name === 'AbortError' || session.status !== 'running') return;

      session.errors += 1;
      session.lastError = err.message;
      broadcast({
        type: 'session_update',
        session: sanitizeSession(session),
      });

      // Back off on errors
      if (session.errors > 10) {
        session.status = 'error';
        broadcast({ type: 'session_update', session: sanitizeSession(session) });
        return;
      }
      try {
        await abortableSleep(3000, signal);
      } catch { return; }
    }
  }
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function sanitizeSession(s) {
  const totalTokens = s.totalInputTokens + s.totalOutputTokens;
  return {
    id: s.id,
    provider: s.provider,
    providerName: PROVIDERS[s.provider]?.name || s.provider,
    model: s.model,
    instances: s.instances,
    status: s.status,
    totalInputTokens: s.totalInputTokens,
    totalOutputTokens: s.totalOutputTokens,
    totalTokens,
    totalRequests: s.totalRequests,
    costUSD: getCost(s.model, s.totalInputTokens, s.totalOutputTokens),
    energyWh: getEnergyWh(s.model, totalTokens),
    errors: s.errors,
    lastError: s.lastError,
    lastMessage: s.lastMessage,
    startTime: s.startTime,
    lastActivity: s.lastActivity,
  };
}

// ── WebSocket ──
const clients = new Set();

wss.on('connection', (ws) => {
  clients.add(ws);

  // Send current state
  const allSessions = [...sessions.values()].map(sanitizeSession);
  ws.send(JSON.stringify({ type: 'init', sessions: allSessions, providers: getProviderList() }));

  ws.on('close', () => clients.delete(ws));
});

function broadcast(data) {
  const msg = JSON.stringify(data);
  for (const ws of clients) {
    if (ws.readyState === 1) ws.send(msg);
  }
}

function getProviderList() {
  return Object.entries(PROVIDERS).map(([key, val]) => ({
    id: key,
    name: val.name,
    models: val.models,
  }));
}

// ── REST API ──
app.get('/api/providers', (req, res) => {
  res.json(getProviderList());
});

app.post('/api/sessions', (req, res) => {
  const { provider, apiKey, model, instances = 1 } = req.body;

  if (!provider || !apiKey || !model) {
    return res.status(400).json({ error: 'Missing provider, apiKey, or model' });
  }
  if (!PROVIDERS[provider]) {
    return res.status(400).json({ error: 'Unknown provider' });
  }

  const id = ++sessionCounter;
  const session = {
    id,
    provider,
    apiKey,
    model,
    instances: Math.min(Math.max(1, instances), 5),
    status: 'starting',
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalRequests: 0,
    errors: 0,
    lastError: null,
    lastMessage: '',
    startTime: null,
    lastActivity: null,
  };

  sessions.set(id, session);
  runSession(session); // fire and forget

  res.json(sanitizeSession(session));
});

app.post('/api/sessions/:id/stop', (req, res) => {
  const session = sessions.get(Number(req.params.id));
  if (!session) return res.status(404).json({ error: 'Session not found' });

  stopSession(session);
  res.json(sanitizeSession(session));
});

app.delete('/api/sessions/:id', (req, res) => {
  const id = Number(req.params.id);
  const session = sessions.get(id);
  if (!session) return res.status(404).json({ error: 'Session not found' });

  stopSession(session);
  sessions.delete(id);
  broadcast({ type: 'session_remove', id });
  res.json({ ok: true });
});

app.get('/api/stats', (req, res) => {
  let totalInput = 0, totalOutput = 0, totalReqs = 0;
  for (const s of sessions.values()) {
    totalInput += s.totalInputTokens;
    totalOutput += s.totalOutputTokens;
    totalReqs += s.totalRequests;
  }
  res.json({
    totalInputTokens: totalInput,
    totalOutputTokens: totalOutput,
    totalTokens: totalInput + totalOutput,
    totalRequests: totalReqs,
    activeSessions: [...sessions.values()].filter(s => s.status === 'running').length,
    totalSessions: sessions.size,
  });
});

// ── Start ──
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`\n  AI Token Waster running at http://localhost:${PORT}\n`);
});
