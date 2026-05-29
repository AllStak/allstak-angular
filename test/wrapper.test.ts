/**
 * @allstak/angular wrapper tests.
 *
 * These exercise the Angular-side glue (init shim, ErrorHandler forwarding,
 * HTTP interceptor span/request recording, TraceService router
 * instrumentation, TraceDirective render timing, lifecycle decorators)
 * against a fully in-memory fake of `@allstak/js`. No transport, no network,
 * no Angular TestBed — every core call is recorded synchronously so
 * assertions are deterministic.
 */
import { describe, it, expect, beforeEach, vi } from 'vitest';

// ---------------------------------------------------------------------------
// In-memory fake of @allstak/js. Records every call the wrapper makes so we
// can assert forwarding behaviour without a real transport.
//
// Everything the vi.mock factory needs lives inside vi.hoisted(), because
// vi.mock is hoisted above normal module-scope variables. The returned
// `calls` registry is a stable reference we read from in assertions.
// ---------------------------------------------------------------------------
interface FakeSpan {
  op: string;
  options: Record<string, unknown>;
  finished: Array<string | undefined>;
  measurements: Record<string, number>;
  finish: (status?: string) => void;
  setTag: (k: string, v: string) => FakeSpan;
  setMeasurement: (k: string, v: number) => FakeSpan;
  setData: (d: string) => FakeSpan;
  setDescription: (d: string) => FakeSpan;
}

interface Calls {
  init: Array<Record<string, unknown>>;
  captureException: Array<{ error: Error; context?: Record<string, unknown> }>;
  captureRequest: Array<Record<string, unknown>>;
  addBreadcrumb: Array<Record<string, unknown>>;
  spans: FakeSpan[];
}

const { calls, injectHook } = vi.hoisted(() => {
  const calls: Calls = {
    init: [],
    captureException: [],
    captureRequest: [],
    addBreadcrumb: [],
    spans: [],
  };
  // Overridable resolver for the `inject(...)` calls made inside the
  // `provideAllStak` APP_INITIALIZER factory. Tests set `injectHook.fn` to
  // observe which token the factory force-instantiates.
  const injectHook: { fn: ((token: unknown) => unknown) | null } = { fn: null };
  return { calls, injectHook };
});

// Partial-mock @angular/core so the real decorators/tokens keep working, but
// `inject` is routed through a test-controllable hook. The `provideAllStak`
// APP_INITIALIZER factory calls `inject(TraceService)` to force-instantiate it;
// outside the DI graph there is no active injector, so we intercept it.
vi.mock('@angular/core', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@angular/core')>();
  return {
    ...actual,
    inject: (token: unknown, ...rest: unknown[]) => {
      if (injectHook.fn) return injectHook.fn(token);
      return (actual.inject as (...a: unknown[]) => unknown)(token, ...rest);
    },
  };
});

vi.mock('@allstak/js', () => {
  function makeSpan(op: string, options: Record<string, unknown>): FakeSpan {
    const span: FakeSpan = {
      op,
      options,
      finished: [],
      measurements: {},
      finish(status?: string) {
        this.finished.push(status);
      },
      setTag() {
        return this;
      },
      setMeasurement(k: string, v: number) {
        this.measurements[k] = v;
        return this;
      },
      setData() {
        return this;
      },
      setDescription() {
        return this;
      },
    };
    return span;
  }

  const fakeAllStak = {
    init(config: Record<string, unknown>) {
      calls.init.push(config);
      return fakeAllStak;
    },
    captureException(error: Error, context?: Record<string, unknown>) {
      calls.captureException.push({ error, context });
    },
    captureRequest(item: Record<string, unknown>) {
      calls.captureRequest.push(item);
    },
    addBreadcrumb(crumb: Record<string, unknown>) {
      calls.addBreadcrumb.push(crumb);
    },
    startSpan(operation: string, options: Record<string, unknown> = {}) {
      const span = makeSpan(operation, options);
      calls.spans.push(span);
      return span;
    },
  };

  return {
    AllStak: fakeAllStak,
    // `Span` is imported type-only in the wrapper; a stub class is enough for
    // any runtime import to resolve.
    Span: class {},
  };
});

// Import the wrapper modules AFTER the mock is registered.
import { init } from '../src/init';
import { createErrorHandler, AllStakErrorHandler } from '../src/error-handler';
import { allStakHttpInterceptor } from '../src/http-interceptor';
import { TraceService } from '../src/trace-service';
import { TraceDirective } from '../src/trace-directive';
import { TraceClassDecorator, TraceMethodDecorator } from '../src/trace-decorators';
import { appInitializerFactory } from '../src/module';
import {
  provideAllStak,
  provideAllStakRouterInstrumentation,
} from '../src/providers';
import { APP_INITIALIZER, ENVIRONMENT_INITIALIZER } from '@angular/core';

