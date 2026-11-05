# Changelog

## 1.0.0

- Added deterministic persisted account selection and resumable review jobs.
- Added dedicated native Chrome profiles with app/profile locking and durable
  uncertain-ownership markers.
- Added manual identity, URL confirmation, save, skip, pause, clipboard, and
  recovery workflows through Tk and terminal controllers.
- Added optional, separately installed YouTube OAuth and exact-action API
  diagnostics with keyring storage and non-replayed unknown write outcomes.
- Added read-only system diagnostics, SQLite integrity/concurrency hardening,
  privacy-safe rotating logs, offline fault-injection coverage, a static safety
  guard, and scoped Python CI.
- Hardened diagnostics to reject empty, old, incomplete, and corrupt schemas;
  enforced mode 0600 after every log rollover; surfaced persisted launch and
  closure failures in CLI output; and expanded static-guard bypass tests.

V1 intentionally excludes scraping, browser-control automation, automatic
engagement, feed reconstruction, network rotation/evasion, mandatory AI, and
web/runtime services.
