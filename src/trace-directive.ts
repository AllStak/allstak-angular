import {
  Directive,
  Input,
  OnInit,
  AfterViewInit,
} from '@angular/core';
import { AllStak } from '@allstak/js';
import type { Span } from '@allstak/js';

/**
 * `[trace]` template directive for component render timing.
 *
 *   <app-checkout trace="checkout"></app-checkout>
 *
 * Opens a `ui.angular.init` span when the host component initialises
 * (`ngOnInit`) and finishes it once the component's view has been fully
 * initialised (`ngAfterViewInit`). The span is named after the directive's
 * `trace` value — required, because component class names are not reliable in
 * minified production builds.
 *
 * Standalone components import the directive directly; module-based apps get
 * it via {@link AllStakTraceModule}.
 */
@Directive({
  selector: '[trace]',
  standalone: true,
})
export class TraceDirective implements OnInit, AfterViewInit {
  /**
   * Human-readable name for the traced component. Used as the span
   * description. Required so spans stay meaningful after minification.
   */
  @Input('trace') componentName = '';

  private span: Span | null = null;

  ngOnInit(): void {
    const name = this.componentName || 'unnamed';
    try {
      this.span = AllStak.startSpan('ui.angular.init', {
        op: 'ui.angular.init',
        description: name,
        attributes: {
          'allstak.origin': 'auto.ui.angular',
          'angular.component': name,
        },
      });
    } catch {
      // Never let render tracing break a component.
    }
  }

  ngAfterViewInit(): void {
    try {
      this.span?.finish('ok');
    } catch {
      // ignore — span may already be finished
    } finally {
      this.span = null;
    }
  }
}
