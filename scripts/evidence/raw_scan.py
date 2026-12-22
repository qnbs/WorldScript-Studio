"""Evidence only: looks for the marker in the raw database files of the failed-task log. Usage: raw_scan.py <profile> <marker>"""
import pathlib, sqlite3, sys, tempfile, shutil
profile, marker = pathlib.Path(sys.argv[1]), sys.argv[2]
found = 0
for db in sorted(profile.rglob("IndexedDB.sqlite3")):
    with tempfile.TemporaryDirectory() as tmp:
        for f in db.parent.glob("IndexedDB.sqlite3*"):
            shutil.copy(f, tmp)
        con = sqlite3.connect(f"{tmp}/IndexedDB.sqlite3")
        name = con.execute("SELECT value FROM IDBDatabaseInfo WHERE key='DatabaseName'").fetchone()[0]
        con.close()
    if name != "worldscript-dead-letter-db":
        continue
    found += 1
    for f in sorted(db.parent.glob("IndexedDB.sqlite3*")):
        data = f.read_bytes()
        print(f"{f.name}: {len(data)} bytes, marker as single bytes {data.count(marker.encode())}x, as UTF-16 {data.count(marker.encode('utf-16-le'))}x")
for db in [d for d in sorted(profile.rglob("IndexedDB.sqlite3")) if d.parent.name.startswith("18AF46D6")]:
    # What the file holds once SQLite has taken over its write-ahead log; done on a copy, the profile stays untouched.
    with tempfile.TemporaryDirectory() as tmp:
        for f in db.parent.glob("IndexedDB.sqlite3*"):
            shutil.copy(f, tmp)
        con = sqlite3.connect(f"{tmp}/IndexedDB.sqlite3")
        con.execute("PRAGMA wal_checkpoint(TRUNCATE)").fetchall()
        con.close()
        data = pathlib.Path(tmp, "IndexedDB.sqlite3").read_bytes()
        print(f"copy after a checkpoint: marker as UTF-16 {data.count(marker.encode('utf-16-le'))}x")
print(f"failed-task databases found: {found}")
sys.exit(0 if found == 1 else 1)
