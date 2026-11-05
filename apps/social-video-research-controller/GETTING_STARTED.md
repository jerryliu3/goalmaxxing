# Getting Started (beginner walkthrough)

This guide assumes you have never used this application, and that you are only
somewhat comfortable with the macOS Terminal. Follow it top to bottom once.
`README.md` is the reference manual for everything described here; this file is
the tutorial.

## 1. What this application is

You give it up to three public video links (one YouTube, one Instagram, one
TikTok). It picks a random set of your own already-registered accounts, then
walks you through them one at a time. For each account it opens Google Chrome
in that account's own separate logged-in browser, and shows you a small control
window.

**You** watch the video and decide whether to like, comment, follow, or do
nothing. The application never clicks anything on the platform for you. Its job
is only to open the right browser, keep your place, and save what you tell it
to save. If you stop halfway through and come back tomorrow, it resumes exactly
where you left off.

Three things it deliberately does **not** do, so you are not surprised later:

- It never types, clicks, likes, comments, follows, scrolls, or swipes for you.
- It never asks for or stores your passwords, one-time codes, or cookies.
- It does not hide who you are. Separate browser profiles keep your accounts'
  sessions apart from each other; they do not make you anonymous.

## 2. What you need before you start

- A Mac.
- Google Chrome installed in the normal place (`/Applications/Google Chrome.app`).
- Python 3.11 or newer.
- The accounts you want to use, and the ability to log into each one normally.

Check your Python version by opening Terminal and running:

```bash
python3 --version
```

If that prints something lower than `3.11`, install a newer Python from
python.org before continuing.

## 3. Vocabulary

You will see these words throughout. They are worth two minutes now.

| Word | What it means here |
| --- | --- |
| Account | One of your social accounts, registered with a short nickname like `yt_tech_01`. |
| Profile | A private Chrome folder for one account, so its login never mixes with another's. |
| Data directory | One folder holding all profiles, your saved progress, and logs. |
| Run | One session: the links you gave, the accounts chosen, and your progress through them. |
| Job | One account's turn inside a run. |
| Seed URL | The original link you pasted for that platform. |
| Controller | The small window (or terminal prompt) with the Save / Next / Skip / Pause actions. |

## 4. One-time setup

Open Terminal and go to the application folder:

```bash
cd /Users/jerry/Documents/resolution/apps/social-video-research-controller
```

Create a private Python environment and install the application into it. The
environment keeps this application's packages away from the rest of your Mac.

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -e .
```

You will know it worked if your Terminal prompt now starts with `(.venv)`.

> Every time you open a new Terminal window to use this application, run
> `cd <the folder above>` and `source .venv/bin/activate` again. Everything
> below assumes you have done that.

Now make your settings file and create the data directory:

```bash
cp config.example.json ./local-config.json
social-video-research-controller initialize \
  --data-directory ./local-data --config ./local-config.json
