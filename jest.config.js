/** @type {import('jest').Config} */
module.exports = {
  preset: 'jest-expo',
  // Reanimated/Worklets: resolve their web implementations instead of native ones.
  resolver: 'react-native-reanimated/jest/resolver',
  setupFiles: ['react-native-gesture-handler/jestSetup.js'],
  setupFilesAfterEnv: ['<rootDir>/jest-setup.ts'],
  moduleNameMapper: {
    '^react-native-conveyor$': '<rootDir>/src/index.ts',
  },
  testPathIgnorePatterns: ['/node_modules/', '/lib/'],
  // Run Jest's built-in file crawler directly for deterministic local & CI runs without a Watchman daemon.
  watchman: false,
};
