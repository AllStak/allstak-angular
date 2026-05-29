import { Injectable, OnDestroy, Optional } from '@angular/core';
import {
  Router,
  NavigationStart,
  NavigationEnd,
  NavigationCancel,
  NavigationError,
} from '@angular/router';
import type { Event as RouterEvent } from '@angular/router';
import type { Subscription } from 'rxjs';
import { AllStak } from '@allstak/js';
import type { Span } from '@allstak/js';

/**
 * Router-aware navigation instrumentation.
 *
 * `TraceService` subscribes to Angular `Router` events and opens a
 * `navigation` span per route change — `NavigationStart` opens it,
 * `NavigationEnd` finishes it `ok`, and `NavigationCancel` / `NavigationError`
 * finish it `error`. A navigation breadcrumb is recorded alongside each span.
 *
 * Because Angular only constructs a service when something injects it, the
 * service must be *force-instantiated* for its Router subscription to run.
 * Use {@link provideAllStakRouterInstrumentation} (standalone) or inject it in
 * your `AppComponent` constructor (NgModule) — see those helpers for wiring.
 *
 * `Router` is `@Optional()` so apps without `@angular/router` (which is an
 * optional peer dependency) can still construct the service without error; it
 * simply becomes a no-op.
 */
@Injectable({ providedIn: 'root' })
export class TraceService implements OnDestroy {
  private activeNavSpan: Span | null = null;
  private readonly subscription: Subscription | null = null;

  constructor(@Optional() private readonly router: Router | null) {
    if (!this.router) return;
    this.subscription = this.router.events.subscribe((event: RouterEvent) => {
      this.handleEvent(event);
    });
  }

  private handleEvent(event: RouterEvent): void {
    try {
      if (event instanceof NavigationStart) {
        this.onNavigationStart(event.url);
      } else if (event instanceof NavigationEnd) {
        this.finishActive('ok');
      } else if (
        event instanceof NavigationCancel ||
        event instanceof NavigationError
      ) {
        this.finishActive('error');
        if (event instanceof NavigationError) {
          AllStak.captureException(
            event.error instanceof Error
              ? event.error
              : new Error(String(event.error)),
            { framework: 'angular', source: '@angular/router' },
          );
        }
      }
    } catch {
      // ignore — never block navigation on observability errors
    }
  }

  private onNavigationStart(url: string): void {
    // A new navigation supersedes any span still open from a redirect chain.
    this.finishActive('ok');

    AllStak.addBreadcrumb({
      type: 'navigation',
      message: url,
      level: 'info',
      data: { url },
    });

    this.activeNavSpan = AllStak.startSpan('navigation', {
      op: 'navigation',
      description: url,
      attributes: {
        'allstak.origin': 'auto.navigation.angular',
        'route.url': url,
      },
    });
  }

  private finishActive(status: 'ok' | 'error'): void {
    if (!this.activeNavSpan) return;
    try {
      this.activeNavSpan.finish(status);
    } catch {
      // ignore — span may already be finished
    } finally {
      this.activeNavSpan = null;
    }
  }

  ngOnDestroy(): void {
    this.subscription?.unsubscribe();
    this.finishActive('ok');
  }
}
