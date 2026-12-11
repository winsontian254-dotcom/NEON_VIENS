#!/usr/bin/env python3
"""Neon Veins: Scratch Edition. Writes scratch/NeonVeins_Scratch.sb3 for TurboWarp (Simple 3D + Animated Text extensions).

    python3 scratch/gen/nvgame.py [out.sb3]

The story comes straight from NV_DATA in index.html, the authored plans from game_plans.json (scratch/gen/extract_game.cjs).
"""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from nvcore import *
import nvworld, nvstory, nvmission, nvtitle

if __name__ == '__main__':
    out = sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '..', 'NeonVeins_Scratch.sb3')
    P.save(out)
    import json
    json.dump(STORY['cond_nodes'], open(os.path.join(HERE, 'data', 'cond_index.json'), 'w'))
    print('wrote', out, os.path.getsize(out) // 1024, 'KB')
