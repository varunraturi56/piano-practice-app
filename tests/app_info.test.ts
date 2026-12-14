import { describe, expect, it } from 'vitest';
import { APP_NAME } from '../src/app_info';

describe('app info', () => {
  it('names the app', () => {
    expect(APP_NAME).toBe('Piano Practice');
  });
});
