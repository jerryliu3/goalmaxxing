from __future__ import annotations

import ipaddress
import re
import socket
import urllib.error
import urllib.request
from collections.abc import Callable, Iterable
from urllib.parse import parse_qs, urljoin, urlsplit

from social_video_research_controller.models import ParsedVideoUrl, Platform


class UrlValidationError(ValueError):
    pass


_YOUTUBE_HOSTS = {"youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"}
_INSTAGRAM_HOSTS = {"instagram.com", "www.instagram.com"}
_TIKTOK_HOSTS = {
    "tiktok.com",
    "www.tiktok.com",
    "m.tiktok.com",
    "vm.tiktok.com",
    "vt.tiktok.com",
}
_VIDEO_ID = re.compile(r"^[A-Za-z0-9_-]+$")
_INSTAGRAM_PATH = re.compile(r"^/(reel|p)/([A-Za-z0-9_-]+)/?$")
_TIKTOK_VIDEO_PATH = re.compile(
    r"^/@[A-Za-z0-9._-]+/video/([0-9]+)/?$"
)
_TIKTOK_SHARE_PATH = re.compile(r"^/(?:t/)?([A-Za-z0-9_-]+)/?$")
RedirectResolver = Callable[[str], str]
DnsResolver = Callable[[str], Iterable[str]]
MAX_TIKTOK_REDIRECTS = 5


def _validate_origin(value: str) -> tuple[str, str, str]:
    try:
        parsed = urlsplit(value)
        port = parsed.port
    except ValueError as error:
        raise UrlValidationError("malformed URL") from error
    if parsed.scheme != "https" or not parsed.netloc or not parsed.hostname:
        raise UrlValidationError("URL must be absolute HTTPS")
    if parsed.username is not None or parsed.password is not None:
        raise UrlValidationError("URL credentials are not allowed")
    if port is not None:
        raise UrlValidationError("URL ports are not allowed")
    if parsed.fragment:
        raise UrlValidationError("URL fragments are not allowed")
    host = parsed.hostname.lower()
    if host == "localhost":
        raise UrlValidationError("local hosts are not allowed")
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        pass
    else:
        if not address.is_global:
            raise UrlValidationError("private and local IP hosts are not allowed")
    return host, parsed.path, parsed.query


def _parse_youtube(
    original: str, host: str, path: str, query: str
) -> ParsedVideoUrl:
    if host not in _YOUTUBE_HOSTS:
        raise UrlValidationError("URL host does not match YouTube")
    if host == "youtu.be":
        video_id = path.removeprefix("/").removesuffix("/")
        if "/" in video_id or not _VIDEO_ID.fullmatch(video_id):
            raise UrlValidationError("unsupported YouTube share URL")
        canonical = f"https://www.youtube.com/watch?v={video_id}"
    elif path == "/watch":
        values = parse_qs(query, keep_blank_values=True).get("v", [])
        if len(values) != 1 or not _VIDEO_ID.fullmatch(values[0]):
            raise UrlValidationError("YouTube watch URL requires one valid video id")
        canonical = f"https://www.youtube.com/watch?v={values[0]}"
    else:
        match = re.fullmatch(r"/shorts/([A-Za-z0-9_-]+)/?", path)
        if match is None:
            raise UrlValidationError("unsupported YouTube URL")
        canonical = f"https://www.youtube.com/shorts/{match.group(1)}"
    return ParsedVideoUrl(Platform.YOUTUBE, original, canonical)


def _parse_instagram(original: str, host: str, path: str) -> ParsedVideoUrl:
    if host not in _INSTAGRAM_HOSTS:
        raise UrlValidationError("URL host does not match Instagram")
    match = _INSTAGRAM_PATH.fullmatch(path)
    if match is None:
        raise UrlValidationError("unsupported Instagram URL")
    canonical = f"https://www.instagram.com/{match.group(1)}/{match.group(2)}"
    return ParsedVideoUrl(Platform.INSTAGRAM, original, canonical)


def _parse_tiktok(original: str, host: str, path: str) -> ParsedVideoUrl:
    if host not in _TIKTOK_HOSTS:
        raise UrlValidationError("URL host does not match TikTok")
    match = _TIKTOK_VIDEO_PATH.fullmatch(path)
    if match is None:
        raise UrlValidationError("unsupported TikTok video URL")
    creator = path.split("/")[1]
    canonical = f"https://www.tiktok.com/{creator}/video/{match.group(1)}"
    return ParsedVideoUrl(Platform.TIKTOK, original, canonical)


