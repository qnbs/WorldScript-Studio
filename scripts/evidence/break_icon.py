# Evidence only (#1416): removes one of four tiles (scene board) or boxes (character graph) from a symbol of the built app.
import pathlib, sys
root, kind = sys.argv[1:]
part = {
    'broken-visible': 'M13.5 15.75a2.25 2.25 0 012.25-2.25H18a2.25 2.25 0 012.25 2.25V18A2.25 2.25 0 0118 20.25h-2.25A2.25 2.25 0 0113.5 18v-2.25z',
    'broken-below': 'M3.75 16.125c0-.621.504-1.125 1.125-1.125h5.25c.621 0 1.125.504 1.125 1.125v2.25c0 .621-.504 1.125-1.125 1.125h-5.25a1.125 1.125 0 01-1.125-1.125v-2.25z',
}[kind]
hits = 0
for f in pathlib.Path(root).rglob('*.js'):
    text = f.read_text(encoding='utf-8', errors='surrogateescape')
    if part in text:
        hits += text.count(part)
        f.write_text(text.replace(part, ''), encoding='utf-8', errors='surrogateescape')
print('RESULT broken parts:', hits)
sys.exit(0 if hits else 1)
