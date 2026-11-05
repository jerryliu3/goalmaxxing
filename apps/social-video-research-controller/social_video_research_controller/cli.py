from __future__ import annotations

import argparse
import subprocess
from pathlib import Path
from typing import Any, Callable, Sequence

from social_video_research_controller.accounts import (
    AccountDoctor,
    AccountRegistry,
    OnboardingService,
    ProfileClosureRecovery,
)
from social_video_research_controller.browser import BrowserLauncher
from social_video_research_controller.config import (
    install_canonical_config,
    install_default_config,
    load_config,
    load_config_file,
)
from social_video_research_controller.detection import AppleScriptUrlDetector
from social_video_research_controller.diagnostics import SystemDoctor
from social_video_research_controller.logging_config import (
    configure_local_logging,
    log_safe_event,
)
from social_video_research_controller.models import AuthState, JobState, Platform
from social_video_research_controller.planner import RunPlanner
from social_video_research_controller.review import (
    ApplicationLock,
    ReviewController,
)
from social_video_research_controller.storage import Database
from social_video_research_controller.urls import parse_video_url
from social_video_research_controller.views import CliReviewView, TkReviewView
from social_video_research_controller.youtube import (
    ActionUnknownError,
    DuplicateRequestError,
    ReauthorizationRequired,
    YoutubeService,
)


DEFAULT_DATA_DIRECTORY = (
    Path.home() / "Library" / "Application Support" / "Avoca Social Video Research"
)


