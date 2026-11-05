# Social Video Research Controller

- This app is a standalone Python 3.11+ local macOS tool; do not add it to the
  Node workspace.
- Keep the browser-only runtime standard-library-only. Optional Google
  integrations and OS keyring support stay behind the `youtube` project extra
  and lazy imports.
- `config.py` owns safe configuration validation, `urls.py` owns strict URL
  allowlisting, `storage.py` owns SQLite schema/transactions, and `planner.py`
  owns account selection and persisted run order.
- M2 account registry/onboarding/doctor behavior lives in `accounts.py`;
  allowlisted native Chrome launch/session ownership lives in `browser.py`;
  POSIX app-owned profile locks live in `locks.py`.
- M3 persisted review transitions and the single-controller application lock
  live in `review.py`; Tkinter and continuous CLI adapters live in `views.py`.
  Keep orchestration UI-independent and inject launch, closure confirmation,
  clipboard, and clock behavior in tests.
- M4 confirmed current-URL capture lives in `review.py`; the injectable,
  best-effort Chrome AppleScript detector lives in `detection.py`. Candidates
  are untrusted and transient until strict parsing and explicit confirmation
  bind them to the active job/account. Manual paste must remain available.
- M5 provider-neutral OAuth/action orchestration lives in `youtube.py`; lazy
  Google OAuth, YouTube Data API, and keyring adapters live in
  `youtube_google.py`. Inject OAuth, credentials, gateway, approval, browser,
  dependencies in tests; all tests must remain offline.
- M6 read-only whole-app checks live in `diagnostics.py`; rotating privacy-safe
  local logging lives in `logging_config.py`. `scripts/static_guard.py` protects
  the standard-library core and sample configuration, including straightforward
  dynamic-import bypasses; keep CI offline. Doctor accepts only the exact
  current schema and complete required table set. Active and rotated logs must
  remain mode 0600.
- OAuth secrets and tokens live only in the OS keyring. SQLite stores an opaque
  `oauth_ref`, scopes, verified channel ID, status, and timestamps. Every write
  requires an exact approval, persists intent first, and records ambiguous
  transport results as `UNKNOWN` without retry.
- Reply approval requires a bounded read-only parent-comment lookup that follows
  `parentId` to the authoritative top-level `videoId`, with cycle/missing
  refusal, before any approval, intent, or write.
- `initialize --config PATH` atomically installs the validated non-secret source
  at `<data-directory>/config.json` (0600); commands default to that canonical
  file while explicit `--config` is an alternate-file override.
- Instagram/TikTok saves are capped by `short_form.maximum_per_account` (2–5)
  only when listed in `short_form.enabled_platforms`; disabled platforms are
  seed-only. Ordinals are transactional and gap-free. The confirmed seed must
  be saved first as ordinal 1. YouTube confirms and saves only its seed. Resume may reopen the
  latest saved direct short-form URL and must align candidate display with that
  launched URL without changing the persisted seed or selected order.
- `accounts doctor` is observational and point-in-time: do not initialize
  persistence or create/chmod lock files. Busy checks open only an existing app
  lock and use a brief nonblocking shared probe.
- Account profiles must remain at
  `chrome-profiles/<platform>/<account_id>` beneath the configured data
  directory. Never target a personal Chrome user-data directory or manipulate
  Chrome-owned lock files.
- Imported accounts default missing onboarding to false and missing auth to
  unknown. IDs and profile refs must match the onboarding-safe canonical
  layout; ready onboarded accounts require a nonempty verified identity.
- Direct TikTok video URLs stay offline. Short-share URLs require at most five
  GET-style redirect probes that never read bodies, join relative `Location`
  values, and validate HTTPS, origin restrictions, TikTok hosts, and public DNS
  addresses at every hop before returning a direct URL.
- Onboarding and identity verification remain manual. Never prompt for or
  persist passwords, OTP/MFA material, cookies, or tokens.
- Launcher exit or termination never proves profile closure. Keep the app lock
  until the user explicitly confirms the dedicated profile window is closed.
  Every launch also owns `.avoca-profile-ownership.json`; interruption leaves
  it in place so later launches remain blocked after the POSIX lock disappears.
  Only normal confirmed close or `accounts confirm-closed ACCOUNT_ID` after an
  explicit user affirmation may remove that account's marker.
- A review may open only the current saved-order job at its own canonical seed
  URL. `REVIEW_COMPLETED` records review only and never implies like, comment,
  follow, or subscription. `Next`, `Skip`, and `Pause` must checkpoint before
  requesting confirmed closure; never open another profile while closure is
  uncertain.
- Resume must use persisted order without random selection and reconcile stale
  `OPENING`, `IN_REVIEW`, and `PAUSED` jobs to interrupted `PENDING` work.
  Preserve `REAUTH_REQUIRED`, `WRONG_ACCOUNT`, and `FAILED` until an explicit
  retry; skip them while advancing/resuming, retain their counts, and expose
  deliberate all-run and job-specific retry options rather than silently
  resetting them. A delayed successful closure retry advances immediately in
  the same CLI/Tk session.
- A checkpointed terminal action does not authorize controller exit. When
  closure confirmation is refused, keep the current session, controller UI,
  application lock, profile lock, and durable ownership marker alive so the
  same action can retry closure.
- Import Tkinter lazily and route window-manager close through Pause/confirmed
  profile closure. Keep shortcuts window-local. AppleScript may only read the
  active Chrome tab URL; never automate platform controls or scrape playback,
  watch-time, or feed data. Keep YouTube API work inside the optional M5
  exact-action boundary.
  Native Control-C remains text copy; use `TkClipboard` for Tk copy actions and
  report clipboard failures in the active view.
- Add behavior through red-green-refactor tests under `tests/`. Run
  `PYTHONPATH=. python3 -m unittest discover -v`.
- Do not add browser automation, scraping, AI analysis, automatic/batched
  engagement, network rotation, or broad process termination. YouTube API
  calls are permitted only through the optional M5 exact-action boundary.
