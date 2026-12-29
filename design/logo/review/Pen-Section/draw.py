from pathlib import Path
from math import hypot
from bisect import bisect_left
import re
P=['#DB5087','#9B60DB','#586CDA','#328EC1','#23A898','#71B858','#D3B043','#EE8850','#DB5087']
def color(t):
 z=(t%1)*8;i=int(z);a=bytes.fromhex(P[i][1:]);b=bytes.fromhex(P[i+1][1:])
 return '#'+''.join('%02x'%round(x+(y-x)*(z-i)) for x,y in zip(a,b))
def xy(p):return f'{p.real:.3f} {p.imag:.3f}'
points=[]
for a,b,c,d in [(275+228j,285+195j,260+187j,233+204j),(233+204j,209+219j,181+268j,178+302j),(178+302j,176+328j,184+345j,201+345j),(201+345j,224+346j,248+321j,265+300j)]:
 for i in range(201):
  t=i/200;u=1-t;p=u**3*a+3*u*u*t*b+3*u*t*t*c+t**3*d
  if not points or abs(p-points[-1])>1e-8:points.append(p)
lens=[0]
for a,b in zip(points,points[1:]):lens.append(lens[-1]+abs(b-a))
def at(t):
 s=max(0,min(1,t))*lens[-1];k=min(len(lens)-1,max(1,bisect_left(lens,s)));v=points[k]-points[k-1]
 p=points[k-1]+v*(s-lens[k-1])/(lens[k]-lens[k-1]);n=v/abs(v)*1j
 # Mild pen pressure following the stroke; match the weight of the neighbouring handwritten a.
 from math import sin,pi
 w=4.3+1.35*sin(pi*t)**2+.25*sin(2*pi*t)
 return p,n*w
for tone in ['light','dark']:
 orig=Path('../Two-Rays/RayCal-'+tone+'.svg').read_text()
 ink='#17191E' if tone=='light' else '#F4F4F1'
 gold='#DBA01D' if tone=='light' else '#F2C450'
 # Each ray is a single filled calligraphic outline, including its open arrowhead.
 incoming='M60 117 C84 132 111 160 137 187 C163 215 191 244 215 266 L210 251 Q209 248 212 248 Q214 248 215 251 L224 276 Q225 280 221 279 L197 269 Q194 267 195 265 Q196 263 199 264 L212 269 C181 241 153 213 131 193 C106 167 82 142 58 125 Q54 122 56 119 Q57 117 60 117Z'
 outgoing='M238 277 C251 251 272 198 292 152 C302 130 311 109 318 95 L307 103 Q304 105 303 103 Q302 101 305 99 L324 83 Q327 81 328 85 L329 108 Q329 111 327 111 Q325 111 325 108 L324 96 C318 111 310 132 302 153 C282 201 258 252 242 279 Q240 282 238 281 Q236 280 238 277Z'
 letterTop=re.search(r'<g id="Ray".*?</g>',orig,re.S)[0]
 # Keep both a's and the l; the y's upstroke is feathered into its gold descender.
 letterTop=letterTop.replace('<path d="M260 99 C265 121 272 147 284 149 Q293 150 300 139"/>','<path fill="'+ink+'" stroke="none" d="M255 101 Q254 95 259 94 Q264 93 266 100 C271 121 276 142 284 144 Q291 147 302 131 Q299 146 291 152 Q284 158 277 151 C265 143 260 119 255 101Z"/>')
 lower=re.findall(r'<path[^>]+/>',re.search(r'<g id="Cal".*?</g>',orig,re.S)[0])[-2:]
 for anim in (0,1):
  defs=[];seg=[]
  def paint(t,prop):return f'{prop}="{color(t)}"'+(f' class="h-{prop}" style="animation-delay:-{(1-t)%1*14:.4f}s"' if anim else '')
  for k in range(100):
   t=k/100;u=(k+1)/100;p,n=at(t);q,m=at(u);v=(q-p)/abs(q-p)
   defs.append(f'<linearGradient id="c{k}" gradientUnits="userSpaceOnUse" x1="{p.real}" y1="{p.imag}" x2="{q.real}" y2="{q.imag}"><stop {paint(t,"stop-color")}/><stop offset="1" {paint(u,"stop-color")}/></linearGradient>')
   p-=v*(.26 if k else 0)
   seg.append(f'<path fill="url(#c{k})" d="M{xy(p+n)} L{xy(q+m)} {xy(q-m)} {xy(p-n)} Z"/>')
  for t in [0,1]:
   p,n=at(t);seg.append(f'<circle cx="{p.real}" cy="{p.imag}" r="{abs(n)}" {paint(t,"fill")}/>')
  css=''
  if anim:
   for prop in ['stop-color','fill']:
    css+='@keyframes h-'+prop+'{'+''.join(f'{i*12.5:g}%{{{prop}:{v}}}' for i,v in enumerate(P))+'}@media(prefers-reduced-motion:no-preference){.h-'+prop+'{animation:h-'+prop+' 14s linear infinite}}'
  svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 400" width="480" height="400" role="img" aria-label="RayCal"><title>RayCal — Pen Section</title><defs>'+''.join(defs)+'</defs><style>'+css+'</style>\n'
  svg+=f'<g id="outgoing-ray-behind"><path fill="{gold}" d="{outgoing}"/></g>\n<g id="handwritten-C">'+''.join(seg)+'</g>\n'
  svg+=f'<g id="incoming-ray-in-front"><path fill="{gold}" d="{incoming}"/></g>\n<g id="ink-lettering" fill="none" stroke-linecap="round" stroke-linejoin="round">'+letterTop+'<g stroke-width="11">'+''.join(lower)+'</g></g></svg>'
  Path('RayCal-'+tone+('-flow' if anim else '')+'.svg').write_text(svg)
