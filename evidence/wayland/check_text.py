#!/usr/bin/env python3
"""Evidence only (#1323), never merged: assert that the stored chapter equals the fixture exactly.

Usage: check_text.py PROFILE_DIR FIXTURE_FILE SUFFIX. Finds the project.json under PROFILE_DIR, takes the
longest string that contains SYNTHSTART, and compares it with FIXTURE + SUFFIX after whitespace
normalization (and tag stripping, should the editor store HTML). Exit 0 = equal, 1 = different, 2 = not
found. Prints one result line."""
import html
import json
import pathlib
import re
import sys

profile, fixture_file, suffix = pathlib.Path(sys.argv[1]), sys.argv[2], sys.argv[3]


def norm(s):
    if re.search(r'<(p|br|div)\b', s):
        s = html.unescape(re.sub(r'<[^>]+>', ' ', s))
    return ' '.join(s.split())


def strings(node):
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for v in node.values():
            yield from strings(v)
    elif isinstance(node, list):
        for v in node:
            yield from strings(v)


found, files, longest = [], [], 0
for p in profile.rglob('project.json'):
    if 'projects' not in p.parts:
        continue
    files.append(p.stat().st_size)
    try:
        data = json.loads(p.read_text(encoding='utf-8'))
    except (OSError, ValueError) as e:
        print(f'text_check=UNREADABLE file={p.name} error={e.__class__.__name__}')
        sys.exit(2)
    longest = max([longest] + [len(s) for s in strings(data)])
    found += [s for s in strings(data) if 'SYNTHSTART' in s]
if not found:
    print(f'text_check=MISSING (no stored string contains SYNTHSTART) project_json_files={len(files)} bytes={files} longest_stored_string_chars={longest}')
    sys.exit(2)
stored = norm(max(found, key=len))
expected = norm(open(fixture_file, encoding='utf-8').read() + suffix)
if stored == expected:
    print(f'text_check=PASS words={len(stored.split())} chars={len(stored)} suffix={suffix!r}')
    sys.exit(0)
i = next((j for j, (a, b) in enumerate(zip(stored, expected)) if a != b), min(len(stored), len(expected)))
print(
    f'text_check=FAIL suffix={suffix!r} stored_chars={len(stored)} expected_chars={len(expected)} '
    f'first_diff_at={i} stored={stored[max(0, i - 30):i + 30]!r} expected={expected[max(0, i - 30):i + 30]!r}'
)
sys.exit(1)
