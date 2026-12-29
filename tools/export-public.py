"""Reproduce the reviewed tree without copying git history or file metadata."""
from pathlib import Path
import argparse, csv, gzip, hashlib, re, tempfile
ROOT = Path(__file__).resolve().parents[1]
TABLE = 'docs/LICENSE_INVENTORY.tsv'
parser = argparse.ArgumentParser()
parser.add_argument('--refresh', action='store_true', help='update hashes of explicitly listed files only')
args = parser.parse_args()
with (ROOT / TABLE).open() as source:
    rows = list(csv.DictReader(source, delimiter='\t'))
names = {r['path'] for r in rows}
if not rows or len(names) != len(rows) or TABLE in names:
    raise ValueError('Empty, duplicate or recursive inventory')
# A fresh directory, no overwrite, no hard links and no git operations.
dest = None if args.refresh else Path(tempfile.mkdtemp(prefix='ordo-public-'))
patterns = [rb'/(?:Users|home|tmp|private|Applications|Volumes)/|[A-Za-z]:[\\/]Users[\\/]',
            rb'(?i)[a-z0-9._%+-]{1,64}@[a-z0-9.-]+\.[a-z]{2,}',
            rb'-----BEGIN [A-Z ]*PRIVATE KEY|gh[pousr]_[a-zA-Z0-9]{20}|github_pat_[a-zA-Z0-9]{20}|AKIA[A-Z0-9]{16}|sk-proj-[a-zA-Z0-9]{15}',
            rb'(?i)(?:api[_-]?key|password|access_token|client_secret)\s*[:=]\s*["\x27]\S{6}']
for row in rows:
    name = row['path']
    if not re.fullmatch(r'[A-Za-z0-9_][A-Za-z0-9_.-]*(?:/[A-Za-z0-9_][A-Za-z0-9_.-]*)*', name):
        raise ValueError(name)
    path = ROOT / name
    if path.resolve() != path or name.endswith(('.tar.gz','.zip','.log','.tmp','.bak')):
        raise ValueError(name)
    data = path.read_bytes()
    if name.endswith('.md'):
        # Keep the text of references to local engineering archives without dead links.
        def reference(m):
            target = m[2].split('#')[0]
            if not target or target.startswith('https://'):
                return m[0]
            rel = (path.parent / target).resolve().relative_to(ROOT).as_posix()
            return m[0] if rel in names or rel == TABLE else m[1]
        data = re.sub(r'\[([^\]\n]+)\]\(([^)\n]+)\)', reference, data.decode()).encode()
    body = gzip.decompress(data) if name.endswith('.gz') else data
    if name.endswith(('.png','.wav')):
        body = b'\n'.join(re.findall(rb'[ -~]{10,}',body))
    for i, pattern in enumerate(patterns):
        if i == 1 and b'@' not in body:
            continue
        if re.search(pattern,body):
            raise ValueError('Privacy review: '+name)
    digest = hashlib.sha256(data).hexdigest()
    if args.refresh:
        row.update(bytes=len(data), sha256=digest)
    else:
        if digest != row['sha256'] or len(data) != int(row['bytes']):
            raise ValueError('Changed since review: '+name)
        out = dest / name
        out.parent.mkdir(parents=True,exist_ok=True)
        out.write_bytes(data)
if args.refresh:
    with (ROOT / TABLE).open('w') as f:
        writer=csv.DictWriter(f, fieldnames=['path','license','bytes','sha256'],delimiter='\t',lineterminator='\n')
        writer.writeheader()
        writer.writerows(sorted(rows,key=lambda r:r['path']))
else:
    (dest / TABLE).write_bytes((ROOT / TABLE).read_bytes())
    print(dest)
