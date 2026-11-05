# Social Video Research Controller

This is a local Python 3.11+ controller for safe account onboarding, isolated
native Chrome profiles, configuration and URL validation, SQLite persistence,
deterministic run planning, manual review workflows, and optional exact-action
YouTube API diagnostics. It intentionally contains no scraping, engagement
automation, browser-control automation, AI analysis, VPN control, or Playwright. Optional
AppleScript detection only reads Chrome's active-tab URL as an untrusted
candidate; manual paste and explicit confirmation remain authoritative.

New to this application? Start with [GETTING_STARTED.md](GETTING_STARTED.md),
a step-by-step walkthrough from installation to a first review session. This
file is the reference manual.

## Isolated installation and configuration

From this directory:

```bash
python3.11 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -e .
cp config.example.json ./local-config.json
social-video-research-controller initialize \
  --data-directory ./local-data --config ./local-config.json
```

`python main.py ...` remains supported for source checkouts. The installed
`social-video-research-controller` command is the packaged entry point. Install
`.[youtube]` only for optional YouTube API diagnostics, or `.[dev]` for tests.
Never put credentials into config files.

`initialize --config PATH` validates the non-secret source and atomically
installs it as `<data-directory>/config.json` with mode 0600. All later
commands use that canonical file by default. `--config PATH` remains available
on later commands as an explicit alternate-file override; it does not replace
the canonical file. The default data directory is
`~/Library/Application Support/Avoca Social Video Research`.
Initialization synchronizes the JSON `accounts` registry into SQLite. Accounts
removed from the registry are disabled rather than deleted so existing run
history remains valid.

## Account onboarding

Onboard a platform account with a dedicated Chrome user-data directory:

```bash
python3 main.py accounts add youtube --data-directory ./local-data
python3 main.py accounts add instagram --data-directory ./local-data
python3 main.py accounts add tiktok --data-directory ./local-data
```

The flow asks only for a stable local ID, optional label, and the visible
handle/channel identity after you authenticate manually. It never asks for or
stores credentials, cookies, OTPs, or tokens. Profiles are isolated beneath
`data/chrome-profiles/<platform>/<account_id>` and protected by an app-owned
POSIX lock. The default browser binary is the standard absolute macOS Google
Chrome path; override it with `--chrome-executable /absolute/path` or
`browser.chrome_executable` in the JSON config.

Inspect account readiness without launching Chrome or mutating state:

```bash
python3 main.py accounts doctor --data-directory ./local-data
```

Doctor is a point-in-time diagnostic. It does not create the data directory,
open SQLite, write/chmod app lock files, or take an exclusive profile lock. If
an app lock file already exists, doctor briefly uses a nonblocking shared probe
to observe whether an exclusive owner currently holds it. A durable uncertain-
ownership marker also reports busy.

Mark an account for recovery without interactive input:

```bash
python3 main.py accounts set-auth creator reauthentication-required \
  --data-directory ./local-data
```

The browser session owns only its exact launcher process and app lock. A
launcher exit or termination does not prove all Chrome child processes and
windows closed, so successful launches always require explicit manual closure
confirmation before releasing the profile lock. Ordinary `no` responses keep
the prompt and lock active. Each launch also creates an app-owned durable
marker so EOF, interruption, or controller teardown continues to block that
profile after the POSIX lock disappears. Cancelled, unonboarded accounts can
retry the same ID/profile; platform/profile rebinding remains prohibited.

After manually verifying that the exact dedicated profile window is closed,
clear only that account's app-owned uncertain-ownership marker:

```bash
python3 main.py accounts confirm-closed creator \
  --data-directory ./local-data
```

The command requires an explicit `yes`, then verifies that neither the profile
app lock nor the review-controller lock is actively owned before clearing the
marker. It does not inspect or terminate Chrome processes and never touches
Chrome-owned lock files.

Registry updates atomically replace the JSON config and synchronize SQLite. If
SQLite synchronization fails, the previous JSON bytes are restored so the two
stores remain aligned.

## Daily review

