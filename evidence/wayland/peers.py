#!/usr/bin/env python3
"""Evidence only (#1323, #332), never merged: which compositor socket each app process is connected to.

Usage: peers.py CGROUP_PROCS_FILE SOCKET_PATH... Reads `ss -xpn` (run as root, so other namespaces are visible),
finds the server-side sockets bound to each SOCKET_PATH and maps their peers back to processes. Prints one line
per path with the app's processes connected to it ("app_on <path>: comm(pid) ...")."""
import re
import subprocess
import sys

app_pids = {int(p) for p in open(sys.argv[1]).read().split()}
paths = sys.argv[2:]
out = subprocess.run(['ss', '-xpn'], capture_output=True, text=True, check=True).stdout.splitlines()[1:]
owner = {}  # socket inode -> (comm, pid) for every socket ss could attribute
server_peer = {p: set() for p in paths}  # listening path -> inodes of the client ends connected to it
for line in out:
    f = line.split()
    if len(f) < 8:
        continue
    local, lino, peer_ino = f[4], f[5], f[7]
    for comm, pid in re.findall(r'\("([^"]*)",pid=(\d+)', line):
        owner[lino] = (comm, int(pid))
    for p in paths:
        if local == p:
            server_peer[p].add(peer_ino)
for p in paths:
    clients = sorted({owner[i] for i in server_peer[p] if i in owner and owner[i][1] in app_pids})
    print(f'app_on {p}: ' + (' '.join(f'{c}({pid})' for c, pid in clients) or '-'))
