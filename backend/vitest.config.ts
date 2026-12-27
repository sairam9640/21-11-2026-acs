import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    testTimeout: 20000,
    fileParallelism: false,
    setupFiles: ['./tests/setup.ts'],
    env: {
      // The suite deletes every document it finds. Importing src/index.ts connects to MONGODB_URI,
      // so it must never fall through to the application database.
      MONGODB_URI: process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_isp_os_test_db',
      MONGO_URI: process.env.TEST_MONGODB_URI || 'mongodb://127.0.0.1:27017/ai_isp_os_test_db',
    },
  },
});
