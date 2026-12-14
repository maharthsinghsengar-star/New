#!/bin/sh
# Re-render one shot from a fresh export dir and swap it into out/parts atomically.
# usage: blender/fix_shot.sh <exportdir> <shotname> [exposure]
cd "$(dirname "$0")/.."
PY=${PY:-/tmp/claude-0/s/350844633589/bpyenv/bin/python}
d=$1; n=$2; EX=${3:--0.6}
N=$(python3 -c "import json;print(json.load(open('$d/anim_$n.json'))['frames']-1)")
echo "=== fix $n $(date +%H:%M)"
EXPOSURE=$EX nice $PY blender/render_shot.py "$d/" "$n" "out/bframes/${n}_fix" 960 540 32 0 "$N" 3 2>&1 | grep -E "^FRAME|Error|Traceback"
python3 blender/post.py "out/bframes/${n}_fix" "$d/anim_$n.json" "out/parts/$n.fix.mp4" 10 && mv "out/parts/$n.fix.mp4" "out/parts/$n.blender.mp4" && echo "FIXED $n"
