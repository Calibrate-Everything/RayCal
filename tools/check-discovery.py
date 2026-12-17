"""Smoke-test discovery from the static response only; browsers/JS are unnecessary."""
import json
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from urllib.request import Request, urlopen


class Head(HTMLParser):
    def __init__(self):
        super().__init__()
        self.meta, self.links, self.graphs = {}, [], []
        self.schema = False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == 'meta':
            self.meta.setdefault(a.get('name') or a.get('property'), []).append(a.get('content'))
        if tag == 'link':
            self.links.append(a)
        if tag == 'script':
            self.schema = a.get('type') == 'application/ld+json'

    def handle_endtag(self, tag):
        if tag == 'script':
            self.schema = False

    def handle_data(self, data):
        if self.schema:
            self.graphs.extend(json.loads(data)['@graph'])


base = sys.argv[1] if len(sys.argv) > 1 else 'dist'
def read(name):
    if base.startswith('https://'):
        with urlopen(Request(urljoin(base, name), headers={'User-Agent':'RayCal-DiscoveryCheck/1.0'}), timeout=20) as r:
            return r.read()
    return (Path(base) / (name or 'index.html')).read_bytes()


html = read('').decode()
head = Head()
head.feed(html)
canonical, = [x['href'] for x in head.links if x['rel'] == 'canonical']
page, article = head.graphs
assert canonical == page['url'] and page['mainEntity']['@id'] == article['@id']
authors = [a['name'] for a in article['author']]
assert len(authors) == 6 and authors == head.meta['citation_author']
assert head.meta['citation_title'] == [article['name']]
desc, = head.meta['description']
assert 'intrinsics' in desc and 'camera prior' in desc and 'any camera' in desc and desc.endswith('and more results.')
assert 'sufficiently informative tracks of a static scene' in html
assert 'noindex' not in head.meta.get('robots', [])
files = {x['href'].split('/')[-1] for x in head.links if x['rel'] == 'alternate'}
assert {'llms.txt','citation.bib','results.json'} <= files
guide = read('llms.txt').decode()
bib = read('citation.bib').decode()
assert 'camera prior' in guide and all(canonical+f in guide for f in ['results.json','citation.bib'])
assert all(a['familyName'] in bib for a in article['author'])
arxiv_id, = head.meta['citation_arxiv_id']
rows = bib.splitlines()[1:-1]
assert len({row.index('=') for row in rows}) == 1, 'BibTeX equals signs must align'
fields = {key.strip(): value.strip().rstrip(',') for key, value in (row.split('=', 1) for row in rows)}
assert fields['eprint'] == '{' + arxiv_id + '}' and fields['archivePrefix'] == '{arXiv}' and fields['primaryClass'] == '{cs.CV}'
assert f'https://arxiv.org/abs/{arxiv_id}' in bib
assert read(urlsplit(head.meta['og:image'][0]).path.split('/RayCal/',1)[1]).startswith(b'\xff\xd8')
results = json.loads(read('results.json'))
assert results['claims'] and 'PRaDA' in json.dumps(results) and '7.5' in json.dumps(results)
print('Static discovery passed: canonical, article, authors, scope, evidence, BibTeX, share image.')
