#!/bin/sh
# Render every exported shot in out/blender with Cycles (10 fps, interpolated to 30) and post-process.
PY=${PY:-/tmp/claude-0/s/350844633589/bpyenv/bin/python}
cd "$(dirname "$0")/.."
for d in out/blender/*/; do
  n=$(basename "$d")
  [ -f "out/parts/$n.blender.mp4" ] && continue
  echo "=== $n $(date +%H:%M)"
  N=$(python3 -c "import json;print(json.load(open('$d/anim_$n.json'))['frames']-1)")
  $PY blender/render_shot.py "$d" "$n" "out/bframes/$n" 960 540 32 0 "$N" 3 2>&1 | grep -E "^FRAME|Error|Traceback"
  python3 blender/post.py "out/bframes/$n" "$d/anim_$n.json" "out/parts/$n.blender.mp4" 10 && echo "done $n"
done
echo ALL BLENDER DONE
