import { describe, expect, it } from 'vitest';
import index from '../../../docs/test-scenarios.md?raw';

// The scenario lists in docs/test-scenarios, one file per feature. Two branches can take the same next number without
// Git noticing, because their rows are in different files.
const files = import.meta.glob<string>('../../../docs/test-scenarios/*.md', { query: '?raw', import: 'default', eager: true });
const numbers = (text: string) => [...text.matchAll(/^\| (\d+[a-z]?) \|/gm)].map((m) => m[1]);

describe('test scenario lists', () => {
  it('use each number once', () => {
    const seen = new Map<string, string>();
    const repeated: string[] = [];
    for (const [path, text] of Object.entries(files)) {
      const file = path.split('/').pop()!;
      for (const n of numbers(text)) {
        if (seen.has(n)) repeated.push(`${n} in ${seen.get(n)} and ${file}`);
        seen.set(n, file);
      }
    }
    expect(repeated).toEqual([]);
    expect(seen.size).toBeGreaterThan(250);
  });

  it('are all linked from the index, which has no rows of its own', () => {
    const linked = [...index.matchAll(/\]\(test-scenarios\/([\w-]+\.md)\)/g)].map((m) => m[1]).sort();
    expect(linked).toEqual(Object.keys(files).map((p) => p.split('/').pop()).sort());
    expect(numbers(index)).toEqual([]);
  });
});
