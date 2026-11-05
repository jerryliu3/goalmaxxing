from __future__ import annotations

import unittest

from social_video_research_controller.models import Platform
from social_video_research_controller.urls import UrlValidationError, parse_video_url


class VideoUrlTests(unittest.TestCase):
    def test_accepts_supported_url_forms_and_canonicalizes_them(self) -> None:
        cases = (
            (
                Platform.YOUTUBE,
                "https://www.youtube.com/watch?v=abc_123-XYZ&utm_source=test",
                "https://www.youtube.com/watch?v=abc_123-XYZ",
            ),
            (
                Platform.YOUTUBE,
                "https://youtu.be/abc_123-XYZ?t=10",
                "https://www.youtube.com/watch?v=abc_123-XYZ",
            ),
            (
                Platform.YOUTUBE,
                "https://youtube.com/shorts/abc_123-XYZ",
                "https://www.youtube.com/shorts/abc_123-XYZ",
            ),
            (
                Platform.INSTAGRAM,
                "https://www.instagram.com/reel/C123abc/?igsh=tracking",
                "https://www.instagram.com/reel/C123abc",
            ),
            (
                Platform.INSTAGRAM,
                "https://instagram.com/p/C123abc/",
                "https://www.instagram.com/p/C123abc",
            ),
            (
                Platform.TIKTOK,
                "https://www.tiktok.com/@creator/video/1234567890?is_from_webapp=1",
                "https://www.tiktok.com/@creator/video/1234567890",
            ),
        )
        for platform, original, canonical in cases:
            with self.subTest(original=original):
                parsed = parse_video_url(original, platform)
                self.assertEqual(parsed.original, original)
                self.assertEqual(parsed.canonical, canonical)
                self.assertEqual(parsed.platform, platform)

    def test_rejects_hostile_malformed_and_cross_platform_urls(self) -> None:
        cases = (
            (Platform.YOUTUBE, "http://youtube.com/watch?v=abc"),
            (Platform.YOUTUBE, "https://youtube.com.evil.test/watch?v=abc"),
            (Platform.YOUTUBE, "https://youtube.com./watch?v=abc"),
            (Platform.YOUTUBE, "https://user:pass@youtube.com/watch?v=abc"),
            (Platform.YOUTUBE, "https://youtube.com:443/watch?v=abc"),
            (Platform.YOUTUBE, "https://youtube.com/watch?v=abc#fragment"),
            (Platform.YOUTUBE, "https://127.0.0.1/watch?v=abc"),
            (Platform.YOUTUBE, "https://localhost/watch?v=abc"),
            (Platform.YOUTUBE, "not a url"),
            (Platform.YOUTUBE, "https://instagram.com/reel/C123abc"),
            (Platform.INSTAGRAM, "https://youtube.com/watch?v=abc"),
            (Platform.TIKTOK, "https://instagram.com/p/C123abc"),
            (Platform.TIKTOK, "https://www.tiktok.com/@creator"),
            (Platform.INSTAGRAM, "https://www.instagram.com/stories/name/123"),
        )
        for platform, value in cases:
            with self.subTest(value=value):
                with self.assertRaises(UrlValidationError):
                    parse_video_url(value, platform)


if __name__ == "__main__":
    unittest.main()
