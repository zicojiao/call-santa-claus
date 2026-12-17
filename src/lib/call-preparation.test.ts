import { describe, expect, it } from 'vitest';
import { callSchema } from './schema';
import { characterConversation } from '../server/character-conversation';
describe('call-local personalization', () => {
  it('allows a name without inventing an age, and passes only selected people to the prompt', () => {
    const saved = [{ id: 'a', name: 'Alex', age: 6, wish: '', deed: '' }, { id: 'b', name: 'Blair', age: 8, wish: '', deed: '' }];
    const selected = [{ ...saved[1], wish: 'A train' }];
    const input = callSchema.parse({ character: 'santa', language: 'en', children: selected });
    const { greeting, instructions } = characterConversation(input);
    expect(greeting).toContain('Blair'); expect(instructions).not.toContain('Alex');
    expect(saved[1].wish).toBe('');
    const noAge = callSchema.parse({ character: 'santa', language: 'en', children: [{ id: 'c', name: '  Robin  ', wish: '', deed: '' }] });
    expect(noAge.children[0].name).toBe('Robin');
    expect(characterConversation(noAge).instructions).not.toContain('"age"');
  });
  it('still rejects invalid names, ages and oversized participant lists', () => {
    const child = { id: 'a', name: 'Alex', wish: '', deed: '' };
    const input = { character: 'santa', language: 'en', children: [child] };
    expect(callSchema.safeParse({ ...input, children: [{ ...child, name: ' ' }] }).success).toBe(false);
    expect(callSchema.safeParse({ ...input, children: [{ ...child, age: 0 }] }).success).toBe(false);
    expect(callSchema.safeParse({ ...input, children: Array(5).fill(child) }).success).toBe(false);
  });
});

it('treats every call as English while other conversation languages are paused', () => {
  for (const language of ['fr', 'zh', undefined]) {
    expect(callSchema.parse({ character: 'santa', language, children: [] }).language).toBe('en');
  }
});
