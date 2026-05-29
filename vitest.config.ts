import { defineConfig } from 'vitest/config';

/**
 * Vitest runs the wrapper logic directly against an in-memory fake of
 * `@allstak/js` (see test/wrapper.test.ts). We do NOT stand up Angular's
 * TestBed — the wrapper classes are exercised as plain decorated classes, so
 * no zone.js / Angular compiler is needed and no network is ever touched.
 *
 * esbuild is configured to honour the legacy decorator + metadata semantics
 * Angular's `@Injectable()` / `@Directive()` decorators rely on.
 */
export default defineConfig({
  esbuild: {
    tsconfigRaw: {
      compilerOptions: {
        experimentalDecorators: true,
        emitDecoratorMetadata: true,
        useDefineForClassFields: false,
      },
    },
  },
  test: {
    environment: 'node',
    include: ['test/**/*.test.ts'],
    setupFiles: ['test/setup.ts'],
    globals: true,
  },
});
