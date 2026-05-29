/**
 * AllStak for Angular.
 *
 * Public surface:
 *   - `init`                              — bootstrap (delegates to @allstak/js with Angular tagging)
 *   - `createErrorHandler` / `AllStakErrorHandler` — Angular `ErrorHandler` forwarding to captureException
 *   - `AllStakHttpInterceptor` / `allStakHttpInterceptor` — records outbound requests + opens spans
 *   - `TraceService`                      — Router-aware navigation span instrumentation
 *   - `TraceDirective` / `AllStakTraceModule` — `[trace]` component render-timing directive
 *   - `TraceClassDecorator` / `TraceMethodDecorator` — lifecycle-span decorators
 *   - `provideAllStak` / `provideAllStakErrorHandler` / `provideAllStakRouterInstrumentation`
 *                                          — standalone provider functions
 *   - `AllStakModule.forRoot(config)`     — NgModule registration for module-based apps
 *   - re-exports                          — every top-level @allstak/js export
 */

// Bootstrap.
export { init } from './src/init';
export type { AllStakClientInstance } from './src/init';

// Error handling.
export {
  createErrorHandler,
  AllStakErrorHandler,
} from './src/error-handler';
export type { ErrorHandlerOptions } from './src/error-handler';

// HTTP instrumentation.
export {
  AllStakHttpInterceptor,
  allStakHttpInterceptor,
} from './src/http-interceptor';

// Router / navigation instrumentation.
export { TraceService } from './src/trace-service';

// Component render-timing directive + module.
export { TraceDirective } from './src/trace-directive';

// Lifecycle-span decorators.
export {
  TraceClass,
  TraceClassDecorator,
  TraceMethod,
  TraceMethodDecorator,
} from './src/trace-decorators';
export type { TraceDecoratorOptions } from './src/trace-decorators';

// Standalone provider functions.
export {
  provideAllStak,
  provideAllStakErrorHandler,
  provideAllStakRouterInstrumentation,
} from './src/providers';

// NgModule registration for module-based apps.
export {
  AllStakModule,
  AllStakTraceModule,
  ALLSTAK_CONFIG,
  appInitializerFactory,
} from './src/module';

// Wrapper identity.
export { SDK_NAME, SDK_VERSION } from './src/version';

// ---------------------------------------------------------------------------
// Mirror the @allstak/js public surface so consumers can pull the entire
// observability API from a single namespaced import:
//   import * as AllStakAngular from '@allstak/angular';
// ---------------------------------------------------------------------------
export {
  AllStak,
  Scope,
  Session,
  SessionTracker,
  Span,
  WebVitalsModule,
  isWebVitalsSupported,
  defineIntegration,
  dedupeIntegration,
  consoleIntegration,
  httpClientIntegration,
  databaseIntegration,
  eventFiltersIntegration,
  inboundFiltersIntegration,
} from '@allstak/js';

export type {
  AllStakConfig,
  AllStakIntegration,
  Breadcrumb,
  ErrorEvent,
  ErrorEventProcessor,
  LogEvent,
  LogLevel,
  HttpRequestItem,
  HeartbeatOptions,
  SpanData,
  SpanOptions,
  SpanProcessor,
  TracesSampler,
  SamplingContext,
  WebVitalsContext,
  DbQueryItem,
  SessionStatus,
} from '@allstak/js';
