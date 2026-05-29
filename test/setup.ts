// Load the Angular JIT compiler before any Angular package is evaluated.
//
// Angular's published packages (@angular/common, @angular/router, etc.) ship
// in *partial* Ivy compilation mode and rely on the Angular Linker (an AOT
// build step) OR a JIT compiler fallback. Vitest runs raw, unlinked sources,
// so we make the JIT compiler available up front. This is test-only scaffolding
// and never ships in the library bundle.
import '@angular/compiler';
