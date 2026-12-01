import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    globals: false,
    setupFiles: ['./src/test/setup.ts'],
    include: ['src/**/__tests__/**/*.{test,spec}.{ts,tsx}'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html', 'json-summary'],
      include: [
        'src/utils/**/*.{ts,tsx}',
        'src/services/**/*.{ts,tsx}',
        'src/features/knowledge/HomeSearchView.tsx',
        'src/features/knowledge/FolderView.tsx',
        'src/features/knowledge/Sidebar.tsx',
        'src/features/knowledge/ArticleView.tsx',
        'src/features/learning/CoursePlayer.tsx',
      ],
      exclude: ['src/**/__tests__/**', 'src/test/**'],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
      },
    },
  },
});
