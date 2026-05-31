/**
 * Tests for the env configuration module's validation error branch.
 * Uses jest.isolateModules to re-evaluate the module with invalid env vars.
 */
describe('env config', () => {
  const originalEnv = process.env;

  afterEach(() => {
    process.env = originalEnv;
    jest.resetModules();
  });

  it('exports a valid env object under normal conditions', () => {
    jest.isolateModules(() => {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const { env } = require('../../src/config/env');
      expect(env.NODE_ENV).toBeDefined();
      expect(env.PORT).toBeGreaterThan(0);
    });
  });

  it('throws when required env vars are invalid', () => {
    jest.isolateModules(() => {
      process.env = {
        ...originalEnv,
        NODE_ENV: 'invalid_value_xyz',
        PORT: 'not_a_number',
      };

      expect(() => {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        require('../../src/config/env');
      }).toThrow('Invalid environment configuration');
    });
  });
});
