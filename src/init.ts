import { AllStak } from '@allstak/js';
import type { AllStakConfig } from '@allstak/js';
import { SDK_NAME, SDK_VERSION } from './version';

/**
 * The core client instance returned by `AllStak.init`. `@allstak/js` does
 * not export the `AllStakClient` class by name, so we derive the type from
 * the value. This keeps the emitted declaration referential (no inlining of
 * the core class's private members, which would trip TS4094).
 */
export type AllStakClientInstance = ReturnType<typeof AllStak.init>;

/**
 * Initialize the AllStak SDK for an Angular application.
 *
 * This is a thin shim over `AllStak.init` from `@allstak/js` that stamps the
 * wrapper identity (`sdkName: 'allstak-angular'`, `sdkVersion`) so the backend
 * can tell Angular traffic apart from plain JS traffic. Everything else —
 * buffering, sampling, session health, offline queue, PII scrubbing — is
 * delegated to the underlying core client.
 *
 * Call this once at app boot in `main.ts`, BEFORE `bootstrapApplication(...)`
 * (standalone) or `platformBrowserDynamic().bootstrapModule(...)` (NgModule),
 * so the global `ErrorHandler` and router instrumentation see a live client:
 *
 *   import { init } from '@allstak/angular';
 *
 *   init({
 *     apiKey: environment.allstakApiKey,
 *     environment: environment.production ? 'production' : 'development',
 *   });
 *
 *   bootstrapApplication(AppComponent, appConfig);
 */
export function init(config: AllStakConfig): AllStakClientInstance {
  return AllStak.init({
    ...config,
    sdkName: config.sdkName ?? SDK_NAME,
    sdkVersion: config.sdkVersion ?? SDK_VERSION,
  });
}
