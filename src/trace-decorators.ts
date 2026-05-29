import { AllStak } from '@allstak/js';
import type { Span } from '@allstak/js';

/**
 * Options for {@link TraceClassDecorator} / {@link TraceMethodDecorator}.
 *
 * `name` is required because Angular component/class names are mangled in
 * minified production builds — the span would otherwise be unidentifiable.
 */
export interface TraceDecoratorOptions {
  name: string;
}

/**
 * Class decorator that instruments a component's init lifecycle. Wraps
 * `ngOnInit` so a `ui.angular.init` span is opened on init and finished on
 * `ngAfterViewInit` (or immediately after `ngOnInit` if the component has no
 * `ngAfterViewInit`).
 *
 *   @TraceClassDecorator({ name: 'CheckoutComponent' })
 *   @Component({ ... })
 *   export class CheckoutComponent implements OnInit {}
 */
export function TraceClassDecorator(options: TraceDecoratorOptions) {
  return function <T extends { new (...args: any[]): object }>(target: T): T {
    const proto = target.prototype as Record<string, unknown> & {
      ngOnInit?: () => void;
      ngAfterViewInit?: () => void;
    };
    const SPAN_KEY = '__allstak_trace_class_span__';
    const originalOnInit = proto.ngOnInit;
    const originalAfterViewInit = proto.ngAfterViewInit;

    proto.ngOnInit = function (this: Record<string, unknown>) {
      try {
        this[SPAN_KEY] = AllStak.startSpan('ui.angular.init', {
          op: 'ui.angular.init',
          description: options.name,
          attributes: {
            'allstak.origin': 'auto.ui.angular',
            'angular.component': options.name,
          },
        });
      } catch {
        // ignore
      }
      originalOnInit?.call(this);
      // If there is no ngAfterViewInit, close the span right after init.
      if (!originalAfterViewInit && !proto.ngAfterViewInit) {
        finishSpan(this[SPAN_KEY]);
        this[SPAN_KEY] = undefined;
      }
    };

    proto.ngAfterViewInit = function (this: Record<string, unknown>) {
      originalAfterViewInit?.call(this);
      finishSpan(this[SPAN_KEY]);
      this[SPAN_KEY] = undefined;
    };

    return target;
  };
}

/** Alias matching the parity naming. */
export const TraceClass = TraceClassDecorator;

/**
 * Method decorator emitting a point-in-time `ui.angular.[hook]` span around a
 * single lifecycle method (e.g. `ngOnInit`, `ngOnChanges`, `ngAfterViewInit`).
 *
 *   class Foo {
 *     @TraceMethodDecorator({ name: 'Foo.ngOnInit' })
 *     ngOnInit() {}
 *   }
 */
export function TraceMethodDecorator(options: TraceDecoratorOptions) {
  return function (
    _target: object,
    propertyKey: string,
    descriptor: PropertyDescriptor,
  ): PropertyDescriptor {
    const original = descriptor.value as ((...args: unknown[]) => unknown) | undefined;
    descriptor.value = function (this: unknown, ...args: unknown[]) {
      let span: Span | null = null;
      try {
        span = AllStak.startSpan(`ui.angular.${propertyKey}`, {
          op: `ui.angular.${propertyKey}`,
          description: options.name,
          attributes: {
            'allstak.origin': 'auto.ui.angular',
            'angular.hook': propertyKey,
          },
        });
      } catch {
        // ignore
      }
      try {
        return original?.apply(this, args);
      } finally {
        finishSpan(span ?? undefined);
      }
    };
    return descriptor;
  };
}

/** Alias matching the parity naming. */
export const TraceMethod = TraceMethodDecorator;

function finishSpan(span: unknown): void {
  try {
    (span as Span | undefined)?.finish('ok');
  } catch {
    // ignore — span may already be finished
  }
}
