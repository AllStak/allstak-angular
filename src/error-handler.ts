import { ErrorHandler, Injectable } from '@angular/core';
import { AllStak } from '@allstak/js';

/**
 * Options accepted by {@link createErrorHandler} / {@link AllStakErrorHandler}.
 *
 * Mirrors the shape host apps expect from a framework error-handler factory:
 * a logging toggle and an `extractor` escape hatch so the host can customise
 * how a thrown value is unwrapped before we hand it to `captureException`.
 */
export interface ErrorHandlerOptions {
  /**
   * Also `console.error` the original error after capturing it. Default:
   * `true` — preserving Angular's default behaviour of surfacing errors to
   * the console so local development is not silenced.
   */
  logErrors?: boolean;

  /**
   * Customise how the thrown value is reduced to the `Error` we capture.
   * Receives the raw value Angular handed to `handleError` plus the SDK's
   * `defaultExtractor`, so a host can fall back to default behaviour for
   * cases it does not care about.
   *
   *   createErrorHandler({
   *     extractor: (error, defaultExtractor) =>
   *       error?.customCause ?? defaultExtractor(error),
   *   });
   */
  extractor?: (error: unknown, defaultExtractor: (error: unknown) => unknown) => unknown;
}

const DEFAULT_OPTIONS: Required<Pick<ErrorHandlerOptions, 'logErrors'>> = {
  logErrors: true,
};

/**
 * Unwrap the common Angular/zone.js error envelopes so we capture the real
 * underlying error rather than the wrapper:
 *
 *   - Angular wraps errors thrown during change detection as
 *     `{ ngOriginalError }` / `{ originalError }`.
 *   - `HttpErrorResponse` carries the server payload on `.error`.
 *   - DOM `ErrorEvent` carries the real error on `.error`.
 *   - Rejected promises may surface as `{ rejection }`.
 */
function defaultExtractor(error: unknown): unknown {
  if (error && typeof error === 'object') {
    const candidate = error as Record<string, unknown>;
    // PromiseRejectionEvent-style wrapping from zone.js.
    if ('rejection' in candidate && candidate['rejection'] != null) {
      return defaultExtractor(candidate['rejection']);
    }
    // Angular wraps the thrown value during change detection.
    if ('ngOriginalError' in candidate && candidate['ngOriginalError'] != null) {
      return defaultExtractor(candidate['ngOriginalError']);
    }
    if ('originalError' in candidate && candidate['originalError'] != null) {
      return defaultExtractor(candidate['originalError']);
    }
    // DOM ErrorEvent / HttpErrorResponse expose the real error on `.error`.
    if ('error' in candidate && candidate['error'] instanceof Error) {
      return candidate['error'];
    }
  }
  return error;
}

/** Coerce any extracted value into an `Error` so `captureException` is happy. */
function toError(value: unknown): Error {
  if (value instanceof Error) return value;
  if (typeof value === 'string') return new Error(value);
  try {
    return new Error(JSON.stringify(value));
  } catch {
    return new Error(String(value));
  }
}

/**
 * AllStak's implementation of Angular's `ErrorHandler`. Captures every error
 * routed through Angular's global error handling — uncaught render/lifecycle
 * errors, change-detection errors, and (when zone.js is present) unhandled
 * promise rejections.
 *
 * Wired manually as `{ provide: ErrorHandler, useValue: createErrorHandler() }`
 * or via {@link provideAllStakErrorHandler}.
 */
@Injectable()
export class AllStakErrorHandler implements ErrorHandler {
  private readonly options: ErrorHandlerOptions;

  constructor(options: ErrorHandlerOptions = {}) {
    this.options = { ...DEFAULT_OPTIONS, ...options };
  }

  handleError(error: unknown): void {
    const extracted = this.options.extractor
      ? this.options.extractor(error, defaultExtractor)
      : defaultExtractor(error);

    const err = toError(extracted);

    try {
      AllStak.captureException(err, { framework: 'angular' });
    } catch {
      // Never let our handler break the host's error path.
    }

    if (this.options.logErrors !== false) {
      // Preserve Angular's default of surfacing the original (pre-unwrap)
      // value so stack traces and zone context stay intact in the console.
      // eslint-disable-next-line no-console
      console.error(error);
    }
  }
}

/**
 * Factory returning an Angular `ErrorHandler` that forwards to
 * `AllStak.captureException`.
 *
 * Standalone (`app.config.ts`):
 *
 *   import { ErrorHandler } from '@angular/core';
 *   import { createErrorHandler } from '@allstak/angular';
 *
 *   export const appConfig = {
 *     providers: [{ provide: ErrorHandler, useValue: createErrorHandler() }],
 *   };
 *
 * NgModule (`AppModule`):
 *
 *   @NgModule({
 *     providers: [{ provide: ErrorHandler, useValue: createErrorHandler() }],
 *   })
 *   export class AppModule {}
 */
export function createErrorHandler(options?: ErrorHandlerOptions): ErrorHandler {
  return new AllStakErrorHandler(options);
}
