import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/piano-practice-app/',
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
