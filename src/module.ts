import {
  APP_INITIALIZER,
  ErrorHandler,
  InjectionToken,
  NgModule,
  Optional,
} from '@angular/core';
import type { ModuleWithProviders } from '@angular/core';
import type { AllStakConfig } from '@allstak/js';
import { init } from './init';
import { createErrorHandler } from './error-handler';
import { TraceService } from './trace-service';
import { TraceDirective } from './trace-directive';

/** DI token carrying the config passed to {@link AllStakModule.forRoot}. */
export const ALLSTAK_CONFIG = new InjectionToken<AllStakConfig>('ALLSTAK_CONFIG');

/**
 * NgModule that exposes {@link TraceDirective} for module-based apps (or
 * standalone components that prefer NgModule-style `imports`):
 *
 *   @NgModule({ imports: [AllStakTraceModule] })
 *   export class AppModule {}
 *
 *   <app-checkout trace="checkout"></app-checkout>
 *
 * `TraceDirective` is a standalone directive, so it is imported (not declared)
 * and re-exported.
 */
@NgModule({
  imports: [TraceDirective],
  exports: [TraceDirective],
})
export class AllStakTraceModule {}

/**
 * Root NgModule for module-based Angular apps.
 *
 *   import { AllStakModule } from '@allstak/angular';
 *
 *   @NgModule({
 *     imports: [
 *       BrowserModule,
 *       AllStakModule.forRoot({ apiKey: environment.allstakApiKey }),
 *     ],
 *   })
 *   export class AppModule {}
 *
 * `forRoot(config)`:
 *   - calls {@link init} during bootstrap (via `APP_INITIALIZER`);
 *   - overrides the global `ErrorHandler` with the AllStak handler;
 *   - force-instantiates {@link TraceService} so router navigation spans open;
 *   - exposes {@link TraceDirective} via {@link AllStakTraceModule}.
 *
 * Call `forRoot` exactly once, in your root module. Feature modules that only
 * need the `[trace]` directive can import {@link AllStakTraceModule} directly.
 */
@NgModule({
  imports: [AllStakTraceModule],
  exports: [AllStakTraceModule],
})
export class AllStakModule {
  // Inject TraceService here so importing the module force-instantiates it and
  // its Router subscription runs. `@Optional` keeps router-less apps working.
  constructor(@Optional() _trace: TraceService | null) {}

  static forRoot(config: AllStakConfig): ModuleWithProviders<AllStakModule> {
    return {
      ngModule: AllStakModule,
      providers: [
        { provide: ALLSTAK_CONFIG, useValue: config },
        { provide: ErrorHandler, useValue: createErrorHandler() },
        TraceService,
        {
          provide: APP_INITIALIZER,
          multi: true,
          useFactory: appInitializerFactory,
          deps: [ALLSTAK_CONFIG, TraceService],
        },
      ],
    };
  }
}

/**
 * `APP_INITIALIZER` factory: initialises the SDK from the injected config and
 * touches `TraceService` so it is constructed (its constructor wires the
 * Router subscription). Declared as a named function so ng-packagr's partial
 * compiler can statically reference it (no arrow-in-decorator-metadata error).
 */
export function appInitializerFactory(
  config: AllStakConfig,
  // TraceService is injected via `deps` purely to force its construction.
  _trace: TraceService,
): () => void {
  return () => {
    init(config);
  };
}