Create a persisted run with one or more platform seed URLs:

```bash
python3 main.py run \
  --youtube 'https://www.youtube.com/watch?v=VIDEO_ID' \
  --instagram 'https://www.instagram.com/reel/SHORTCODE/' \
  --tiktok 'https://www.tiktok.com/@creator/video/VIDEO_ID'
```

Add `--cli` for the terminal review view. The default is a floating Tkinter
controller; if Tkinter cannot start, rerun explicitly with `--cli`. The
controller displays and opens only one selected account at a time. It requires
manual visible-identity confirmation before review and explicit confirmation
that the dedicated Chrome window is closed before another profile opens.

The review actions are:

- **Detect URL**: best-effort reads the active Chrome tab. Permission, timeout,
  missing-window, and other failures are recoverable and leave paste available.
- **Edit/Paste**: sets an untrusted candidate after strict platform URL parsing.
- **Confirm**: explicitly binds the candidate to the displayed account/job and
  persists the current best-effort confirmed URL.
- **Save Video**: saves only the confirmed candidate, idempotently, with an
  optional note.
- **Comment Draft / Copy**: copies only text entered by the user. It never fills
  or submits a platform comment.
- **Next**: records review completion, which does not imply any engagement.
- **Skip**: records an optional reason without changing earlier work.
- **Pause**: checkpoints the current account for deterministic resume.

Instagram and TikTok platforms listed in `short_form.enabled_platforms` support
2–5 manually browsed videos per account, including the seed (default 3).
Disabled short-form platforms and YouTube are seed-only. Confirm and save the
seed first so it remains ordinal 1; feed saves then receive stable sequential
ordinals, and duplicates do not consume an ordinal. The controller never
scrolls, swipes, clicks platform controls, or collects
playback/watch-time/feed data. On short-form resume, the candidate display
matches the latest saved direct video actually reopened while the original seed
and persisted account order remain unchanged; a confirmed but unsaved URL is
not presented as reopened.

Direct TikTok video URLs are parsed offline. Documented TikTok short-share URLs
are resolved through at most five GET-style redirect probes that never read
response bodies. Relative `Location` values are joined to the current URL, and
HTTPS, credentials/port restrictions, the TikTok host allowlist, and public DNS
addresses are validated on every hop. An unresolved or unsafe short link is
rejected and never launched.

Pause, Next, Skip, identity blocking, and review cancellation never release a
profile merely because an action was checkpointed. If window-closure
confirmation is refused, the same CLI/Tk controller stays active and offers a
closure retry while retaining the application lock and durable ownership
marker. Tk exits only after confirmed closure.
Closing the Tk window through the window manager follows the same Pause and
confirmed-closure path; it cannot release the application lock while a profile
remains open.

Resume or inspect a saved run without rerolling account order:

```bash
python3 main.py resume --last
python3 main.py resume RUN_ID --cli
python3 main.py status --last
python3 main.py status RUN_ID
```

An OS application lock permits one active controller. Per-profile POSIX locks
and durable uncertain-ownership markers remain authoritative: a crash or
unconfirmed closure never permits the next account to open. Resume reconciles
interrupted `OPENING`/`IN_REVIEW` work to pending and warns that manual actions
may already have happened. That warning is emitted only when reconciliation
actually changed a job. `REAUTH_REQUIRED`, `WRONG_ACCOUNT`, and `FAILED` remain
visible in status while later pending jobs continue. Resume skips those
persisted blocked jobs and retains their counts. Use `resume RUN_ID
--retry-blocked` (or `--last --retry-blocked`) for a deliberate retry; blocked
jobs are never silently reset. CLI review and `status` output include the
persisted failure detail; identity failures say directly when profile closure
is still required. A delayed successful closure retry immediately advances in
the same CLI/Tk session. Use `--retry-blocked-job JOB_ID` for a specific job;
the all-blocked option remains supported.

## Optional YouTube OAuth/API diagnostics

