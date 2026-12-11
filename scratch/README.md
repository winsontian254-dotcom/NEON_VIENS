# Neon Veins: Scratch Edition (TurboWarp)

`NeonVeins_Scratch.sb3` is the game rebuilt as a Scratch project for **TurboWarp** (https://turbowarp.org, or the TurboWarp desktop app).
Open it with *File > Load from your computer*. It needs two TurboWarp extensions, which load by themselves because the project carries their addresses:

* **Simple 3D** (Xeltalliv) for the first-person 3D: https://extensions.turbowarp.org/Xeltalliv/simple3D.js
* **Animated Text** (Scratch Lab, by Lily) for the dialogue and the HUD text

Use the full-screen button and let it run at 60 FPS (the project asks for 640 x 360 at 60). It also runs in the packager / desktop app.

> **About "Glue 3D".** Glue3D (gl00b's engine) is not an extension: it is a whole game engine written in Scratch with its own editor and its own scripting language,
> and games are made *inside* it. A project cannot be generated for it from outside (its file format is not public), so this port uses Simple 3D, the 3D extension
> that ships with TurboWarp.

## What is in it

Everything that is *content* comes straight from the HTML game's own data, not retyped:

* **The whole story**: all 82 chapters (Acts I-V, the Tideline chapters 20A-20G and the six endings 70A-70F), 3,282 spoken lines, 1,269 narration lines,
  412 choices with their stat effects, the 49 conditional scenes (stat checks, side quests, remembered choices), the `sys` banners (missions, side quests,
  journal, evidence, mysteries, memories, paper stars), the 100 operations and the six-door finale with the game's own gates for endings A-F.
  Dialogue is English; the Chinese translation is not in this edition.
* **Every authored space**: the 34 hand-drawn plans of the game (13 mission plans, 13 story spaces, the arenas and the Tideline spaces) are rebuilt as 3D
  levels. Every story scene (321 headings) plays in front of the plan the game itself chooses for it (`NV.sceneInterior`); every operation is played on the plan
  the game picks (`NV.layoutFor`). Operations that the game runs in its open city use three generated city-block maps here.
* **Operations in first person**: WASD + turning, five weapons that unlock as the story goes on, hitscan shooting, guards / heavies / rushers / a boss with line
  of sight, terminals to hack (hold E), intel and package pickups, medkits, civilians, and the objective of each mode: infiltrate, hack, explore, retrieve,
  defend (timed waves), arena (three waves) and boss.
* **Screens**: title, chapter select, journal (J anywhere), standing with Raven / Voss / Hope / Leverage / AI (I anywhere), how to play.

## What is not in it (it is a Scratch project, not the HTML game)

The open city and its side jobs, interiors of every building, cars and drifting, the black markets, the cyberdeck and its hacking mini-games, perks, armour,
cyberware, attachments, the Nuallink, accounts and leaderboards, saves, the Chinese translation, sound and music. Operations use simple cube-built people and
one weapon model; the HTML game's detail is not reproduced.

## Rebuilding it

```
python3 scratch/gen/nvgame.py                 # writes scratch/NeonVeins_Scratch.sb3 (reads NV_DATA from index.html and scratch/gen/data/game_plans.json)
node scratch/gen/extract_game.cjs scratch/gen/data/game_plans.json   # refreshes the plans / routing from the HTML game (needs Playwright)
node scratch/gen/check_conds.cjs scratch/NeonVeins_Scratch.sb3 80    # checks the story branching against the HTML game on 80 random saves
```

`scratch/gen/sb3lib.py` is a small DSL that writes the Scratch blocks; `story_data.py` compiles the story into lists; `nvworld.py`, `nvmission.py`,
`nvstory.py` and `nvtitle.py` are the project. Test hooks: the variables `devPlan`, `devMode`, `devRow` start an operation directly, `autoplay` plays the
story by itself (`autochoice` 1 = first option, 2 = last, 3 = random).
