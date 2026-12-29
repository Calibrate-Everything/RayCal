<p align="center">
  <a href="https://ray-cal.github.io/"><img src="https://calibrate-everything.github.io/RayCal/brand/raycal-pen-flow.svg" width="116" alt="RayCal"></a>
</p>

<h1 align="center">RayCal: Calibrating Generic Ray Models<br>for Any Camera from Video in the Wild</h1>

<p align="center">
  <a href="https://ray-cal.github.io/"><img src="https://img.shields.io/badge/Project-Website-2563EB?style=flat-square" alt="Project website"></a>&nbsp;<a href="https://arxiv.org/abs/2612.16551"><img src="https://img.shields.io/badge/arXiv-2612.16551-B31B1B?style=flat-square" alt="arXiv 2612.16551"></a>
  <a href="https://youtu.be/2ut5Hj6CaXA"><img src="https://img.shields.io/badge/Video-04%3A11-7254C5?style=flat-square" alt="Watch the 4-minute overview on YouTube"></a>&nbsp;<a href="https://ray-cal.github.io/#ray-map"><img src="https://img.shields.io/badge/Try-Ray%20Map-087D93?style=flat-square" alt="Interactive ray map"></a>
</p>

<p align="center">
  <a href="https://tomnotch.com/">Mukai&nbsp;(Tom&nbsp;Notch)&nbsp;Yu</a><sup>1,*</sup>&emsp;
  <a href="https://edgarfx.github.io/">Xiang&nbsp;Fei</a><sup>1,*,†</sup>&emsp;
  <a href="https://www.linkedin.com/in/anton-wietzke-82ab98185">Anton&nbsp;Wietzke</a><sup>2</sup>&emsp;
  <a href="http://www.wangwenshan.com/">Wenshan&nbsp;Wang</a><sup>1</sup>&emsp;
  <a href="https://www.laszlojeni.com/">László&nbsp;A.&nbsp;Jeni</a><sup>1</sup>&emsp;
  <a href="https://theairlab.org/team/sebastian/">Sebastian&nbsp;Scherer</a><sup>1</sup>
</p>

<p align="center">
  <sup>1</sup> Robotics Institute, Carnegie Mellon University &nbsp;·&nbsp; <sup>2</sup> Starlife Technologies, Inc.<br>
  <sub>* Equal contribution &nbsp;·&nbsp; † Project lead and corresponding author</sub>
</p>

<p align="center">
  <a href="https://youtu.be/2ut5Hj6CaXA"><img src="https://raw.githubusercontent.com/Calibrate-Everything/RayCal/website/assets/video/raycal-video.jpg" width="800" alt="Watch RayCal: Any camera · Unknown distortion · No checkerboard · Unconstrained motion"></a>
</p>

**Which direction does each pixel see?** RayCal recovers a dense map of viewing directions from a short video of a static scene. It needs neither a calibration target nor a predefined lens model. The same representation works for pinhole, fisheye, panoramic, and catadioptric cameras under a central camera model.

[Watch without YouTube](https://ray-cal.github.io/#video) · [Explore the ray map](https://ray-cal.github.io/#ray-map) · [See how it works](https://ray-cal.github.io/#method) · [Compare visual odometry](https://ray-cal.github.io/#odometry)

> **Code release pending.** This repository will host the RayCal implementation. The [paper](https://arxiv.org/abs/2612.16551), [video](https://youtu.be/2ut5Hj6CaXA), and interactive demos are available now.

## Citation

```bibtex
@misc{yu2026raycal,
  title         = {{RayCal}: Calibrating Generic Ray Models for Any Camera from Video in the Wild},
  author        = {Yu, Mukai and Fei, Xiang and Wietzke, Anton and Wang, Wenshan and Jeni, L{\'a}szl{\'o} A. and Scherer, Sebastian},
  year          = {2026},
  month         = dec,
  doi           = {10.48550/arXiv.2612.16551},
  url           = {https://arxiv.org/abs/2612.16551},
  eprint        = {2612.16551},
  archiveprefix = {arXiv},
  primaryclass  = {cs.CV}
}
```