```

`initialize` copies your settings into `./local-data/config.json`, which
becomes the official copy. From now on you only need `--data-directory
./local-data`; the settings are found automatically.

Check that everything is healthy:

```bash
social-video-research-controller doctor --data-directory ./local-data
```

You want `PASS` on python, tk, config, data, chrome, database, and ownership.
A `WARN` about optional YouTube support is expected and fine — that is the
optional add-on in section 9, which you do not need. A `FAIL` means stop and
fix that item before continuing; the message tells you what to do.

## 5. Register your accounts (once per account)

Do this once for each account you want in the rotation. Start with one to learn
the flow:

```bash
social-video-research-controller accounts add instagram --data-directory ./local-data
```

Use `youtube` or `tiktok` in place of `instagram` for those platforms. Here is
exactly what happens, in order:

1. **`Stable local account ID:`** — type a short nickname with no spaces, for
   example `ig_sports_01`. Write it down; this is how you will refer to the
   account later, and it cannot be moved to a different platform afterwards.
2. **`Optional label:`** — a human description like `Sports`. Press Return to
   skip.
3. A Chrome window opens at that platform's normal login page, using a brand
   new empty profile. **Log in yourself**, exactly as you normally would —
   password manager, two-factor code, passkey, captcha, all of it. The
   application is not watching you type and does not receive your password.
4. **`Visible handle or channel identity:`** — look at the page and type the
   handle or channel name you can actually see, for example `sports_handle`.
   This is how the application later checks it opened the right account.
5. **`Confirm this visible identity [yes/no]:`** — type `yes`.
6. **`Confirm the dedicated profile window is closed [yes/no]:`** — close that
   Chrome window yourself first, then type `yes`. Do not answer `yes` while the
   window is still open. This matters: the application cannot reliably tell
   whether Chrome really closed, so your answer is what it trusts.

Repeat for your other accounts. Then review them all:

```bash
social-video-research-controller accounts doctor --data-directory ./local-data
```

Each account shows one state: `ready` (usable), `unknown` (not finished
onboarding), `reauthentication-required` (needs you to log in again), `busy`
(a window may still be open), or `disabled` (turned off in settings). Only
`ready` accounts get picked for a run.

## 6. Your first review session

Pick a public video link for each platform you want to cover. You can supply
one, two, or all three.

```bash
social-video-research-controller run \
  --instagram 'https://www.instagram.com/reel/SHORTCODE/' \
  --data-directory ./local-data
