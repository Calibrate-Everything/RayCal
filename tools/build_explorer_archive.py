"""Package the existing archive without resampling. python3 tools/build_explorer_archive.py <paper checkout> <supplement checkout>
Requires jpegtran. Source datasets are not needed for the website build."""
from pathlib import Path
import argparse, json, hashlib, subprocess

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'public/explorer'
def read(f):return json.loads(f.read_text())
def save(f,data):f.write_text(json.dumps(data,ensure_ascii=False,separators=(',',':'))+'\n')

def main(paper,supp):
    arch=read(ROOT/'public/media/results/meta.json')
    gallery=read(ROOT/'public/fig/gallery/cases.json')
    scientific=read(ROOT/'public/fig/scientific.json')['cases']
    f4=paper/'fig/source/figure4'
    cases=read(f4/'data/index.json')
    cases={k:{**v,**read(f4/'meta-overrides.json').get(k,{})} for k,v in cases.items()}
    main_scores=read(f4/'support-percentages.json')
    supp_scores={r['id']:r for r in read(supp/'fig/source/supp-qual/support-scores.json')['rows']}
    support_file=paper/'fig/source/figure5/original/supcorr.jsonl'
    assert hashlib.sha256(support_file.read_bytes()).hexdigest()=='82c4397eb5a80433bcb686a86aa5a339ab7a002d070ab6ff977d7fe906de5391'
    bins={r['case']:r for r in map(json.loads,support_file.read_text().splitlines())}
    assert len(bins)==1098
    first={r['case']:(g['id'],r) for g in arch for r in g['rows']}
    def enrich(r,case,key,score,path,group):
        gid,row=first[case]
        assert row['label']==r['sequence'] and row['best']==[r['baseline'],*r['best']]
        d=bins[case]
        n,v=score['supported_pixels'],score['valid_pixels']
        assert abs(r['support']-100*n/v)<0.006 and 0<=n<=v
        return dict(key=key,case=case,group=group,camera=gid,title=r['title'],sequence=r['sequence'],best=row['best'],ours=r['ours'],pixels=[n,v],size=[d['W'],d['H']],path=path)
    featured=[]
    for r in scientific:
        k=r['key']
        row=enrich({**r,'title':r['name']+' · '+r['family']},cases[k]['case'],k,main_scores[k],'fig/qualitative/'+k+'-','Camera highlights')
        featured.append(row)
    for r in gallery:
        k=r['id']
        assert r['case']==supp_scores[k]['case']
        featured.append(enrich(r,r['case'],k,supp_scores[k],'fig/gallery/'+k+'/',{'S1':'Real and pinhole','S2':'Wide angle','S3':'Pinhole distortion','S4':'Fisheye distortion','S5':'Complex cameras'}[r['fig']]))
    assert len(featured)==56
    # A newer support export includes retried estimates. Never put its pixel statistics beneath a different run's map.
    audit={}
    strips=OUT/'strips'; strips.mkdir(parents=True,exist_ok=True)
    for g in arch:
        for i,r in enumerate(g['rows']):
            d=bins[r['case']]; assert d['gid']==g['id'] and d['bins'][0]['hi']==1 and sum(b['n'] for b in d['bins'])==d['n_valid']
            matched=r['ours']==[d['mean_err'],d['p90_err']]
            audit[r['case']]=[d['W'],d['H'],*([d['n_valid']-d['bins'][0]['n'],d['n_valid']] if matched else [])]
            if i%4==0:
                # Four-row starts are aligned to a 16px JPEG iMCU. Preserve quantized DCT coefficients rather than recompressing.
                assert r['y']%16==0
                end=g['rows'][i+4]['y'] if i+4<len(g['rows']) else g['height']
                p=strips/(g['id']+'-'+str(i//4)+'.jpg')
                subprocess.run(['jpegtran','-copy','none','-optimize','-crop',f"{g['width']}x{end-r['y']}+0+{r['y']}",'-outfile',p,ROOT/'assets/results'/(g['id']+'.jpg')],check=True)
    save(OUT/'featured.json',featured);save(OUT/'measurements.json',audit)
    print(len(featured),'featured;',len(audit),'archive cases;',sum(len(d)==4 for d in audit.values()),'exact-score support joins')
if __name__=='__main__':
    parser=argparse.ArgumentParser();parser.add_argument('paper',type=Path);parser.add_argument('supp',type=Path);a=parser.parse_args();main(a.paper,a.supp)
