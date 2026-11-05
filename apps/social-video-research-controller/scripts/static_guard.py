from __future__ import annotations

import ast
import json
import sys
from pathlib import Path


APP_ROOT = Path(__file__).resolve().parents[1]
OPTIONAL_MODULES = {"youtube.py", "youtube_google.py"}
FORBIDDEN_IMPORTS = {
    "playwright",
    "selenium",
    "openai",
    "anthropic",
}
FORBIDDEN_ACTION_NAMES = {
    "like",
    "follow",
    "subscribe",
    "share",
    "swipe",
    "submit_comment",
}
SECRET_KEY_PARTS = (
    "pass" + "word",
    "to" + "ken",
    "sec" + "ret",
    "cookie",
    "credential",
    "api" + "_key",
    "oauth",
)


def violations(app_root: Path = APP_ROOT) -> tuple[str, ...]:
    package_root = app_root / "social_video_research_controller"
    found: list[str] = []
    for path in sorted(package_root.glob("*.py")):
        if path.name in OPTIONAL_MODULES:
            continue
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                imported = {alias.name.split(".", 1)[0] for alias in node.names}
                blocked = imported & FORBIDDEN_IMPORTS
                if blocked:
                    found.append(f"{path.name}: forbidden import {sorted(blocked)}")
            elif isinstance(node, ast.ImportFrom):
                module = (node.module or "").split(".", 1)[0]
                if module in FORBIDDEN_IMPORTS:
                    found.append(f"{path.name}: forbidden import {module}")
            elif isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
                if node.name.lower() in FORBIDDEN_ACTION_NAMES:
                    found.append(f"{path.name}: forbidden action {node.name}")
            elif isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute):
                if node.func.attr.lower() in FORBIDDEN_ACTION_NAMES:
                    found.append(
                        f"{path.name}: forbidden action call {node.func.attr}"
                    )
                imported = _dynamic_import_name(node)
                if imported in FORBIDDEN_IMPORTS:
                    found.append(f"{path.name}: forbidden import {imported}")
            elif isinstance(node, ast.Call):
                imported = _dynamic_import_name(node)
                if imported in FORBIDDEN_IMPORTS:
                    found.append(f"{path.name}: forbidden import {imported}")

    pyproject = (app_root / "pyproject.toml").read_text(encoding="utf-8")
    project_dependencies = pyproject.split("dependencies = [", 1)[1].split(
        "]", 1
    )[0]
    if project_dependencies.strip():
        found.append("pyproject.toml: core runtime dependencies must remain empty")

    sample = json.loads(
        (app_root / "config.example.json").read_text(encoding="utf-8")
    )
    for key in _keys(sample):
        lowered = key.lower()
        if any(part in lowered for part in SECRET_KEY_PARTS):
            found.append(f"config.example.json: secret-like key {key}")
    return tuple(found)


def _dynamic_import_name(node: ast.Call) -> str | None:
    function = node.func
    is_import = (
        isinstance(function, ast.Name)
        and function.id in {"__import__", "import_module"}
    ) or (
        isinstance(function, ast.Attribute)
        and function.attr == "import_module"
    )
    if (
        not is_import
        or not node.args
        or not isinstance(node.args[0], ast.Constant)
        or not isinstance(node.args[0].value, str)
    ):
        return None
    return node.args[0].value.split(".", 1)[0]


def _keys(value: object) -> tuple[str, ...]:
    if isinstance(value, dict):
        nested = [str(key) for key in value]
        for child in value.values():
            nested.extend(_keys(child))
        return tuple(nested)
    if isinstance(value, list):
        return tuple(key for child in value for key in _keys(child))
    return ()


def main() -> int:
    found = violations()
    if found:
        for item in found:
            print(item, file=sys.stderr)
        return 1
    print("Static guard passed.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