Normal `run`, `resume`, account onboarding, and browser-only review require no
Google package, Google Cloud project, OAuth setup, or keyring package. Install
the optional integration only when needed:

```bash
python3 -m pip install -e '.[youtube]'
```

In Google Cloud, enable YouTube Data API v3, configure the OAuth consent screen,
and create a **Desktop app** OAuth client. Keep the downloaded client JSON
outside this source tree and pass its path only at runtime. Apps left in Google
OAuth testing mode may issue short-lived grants; users can also revoke access
at any time, in which case the controller reports reauthorization required.

Authorize one already registered, ready YouTube account:

```bash
python3 main.py youtube oauth --account creator \
  --client-json ~/private/youtube-desktop-client.json --capability read
python3 main.py youtube reauthorize --account creator \
  --client-json ~/private/youtube-desktop-client.json --capability write
python3 main.py youtube status --account creator
```

Read access requests only the YouTube read-only scope. Write access requests
the scope needed for comments and ratings. The authenticated channel ID/title
must be explicitly confirmed on first authorization and must exactly match on
reauthorization. Refresh tokens and client token metadata are stored only in
the OS keyring. Config and SQLite store only an opaque keyring reference,
scopes, verified channel ID, status, and timestamps.
Only scopes actually granted by Google are stored, and authorization fails if
the required requested scope was not granted. Stored scopes are enforced for
every action: a read-only authorization cannot
comment, reply, rate, or restore a rating and must be reauthorized for write.

Every write requires a unique caller-supplied request ID and an approval prompt
showing the exact account, verified channel, target, and text/rating:

```bash
python3 main.py youtube comment --account creator --video 'https://youtu.be/abc_123' \
  --text 'Exact comment' --request-id ticket-123-comment-1
python3 main.py youtube reply --account creator --video 'https://youtu.be/abc_123' \
  --parent Ugkx_parent --text 'Exact reply' --request-id ticket-123-reply-1
python3 main.py youtube get-rating --account creator \
  --video 'https://youtu.be/abc_123'
python3 main.py youtube test-rating --account creator \
  --video 'https://youtu.be/abc_123' --rating like \
  --request-id ticket-123-rating-1 --observe-browser --offer-restore
```

Before reply approval, the controller reads the authoritative parent comment
and verifies that its YouTube `videoId` exactly matches `--video`. If a reply
omits `videoId`, the lookup follows a bounded chain of `parentId` links to the
authoritative top-level comment. Missing, cyclic, or mismatched parents create
no approval, intent, or write; the approval display includes the verified
parent/video relationship.

Write intent is persisted before the API call. Timeouts, socket/TLS failures,
Google transport failures, and uncertain HTTP 408/429/5xx write outcomes are
recorded as `UNKNOWN` and never retried automatically; inspect the account
before choosing a new request ID. Definitive 4xx responses are recorded as
failed. Reusing a request ID is refused without replay. Rating restoration
requires a second explicit approval.

The rating command is a one-account, one-video diagnostic. YouTube documents
that `videos.rate` does not update official like/dislike counts, so it cannot
prove count behavior or recommendation equivalence. Declining rating approval
creates no intent or write. Opening the same video in the account's dedicated
native Chrome profile is optional; manual observation notes are persisted on
the rating action and printed by the CLI. Native manual engagement and API
diagnostics are distinct; API features are never part of normal review runs.

## Test

The runtime uses only the standard library. Run the tests without installing
dependencies:

```bash
PYTHONPATH=. python3 -m unittest discover -v
```

For pytest-based development, install the optional development extra:

```bash
python3 -m pip install -e '.[dev]'
pytest
```

Google API and keyring dependencies are isolated in the `youtube` extra and are
not part of the browser-only runtime installation. Tests use injected offline
fakes and never call Google.

CI runs unittest and pytest on Python 3.11 and 3.13, compiles all Python,
smoke-tests both CLI entry paths, and runs the static safety guard. Locally:

```bash
PYTHONPATH=. python3 -m unittest discover -v
pytest -q
python3 -m compileall -q main.py social_video_research_controller tests scripts
python3 scripts/static_guard.py
```