```

Keep the quotes around each link. The application now randomly chooses how many
of your ready accounts to use (by default between 10 and 20, or all of them if
you have fewer), fixes that list and its order, saves it, and opens the first
account.

For each account, this is your loop:

1. Chrome opens with that account's login and your video.
2. The controller asks you to confirm the visible handle. Type the handle you
   see on screen. If it does not match what was registered, the application
   stops on that account instead of guessing. Leave it blank if you have been
   logged out, and it will be marked as needing re-authentication.
3. Watch the video. Like, comment, follow, or do nothing — entirely your call,
   done in Chrome as you normally would.
4. Use the controller actions below.
5. When you are finished with this account, choose **Next**, close the Chrome
   window when asked, and confirm it is closed. The next account then opens.

### The controller actions

| Action | What it does | What it does not do |
| --- | --- | --- |
| Detect URL | Tries to read the address of Chrome's frontmost tab. | It is a guess, never trusted on its own. |
| Edit / Paste | Lets you paste the address of the video you are actually on. | Nothing is saved yet. |
| Confirm | Locks that address to the account on screen. | Still saves no video record. |
| Save Video | Saves the confirmed address, with an optional note. | Does not like, download, or share anything. |
| Comment Draft / Copy | Copies text you typed to your clipboard so you can paste it yourself. | Never writes or posts a comment. |
| Next | Marks this account reviewed and moves on. | Does not claim you liked or commented. |
| Skip | Moves on with an optional reason. | Does not delete earlier saves. |
| Pause | Saves your place and stops for the day. | Does not lose the account list. |

The order for saving is always the same: **Edit/Paste or Detect → Confirm →
Save Video**. That deliberate three-step order exists because the "detect"
feature can read the wrong Chrome window, and saving the wrong video against
the wrong account would quietly corrupt your research notes.

"Next" records only that you finished looking. It never records that you liked,
commented, followed, or subscribed.

### If you prefer the terminal

The default is a small floating window. If it will not start, or you just
prefer text, add `--cli`:

```bash
social-video-research-controller run --instagram 'LINK' --cli --data-directory ./local-data
```

The terminal version prompts `Action [detect/edit/confirm/save/comment/next/skip/pause]:`
and does the same things.

### Browsing a few short videos

For Instagram and TikTok you may watch 2 to 5 videos per account, including the
original one (3 by default). Scroll to the next one yourself in Chrome; the
application never swipes for you. To record one, paste its address, Confirm,
then Save Video. Save the original seed video first so it stays first in order.
YouTube is limited to the single link you supplied.

## 7. Stopping and coming back

To stop: choose **Pause**, close the Chrome window when asked, and confirm it
closed. Your progress is already saved.

To come back later:

```bash
social-video-research-controller resume --last --data-directory ./local-data
```

This reopens the first unfinished account. It never re-rolls the account list,
and accounts you already finished stay finished.

To just look without opening anything:

```bash
social-video-research-controller status --last --data-directory ./local-data
```

This shows how many accounts were selected, reviewed, skipped, still pending,
or stuck.

## 8. When something goes wrong

**"Profile closure is still required."** The application believes that
account's Chrome window may still be open. Close that exact window, then answer
the prompt again. Do not start a second session to get around it.

**Your Mac crashed, or you force-quit mid-session.** Close any leftover Chrome
windows for that profile, then run `doctor`. If it reports leftover ownership,
clear it for that one account after you have visually confirmed the window is
gone:

```bash
social-video-research-controller accounts confirm-closed ig_sports_01 --data-directory ./local-data
```

Never delete lock files by hand, and never use `killall Chrome`.

**An account got logged out.** Mark it so runs skip it until you fix it:

```bash
social-video-research-controller accounts set-auth ig_sports_01 reauthentication-required --data-directory ./local-data
```

Then run `accounts add` again for it, or log back in through its profile.

**An account is stuck as failed or wrong-account.** The run continues past it
and keeps it visible in `status`. When you are ready to try it again:

```bash
social-video-research-controller resume --last --retry-blocked --data-directory ./local-data
```

**"Detect URL" does nothing or is denied.** macOS needs Automation permission,
and even then it reads only Chrome's frontmost window, which may belong to a
different account. Just paste the address manually — that path always works.

**Anything else.** Run `doctor`; it explains failures in plain language. Logs
are under `./local-data/logs` and deliberately contain no passwords, tokens,
comment text, or notes.

## 9. Optional: the YouTube API add-on

You can ignore this section entirely. Everything above works without it.

It exists for one narrow purpose: posting a specific YouTube comment or reply
that you have individually approved, and a one-account experiment with the
rating API. It needs a Google Cloud project, an OAuth client, and extra
packages:

```bash
python -m pip install -e '.[youtube]'
```

Every write shows you the exact account, channel, target, and text, and only
proceeds after you approve that one action. If a write times out, it is
recorded as `UNKNOWN` and never retried automatically — you check the account
yourself and decide. See the "Optional YouTube OAuth/API diagnostics" section
of `README.md` for the full setup.

## 10. Your data

Everything lives in the data directory you chose (`./local-data`): the Chrome
profiles with their logged-in sessions, your saved video records and notes, the
progress database, and logs. Treat that whole folder as sensitive — it is the
keys to your accounts. Keep it on an encrypted disk, and if you back it up,
encrypt the backup. After restoring a backup, run `doctor` before resuming,
because stale lock information may come back with it.

## 11. Command cheat sheet

```bash
# every new terminal
cd /Users/jerry/Documents/resolution/apps/social-video-research-controller
source .venv/bin/activate

# health check
social-video-research-controller doctor --data-directory ./local-data

# accounts
social-video-research-controller accounts add youtube    --data-directory ./local-data
social-video-research-controller accounts doctor          --data-directory ./local-data
social-video-research-controller accounts confirm-closed ACCOUNT_ID --data-directory ./local-data
social-video-research-controller accounts set-auth ACCOUNT_ID reauthentication-required --data-directory ./local-data

# daily work
social-video-research-controller run --youtube 'LINK' --instagram 'LINK' --tiktok 'LINK' --data-directory ./local-data
social-video-research-controller resume --last --data-directory ./local-data
social-video-research-controller status --last --data-directory ./local-data
```

Add `--cli` to `run` or `resume` for the terminal interface instead of the
floating window.
