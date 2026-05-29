# Changelog

All notable changes to `@allstak/angular` are documented here.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [0.2.0] — 2026-05-30

### Changed

- `provideAllStak(config)` now folds in router/navigation instrumentation by
  default. A standalone app that wires only `provideAllStak(...)` automatically
  gets a `navigation` span + breadcrumb per route change — previously these
  fired only when `provideAllStakRouterInstrumentation()` (or
  `AllStakModule.forRoot`) was also added. The fold-in force-instantiates the
  `providedIn: 'root'` `TraceService` via `APP_INITIALIZER`, and is a no-op when
  `@angular/router` is absent (the service's `Router` dependency is
  `@Optional()`). Behavior is preserved for existing apps: adding
  `provideAllStakRouterInstrumentation()` alongside `provideAllStak(...)` is
  idempotent because `TraceService` is a singleton, so the subscription is wired
  exactly once.

### Added

- `provideAllStak(config, { router: false })` — opt out of the automatic
  navigation instrumentation fold-in. `provideAllStakRouterInstrumentation()`
  remains exported for explicit wiring or for re-enabling navigation spans when
  the fold-in is disabled.

[0.2.0]: https://github.com/AllStak/allstak-angular/releases/tag/v0.2.0

## [0.1.0] — 2026-05-29

Initial release of the official AllStak SDK for Angular.

### Added

- `init(config)` — thin bootstrap over `@allstak/js` that stamps the wrapper
  identity (`sdkName: 'allstak-angular'`, `sdkVersion`) so backend ingest can
  distinguish Angular traffic. The SDK version is generated at build time from
  `package.json`, never hand-written.
- `createErrorHandler(options?)` / `AllStakErrorHandler` — an Angular
  `ErrorHandler` that forwards uncaught errors to `AllStak.captureException`.
  Unwraps the common Angular/zone.js envelopes (`ngOriginalError`, promise
  `rejection`, `HttpErrorResponse.error`, `ErrorEvent.error`), coerces
  non-`Error` throws, and supports a custom `extractor` plus a `logErrors`
  toggle.
- `AllStakHttpInterceptor` (class) and `allStakHttpInterceptor` (functional) —
  an `HttpInterceptor` that records every outbound request as an `outbound`
  HTTP item and opens a `http.client` span around it, finishing `error` on
  `4xx`/`5xx` responses or transport failures. Never mutates the request.
- `TraceService` — injectable, Router-aware navigation instrumentation that
  opens a `navigation` span per route change (`ok` on `NavigationEnd`, `error`
  on `NavigationCancel` / `NavigationError`) and records a navigation
  breadcrumb. `@angular/router` is an optional peer, so the service degrades to
  a no-op when no `Router` is present.
- `TraceDirective` (`[trace]`) and `AllStakTraceModule` — component
  render-timing directive that opens a `ui.angular.init` span between
  `ngOnInit` and `ngAfterViewInit`.
- `TraceClassDecorator` / `TraceClass` and `TraceMethodDecorator` /
  `TraceMethod` — class- and method-level lifecycle span decorators with a
  required `name` so spans survive minification.
- Provider functions for standalone apps: `provideAllStak(config)`,
  `provideAllStakErrorHandler(options?)`, and
  `provideAllStakRouterInstrumentation()` (which force-instantiates
  `TraceService` via `APP_INITIALIZER`).
- `AllStakModule.forRoot(config)` for module-based apps — initialises the SDK,
  overrides the global `ErrorHandler`, force-instantiates `TraceService`, and
  exposes the `[trace]` directive.
- Full re-export of the `@allstak/js` public surface so consumers can pull the
  entire observability API from a single namespaced import.
- Built with ng-packagr (Angular Package Format): FESM2022 bundles, `esm2022`
  output, and partial-Ivy type declarations across the `@angular` 14–18 peer
  range.

[0.1.0]: https://github.com/AllStak/allstak-angular/releases/tag/v0.1.0
