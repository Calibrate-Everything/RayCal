from pathlib import Path
import re
for f in Path('../Pen-Section').glob('RayCal*.svg'):
 s=f.read_text()
 # Refit R's leg to the right portion of the bowl, not the stem/bowl junction.
 s=re.sub(r'(<g id="incoming-ray-in-front"><path fill="[^"]+" d=")[^"]+', r'\g<1>M85 111 C103 132 123 157 145 184 C171 216 197 248 215 266 L210 251 Q209 248 212 248 Q214 248 215 251 L224 276 Q225 280 221 279 L197 269 Q194 267 195 265 Q196 263 199 264 L212 269 C188 243 164 215 139 190 C119 165 98 140 80 119 Q77 115 80 112 Q82 110 85 111Z',s)
 # Root of outgoing ray at peak curvature on upper Bezier. C overlays the root.
 s=re.sub(r'(<g id="outgoing-ray-behind"><path fill="[^"]+" d=")[^"]+',r'\g<1>M269.8 198.6 C282 179 298 152 312 129 L335 93 L322 102 Q319 103 318 101 Q317 99 320 97 L342 81 Q345 79 345 83 L345 107 Q345 110 343 110 Q341 110 341 107 L340 95 L319 132 C304 158 289 184 274.4 201.8 Q272 205 269.9 203 Q268 202 269.8 198.6Z',s)
 s=s.replace('<path d="M217 103','<path transform="translate(7 0)" d="M217 103').replace('stroke="none" d="M255 101','stroke="none" transform="translate(14 0)" d="M255 101')
 f2=Path(f.name);f2.write_text(s)
