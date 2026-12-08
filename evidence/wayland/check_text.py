#!/usr/bin/env python3
"""Evidence only (#1323), never merged: assert that the stored chapter equals the fixture exactly.

Usage: check_text.py PROFILE_DIR FIXTURE_FILE SUFFIX. Finds the project.json under PROFILE_DIR, takes the
longest string that contains SYNTHSTART, and compares it with FIXTURE + SUFFIX after whitespace
normalization (and tag stripping, should the editor store HTML). Exit 0 = equal, 1 = different, 2 = not
found. Prints one result line. A project.json of 10,240 characters or more is stored LZ-String compressed
(compressToUTF16 behind the prefix \\x00lz1\\x00, services/fs/fsCore.ts); it is decompressed here first."""
import html
import json
import pathlib
import re
import sys

LZ_PREFIX = '\x00lz1\x00'


def lz_decompress_utf16(text):
    """Port of lz-string 1.5 decompressFromUTF16 (15 bits per character, offset 32). None = corrupt input."""
    vals = [ord(c) - 32 for c in text]
    length, reset = len(vals), 16384
    state = {'val': vals[0] if vals else 0, 'pos': reset, 'idx': 1}

    def bits(n):
        out, power = 0, 1
        for _ in range(n):
            resb = state['val'] & state['pos']
            state['pos'] >>= 1
            if state['pos'] == 0:
                state['pos'] = reset
                state['val'] = vals[state['idx']] if state['idx'] < length else 0
                state['idx'] += 1
            out |= power if resb > 0 else 0
            power <<= 1
        return out

    dictionary, enlarge, size, nbits = {}, 4, 4, 3
    first = bits(2)
    if first == 2:
        return ''
    if first not in (0, 1):
        return None
    w = chr(bits(8 if first == 0 else 16))
    dictionary[3] = w
    result = [w]
    while True:
        if state['idx'] > length:
            return None
        c = bits(nbits)
        if c in (0, 1):
            dictionary[size] = chr(bits(8 if c == 0 else 16))
            size += 1
            c = size - 1
            enlarge -= 1
        elif c == 2:
            return ''.join(result)
        if enlarge == 0:
            enlarge = 1 << nbits
            nbits += 1
        if c in dictionary:
            entry = dictionary[c]
        elif c == size:
            entry = w + w[0]
        else:
            return None
        result.append(entry)
        dictionary[size] = w + entry[0]
        size += 1
        enlarge -= 1
        w = entry
        if enlarge == 0:
            enlarge = 1 << nbits
            nbits += 1


def load_stored(text):
    if text.startswith(LZ_PREFIX):
        text = lz_decompress_utf16(text[len(LZ_PREFIX):])
        if text is None:
            raise ValueError('LZ-String payload is corrupt or truncated')
    return json.loads(text)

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
        data = load_stored(p.read_text(encoding='utf-8'))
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
