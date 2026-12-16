import { describe, expect, it } from 'vitest';
import { builtScriptName, isNewerVersion } from '../src/update_check';

const page = '<script type="module" crossorigin src="/piano-practice-app/assets/index-B-hYU5UG.js"></script>';

describe('update check', () => {
  it('finds the built script in a page', () => {
    expect(builtScriptName(page)).toBe('assets/index-B-hYU5UG.js');
    expect(builtScriptName('<p>offline</p>')).toBeNull();
  });
  it('sees a newer version only when the script name differs', () => {
    expect(isNewerVersion(page, 'https://example.test/piano-practice-app/assets/index-B-hYU5UG.js')).toBe(false);
    expect(isNewerVersion(page, 'https://example.test/piano-practice-app/assets/index-OLD12345.js')).toBe(true);
    expect(isNewerVersion('<p>offline</p>', 'https://example.test/assets/index-OLD12345.js')).toBe(false);
  });
});
