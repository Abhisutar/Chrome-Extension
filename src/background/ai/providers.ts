import type { Provider } from '@/shared/types';

/**
 * Provider adapters. Each takes the same ChatParams and returns plain text.
 * All network calls happen here, in the background service worker only —
 * API keys never reach a content script or the page.
 */

export interface ChatParams {
  system: string;
  user: string;
  model: string;
  temperature: number;
  maxTokens: number;
  apiKey?: string;
  /** Base URL for local providers (Ollama). */
  baseUrl?: string;
}

export interface ChatResult {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
}

class ProviderError extends Error {
  constructor(provider: string, status: number, detail: string) {
    super(`${provider} request failed (${status}): ${detail.slice(0, 300)}`);
    this.name = 'ProviderError';
  }
}

async function postJson(url: string, headers: Record<string, string>, body: unknown) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => res.statusText);
    throw new ProviderError(new URL(url).hostname, res.status, detail);
  }
  return res.json();
}

async function openaiChat(p: ChatParams): Promise<ChatResult> {
  if (!p.apiKey) throw new Error('OpenAI API key is not configured. Add it in the options page.');
  const data = await postJson(
    'https://api.openai.com/v1/chat/completions',
    { authorization: `Bearer ${p.apiKey}` },
    {
      model: p.model,
      temperature: p.temperature,
      max_tokens: p.maxTokens,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: p.system },
        { role: 'user', content: p.user },
      ],
    },
  );
  return {
    text: data.choices?.[0]?.message?.content ?? '',
    inputTokens: data.usage?.prompt_tokens,
    outputTokens: data.usage?.completion_tokens,
  };
}

async function anthropicChat(p: ChatParams): Promise<ChatResult> {
  if (!p.apiKey)
    throw new Error('Anthropic API key is not configured. Add it in the options page.');
  const data = await postJson(
    'https://api.anthropic.com/v1/messages',
    {
      'x-api-key': p.apiKey,
      'anthropic-version': '2023-06-01',
    },
    {
      model: p.model,
      max_tokens: p.maxTokens,
      temperature: p.temperature,
      system: p.system,
      messages: [{ role: 'user', content: p.user }],
    },
  );
  const text = Array.isArray(data.content)
    ? data.content
        .filter((b: { type: string }) => b.type === 'text')
        .map((b: { text: string }) => b.text)
        .join('')
    : '';
  return {
    text,
    inputTokens: data.usage?.input_tokens,
    outputTokens: data.usage?.output_tokens,
  };
}

async function geminiChat(p: ChatParams): Promise<ChatResult> {
  if (!p.apiKey) throw new Error('Gemini API key is not configured. Add it in the options page.');
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    p.model,
  )}:generateContent?key=${encodeURIComponent(p.apiKey)}`;
  const data = await postJson(
    url,
    {},
    {
      systemInstruction: { parts: [{ text: p.system }] },
      contents: [{ role: 'user', parts: [{ text: p.user }] }],
      generationConfig: {
        temperature: p.temperature,
        maxOutputTokens: p.maxTokens,
        responseMimeType: 'application/json',
      },
    },
  );
  const text =
    data.candidates?.[0]?.content?.parts?.map((part: { text?: string }) => part.text ?? '').join('') ??
    '';
  return {
    text,
    inputTokens: data.usageMetadata?.promptTokenCount,
    outputTokens: data.usageMetadata?.candidatesTokenCount,
  };
}

async function ollamaChat(p: ChatParams): Promise<ChatResult> {
  const base = (p.baseUrl ?? 'http://localhost:11434').replace(/\/$/, '');
  const data = await postJson(
    `${base}/api/chat`,
    {},
    {
      model: p.model,
      stream: false,
      format: 'json',
      options: { temperature: p.temperature, num_predict: p.maxTokens },
      messages: [
        { role: 'system', content: p.system },
        { role: 'user', content: p.user },
      ],
    },
  );
  return { text: data.message?.content ?? '' };
}

const ADAPTERS: Record<Provider, (p: ChatParams) => Promise<ChatResult>> = {
  openai: openaiChat,
  anthropic: anthropicChat,
  gemini: geminiChat,
  ollama: ollamaChat,
};

export function chat(provider: Provider, params: ChatParams): Promise<ChatResult> {
  return ADAPTERS[provider](params);
}