def _persistence_options(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--config", type=Path)
    parser.add_argument(
        "--data-directory",
        type=Path,
        default=DEFAULT_DATA_DIRECTORY,
    )


def _auth_state_argument(value: str) -> AuthState:
    try:
        return AuthState(value.replace("-", "_"))
    except ValueError as error:
        raise argparse.ArgumentTypeError(
            f"invalid authentication state: {value}"
        ) from error


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Local social video research controller"
    )
    subparsers = parser.add_subparsers(dest="command", required=True)
    doctor = subparsers.add_parser(
        "doctor", help="run read-only system and persistence diagnostics"
    )
    doctor.add_argument("--chrome-executable", type=Path)
    _persistence_options(doctor)

    initialize = subparsers.add_parser(
        "initialize",
        help="validate configuration and initialize local persistence",
    )
    _persistence_options(initialize)

    run = subparsers.add_parser("run", help="create and review a saved run")
    urls = run.add_argument_group("platform seed URLs")
    urls.add_argument("--youtube")
    urls.add_argument("--instagram")
    urls.add_argument("--tiktok")
    run.add_argument("--cli", action="store_true")
    _persistence_options(run)

    resume = subparsers.add_parser("resume", help="resume a saved run")
    resume.add_argument("run_id", nargs="?")
    resume.add_argument("--last", action="store_true")
    resume.add_argument("--cli", action="store_true")
    retry = resume.add_mutually_exclusive_group()
    retry.add_argument(
        "--retry-blocked",
        action="store_true",
        help="deliberately reset blocked jobs to pending before resuming",
    )
    retry.add_argument(
        "--retry-blocked-job",
        action="append",
        default=[],
        metavar="JOB_ID",
        help="deliberately reset one blocked job; may be repeated",
    )
    _persistence_options(resume)

    status = subparsers.add_parser("status", help="show saved run status")
    status.add_argument("run_id", nargs="?")
    status.add_argument("--last", action="store_true")
    _persistence_options(status)

    accounts = subparsers.add_parser("accounts", help="manage local accounts")
    account_commands = accounts.add_subparsers(
        dest="accounts_command", required=True
    )
    add = account_commands.add_parser("add", help="onboard a Chrome profile")
    add.add_argument("platform", type=Platform, choices=tuple(Platform))
    add.add_argument(
        "--chrome-executable",
        type=Path,
        default=None,
    )
    _persistence_options(add)

    doctor = account_commands.add_parser(
        "doctor", help="inspect account readiness"
    )
    _persistence_options(doctor)

    confirm_closed = account_commands.add_parser(
        "confirm-closed",
        help="clear uncertain ownership after confirming profile closure",
    )
    confirm_closed.add_argument("account_id")
    _persistence_options(confirm_closed)

    set_auth = account_commands.add_parser(
        "set-auth", help="set persisted authentication state"
    )
    set_auth.add_argument("account_id")
    set_auth.add_argument("auth_state", type=_auth_state_argument)
    _persistence_options(set_auth)

    youtube = subparsers.add_parser(
        "youtube", help="optional exact YouTube OAuth/API diagnostics"
    )
    youtube_commands = youtube.add_subparsers(
        dest="youtube_command", required=True
    )
    for name in ("oauth", "reauthorize"):
        oauth = youtube_commands.add_parser(
            name, help=f"{name} one registered YouTube account"
        )
        oauth.add_argument("--account", required=True)
        oauth.add_argument("--client-json", type=Path, required=True)
        oauth.add_argument(
            "--capability", choices=("read", "write"), default="read"
        )
        _persistence_options(oauth)
    youtube_status = youtube_commands.add_parser(
        "status", help="show OAuth status without reading credentials"
    )
    youtube_status.add_argument("--account", required=True)
    _persistence_options(youtube_status)
    comment = youtube_commands.add_parser(
        "comment", help="insert one approved top-level comment"
    )
    _youtube_video_options(comment)
    comment.add_argument("--text", required=True)
    comment.add_argument("--request-id", required=True)
    _persistence_options(comment)
    reply = youtube_commands.add_parser(
        "reply", help="insert one approved comment reply"
    )
    _youtube_video_options(reply)
    reply.add_argument("--parent", required=True)
    reply.add_argument("--text", required=True)
    reply.add_argument("--request-id", required=True)
    _persistence_options(reply)
    get_rating = youtube_commands.add_parser(
        "get-rating", help="read this account's rating for one video"
    )
    _youtube_video_options(get_rating)
    _persistence_options(get_rating)
    test_rating = youtube_commands.add_parser(
        "test-rating", help="run one approved one-account rating diagnostic"
    )
    _youtube_video_options(test_rating)
    test_rating.add_argument(
        "--rating", required=True, choices=("like", "dislike", "none")
    )
    test_rating.add_argument("--request-id", required=True)
    test_rating.add_argument("--observe-browser", action="store_true")
    test_rating.add_argument("--offer-restore", action="store_true")
    _persistence_options(test_rating)
    original_parse_args = parser.parse_args

    def parse_args(args: Sequence[str] | None = None) -> argparse.Namespace:
        parsed = original_parse_args(args)
        if parsed.command == "run" and not any(
            (parsed.youtube, parsed.instagram, parsed.tiktok)
        ):
            parser.error("run requires at least one platform URL")
        if parsed.command in {"resume", "status"}:
            if bool(parsed.run_id) == bool(parsed.last):
                parser.error(
                    f"{parsed.command} requires exactly one run ID or --last"
                )
        return parsed

    parser.parse_args = parse_args
    return parser


