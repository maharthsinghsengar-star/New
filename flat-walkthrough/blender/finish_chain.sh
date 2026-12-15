#!/bin/sh
# Render the balcony from its export, then assemble the film with music and copy it out.
cd "$(dirname "$0")/.."
blender/fix_shot.sh out/blender_extra/12_balcony 12_balcony 0 && node assemble.mjs && cp out/sukoon-stay-walkthrough.mp4 sukoon-stay-walkthrough-final.mp4 && echo COPIED
