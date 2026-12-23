#!/usr/bin/env python3
"""The theme's files are named by their content (#124).

Keycloak serves a theme file under an address that does not change with the
theme, to be kept for 30 days, so browsers and the delivery network go on
using a file of the same name. Every file under */resources/ therefore carries
the first eight hex digits of its own sha256: login-1a2b3c4d.css.

  theme-names.py          check: names fit their content, references resolve,
                          nothing is left over (CI)
  theme-names.py --write  after editing a file: rename it and the references
"""

import hashlib
import re
import sys
from pathlib import Path

THEME = Path(__file__).resolve().parents[2] / "themes" / "apiary"
TYPES = ("login", "account", "email")
NAMED = re.compile(r"^(?P<stem>.+)-[0-9a-f]{8}(?P<ext>\.[a-z0-9]+)$")
# Referred to by the theme and served by the parent theme.
PARENT = {"login": {"css/styles.css"}}


def files(kind):
    """Every file of this type that a browser or a mail program fetches."""
    root = THEME / kind / "resources"
    return sorted(p for p in root.rglob("*") if p.is_file() and p.suffix != ".txt")


def wanted(path):
    match = NAMED.match(path.name)
    stem, ext = (match["stem"], match["ext"]) if match else (path.stem, path.suffix)
    return f"{stem}-{hashlib.sha256(path.read_bytes()).hexdigest()[:8]}{ext}"


def referrers(kind):
    """The files that name a file of this type."""
    root = THEME / kind
    found = [
        root / "theme.properties",
        *root.glob("resources/css/*.css"),
        *root.glob("html/*.ftl"),
    ]
    return [p for p in found if p.is_file()]


def replace(path, old, new):
    """Outside comment lines only: they speak of files, not of addresses."""
    # A symlink in the theme must not make this write anywhere else.
    if not path.resolve().is_relative_to(THEME):
        raise SystemExit(f"{path} leads out of the theme")
    text = path.read_text(encoding="utf-8")
    lines = [
        line if line.startswith("#") else line.replace(old, new)
        for line in text.split("\n")
    ]
    if "\n".join(lines) != text:
        path.write_text("\n".join(lines), encoding="utf-8")


def write():
    # A renamed font changes the sheet that names it, so go round until calm.
    for _ in range(5):
        renamed = False
        for kind in TYPES:
            for path in files(kind):
                name = wanted(path)
                if name == path.name:
                    continue
                folder = path.parent.name
                old, new = f"{folder}/{path.name}", f"{folder}/{name}"
                path.rename(path.with_name(name))
                for referrer in referrers(kind):
                    replace(referrer, old, new)
                replace(
                    THEME / "theme.lock",
                    f"{kind}/resources/{old}",
                    f"{kind}/resources/{new}",
                )
                print(f"{kind}: {old} -> {new}")
                renamed = True
        if not renamed:
            return 0
    print("names did not settle", file=sys.stderr)
    return 1


def references(kind):
    """(where, path below resources/) for every file the theme asks for."""
    for path in referrers(kind):
        text = path.read_text(encoding="utf-8")
        if path.name == "theme.properties":
            for line in text.splitlines():
                key, _, value = line.partition("=")
                if key in ("styles", "scripts", "logo", "favIcon") or key.startswith(
                    "favicons."
                ):
                    for entry in value.split():
                        yield path, entry.lstrip("/")
        elif path.suffix == ".css":
            for url in re.findall(
                r"url\(\s*['\"]?([^'\")]+)",
                re.sub(r"/\*.*?\*/", "", text, flags=re.DOTALL),
            ):
                if not url.startswith(("data:", "#")):
                    target = (path.parent / url).resolve()
                    yield (
                        path,
                        target.relative_to(THEME / kind / "resources").as_posix(),
                    )
        else:
            for entry in re.findall(r"resourcesUrl\}/([^\"'?\s)]+)", text):
                yield path, entry


def check():
    problems = []
    for kind in TYPES:
        root = THEME / kind / "resources"
        present = {p.relative_to(root).as_posix(): p for p in files(kind)}
        for name, path in present.items():
            if path.name != wanted(path):
                problems.append(
                    f"{kind}/resources/{name}: its content asks for the name {wanted(path)}"
                )
        asked = set()
        for where, target in references(kind):
            asked.add(target)
            if target not in present and target not in PARENT.get(kind, set()):
                problems.append(
                    f"{where.relative_to(THEME)}: names {target}, which the theme does not have"
                )
        for name in sorted(set(present) - asked):
            problems.append(f"{kind}/resources/{name}: nothing names it")
        properties = THEME / kind / "theme.properties"
        if kind == "login" and not re.search(
            r"^favicons\.\w+=", properties.read_text(encoding="utf-8"), re.MULTILINE
        ):
            problems.append(
                "login/theme.properties: no favicons.* entry, so the parent asks for img/favicon.ico"
            )
    for problem in problems:
        print(f"::error::{problem}", file=sys.stderr)
    if problems:
        print(
            "Run .github/scripts/theme-names.py --write and commit the result.",
            file=sys.stderr,
        )
    return 1 if problems else 0


if __name__ == "__main__":
    if sys.argv[1:] not in ([], ["--write"]):
        sys.exit(__doc__)
    sys.exit(write() if sys.argv[1:] else check())
