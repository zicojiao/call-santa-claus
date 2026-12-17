import { expect, it } from 'vitest';
import { classifyCallSource, readCallSource } from './call-source';

const home = 'https://example.com';

it('classifies supported entry sources without passing through URLs or arbitrary campaign values', () => {
  expect(classifyCallSource(home + '/fr/call', 'https://www.google.co.uk/search?q=private')).toBe('google');
  expect(classifyCallSource(home + '/call?utm_source=LINUXDO', '')).toBe('linuxdo');
  expect(classifyCallSource(home + '/gift/AB7M7?s=wa', '')).toBe('whatsapp');
  expect(classifyCallSource(home + '/call?utm_source=person%40example.com', 'https://other.invalid/private')).toBe('referral');
  expect(classifyCallSource(home + '/call', '')).toBe('direct');
  expect(classifyCallSource(home + '/call', home + '/')).toBe('internal');
  expect(readCallSource('https://example.org/token')).toBeUndefined();
  expect(readCallSource('constructor')).toBeUndefined();
});