def _is_tiktok_short(host: str, path: str) -> bool:
    return (
        host in {"vm.tiktok.com", "vt.tiktok.com"}
        or (host in {"tiktok.com", "www.tiktok.com"} and path.startswith("/t/"))
    ) and _TIKTOK_SHARE_PATH.fullmatch(path) is not None


def _validate_redirect_host(
    value: str, dns_resolver: DnsResolver
) -> tuple[str, str, str]:
    host, path, query = _validate_origin(value)
    if host not in _TIKTOK_HOSTS:
        raise UrlValidationError("redirect left the TikTok host allowlist")
    try:
        addresses = tuple(dns_resolver(host))
    except OSError as error:
        raise UrlValidationError("unable to validate redirect host") from error
    if not addresses:
        raise UrlValidationError("redirect host did not resolve")
    for value in addresses:
        try:
            address = ipaddress.ip_address(value)
        except ValueError as error:
            raise UrlValidationError("redirect DNS returned an invalid address") from error
        if not address.is_global:
            raise UrlValidationError(
                "redirect resolved to a private or reserved address"
            )
    return host, path, query


def resolve_tiktok_short_url(
    value: str,
    *,
    redirect_resolver: RedirectResolver,
    dns_resolver: DnsResolver,
) -> ParsedVideoUrl:
    current = value
    seen: set[str] = set()
    for redirect_count in range(MAX_TIKTOK_REDIRECTS + 1):
        if current in seen:
            raise UrlValidationError("TikTok redirect loop detected")
        seen.add(current)
        host, path, _query = _validate_redirect_host(
            current, dns_resolver
        )
        if not _is_tiktok_short(host, path):
            parsed = _parse_tiktok(value, host, path)
            return ParsedVideoUrl(
                parsed.platform, value, parsed.canonical
            )
        if redirect_count == MAX_TIKTOK_REDIRECTS:
            break
        try:
            current = redirect_resolver(current)
        except (OSError, ValueError) as error:
            raise UrlValidationError(
                "unable to resolve TikTok short-share URL"
            ) from error
        if not current:
            raise UrlValidationError(
                "TikTok short-share URL did not provide a redirect"
            )
    raise UrlValidationError("TikTok short-share URL exceeded redirect limit")


def resolve_redirect_once(
    value: str, *, opener: object | None = None
) -> str:
    class _NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(
            self,
            req: object,
            fp: object,
            code: int,
            msg: str,
            headers: object,
            newurl: str,
        ) -> None:
            return None

    request = urllib.request.Request(
        value,
        headers={"Range": "bytes=0-0", "Accept-Encoding": "identity"},
        method="GET",
    )
    selected_opener = opener or urllib.request.build_opener(_NoRedirect)
    try:
        response = selected_opener.open(request, timeout=5)
    except urllib.error.HTTPError as error:
        try:
            location = error.headers.get("Location")
            if 300 <= error.code < 400 and location:
                return urljoin(value, str(location))
            raise UrlValidationError(
                "TikTok short-share URL did not return a redirect"
            ) from error
        finally:
            error.close()
    try:
        status = int(getattr(response, "status", 0))
        location = response.headers.get("Location")
        if 300 <= status < 400 and location:
            return urljoin(value, str(location))
        raise UrlValidationError(
            "TikTok short-share URL did not return a redirect"
        )
    finally:
        response.close()


def resolve_host_addresses(host: str) -> tuple[str, ...]:
    return tuple(
        sorted(
            {
                str(item[4][0])
                for item in socket.getaddrinfo(
                    host, 443, type=socket.SOCK_STREAM
                )
            }
        )
    )


def parse_video_url(
    value: str,
    expected_platform: Platform,
    *,
    redirect_resolver: RedirectResolver | None = None,
    dns_resolver: DnsResolver | None = None,
) -> ParsedVideoUrl:
    host, path, query = _validate_origin(value)
    if expected_platform is Platform.YOUTUBE:
        return _parse_youtube(value, host, path, query)
    if expected_platform is Platform.INSTAGRAM:
        return _parse_instagram(value, host, path)
    if expected_platform is Platform.TIKTOK:
        if _is_tiktok_short(host, path):
            if redirect_resolver is None or dns_resolver is None:
                raise UrlValidationError(
                    "TikTok short-share URLs require redirect resolution"
                )
            return resolve_tiktok_short_url(
                value,
                redirect_resolver=redirect_resolver,
                dns_resolver=dns_resolver,
            )
        return _parse_tiktok(value, host, path)
    raise UrlValidationError("unsupported platform")
