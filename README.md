# AI Token Waster

A web application that deliberately wastes AI API tokens by sending verbose, elaborate prompts to various AI providers and tracking the cost and energy consumption in real-time.

## Supported Providers

- **OpenAI** (GPT-4o, GPT-4o-mini, GPT-4 Turbo, GPT-3.5 Turbo)
- **Anthropic** (Claude Sonnet 4, Claude Haiku 4.5, Claude 3.5 Sonnet)
- **Google** (Gemini 2.0 Flash, Gemini 1.5 Flash, Gemini 1.5 Pro)
- **Mistral AI** (Large, Medium, Small, Nemo)
- **Groq** (Llama 3.3 70B, Llama 3.1 8B, Mixtral 8x7B, Gemma2 9B)
- **xAI** (Grok-2, Grok-2 Mini)
- **DeepSeek** (Chat, Reasoner)
- **Cohere** (Command R+, Command R, Command A)

## Features

- Real-time dashboard via WebSocket
- Multi-instance parallel sessions (up to 5 per session)
- Live token counting, cost tracking (USD), and energy usage estimates (Wh)
- Automatic conversation continuation with verbose prompts
- Error handling with backoff

## Getting Started

### Prerequisites

- Node.js (v18+)
- An API key from any supported provider

### Installation

```bash
git clone https://github.com/lefkaditisHUB/ai-waster.git
cd ai-waster
npm install
```

### Running

```bash
npm start
```

The app will be available at `http://localhost:3000`.

You can also set a custom port:

```bash
PORT=8080 npm start
```

## How It Works

1. Select an AI provider and model from the dashboard
2. Enter your API key
3. Choose the number of parallel instances (1-5)
4. Start a session — the app continuously sends elaborate prompts to the AI, requesting the longest possible responses
5. Watch the tokens, cost, and energy consumption climb in real-time

## Tech Stack

- **Backend:** Node.js, Express 5, WebSocket (ws)
- **Frontend:** Vanilla HTML/JS (served from `public/`)

## License

ISC
