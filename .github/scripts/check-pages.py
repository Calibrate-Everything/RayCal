"""Fail before upload on broken local resources, LFS pointers, or unsafe links."""
from html.parser import HTMLParser
from pathlib import Path
import sys
from urllib.parse import unquote, urljoin, urlsplit

root = Path(sys.argv[1]).resolve()
origin = 'https://calibrate-everything.github.io'
base = '/RayCal/'


class Resources(HTMLParser):
    def __init__(self, page):
        super().__init__()
        self.url = origin + base + page.relative_to(root).as_posix()
        self.checked = set()

    def handle_starttag(self, tag, attrs):
        for key, value in attrs:
            if not value or value.startswith(('#', 'data:')):
                continue
            if key in ('src', 'href', 'poster', 'component-url', 'renderer-url'):
                links = [value]
            elif key == 'srcset':
                links = [candidate.strip().split()[0] for candidate in value.split(',')]
            else:
                continue
            for link in links:
                url = urlsplit(urljoin(self.url, link))
                if url.scheme not in ('http', 'https') or url.netloc != urlsplit(origin).netloc:
                    continue
                path = unquote(url.path)
                if not path.startswith(base):
                    raise ValueError(f'{self.url}: outside project base: {link}')
                target = root / path[len(base):]
                if target.is_dir():
                    target = target / 'index.html'
                if not target.is_file() or not target.resolve().is_relative_to(root):
                    raise ValueError(f'{self.url}: missing or invalid resource: {link}')
                self.checked.add(target)


if not (root / 'index.html').is_file() or not (root / '_astro').is_dir():
    sys.exit('Expected built Astro output, not the repository or public directory')
for path in root.rglob('*'):
    if path.is_symlink() or path.name.startswith('.') or path.name == 'node_modules':
        sys.exit(f'Unexpected path in Pages output: {path}')
    if path.is_file():
        with path.open('rb') as asset:
            if asset.read(42).startswith(b'version https://git-lfs.github.com/spec/'):
                sys.exit(f'Unresolved Git LFS pointer: {path}')
count = 0
for page in root.rglob('*.html'):
    resources = Resources(page)
    resources.feed(page.read_text(encoding='utf-8'))
    resources.close()
    count += len(resources.checked)
print(f'Checked built Pages artifact and {count} local HTML resource references.')
