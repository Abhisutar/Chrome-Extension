import { describe, expect, it } from 'vitest';
import { scanSensitiveTopics } from '@/shared/sensitive';

describe('scanSensitiveTopics', () => {
  it('returns zero confidence for benign tech content', () => {
    const scan = scanSensitiveTopics('Shipped a new React hook for infinite scrolling today!');
    expect(scan.categories).toEqual([]);
    expect(scan.confidence).toBe(0);
  });

  it('flags political content', () => {
    const scan = scanSensitiveTopics('The senate election results will reshape congress.');
    expect(scan.categories).toContain('politics');
    expect(scan.confidence).toBeGreaterThanOrEqual(35);
  });

  it('compounds confidence across categories', () => {
    const single = scanSensitiveTopics('Thoughts on the election.');
    const multi = scanSensitiveTopics(
      'The election was influenced by the war and ongoing military operation.',
    );
    expect(multi.confidence).toBeGreaterThan(single.confidence);
    expect(multi.categories.length).toBeGreaterThan(1);
  });

  it('never exceeds 95 confidence from heuristics alone', () => {
    const scan = scanSensitiveTopics(
      'war invasion missile troops election senate president murder terrorism vaccine lawsuit',
    );
    expect(scan.confidence).toBeLessThanOrEqual(95);
  });
});
