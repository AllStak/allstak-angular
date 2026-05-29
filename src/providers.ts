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
 */
export function provideAllStak(config: AllStakConfig): EnvironmentProviders {
  return makeEnvironmentProviders([
    {
      provide: ENVIRONMENT_INITIALIZER,
      multi: true,
      useValue: () => {
        init(config);
      },
    },
  ]);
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