// `makeEnvironmentProviders` returns an opaque wrapper that stashes the real
// provider array under the `ɵproviders` key. The tests below read it to assert
// what `provideAllStak` wires — without standing up Angular's DI graph.
function flattenProviders(ep: unknown): unknown[] {
  const inner = (ep as { 'ɵproviders'?: unknown[] })['ɵproviders'] ?? [];
  const out: unknown[] = [];
  for (const p of inner) {
    if (Array.isArray(p)) out.push(...flattenProviders({ 'ɵproviders': p }));
    else out.push(p);
  }
  return out;
}

function hasProvideToken(providers: unknown[], token: unknown): boolean {
  return providers.some(
    (p) => p && typeof p === 'object' && (p as { provide?: unknown }).provide === token,
  );
}

function appInitializerProviders(providers: unknown[]): Array<{
  useFactory?: () => () => void;
}> {
  return providers.filter(
    (p): p is { provide: unknown; useFactory: () => () => void } =>
      !!p &&
      typeof p === 'object' &&
      (p as { provide?: unknown }).provide === APP_INITIALIZER,
  );
}

beforeEach(() => {
  calls.init.length = 0;
  calls.captureException.length = 0;
  calls.captureRequest.length = 0;
  calls.addBreadcrumb.length = 0;
  calls.spans.length = 0;
  injectHook.fn = null;
});

describe('init', () => {
  it("stamps sdkName='allstak-angular' and a version into the core config", () => {
    init({ apiKey: 'ask_test' });
    expect(calls.init).toHaveLength(1);
    expect(calls.init[0].sdkName).toBe('allstak-angular');
    expect(typeof calls.init[0].sdkVersion).toBe('string');
    expect((calls.init[0].sdkVersion as string).length).toBeGreaterThan(0);
  });

  it('lets the caller override sdkName/sdkVersion', () => {
    init({ apiKey: 'ask_test', sdkName: 'custom', sdkVersion: '9.9.9' });
    expect(calls.init[0].sdkName).toBe('custom');
    expect(calls.init[0].sdkVersion).toBe('9.9.9');
  });
});

describe('createErrorHandler / AllStakErrorHandler', () => {
  it('forwards a thrown Error to captureException with framework context', () => {
    const handler = createErrorHandler({ logErrors: false });
    const err = new Error('boom');
    handler.handleError(err);

    expect(calls.captureException).toHaveLength(1);
    expect(calls.captureException[0].error).toBe(err);
    expect(calls.captureException[0].context?.framework).toBe('angular');
  });

  it('unwraps Angular-wrapped errors (ngOriginalError)', () => {
    const handler = new AllStakErrorHandler({ logErrors: false });
    const real = new Error('real-cause');
    handler.handleError({ ngOriginalError: real });

    expect(calls.captureException).toHaveLength(1);
    expect(calls.captureException[0].error).toBe(real);
  });

  it('unwraps zone.js promise-rejection wrapping', () => {
    const handler = new AllStakErrorHandler({ logErrors: false });
    const real = new Error('rejected');
    handler.handleError({ rejection: real });

    expect(calls.captureException[0].error).toBe(real);
  });

  it('coerces non-Error throws into an Error', () => {
    const handler = new AllStakErrorHandler({ logErrors: false });
    handler.handleError('a string failure');

    expect(calls.captureException[0].error).toBeInstanceOf(Error);
    expect(calls.captureException[0].error.message).toBe('a string failure');
  });

  it('honours a custom extractor', () => {
    const inner = new Error('custom-cause');
    const handler = new AllStakErrorHandler({
      logErrors: false,
      extractor: (e) => (e as { cause?: unknown }).cause,
    });
    handler.handleError({ cause: inner });

    expect(calls.captureException[0].error).toBe(inner);
  });
});

