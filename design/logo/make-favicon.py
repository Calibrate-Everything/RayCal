"""Build transparent tab-size adaptations of the approved Pen-Section-04 mark."""
from pathlib import Path
from tempfile import TemporaryDirectory
import subprocess
import xml.etree.ElementTree as ET
from zipfile import ZipFile

HERE = Path(__file__).resolve().parent
PUBLIC = HERE.parents[1] / "public"
NS = "{http://www.w3.org/2000/svg}"
ET.register_namespace("", NS[1:-1])
with ZipFile(HERE / "review/Pen-Section-04/RayCal-Pen-Section-04.zip") as source:
    root = ET.fromstring(source.read("RayCal-light.svg"))

# Keep the approved lettering, ray silhouettes and stacking order. Eliminate
# whitespace around the mark and thicken fine strokes for a 16-pixel tab.
root.attrib.update(viewBox="25 -12 428 428", width="64", height="64")
style = root.find(NS+"style")
style.text = """
  @media (prefers-color-scheme: dark) {
    [fill="#17191E"] { fill: #F4F4F1 }
    [stroke="#17191E"] { stroke: #F4F4F1 }
    [fill="#DBA01D"] { fill: #F2C450; stroke: #F2C450 }
  }
"""
for e in root.iter():
    if e.get("stroke-width") == "11":
        e.set("stroke-width", "19")
    if e.get("fill") in ("#17191E", "#DBA01D"):
        e.set("stroke", e.get("fill"))
        e.set("stroke-width", "4")
        e.set("stroke-linejoin", "round")

# The full artwork uses 100 tiny gradient quads. Use their authored
# centerline (Pen-Section/draw.py) to avoid sub-pixel seams in the C.
defs = root.find(NS+"defs")
defs.clear()
g = ET.SubElement(defs, NS+"linearGradient", id="spectrum", x1="0", y1="0", x2="0.2", y2="1")
for offset, color in [(0,"#db5087"),(.2,"#9b60db"),(.4,"#586cda"),(.55,"#328ec1"),
                      (.68,"#23a898"),(.8,"#71b858"),(.9,"#d3b043"),(1,"#ee8850")]:
    ET.SubElement(g, NS+"stop", {"offset": str(offset), "stop-color": color})
c = root.find(".//*[@id='handwritten-C']")
c.clear()
ET.SubElement(c, NS+"path", {
    "d": "M275 228 C285 195 260 187 233 204 C209 219 181 268 178 302 C176 328 184 345 201 345 C224 346 248 321 265 300",
    "fill": "none", "stroke": "url(#spectrum)", "stroke-width": "18", "stroke-linecap": "round"
})
ET.indent(root)
(PUBLIC / "favicon.svg").write_bytes(ET.tostring(root) + b"\n")

# ICO has no media queries. Mid-tone ink on transparent pixels keeps the
# fallback visible on both light and dark browser chrome.
root.remove(style)
for e in root.iter():
    for attr in ["fill", "stroke"]:
        if e.get(attr) == "#17191E":
            e.set(attr, "#787980")
with TemporaryDirectory() as tmp:
    svg = Path(tmp) / "mark.svg"
    svg.write_bytes(ET.tostring(root))
    subprocess.run(["magick", "-background", "none", "-density", "768", str(svg),
                    "-alpha", "on", "-define", "icon:auto-resize=48,32,16",
                    str(PUBLIC / "favicon.ico")], check=True)
