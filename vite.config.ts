import { defineConfig } from 'vitest/config';

export default defineConfig({
  base: '/piano-practice-app/',
  define: {
    // Shown on the song list, so it is easy to see which version a device is running.
    __APP_VERSION__: JSON.stringify(new Date().toISOString().slice(0, 16).replace('T', ' ')),
  },
  test: {
    include: ['tests/**/*.test.ts'],
  },
});
