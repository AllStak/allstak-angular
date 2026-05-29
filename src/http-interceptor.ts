import { Injectable } from '@angular/core';
import type {
  HttpEvent,
  HttpHandler,
  HttpInterceptor,
  HttpHandlerFn,
  HttpRequest,
} from '@angular/common/http';
import { HttpResponse, HttpErrorResponse } from '@angular/common/http';
import { Observable } from 'rxjs';
import { AllStak } from '@allstak/js';
import type { HttpRequestItem, Span } from '@allstak/js';

/** HTTP verbs the core `HttpRequestItem` accepts. */
type HttpMethod = HttpRequestItem['method'];

const KNOWN_METHODS: ReadonlySet<string> = new Set([
  'GET',
  'POST',
  'PUT',
  'DELETE',
  'PATCH',
  'HEAD',
  'OPTIONS',
]);

/** Normalise an Angular request method into the core method union. */
function normalizeMethod(method: string): HttpMethod {
  const upper = method.toUpperCase();
  return (KNOWN_METHODS.has(upper) ? upper : 'GET') as HttpMethod;
}

/** Split an outbound URL into `host` + `path`, tolerating relative URLs. */
function splitUrl(url: string): { host: string; path: string } {
  try {
    const base =
      typeof window !== 'undefined' && window.location
        ? window.location.origin
        : 'http://localhost';
    const parsed = new URL(url, base);
    return { host: parsed.host, path: parsed.pathname + parsed.search };
  } catch {
    return { host: '', path: url };
  }
}

/**
 * Open a span + record an outbound request for a single `HttpRequest`, and
 * return the lifecycle hooks the interceptor (class or functional) uses to
 * finish it. Shared so the class-based and functional interceptors stay
 * behaviourally identical.
 */
function instrumentRequest(req: HttpRequest<unknown>): {
  onResponse: (status: number) => void;
  onError: (error: unknown) => void;
} {
  const startedAt = Date.now();
  const method = normalizeMethod(req.method);
  const { host, path } = splitUrl(req.urlWithParams);
  let span: Span | null = null;

  try {
    span = AllStak.startSpan('http.client', {
      op: 'http.client',
      description: `${req.method} ${req.urlWithParams}`,
      attributes: {
        'allstak.origin': 'auto.http.angular',
        'http.method': req.method,
        'http.url': req.urlWithParams,
      },
    });
  } catch {
    // Never block the request on observability errors.
  }

  const finish = (statusCode: number, status: 'ok' | 'error') => {
    const durationMs = Date.now() - startedAt;
    try {
      span?.setMeasurement('http.duration_ms', durationMs);
      span?.finish(status);
    } catch {
      // ignore — span may already be finished
    }
    try {
      const item: HttpRequestItem = {
        direction: 'outbound',
        method,
        host,
        path,
        statusCode,
        durationMs,
      };
      AllStak.captureRequest(item);
    } catch {
      // ignore — request recording is best-effort
    }
  };

  return {
    onResponse(statusCode: number) {
      finish(statusCode, statusCode >= 400 ? 'error' : 'ok');
    },
    onError(error: unknown) {
      const statusCode = error instanceof HttpErrorResponse ? error.status : 0;
      finish(statusCode, 'error');
    },
  };
}

/**
 * Class-based `HttpInterceptor` that records every outbound HTTP request and
 * opens a `http.client` span around it. Register in the DI-token style used by
 * NgModule apps and standalone apps that opt into `withInterceptorsFromDi()`:
 *
 *   import { HTTP_INTERCEPTORS } from '@angular/common/http';
 *   import { AllStakHttpInterceptor } from '@allstak/angular';
 *
 *   providers: [
 *     { provide: HTTP_INTERCEPTORS, useClass: AllStakHttpInterceptor, multi: true },
 *   ]
 *
 * The interceptor never mutates the request and never swallows errors — it
 * only observes the stream.
 */
@Injectable()
export class AllStakHttpInterceptor implements HttpInterceptor {
  intercept(
    req: HttpRequest<unknown>,
    next: HttpHandler,
  ): Observable<HttpEvent<unknown>> {
    const hooks = instrumentRequest(req);

    return new Observable<HttpEvent<unknown>>((subscriber) => {
      const sub = next.handle(req).subscribe({
        next: (event) => {
          if (event instanceof HttpResponse) {
            hooks.onResponse(event.status);
          }
          subscriber.next(event);
        },
        error: (error) => {
          hooks.onError(error);
          subscriber.error(error);
        },
        complete: () => subscriber.complete(),
      });
      return () => sub.unsubscribe();
    });
  }
}

/**
 * Functional `HttpInterceptor` for standalone apps using
 * `provideHttpClient(withInterceptors([allStakHttpInterceptor]))`.
 *
 * Behaviourally identical to {@link AllStakHttpInterceptor}.
 */
export function allStakHttpInterceptor(
  req: HttpRequest<unknown>,
  next: HttpHandlerFn,
): Observable<HttpEvent<unknown>> {
  const hooks = instrumentRequest(req);

  return new Observable<HttpEvent<unknown>>((subscriber) => {
    const sub = next(req).subscribe({
      next: (event) => {
        if (event instanceof HttpResponse) {
          hooks.onResponse(event.status);
        }
        subscriber.next(event);
      },
      error: (error) => {
        hooks.onError(error);
        subscriber.error(error);
      },
      complete: () => subscriber.complete(),
    });
    return () => sub.unsubscribe();
  });
}
