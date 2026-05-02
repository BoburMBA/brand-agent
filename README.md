# Brand Helper (production)

**Brand Helper** is a local web app that assists you through a meme-clothing workflow: **trends → AI-suggested copy → your approval → AI-suggested design → your approval → Printful sync (Shopify optional) → TikTok copy → Buffer draft**. It is intentionally **not** a hands-off autonomous agent: AI drafts and tools accelerate your work, and **you** choose, edit, and approve before anything ships. API calls run through a **Node.js server** so keys stay in environment variables, not in the browser.

### MiniMax Token Plan (docs)

- **[Token Plan overview](https://platform.minimax.io/docs/token-plan/intro)** — quotas: M2.7 is a **5-hour rolling** request window; **image-01**, speech, video, and music use **daily** quotas by tier.
- **[FAQ](https://platform.minimax.io/docs/token-plan/faq)** — Token Plan API keys are **not** interchangeable with pay-as-you-go Open Platform keys; usage checks and model switching.
- **[Web Search & Image MCP](https://platform.minimax.io/docs/token-plan/mcp-guide)** — `web_search` and `understand_image` via `uvx minimax-coding-plan-mcp` in **Cursor** / Claude Code / OpenCode (`MINIMAX_API_HOST=https://api.minimax.io`). This repo uses REST APIs; optional **Tavily** fills a similar niche for Trend Hunter in the browser.

## Quick start

1. Copy `.env.example` to `.env` and set at least `MINIMAX_API_KEY`.
2. Install and run:

```bash
npm install
npm start
```

3. Open **http://localhost:3000** (serve via this app — do not open `public/brand-agent.html` as a `file://` URL).

4. **Local background remover** (ONNX, no cloud API): **http://localhost:3000/bg-remover/** — first use downloads model weights into `.cache/huggingface-transformers`.

5. In **Setup**, save your **brand kit** and (optional) MiniMax / Tavily keys as needed.

## Environment variables

| Variable | Purpose |
|----------|---------|
| `MINIMAX_API_KEY` | Required — text + image models |
| `MINIMAX_TEXT_MODEL` | Default `MiniMax-M2.7` (Plus); use `MiniMax-M2` if the API rejects the model id |
| `MINIMAX_IMAGE_MODEL` | Default `image-01` |
| `MINIMAX_IMAGE_API_URL` | Default `https://api.minimax.io/v1/image_generation` (Token/Plus keys; `minimaxi.chat` often returns 400 for images) |
| `MINIMAX_TTS_URL` / `MINIMAX_TTS_MODEL` / `MINIMAX_TTS_VOICE_ID` | Text-to-speech for TikTok voiceovers; try `https://api.minimax.io/v1/t2a_v2` if your token only works on the global host |
| `SHOPIFY_STORE` / `SHOPIFY_ACCESS_TOKEN` | Optional: draft products; Shopify CDN URL can be used for Printful instead of file upload |
| `PRINTFUL_API_KEY` / `PRINTFUL_VARIANT_ID` | Sync product: server uploads MiniMax `data:image/...` artwork to Printful Files, or uses an https URL from Shopify / elsewhere |
| `BUFFER_ACCESS_TOKEN` / `BUFFER_TIKTOK_PROFILE_ID` | Queue TikTok text in Buffer |
| `TAVILY_API_KEY` | Optional — real web snippets for Trend Hunter (or paste key in **Setup**; sent as `X-Tavily-Key`) |
| `ALLOW_CLIENT_TAVILY_KEY` | Default on — set `false` to use only `TAVILY_API_KEY` from `.env` (ignore browser Tavily field) |
| `REMOVEBG_API_KEY` | Optional — [remove.bg](https://www.remove.bg/api) for cloud **Remove background** on the design step |
| `LOCAL_BG_MODEL` | Optional — Hugging Face model id for local removal (default `Xenova/modnet`). Powers `POST /api/local/remove-background` and the **http://localhost:3000/bg-remover/** UI |

Printful needs a **catalog `variant_id`** (e.g. from your chosen shirt in the Printful dashboard). Some store types only support certain API flows; see [Printful API docs](https://developers.printful.com/docs/).

## Data

- `data/settings.json` — brand voice (from UI).
- `data/products.json` — completed pipeline runs.

Both are created automatically. Add `data/` to backups; it is gitignored.

## Docker

```bash
docker build -t brand-agent .
docker run --env-file .env -p 3000:3000 -v brand-agent-data:/app/data brand-agent
```

## Production checklist

- Set `NODE_ENV=production` and restrict `CORS_ORIGIN` to your domain.
- Terminate TLS at your reverse proxy (e.g. nginx, Caddy, Cloudflare).
- Buffer’s public API may change; confirm [Buffer API](https://buffer.com/developers/api) status for your account.