describe('allStakHttpInterceptor (functional)', () => {
  // Minimal HttpResponse/HttpHandlerFn shims. The interceptor only checks
  // `event instanceof HttpResponse`, so we import the real class for that.
  it('opens a http.client span and records the request on success', async () => {
    const { HttpResponse } = await import('@angular/common/http');
    const { Observable } = await import('rxjs');
    const req = {
      method: 'GET',
      urlWithParams: 'https://api.example.com/users?page=1',
    } as never;

    const response = new HttpResponse({ status: 200 });
    const next = () =>
      new Observable((sub) => {
        sub.next(response);
        sub.complete();
      });

    const events: unknown[] = [];
    allStakHttpInterceptor(req, next as never).subscribe({
      next: (e) => events.push(e),
    });

    expect(calls.spans).toHaveLength(1);
    expect(calls.spans[0].op).toBe('http.client');
    expect(calls.spans[0].finished).toEqual(['ok']);

    expect(calls.captureRequest).toHaveLength(1);
    const item = calls.captureRequest[0];
    expect(item.direction).toBe('outbound');
    expect(item.method).toBe('GET');
    expect(item.host).toBe('api.example.com');
    expect(item.path).toBe('/users?page=1');
    expect(item.statusCode).toBe(200);
    expect(typeof item.durationMs).toBe('number');
  });

  it('finishes the span with "error" and records status on HTTP failure', async () => {
    const { HttpErrorResponse } = await import('@angular/common/http');
    const { Observable } = await import('rxjs');
    const req = { method: 'POST', urlWithParams: '/local/path' } as never;

    const next = () =>
      new Observable((sub) => {
        sub.error(new HttpErrorResponse({ status: 500 }));
      });

    let errored: unknown = null;
    allStakHttpInterceptor(req, next as never).subscribe({
      error: (e) => {
        errored = e;
      },
    });

    expect(errored).toBeInstanceOf(HttpErrorResponse);
    expect(calls.spans[0].finished).toEqual(['error']);
    expect(calls.captureRequest[0].statusCode).toBe(500);
    expect(calls.captureRequest[0].method).toBe('POST');
  });
});

describe('TraceService router instrumentation', () => {
  // Minimal Router shim exposing an `events` Subject we drive directly.
  it('opens a navigation span on NavigationStart and finishes it on NavigationEnd', async () => {
    const { Subject } = await import('rxjs');
    const {
      NavigationStart,
      NavigationEnd,
    } = await import('@angular/router');

    const events = new Subject<unknown>();
    const router = { events } as never;
    const svc = new TraceService(router);

    events.next(new NavigationStart(1, '/dashboard'));
    expect(calls.spans).toHaveLength(1);
    expect(calls.spans[0].op).toBe('navigation');
    expect(calls.spans[0].options.description).toBe('/dashboard');
    expect(calls.addBreadcrumb).toHaveLength(1);
    expect(calls.addBreadcrumb[0].type).toBe('navigation');

    events.next(new NavigationEnd(1, '/dashboard', '/dashboard'));
    expect(calls.spans[0].finished).toEqual(['ok']);

    svc.ngOnDestroy();
  });

  it('finishes the span with "error" and captures on NavigationError', async () => {
    const { Subject } = await import('rxjs');
    const { NavigationStart, NavigationError } = await import('@angular/router');

    const events = new Subject<unknown>();
    const svc = new TraceService({ events } as never);

    events.next(new NavigationStart(2, '/x'));
    events.next(new NavigationError(2, '/x', new Error('nav-failed')));

    expect(calls.spans[0].finished).toEqual(['error']);
    expect(calls.captureException).toHaveLength(1);
    expect(calls.captureException[0].error.message).toBe('nav-failed');

    svc.ngOnDestroy();
  });

  it('is a no-op when no Router is available (optional peer)', () => {
    const svc = new TraceService(null);
    expect(calls.spans).toHaveLength(0);
    svc.ngOnDestroy();
  });
});

describe('TraceDirective', () => {
  it('opens a ui.angular.init span on ngOnInit and finishes it on ngAfterViewInit', () => {
    const dir = new TraceDirective();
    dir.componentName = 'checkout';

    dir.ngOnInit();
    expect(calls.spans).toHaveLength(1);
    expect(calls.spans[0].op).toBe('ui.angular.init');
    expect(calls.spans[0].options.description).toBe('checkout');

    dir.ngAfterViewInit();
    expect(calls.spans[0].finished).toEqual(['ok']);
  });
});

describe('lifecycle decorators', () => {
  it('TraceClassDecorator opens/finishes a span across init lifecycle', () => {
    @TraceClassDecorator({ name: 'WidgetComponent' })
    class WidgetComponent {
      onInitRan = false;
      afterViewRan = false;
      ngOnInit() {
        this.onInitRan = true;
      }
      ngAfterViewInit() {
        this.afterViewRan = true;
      }
    }

    const c = new WidgetComponent();
    (c as unknown as { ngOnInit: () => void }).ngOnInit();
    expect(c.onInitRan).toBe(true);
    expect(calls.spans).toHaveLength(1);
    expect(calls.spans[0].op).toBe('ui.angular.init');
    expect(calls.spans[0].options.description).toBe('WidgetComponent');

    (c as unknown as { ngAfterViewInit: () => void }).ngAfterViewInit();
    expect(c.afterViewRan).toBe(true);
    expect(calls.spans[0].finished).toEqual(['ok']);
  });

  it('TraceMethodDecorator wraps a single lifecycle method with a span', () => {
    class Svc {
      ran = false;
      @TraceMethodDecorator({ name: 'Svc.ngOnInit' })
      ngOnInit() {
        this.ran = true;
      }
    }

    const s = new Svc();
    s.ngOnInit();
    expect(s.ran).toBe(true);
    expect(calls.spans).toHaveLength(1);
    expect(calls.spans[0].op).toBe('ui.angular.ngOnInit');
    expect(calls.spans[0].finished).toEqual(['ok']);
  });
});

