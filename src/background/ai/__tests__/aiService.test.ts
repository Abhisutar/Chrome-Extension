import { describe, expect, it } from 'vitest';
import { extractJson, normalizeReplies } from '@/background/ai/aiService';

describe('extractJson', () => {
  it('parses a clean JSON object', () => {
    expect(extractJson('{"topic":"ai"}')).toEqual({ topic: 'ai' });
  });

  it('strips markdown fences', () => {
    expect(extractJson('```json\n{"topic":"ai"}\n```')).toEqual({ topic: 'ai' });
  });

  it('ignores prose around the object', () => {
    expect(extractJson('Sure! Here is the analysis:\n{"a":1} Hope that helps.')).toEqual({ a: 1 });
  });

  it('handles nested braces and braces inside strings', () => {
    const text = '{"summary":"uses {curly} braces","nested":{"x":1}}';
    expect(extractJson(text)).toEqual({ summary: 'uses {curly} braces', nested: { x: 1 } });
  });

  it('throws on responses with no JSON', () => {
    expect(() => extractJson('I cannot analyze this tweet.')).toThrow();
  });
});

describe('normalizeReplies', () => {
  const MAX = 240;

  it('accepts well-formed reply objects', () => {
    const replies = normalizeReplies(
      [{ style: 'technical', text: 'Did you benchmark this against the streaming variant?' }],
      MAX,
    );
    expect(replies).toHaveLength(1);
    expect(replies[0].style).toBe('technical');
  });

  it('rejects style-name echoes (small-model failure mode)', () => {
    const replies = normalizeReplies(
      [
        { style: 'professional', text: 'professional' },
        { style: 'technical', text: 'Technical' },
        { style: 'minimal', text: 'minimal reply' },
      ],
      MAX,
    );
    expect(replies).toHaveLength(0);
  });

  it('rejects placeholders and too-short fragments', () => {
    const replies = normalizeReplies(
      [
        { style: 'minimal', text: '<reply>' },
        { style: 'minimal', text: 'ok' },
        { style: 'friendly', text: '' },
      ],
      MAX,
    );
    expect(replies).toHaveLength(0);
  });

  it('accepts bare string arrays and assigns a fallback style', () => {
    const replies = normalizeReplies(
      ['This mirrors what we saw migrating to edge functions last quarter.'],
      MAX,
    );
    expect(replies).toHaveLength(1);
    expect(replies[0].style).toBe('professional');
  });

  it('accepts style-keyed objects', () => {
    const replies = normalizeReplies(
      {
        technical: 'The KV-cache tradeoff here depends heavily on batch size, no?',
        minimal: 'Underrated point about batching.',
      },
      MAX,
    );
    expect(replies).toHaveLength(2);
    expect(replies.map((r) => r.style)).toEqual(['technical', 'minimal']);
  });

  it('deduplicates identical texts', () => {
    const text = 'Same reply text repeated by a confused model, twice.';
    const replies = normalizeReplies(
      [
        { style: 'friendly', text },
        { style: 'professional', text },
      ],
      MAX,
    );
    expect(replies).toHaveLength(1);
  });
});
