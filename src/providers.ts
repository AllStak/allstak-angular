import {
  APP_INITIALIZER,
  ENVIRONMENT_INITIALIZER,
  ErrorHandler,
  inject,
  makeEnvironmentProviders,
} from '@angular/core';
import type { EnvironmentProviders, Provider } from '@angular/core';
import type { AllStakConfig } from '@allstak/js';
import { init } from './init';
import { createErrorHandler } from './error-handler';
import type { ErrorHandlerOptions } from './error-handler';
import { TraceService } from './trace-service';

/** Options controlling what `provideAllStak` auto-wires. */
export interface ProvideAllStakOptions {
  /**
   * Auto-instrument the Angular `Router` so a `navigation` span + breadcrumb
   * opens per route change, with no extra provider.
   *
   * Default `true`. Folding the router instrumentation into `provideAllStak`
   * means a `provideAllStak()`-only app gets navigation spans automatically;
   * previously they only fired if {@link provideAllStakRouterInstrumentation}
   * was also added. Force-instantiating {@link TraceService} when
   * `@angular/router` is absent is harmless — the service becomes a no-op
   * because its `Router` dependency is `@Optional()`.
   *
   * Set to `false` only if you need to opt out of automatic navigation
   * instrumentation entirely.
   */
  router?: boolean;
}

/**
 * Bootstrap the AllStak SDK from a standalone app's `appConfig.providers`.
 *
 *   import { provideAllStak } from '@allstak/angular';
 *
 *   export const appConfig: ApplicationConfig = {
 *     providers: [
 *       provideAllStak({ apiKey: environment.allstakApiKey }),
 *     ],
 *   };
 *
 * This calls {@link init} during DI bootstrap. For the global `ErrorHandler`
 * to catch errors thrown *during bootstrap itself*, prefer calling `init(...)`
 * directly in `main.ts` before `bootstrapApplication`; this provider is the
 * convenient alternative for apps that initialise inside the DI graph.
 *
 * Router/navigation instrumentation is folded in by default — a
 * `provideAllStak()`-only standalone app gets a `navigation` span + breadcrumb
 * per route change with no extra wiring. It is a no-op when `@angular/router`
 * is not present (the `Router` dependency is `@Optional()`). Opt out with
 * `provideAllStak(config, { router: false })`. The standalone
 * {@link provideAllStakRouterInstrumentation} remains exported for explicit use
 * and is idempotent if also added alongside `provideAllStak`.
 */
export function provideAllStak(
  config: AllStakConfig,
  options?: ProvideAllStakOptions,
): EnvironmentProviders {
  const providers: Array<Provider> = [
    {
      provide: ENVIRONMENT_INITIALIZER,
      multi: true,
      useValue: () => {
        init(config);
      },
    },
  ];

  if (options?.router !== false) {
    // Fold in the router instrumentation so navigation spans are automatic.
    // `TraceService` is `providedIn: 'root'`; force-instantiate it via an
    // APP_INITIALIZER so its Router subscription is live before the first
    // navigation completes. Harmless (no-op) when @angular/router is absent.
    providers.push(TraceService, {
      provide: APP_INITIALIZER,
      multi: true,
      useFactory: () => {
        inject(TraceService);
        return () => undefined;
      },
    });
  }

  return makeEnvironmentProviders(providers);
}

/**
 * Provide the AllStak `ErrorHandler` (overriding Angular's default) so every
 * error routed through Angular's global error handling is captured.
 *
 *   providers: [provideAllStakErrorHandler()]
 *
 * Equivalent to `{ provide: ErrorHandler, useValue: createErrorHandler() }`.
 */
export function provideAllStakErrorHandler(
  options?: ErrorHandlerOptions,
): Provider {
  return { provide: ErrorHandler, useValue: createErrorHandler(options) };
}

/**
 * Register and force-instantiate {@link TraceService} so its Router
 * subscription runs and a navigation span opens per route change.
 *
 *   providers: [provideRouter(routes), provideAllStakRouterInstrumentation()]
 *
 * `TraceService` is `providedIn: 'root'`, but Angular only constructs a
 * service when something injects it. The `APP_INITIALIZER` below injects it
 * during bootstrap, guaranteeing the subscription is live before the first
 * navigation completes.
 *
 * As of the navigation-auto-wire change, {@link provideAllStak} already folds
 * this in by default, so most standalone apps no longer need to add this
 * provider explicitly. It remains exported for apps that disable the fold with
 * `provideAllStak(config, { router: false })` but still want navigation spans,
 * or that bootstrap `init` outside the DI graph. Adding it alongside
 * `provideAllStak` is safe: `TraceService` is a `providedIn: 'root'` singleton,
 * so the duplicate `inject(TraceService)` resolves to the same instance and the
 * Router subscription is wired exactly once.
 */
export function provideAllStakRouterInstrumentation(): EnvironmentProviders {
  return makeEnvironmentProviders([
    TraceService,
    {
      provide: APP_INITIALIZER,
      multi: true,
      useFactory: () => {
        // Force-instantiate the service; the factory itself is a no-op.
        inject(TraceService);
        return () => undefined;
      },
    },
  ]);
}
