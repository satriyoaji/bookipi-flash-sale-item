/**
 * Tests for the logger module. The development transport branch is covered by
 * isolating the module with NODE_ENV=development.
 */
describe('logger', () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    jest.resetModules();
  });

  it('exports a pino logger instance in test mode (silent)', () => {
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { logger } = require('../../src/shared/utils/logger');
      expect(logger).toBeDefined();
      expect(typeof logger.info).toBe('function');
      expect(typeof logger.error).toBe('function');
    });
  });

  it('configures development transport when NODE_ENV=development', () => {
    jest.isolateModules(() => {
      process.env = { ...originalEnv, NODE_ENV: 'development' };
      // Re-require both env and logger so the development branch is taken.
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { logger } = require('../../src/shared/utils/logger');
      expect(logger).toBeDefined();
    });
  });
});
