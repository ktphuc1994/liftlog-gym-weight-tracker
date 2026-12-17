// .cjs on purpose: the package is "type": "module", and this file must stay CommonJS for Jest.
/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  testMatch: ['<rootDir>/src/**/*.test.ts'],
  transform: {
    // swc compiles the ESM-style TypeScript source to CommonJS so Jest runs in its stable mode.
    '^.+\\.(t|j)sx?$': [
      '@swc/jest',
      {
        jsc: { parser: { syntax: 'typescript' }, target: 'es2023' },
        module: { type: 'commonjs' },
      },
    ],
  },
  // `cookie` (used by Fastify's inject helper light-my-request) ships ESM only; let swc compile it
  // to CommonJS. The pattern covers both pnpm's `.pnpm/cookie@x/node_modules/cookie/` layout.
  transformIgnorePatterns: ['/node_modules/(?!(\\.pnpm/cookie@[^/]+/node_modules/)?cookie/)'],
  // NodeNext requires ".js" in relative imports; map them back to the TypeScript source.
  moduleNameMapper: { '^(\\.{1,2}/.*)\\.js$': '$1' },
  clearMocks: true,
  restoreMocks: true,
  coverageProvider: 'v8',
  // server.ts is bootstrap code covered by the manual start/shutdown checks.
  collectCoverageFrom: ['src/**/*.ts', '!src/**/*.test.ts', '!src/server.ts'],
  coverageThreshold: {
    global: { lines: 80, branches: 80, functions: 80, statements: 80 },
  },
};