def main(
    arguments: Sequence[str] | None = None,
    *,
    input_fn: Callable[[str], str] = input,
    output_fn: Callable[[str], object] = print,
    youtube_service_factory: Callable[..., YoutubeService] | None = None,
) -> int:
    options = build_parser().parse_args(arguments)
    data_directory = options.data_directory.expanduser().resolve()
    config_path = (
        options.config.expanduser().resolve()
        if options.config is not None
        else data_directory / "config.json"
    )
    if options.command == "doctor":
        doctor = SystemDoctor(
            data_directory,
            config_path,
            chrome_executable=options.chrome_executable,
        )
        results = doctor.inspect()
        for result in results:
            output_fn(f"{result.severity.value} {result.code}: {result.detail}")
        return doctor.exit_code(results)
    if (
        options.command == "accounts"
        and options.accounts_command == "doctor"
    ):
        accounts = (
            load_config_file(config_path, data_directory).accounts
            if config_path.exists()
            else ()
        )
        for result in AccountDoctor(data_directory).inspect(accounts):
            output_fn(result.detail)
        return 0
    if (
        options.command == "accounts"
        and options.accounts_command == "confirm-closed"
    ):
        if not config_path.exists():
            raise KeyError(options.account_id)
        accounts = load_config_file(config_path, data_directory).accounts
        try:
            account = next(
                account
                for account in accounts
                if account.id == options.account_id
            )
        except StopIteration as error:
            raise KeyError(options.account_id) from error
        confirmed = ProfileClosureRecovery(
            data_directory,
            input_fn=input_fn,
            output_fn=output_fn,
        ).confirm_closed(account)
        return 0 if confirmed else 1

    data_directory.mkdir(parents=True, exist_ok=True)
    logger = configure_local_logging(data_directory)
    database = Database(data_directory / "state.sqlite3")
    try:
        if options.command == "initialize":
            canonical_path = data_directory / "config.json"
            if options.config is None:
                config = (
                    install_canonical_config(
                        canonical_path, canonical_path, data_directory
                    )
                    if canonical_path.exists()
                    else install_default_config(
                        canonical_path, data_directory
                    )
                )
            else:
                config = install_canonical_config(
                    config_path, canonical_path, data_directory
                )
            database.synchronize_accounts(config.accounts)
            return 0

        if options.command == "youtube":
            if not config_path.exists():
                raise FileNotFoundError(
                    f"configuration does not exist: {config_path}"
                )
            config = load_config_file(config_path, data_directory)
            database.synchronize_accounts(config.accounts)
            if options.youtube_command == "status":
                record = database.youtube_oauth(options.account)
                status_value = (
                    "not-authorized" if record is None else record.status
                )
                channel = (
                    "unverified" if record is None else record.channel_id
                )
                output_fn(
                    f"{options.account}: {status_value}; channel={channel}"
                )
                return 0
            factory = youtube_service_factory or _default_youtube_service
            from social_video_research_controller.youtube_google import (
                OptionalYoutubeDependencyError,
            )

            try:
                service = factory(
                    database,
                    config,
                    input_fn=input_fn,
                    output_fn=output_fn,
                )
                return _run_youtube_command(service, options, output_fn)
            except OptionalYoutubeDependencyError as error:
                output_fn(str(error))
                return 4
            except DuplicateRequestError as error:
                output_fn(
                    f"Duplicate request; it will not be replayed. {error}"
                )
                return 5
            except ActionUnknownError as error:
                output_fn(str(error))
                return 2
            except ReauthorizationRequired as error:
                output_fn(str(error))
                return 3

        if options.command in {"run", "resume", "status"}:
            if not config_path.exists():
                raise FileNotFoundError(
                    f"configuration does not exist: {config_path}"
                )
            config = load_config_file(config_path, data_directory)
            if options.command == "status":
                run_id = (
                    database.latest_run_id()
                    if options.last
                    else options.run_id
                )
                _print_summary(database, run_id, output_fn)
                return 0
            application_lock = ApplicationLock.acquire(
                data_directory / ".review-controller.lock"
            )
            try:
                if options.command == "run":
                    inputs = {
                        platform: value
                        for platform, value in (
                            (Platform.YOUTUBE, options.youtube),
                            (Platform.INSTAGRAM, options.instagram),
                            (Platform.TIKTOK, options.tiktok),
                        )
                        if value is not None
                    }
                    with database.transaction():
                        database.synchronize_accounts(config.accounts)
                        plan = RunPlanner(database, config).create_run(inputs)
                    run_id = plan.id
                else:
                    database.synchronize_accounts(config.accounts)
                    run_id = (
                        database.latest_run_id()
                        if options.last
                        else options.run_id
                    )
                    if options.retry_blocked:
                        retried = database.retry_blocked_jobs(run_id)
                        output_fn(f"Reset {retried} blocked job(s) to pending.")
                    else:
                        for job_id in options.retry_blocked_job:
                            if not database.retry_blocked_job(
                                run_id, job_id
                            ):
                                raise ValueError(
                                    f"blocked job not found in run: {job_id}"
                                )
                            output_fn(
                                f"Reset blocked job {job_id} to pending."
                            )
                    reconciled = database.reconcile_interrupted(run_id)
                    if reconciled:
                        output_fn(
                            "Interrupted opening/review jobs were made resumable; "
                            "manual platform actions may already have happened."
                        )
                launcher = BrowserLauncher(
                    config.browser.chrome_executable,
                    data_directory,
                    popen=subprocess.Popen,
                )
                controller = ReviewController(
                    database,
                    launcher,
                    clipboard=PbcopyClipboard(),
                    confirm_closed=(
                        (
                            lambda session: _confirm_profile_closed(
                                session, input_fn, output_fn
                            )
                        )
                        if options.cli
                        else _tk_confirm_profile_closed
                    ),
                    url_detector=AppleScriptUrlDetector(),
                    maximum_per_account=config.short_form.maximum_per_account,
                    enabled_short_form_platforms=(
                        config.short_form.enabled_platforms
                    ),
                    maximum_open_profiles=config.browser.maximum_open_profiles,
                    logger=logger,
                )
                log_safe_event(logger, "controller_started", run_id=run_id)
                if options.cli:
                    CliReviewView(
                        controller,
                        input_fn=input_fn,
                        output_fn=output_fn,
                    ).run(run_id)
                else:
                    view = TkReviewView(
                        controller,
                        run_id,
                        topmost=config.controller.topmost,
                    )
                    try:
                        view.build()
                    except Exception as error:
                        output_fn(
                            f"Tkinter controller could not start: {error}. "
                            "Run again with --cli."
                        )
                        return 1
                    view.run()
                _print_summary(database, run_id, output_fn)
                return 0
            finally:
                application_lock.release()

        registry = AccountRegistry(config_path, data_directory, database)
        if options.accounts_command == "add":
            stored_config = (
                load_config_file(config_path, data_directory)
                if config_path.exists()
                else load_config({}, data_directory)
            )
            executable = (
                options.chrome_executable
                if options.chrome_executable is not None
                else stored_config.browser.chrome_executable
            ).expanduser()
            if not executable.is_absolute():
                raise ValueError("Chrome executable path must be absolute")
            launcher = BrowserLauncher(
                executable,
                data_directory,
                popen=subprocess.Popen,
            )
            account = OnboardingService(
                registry,
                launcher,
                input_fn=input_fn,
                output_fn=output_fn,
            ).add(options.platform)
            output_fn(f"Onboarded {account.id}")
            return 0
        if options.accounts_command == "set-auth":
            account = registry.set_auth_state(
                options.account_id, options.auth_state
            )
            readable_state = account.auth_state.value.replace("_", "-")
            output_fn(f"{account.id}: {readable_state}")
            return 0
        raise AssertionError("unreachable account command")
    finally:
        database.close()