describe('appInitializerFactory (NgModule path)', () => {
  it('returns a function that initialises the SDK with the given config', () => {
    const fn = appInitializerFactory(
      { apiKey: 'ask_module' },
      // TraceService is injected only to force construction; pass a stub.
      {} as never,
    );
    fn();
    expect(calls.init).toHaveLength(1);
    expect(calls.init[0].apiKey).toBe('ask_module');
    expect(calls.init[0].sdkName).toBe('allstak-angular');
  });
});

describe('provideAllStak (standalone) auto-wires router instrumentation', () => {
  it('runs init via an ENVIRONMENT_INITIALIZER', () => {
    const providers = flattenProviders(provideAllStak({ apiKey: 'ask_std' }));
    const envInit = providers.filter(
      (p): p is { provide: unknown; useValue: () => void } =>
        !!p &&
        typeof p === 'object' &&
        (p as { provide?: unknown }).provide === ENVIRONMENT_INITIALIZER,
    );
    expect(envInit).toHaveLength(1);
    envInit[0].useValue();
    expect(calls.init).toHaveLength(1);
    expect(calls.init[0].apiKey).toBe('ask_std');
    expect(calls.init[0].sdkName).toBe('allstak-angular');
  });

  it('registers TraceService + an APP_INITIALIZER by default (router fold-in)', () => {
    const providers = flattenProviders(provideAllStak({ apiKey: 'ask_std' }));
    expect(providers).toContain(TraceService);
    expect(appInitializerProviders(providers)).toHaveLength(1);
  });

  it('the folded-in APP_INITIALIZER force-instantiates TraceService', () => {
    const providers = flattenProviders(provideAllStak({ apiKey: 'ask_std' }));
    const appInit = appInitializerProviders(providers)[0];
    expect(appInit).toBeDefined();

    const requested: unknown[] = [];
    injectHook.fn = (token) => {
      requested.push(token);
      // Resolve TraceService to a real, router-wired instance so we can prove
      // the navigation subscription becomes live as a result of bootstrap.
      return new TraceService(null);
    };

    // Running the factory must call inject(TraceService) exactly once.
    const result = appInit.useFactory!();
    expect(requested).toEqual([TraceService]);
    // The factory itself returns a no-op initializer.
    expect(typeof result).toBe('function');
    expect(result()).toBeUndefined();
  });

  it('force-instantiating TraceService makes navigation spans fire automatically', async () => {
    const { Subject } = await import('rxjs');
    const { NavigationStart, NavigationEnd } = await import('@angular/router');

    const events = new Subject<unknown>();
    const router = { events } as never;

    const providers = flattenProviders(provideAllStak({ apiKey: 'ask_std' }));
    const appInit = appInitializerProviders(providers)[0];

    // Simulate Angular resolving TraceService during bootstrap with a Router.
    let svc: TraceService | null = null;
    injectHook.fn = () => (svc = new TraceService(router));
    appInit.useFactory!();

    // Without any per-route developer code, a navigation now opens a span.
    events.next(new NavigationStart(1, '/orders'));
    expect(calls.spans).toHaveLength(1);
    expect(calls.spans[0].op).toBe('navigation');
    expect(calls.addBreadcrumb[0].type).toBe('navigation');

    events.next(new NavigationEnd(1, '/orders', '/orders'));
    expect(calls.spans[0].finished).toEqual(['ok']);

    svc!.ngOnDestroy();
  });

  it('omits router instrumentation when { router: false }', () => {
    const providers = flattenProviders(
      provideAllStak({ apiKey: 'ask_std' }, { router: false }),
    );
    expect(providers).not.toContain(TraceService);
    expect(appInitializerProviders(providers)).toHaveLength(0);
    // init is still wired.
    expect(
      hasProvideToken(providers, ENVIRONMENT_INITIALIZER),
    ).toBe(true);
  });

  it('still keeps router instrumentation when { router: true } is explicit', () => {
    const providers = flattenProviders(
      provideAllStak({ apiKey: 'ask_std' }, { router: true }),
    );
    expect(providers).toContain(TraceService);
    expect(appInitializerProviders(providers)).toHaveLength(1);
  });

  it('provideAllStakRouterInstrumentation remains exported and force-instantiates TraceService', () => {
    const providers = flattenProviders(provideAllStakRouterInstrumentation());
    expect(providers).toContain(TraceService);

    const appInit = appInitializerProviders(providers)[0];
    expect(appInit).toBeDefined();

    const requested: unknown[] = [];
    injectHook.fn = (token) => {
      requested.push(token);
      return new TraceService(null);
    };
    appInit.useFactory!();
    expect(requested).toEqual([TraceService]);
  });
});
