#!/bin/sh
# After the indoor Blender run: render entrance + balcony in Blender, then assemble the film with music.
cd "$(dirname "$0")/.."
PY=${PY:-/tmp/claude-0/s/350844633589/bpyenv/bin/python}
until grep -q "ALL BLENDER DONE" out/blender_run.log; do sleep 60; done
for n in 01_entrance 12_balcony; do
  d=out/blender_extra/$n
  [ -f "out/parts/$n.blender.mp4" ] && continue
  echo "=== $n $(date +%H:%M)"
  N=$(python3 -c "import json;print(json.load(open('$d/anim_$n.json'))['frames']-1)")
  EX=-0.6; [ "$n" = 12_balcony ] && EX=0
  EXPOSURE=$EX nice $PY blender/render_shot.py "$d" "$n" "out/bframes/$n" 960 540 32 0 "$N" 3 > /dev/null 2>&1
  python3 blender/post.py "out/bframes/$n" "$d/anim_$n.json" "out/parts/$n.blender.mp4" 10 && echo "done $n"
done
node assemble.mjs && cp out/sukoon-stay-walkthrough.mp4 sukoon-stay-walkthrough-final.mp4 && echo COPIED
