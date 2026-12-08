#!/usr/bin/env python3
"""Evidence only (#1352), never merged: add a character with an empty name and a world with a blank name to the
stored desktop project, or with --verify check that both are still stored. Fails closed on any unexpected shape."""
import json
import pathlib
import sys

SEEDS = (
    ('characters', 'seed-nameless-character', '',
     ('backstory', 'motivation', 'appearance', 'personalityTraits', 'flaws', 'notes', 'characterArc', 'relationships'), ()),
    ('worlds', 'seed-blank-world', '   ',
     ('description', 'geography', 'magicSystem', 'culture', 'notes'), ('timeline', 'locations')),
)


def die(why):
    print(f'seed: {why}')
    sys.exit(1)


def find(node):
    if isinstance(node, dict):
        if {'characters', 'worlds', 'manuscript'} <= node.keys():
            return node
        for value in node.values():
            found = find(value)
            if found is not None:
                return found
    return None


files = list(pathlib.Path(sys.argv[1]).rglob('project.json'))
if len(files) != 1:
    die(f'expected one project.json, found {len(files)}')
text = files[0].read_text(encoding='utf-8')
if text.startswith('\x00lz1\x00'):
    die('the small fixture project is not expected to be compressed')
doc = json.loads(text)
data = find(doc)
if data is None:
    die('no object with characters, worlds and manuscript')
verify = '--verify' in sys.argv
for key, ident, name, texts, lists in SEEDS:
    group = data[key]
    if not (isinstance(group, dict) and isinstance(group.get('ids'), list) and isinstance(group.get('entities'), dict)):
        die(f'{key} is not an id/entity map')
    if verify:
        if ident not in group['ids'] or group['entities'].get(ident, {}).get('name') != name:
            die(f'{key}: the seeded entry is missing or was renamed')
    else:
        group['ids'].append(ident)
        group['entities'][ident] = {'id': ident, 'name': name, **{f: '' for f in texts}, **{f: [] for f in lists}}
if not verify:
    files[0].write_text(json.dumps(doc), encoding='utf-8')
print('seed: verified, both unnamed entries are still stored' if verify else 'seed: added both unnamed entries')
