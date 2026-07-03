# 🤖 X AI Copilot

A production-grade Manifest V3 Chrome extension that acts as an AI copilot while you browse **X (Twitter)**. It observes the tweets currently rendered in your tab (DOM inspection only — no X API), understands them with the AI provider of your choice, and assists with reply drafts, repost recommendations and creator discovery.

**It never acts on your behalf.** The copilot suggests; you copy, paste and post. Sensitive topics are gated behind an explicit confirmation.

---

## Features

- **Live timeline understanding** — visible tweets are extracted and analyzed as you scroll
- **Structured analysis** — topic, category, intent, sentiment, spam likelihood, promotional detection, and per-dimension scores (technical, educational, business, originality, discussion, virality, engagement)
- **Feed ranking** — an overall 0–100 score, personalized to your interests
- **Reply assistant** — multiple styles (technical, contrarian, humorous, minimal, …) that avoid clichés and add substance
- **⚠️ Sensitive topic detector** — politics, religion, war, violence, hate speech, health, finance, legal; suggestions are hidden until you explicitly confirm
- **Repost recommendations** — with a plain-language explanation of *why*
- **Creator discovery** — profiles built locally from what you browse, ranked by expertise and consistency
- **Personalization** — learns preferred topics, styles and phrases from your actions, entirely on-device
- **Popup dashboard** — today's stats, recommended posts, creators, drafts, reply history
- **Full settings** — provider (OpenAI / Anthropic / Gemini / Ollama), model, temperature, style, limits, theme

## Installation

```bash
npm install
npm run build
```

Then in Chrome:

1. Open `chrome://extensions`
2. Enable **Developer mode** (top right)
3. Click **Load unpacked** and select the `dist/` folder
4. Open the extension's **options page** and add an API key for your provider (or point it at a local Ollama)
5. Browse [x.com](https://x.com) — the 🤖 button appears bottom-right

### Development

```bash
npm run typecheck   # strict TS check
npm run lint        # ESLint
npm run test        # Vitest unit tests
npm run build       # production build into dist/
```

After rebuilding, click the reload icon on the extension card in `chrome://extensions` and refresh the x.com tab.

## Architecture

The extension is organised as nine cooperating agents across three privileged contexts:

```
┌────────────────────────── x.com tab ──────────────────────────┐
│ content.js (isolated world, single IIFE bundle)               │
│   Agent 1  PageObserver      MutationObserver + Intersection  │
│   Agent 2  ContentReader     DOM → TweetData (semantic        │
│                              selectors + fallbacks)           │
│   Panel (React in a closed shadow root)                       │
└──────────────────────────────┬────────────────────────────────┘
                               │ validated typed messages
┌──────────────────────────────▼────────────────────────────────┐
│ background.js (MV3 service worker — owns ALL AI calls + keys) │
│   Agent 3  AI Understanding  prompts.ts + providers.ts        │
│   Agent 4  Feed Ranking      scoring.ts (weights + priors)    │
│   Agent 5  Reply Assistant   generateReplies()                │
│   Agent 6  Sensitive Topics  local heuristics ∨ AI verdict    │
│   Agent 7  Repost Recomm.    part of the analysis JSON        │
│   Agent 8  Creator Discovery creators.ts running aggregates   │
│   Agent 9  Personalization   personalization.ts (local only)  │
│   + LRU analysis cache, rate-limited queue, daily limits      │
└──────────────────────────────┬────────────────────────────────┘
                               │ chrome.storage.local
┌──────────────────────────────▼────────────────────────────────┐
│ popup (dashboard)            options (settings)               │
└───────────────────────────────────────────────────────────────┘
```

### Folder structure

```
public/manifest.json      MV3 manifest
src/
  background/             Service worker
    index.ts              Entry: router registration, cleanup alarm
    router.ts             Validated message router
    crypto.ts             AES-GCM encrypted API-key storage
    ai/
      providers.ts        OpenAI / Anthropic / Gemini / Ollama adapters
      prompts.ts          Analysis + reply prompt builders
      aiService.ts        Queue, cache, limits, JSON parsing, bookkeeping
  content/
    index.tsx             Entry: wires observer → store → panel
    agents/
      selectors.ts        Semantic selectors with fallbacks
      contentReader.ts    Agent 2 — DOM parsing engine
      pageObserver.ts     Agent 1 — mutation/intersection/navigation
    panel/                Injected React UI (closed shadow root)
  shared/                 Types, messages, storage, cache, scoring,
                          sensitive, personalization, creators, utils
  popup/                  Dashboard React app
  options/                Settings React app
  hooks/                  useSettings, useDashboard, useTheme
```

### Key design decisions

- **No X API.** Extraction uses `data-testid`/ARIA-based selectors (stable for years) with structural fallbacks; every field degrades gracefully so a UI change never crashes the pipeline.
- **Performance.** Only tweets ≥40% visible are extracted; a `WeakSet` + content-hash set prevents duplicate work; analyses are cached (LRU, 500 entries, keyed by content hash + model) so scrolling past the same tweet never re-bills you; AI calls run through a serial queue with a minimum interval.
- **Security.** API keys are AES-GCM encrypted at rest and only ever decrypted inside the service worker; content scripts never see them. Every message into the background is validated for sender and shape. *Honest caveat:* the encryption secret lives in the same extension storage — this protects against casual inspection, not an attacker with full profile access (extensions have no OS-keychain API).
- **User control.** The extension never posts, likes or reposts. "Reply on X" merely scrolls to the tweet and opens X's own compose box; the user pastes the draft themselves. Sensitive suggestions require an explicit "I understand" click.

## AI output format

Each analysis is strict JSON (see `prompts.ts`), normalised and clamped in `aiService.ts`:

```json
{
  "topic": "LLM inference",
  "category": "ai",
  "summary": "Explains KV-cache tradeoffs.",
  "sentiment": "neutral",
  "scores": { "technical": 92, "educational": 84, "...": 0 },
  "isSensitive": false,
  "recommendedAction": "reply",
  "replySuggestions": [{ "style": "technical", "text": "..." }],
  "reasoning": "..."
}
```

## Testing strategy

- **Unit (Vitest)** — pure logic: scoring/ranking, sensitive-topic heuristics, JSON extraction from model output, and the DOM parser against jsdom fixtures that mirror X's markup (`npm run test`).
- **Integration (manual today, Playwright next)** — load `dist/` unpacked, browse x.com, verify: tweets appear in the panel, analyses render, cache prevents duplicates (watch the service-worker console), sensitive gate blocks suggestions.
- **Contract safety** — `validateRequest` is the single choke point for message shapes; new message types must be added to the union, the validator and the router, or TypeScript's exhaustive `switch` fails.

## Roadmap

- [ ] Screenshot-based visual understanding (`chrome.tabs.captureVisibleTab` + multimodal models) for image/video tweets
- [ ] Thread summarization for long reply chains
- [ ] Playwright end-to-end suite with a mocked timeline
- [ ] Quote-tweet drafts and scheduled-draft export
- [ ] Streaming responses for lower perceived latency
- [ ] i18n for non-English timelines
- [ ] Optional local-only embedding index for "more like this creator"

## Privacy

All data — analyses, creator profiles, personalization, drafts — stays in `chrome.storage.local`. The only network calls are to the AI provider you configure, containing the tweet text being analyzed and your configured interests/phrases.
