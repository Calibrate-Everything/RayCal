Third-party notices for the RayCal project page
===============================================

Keep this directory and ../viser-demo/VISER-LICENSE.txt with copies of the
site. These licenses apply to the named software, fonts or explicitly named
asset, not to RayCal recordings, research data, derived geometry, figures,
videos, paper text or organizational marks. They grant no general right to
reuse the demonstration media. A software download published separately
from the site should carry its applicable notices too.

Site and fonts
--------------
Site-client.txt: Three.js (including TrackballControls), React, React DOM,
Scheduler, Astro's browser runtime and React integration, Vite preload helper,
and Mapbox Earcut as vendored in Three.js. Version numbers are for the outer
site build; the embedded Viser client carries a separate dependency graph.
Hls-js.txt: hls.js 1.7.5, loaded only for adaptive video on MSE browsers;
upstream copyright and attribution notices. The full license text is in
Apache-2.0.txt.
Remix Icon (Remix Design): file-pdf-2-line, github-line, braces-line from
@iconify-json/ri; https://github.com/Remix-Design/RemixIcon. See Apache-2.0.txt.
USF.txt: the upstream BSD notice for the USF website reference.
NotoSans-OFL.txt: Noto Sans Latin, from src/components/method-assets/OFL.txt.
Geist-OFL.txt: Geist Latin variable font, version 1.401; license from
https://github.com/vercel/geist-font/blob/1.4.01/OFL.txt, with the copyright
notice in the font's name table. Both fonts are under SIL OFL 1.1.

Offline Viser scenes
--------------------
../viser-demo/VISER-LICENSE.txt: the Apache 2.0 LICENSE file supplied by
Viser 1.1.1 (https://github.com/viser-project/viser/tree/v1.1.1).
RayCal packaged its offline viewer with site-specific page titles,
configuration, recordings and playback integration. The Python wheel's
metadata says MIT, but both its actual LICENSE and the tagged upstream LICENSE
contain Apache 2.0; we redistribute the text from the artifact.

Viser-frontend.txt: grouped notices and package versions for the JavaScript
client and worker bundles. Entries with identical texts share a block. This
includes the separately embedded zstddec/Zstandard bootstrap decoder;
@tabler/icons supplies icon data. The React notice also applies to the
react-reconciler code in @react-three/fiber. Upstream adapted Grid and Line
from @react-three/drei; its MIT notice is retained here. Viser-vendored.txt
supplements this with Viser's patched @three.ez/instanced-mesh and notices for
the Emscripten-compiled Gaussian splat sorter's runtime and system libraries.
Earcut, carried within Three.js, is in Site-client.txt.

Viser's built-in default environment lighting uses a converted Potsdamer
Platz HDRI by Greg Zaal (https://polyhaven.com/a/potsdamer_platz; CC0,
https://polyhaven.com/license). This credit applies to that asset only.

Identification and update check
-------------------------------
capture.html, scene.html and optimization.html have the same compressed
client. SHA-256 of the raw ASCII value of their script data-p attribute:
1d3ef2c03f91879ae5bfbc8a85ff91d124fe2cd58dfc0350a9638f948a81508f
This also matches viser/client/build/index.html in the 1.1.1 distribution.
SHA-256 of that distribution's viser/client/package-lock.json:
2df518d57396831ac0bb1bbd736db6905bdbeb1c98f688b93503b856f6cb420e

For an update, identify the new embedded payload and its upstream artifact
before reusing this inventory. In a temporary copy of that artifact's client,
install the exact lockfile and collect the keys of chunk.modules at Vite
generateBundle for both the production main build and the worker build.
Collect the license and notice files for the owning package versions, check
vendored sources and compressed/WASM assets separately, and check the site's
own lockfile and font notices independently. The viewer inventory describes
the locked build's contributing modules plus supplemental notices, not all
build tools in its npm tree or a claim that every export is used.