class PbcopyClipboard:
    def copy(self, text: str) -> None:
        subprocess.run(
            ["/usr/bin/pbcopy"],
            input=text,
            text=True,
            check=True,
        )


def _confirm_profile_closed(
    session: object,
    input_fn: Callable[[str], str],
    output_fn: Callable[[str], object],
) -> bool:
    answer = input_fn(
        "Confirm the dedicated profile window is closed [yes/no]: "
    ).strip().lower()
    if answer not in {"y", "yes"}:
        output_fn("The profile remains locked; the next account was not opened.")
        return False
    return True


def _tk_confirm_profile_closed(_session: object) -> bool:
    from tkinter import messagebox

    return bool(
        messagebox.askyesno(
            "Confirm profile closure",
            "Is the dedicated Chrome profile window fully closed?",
        )
    )


def _print_summary(
    database: Database,
    run_id: str,
    output_fn: Callable[[str], object],
) -> None:
    summary = database.summary(run_id)
    output_fn(
        f"Run {run_id}: selected={summary.selected} "
        f"reviewed={summary.reviewed} skipped={summary.skipped} "
        f"pending={summary.pending} "
        f"reauth-required={summary.reauth_required} "
        f"wrong-account={summary.wrong_account} failed={summary.failed}"
    )
    for job in database.list_jobs(run_id):
        if job.state is JobState.FAILED:
            output_fn(
                f"Failed job {job.id} ({job.account_id}): "
                f"{job.error or 'No failure detail recorded'}"
            )