## Pause, resume, recovery, and diagnostics

Use **Pause** before stopping work. The checkpoint is durable before closure is
requested. If closure confirmation is declined, retry closure in the same
controller; do not start another controller. After a crash, close the exact
dedicated Chrome window manually, run `doctor`, and use `accounts
confirm-closed` only if an uncertain ownership marker remains. Never delete
lock or marker files by hand. Resume with `resume --last`; stale opening,
in-review, and paused jobs reconcile once to interrupted pending work.
Reauthentication, wrong identity, failed launch, revoked OAuth, and unknown API
writes remain explicit until a human chooses a retry or recovery action.

Run the complete read-only diagnostic before first use and after failures:

```bash
social-video-research-controller doctor \
  --data-directory ./local-data --config ./local-config.json
social-video-research-controller accounts doctor \
  --data-directory ./local-data --config ./local-config.json
```

`doctor` checks Python and Tk availability, Chrome, config/data permissions,
the exact current SQLite schema version, all required tables, database
integrity, app/profile ownership evidence, AppleScript availability, and
optional YouTube/keyring packages. Old, empty, incomplete, or corrupt databases
are blocking failures with migration/initialize recovery guidance. The check is
read-only: it does not migrate or initialize SQLite, launch Chrome, run
AppleScript, read credentials, or clear ownership. `FAIL` results produce a
nonzero exit; `WARN` results identify optional or recoverable limitations.

Rotating logs are stored under `<data-directory>/logs`. The active file and
every rotated backup are forced to mode 0600 after open and rollover,
independent of the process umask. They contain identifiers, state transitions,
and exception class names. They omit credentials, cookies, OAuth material,
drafts, comments, notes, and full IP addresses.

## Privacy, data handling, and network model

Dedicated profiles isolate platform sessions from each other; they do not make
the operator anonymous. The default is the host's normal home or office
network. A manually selected VPN is optional, but this app provides no proxy,
rotation, geolocation, anonymity, anti-detection, or evasion guarantee.

The data directory contains account labels/identities, run history, URLs,
notes, SQLite state, logs, and Chrome profile session data. Treat the entire
directory as sensitive: keep it on an encrypted local disk, restrict filesystem
access, and use an encrypted backup if needed. Restoring a backup may restore
stale ownership evidence; run `doctor` and verify all profile windows before
recovery. OAuth credentials remain in the OS keyring and are not included in a
data-directory backup.

## Known limitations

- AppleScript sees only Google Chrome's active tab in its front window. The
  wrong front window, permission denial, timeout, or non-video page requires
  manual paste and explicit confirmation.
- A Chrome launcher PID does not prove ownership of all child windows or prove
  that a profile closed. Human closure confirmation and the durable marker are
  authoritative.
- Instagram/TikTok short-form history is reconstructed only from explicitly
  confirmed saves. The app does not inspect or reproduce a platform feed.
- YouTube rating reads/writes are single-account diagnostics. Official counts
  may not change, and no result establishes recommendation-system equivalence.

## Manual acceptance checklist

These checks require a human and are intentionally excluded from headless CI:

1. Create the isolated venv, install core only, initialize from
   `config.example.json`, and run `doctor`.
2. Onboard one test account per platform in dedicated profiles; verify no
   personal Chrome profile is opened.
3. Exercise Tk focus, optional topmost behavior, local shortcuts, clipboard,
   window-manager close, Pause, closure refusal, retry, crash recovery, wrong
   identity, reauthentication, and manual close.
4. Exercise AppleScript with the intended Chrome window, an unrelated front
   window, denied Automation permission, a non-video page, and manual fallback.
5. Confirm and save a seed and short-form feed item, then resume and verify the
   latest saved direct URL opens without changing the seed.
6. If optional YouTube testing is approved, verify exact channel
   identity/scopes, comment/reply approval, revoked credentials,
   ambiguous-write recovery, and one-account rating/restore behavior. Never use
   production accounts or live writes for automated acceptance.