def _youtube_video_options(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--account", required=True)
    parser.add_argument("--video", required=True)


def _run_youtube_command(
    service: YoutubeService,
    options: argparse.Namespace,
    output_fn: Callable[[str], object],
) -> int:
    command = options.youtube_command
    if command in {"oauth", "reauthorize"}:
        record = service.authorize(
            options.account,
            options.client_json,
            capability=options.capability,
        )
        output_fn(
            f"{options.account}: {record.status}; channel={record.channel_id}"
        )
        return 0
    if command == "comment":
        result = service.comment(
            options.account,
            options.video,
            options.text,
            request_id=options.request_id,
        )
        output_fn(
            "Declined; no intent or write was created."
            if result is None
            else f"{result.status}; remote-id={result.remote_id}"
        )
        return 0 if result is not None else 1
    if command == "reply":
        result = service.reply(
            options.account,
            options.video,
            options.parent,
            options.text,
            request_id=options.request_id,
        )
        output_fn(
            "Declined; no intent or write was created."
            if result is None
            else f"{result.status}; remote-id={result.remote_id}"
        )
        return 0 if result is not None else 1
    video_id = _youtube_video_id(options.video)
    if command == "get-rating":
        rating = service.get_rating(options.account, options.video)
        output_fn(f"{options.account} rating for {video_id}: {rating}")
        return 0
    if command == "test-rating":
        result = service.test_rating(
            options.account,
            options.video,
            options.rating,
            request_id=options.request_id,
            observe_in_browser=options.observe_browser,
            offer_restore=options.offer_restore,
        )
        if result is None:
            output_fn("Declined; no intent or write was created.")
            return 1
        notes = (
            f"; notes={result.observation_notes}"
            if result.observation_notes
            else ""
        )
        output_fn(
            f"{options.account} rating for {video_id}: "
            f"baseline={result.baseline}; after={result.after}; "
            f"restored={result.restored}{notes}"
        )
        return 0
    raise AssertionError("unreachable YouTube command")


def _youtube_video_id(value: str) -> str:
    canonical = parse_video_url(value, Platform.YOUTUBE).canonical
    return (
        canonical.split("v=", 1)[1]
        if "/watch?" in canonical
        else canonical.rstrip("/").rsplit("/", 1)[1]
    )


class CliYoutubeApproval:
    def __init__(
        self,
        input_fn: Callable[[str], str],
        output_fn: Callable[[str], object],
    ) -> None:
        self.input = input_fn
        self.output = output_fn

    def approve(self, payload: str) -> bool:
        self.output(payload)
        return self.input("Approve this exact action [yes/no]: ").strip().lower() in {
            "y",
            "yes",
        }

    def tell(self, message: str) -> None:
        self.output(message)

    def observation_notes(self) -> str:
        return self.input(
            "Record optional observed UI/count notes (blank allowed): "
        ).strip()


class CliObservationBrowser:
    def __init__(
        self,
        launcher: BrowserLauncher,
        input_fn: Callable[[str], str],
        output_fn: Callable[[str], object],
    ) -> None:
        self.launcher = launcher
        self.input = input_fn
        self.output = output_fn

    def open(self, account: Any, url: str) -> None:
        session = self.launcher.launch(account, url=url)
        self.output(
            "Inspect the exact video manually in this account's dedicated "
            "Chrome profile."
        )
        while self.input(
            "Confirm the dedicated profile window is closed [yes/no]: "
        ).strip().lower() not in {"y", "yes"}:
            self.output("The profile remains locked until closure is confirmed.")
        session.close(manual_closure_confirmed=True)


def _default_youtube_service(
    database: Database,
    config: Any,
    *,
    input_fn: Callable[[str], str],
    output_fn: Callable[[str], object],
) -> YoutubeService:
    from social_video_research_controller.youtube_google import (
        GoogleYoutubeGateway,
        InstalledAppOAuth,
        KeyringCredentialStore,
        load_optional_dependencies,
    )

    dependencies = load_optional_dependencies()
    launcher = BrowserLauncher(
        config.browser.chrome_executable,
        config.data_directory,
        popen=subprocess.Popen,
    )
    return YoutubeService(
        database,
        oauth_flow=InstalledAppOAuth(dependencies),
        credential_store=KeyringCredentialStore(dependencies),
        gateway=GoogleYoutubeGateway(dependencies),
        approval_io=CliYoutubeApproval(input_fn, output_fn),
        browser=CliObservationBrowser(launcher, input_fn, output_fn),
    )
