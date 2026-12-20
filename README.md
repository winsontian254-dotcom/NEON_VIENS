# NEON VEINS

A single-file browser-based cyberpunk narrative RPG built with Babylon.js.

**New Avalon, 2098.** The city is a vertical nation built around Helix Tower, a four-kilometre arcology whose upper gardens receive engineered sunlight while the districts below survive on rented oxygen, recycled water, and subscription medicine. You are Ghost, a courier whose identity was erased from every civic database. A message from a missing scientist sends you into a conflict over ASCENSION — a self-rewriting intelligence imprisoned beneath the city.

---

## Quick start

1. Open `index.html` in a modern browser (Chrome 113+, Edge 113+, Firefox 121+, Safari 18+).
2. Click to initialize → press any key → pick a profile → begin.
3. Everything runs locally. No server, no build step, no install. Babylon.js loads from CDN on first boot.

**Dev shortcuts** (append to the URL hash):

- `#dev&op=boss&scene=NEON HEIGHTS — ROOFTOP` — boot straight into an operation
- `#dev&op=hack&k=4` — hack operation with 4 terminals
- `#chapter=3` — jump straight to a chapter
- `#diff=hard` — override difficulty

---

## What's in the box

**Story**
- 76 chapters across 5 acts plus six endings, ~3,300 dialogue lines, ~410 branching choices
- 6 endings (A–F), stat-gated and flag-gated
- 52 main missions, 66 side quests
- **Act II-B, the Tidelines** (chapters 20A–20G, between "Break the Chain" and "Fire Across Avalon"): Rust Harbor's reef crustaci (Snippy, Pearl, Shelly, Hermit, Pincher and Claw'd, who speaks through CrustAI) against Helix's Cold Engine water pumps. Seven chapters, nine operations, side quests SQ61–SQ66, three encrypted "bubble signal" intercepts and a Tideline Reef entry in the Journal codex.
- The dialogue was rewritten in the cast's slang (Build 60); the Chinese translation follows it
- Walkable story scenes — speakers from the script stand in the level; walk up and talk to them
- Compiled script data (`NV_DATA`) is baked into the HTML

**Gameplay**
- **Open world free roam** — procedural New Avalon with buildings, pedestrians, patrols, gigs, vendors, and 24 hidden data shards
- **First-person operations** — stealth, silent takedowns, the ICE BREAK hacking matrix (pick codes along alternating rows and columns to upload a sequence before the trace finishes), shock-pistol combat, EMP pulse, dash
- **Boss fights** — multi-phase encounters with shields, rings, spirals, charges, and summoned adds
- **Arena waves**, **defend-the-uplink**, **hack-the-terminals**, **retrieve-the-shards**, **escort/rescue** modes
- **Overwatch of your choices** — every decision nudges 5 faction stats: Raven Trust, Voss Integrity, Civilian Hope, Corporate Leverage, AI Sympathy
- **Ending eligibility** is computed live from stats, flags, and side-quest completion
- **Save system** — checkpoint per chapter, snapshot-based chapter select, `localStorage` persistence

**Presentation**
- Cinematic title screen with animated skyline, flying traffic, holo signs, rain, searchlight beams
- Film-style cutscenes: the cast is blocked facing each other, the camera keeps to one side of the conversation (180° rule) and cuts on speaker changes between over-the-shoulder shots, close-ups, two-shots and establishing moves; it frames around walls and street props, eases in and out of first person, and shows dialogue as subtitles in the letterbox
- **Low-poly art direction** (Build 62): the whole game is drawn as a deliberate low-poly style. Every surface is lit by its own face (a material plugin, `NV.Style`), so curved shapes read as crisp facets; people are faceted mannequins of about 3,000 triangles with flat skin, hair and clothing colours (the hand-painted jacket keeps its zip and seams), the first-person gloves are about 650 triangles, and heads and bodies are drawn whole at every distance. Settings, Art style, switches back to smooth shading. Characters are built from one human kit made in Blender (`tools/blender/build_humans.py` writes the full-detail source, `tools/blender/lowpoly_kit.py` collapses it to the shipped kit); the head and hands start from the CC0 MakeHuman base mesh and faces are blank on purpose; the character creator shows a live 3D preview you can turn.
- Procedural portrait of Ghost on the character screen (2D canvas); dialogue is one subtitle line, with no box or portraits
- Procedural WebAudio score — 8 moods (title, story, stealth, combat, boss, explore, tense, ending) with adaptive layering, kick-ducked pads, a seeded lead hook and risers
- Spatial sound design, all synthesised: gunfire per weapon family with distance, air absorption, occlusion and a delay-based arrival; surface-aware footsteps; reloads, impacts, explosions, bullet whizz; per-level ambience beds (rain, sirens, thunder, machinery, crowd, servers); a heartbeat at low health, alarm siren and win/fail stingers
- Volumetric-looking light shafts, glow layer, chromatic aberration + film grain on high tier
- Quality auto-detection for weak hardware (Chromebooks, iGPUs, phones); resolution and preset changes are applied between frames so they never flash the screen
- Customisable crosshair (six styles, colours, size, outline, spread) and menu pointer (Settings, Crosshair & cursor)
- A promo banner for other websites: one `<script src="https://winsontian254-dotcom.github.io/NEON_VIENS/promo/banner.js" defer></script>` line shows a full-size Neon Veins banner with the live update list (options and an `<iframe>` version are described in `promo/src/app.js`)
- Daily reward and promo codes (**Rewards** on the title menu): a seven-day streak of credits, parts, lockpicks, consumables and XP, claimed once per calendar day, plus codes that each work once per device. Add codes with `python3 tools/promo.py add CODE "Name" cr=500 parts=10` (they are stored as hashes)
- **Achievements and lifetime stats** (title menu and both pause menus): 62 achievements in eight groups, each paying credits (and XP) once, and a statistics page (time played, kills, hacks, distance walked and driven, best drift, ...). They belong to the device and the account, are shared by all save slots and are merged between devices in the cloud.
- **Three save slots and New Game+**: Save Slots on the title menu continues, copies or deletes a slot; New Game asks which slot to use. A slot that has reached an ending can start New Game+: the same character keeps credits, armoury, cyberdeck, implants, armour, XP and perks, the world starts again, and the enemies are tougher (+30% health, +20% damage, +10% suspicion per level, up to 5). Signed-in players sync every slot to the cloud.
- **Key rebinding** (Settings, Controls): 21 actions, a swap when two want the same key, sprint and sneak as toggles; the key caps in the on-screen prompts follow your keys.
- **Day, night and weather in the open city**: one game hour per real minute, five kinds of weather (clear, overcast, rain, storm with lightning and thunder, fog) that change what guards see, how many people are out and how cars grip. A setting turns it off.
- **Side jobs** (the cyan job boards in the open city): six kinds of work (courier run, bounty, hostage rescue, car theft, data heist, contract hit) in three tiers, paid in credits and XP, with hazard pay in bad weather.
- **Daily and weekly challenges** (**Challenges** on the title menu; Credits moved to Settings): the same seeded operation for every player, played with a fixed kit in a temporary game, scored on speed, stealth and health, with medals, a daily streak and leaderboards (daily, weekly, best drift) for signed-in players. The account server needs `server/schema.sql` applied and `wrangler deploy` for the boards to work.
- **Hints** (Settings, Hints and next-step tips): a one-line NEXT suggestion under the title menu, at the top of the pause menus and in the open city's objective panel (a perk point to spend, the daily reward, a first Black Market visit, job boards, the Training Zone for a new player), plus one-time tips in the first hours (the open city, low health, being spotted, low ammo). *Show every hint again* in Settings resets them.
- **Benchmark** (title menu): a two-minute scripted run in three parts (a flight over the night city, a flight through a storm, a fight in the pillar arena) that measures average frames per second, 1% lows, frame times, draw calls and triangles, scores them, says whether your graphics preset suits the machine and can apply the suggested one. It uses a temporary character, never touches your save and restores your settings afterwards; the result can be copied or shared as text. Cancel with Esc (swipe in from the top-left corner or Back on a phone).
- **Accessibility** (Settings, Accessibility): interface size 90-130% (menus, HUD, touch buttons), subtitle size 85-185% and backdrop, and a colour-blind filter (protanopia, deuteranopia, tritanopia), next to the existing screen-shake, glitch, scanline and field-of-view options.
- Dynamic resolution scaling — trades pixels for frame time to hold ~50-60 FPS

---

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Move | `WASD` / arrows | Left stick |
| Look | Mouse | Right stick |
| Sprint | `Shift` | LT |
| Sneak | `C` / `Ctrl` | LB |
| Fire | Left click | RT |
| Jump (onto low cover; climb and wall-run in the city) | `Space` | A |
| Dash | `Alt` | B |
| Interact / Hack / Chokehold (hold) | `E` | X |
| EMP pulse | `Q` | Y |
| Reload | `R` | Select |
| Enter / exit vehicle (free roam) | `F` | X |
| ASCENSION assist / raise the firewall (Nuallink) | `V` | R3 |
| Open the Nuallink | `N` | Pause menu |
| PING (1 RAM: mark hostiles in range for 8 s) | `Z` | Touch: PING |
| Whistle (lures nearby patrols) | `T` | Touch: WHISTLE |
| Reflex Booster slow-motion (implant) | `B` | LB + RB · Touch: SLOW |
| Scan (1 RAM: devices, caches and lamps through walls) | `Y` | LB + Y · Touch: SCAN |
| Drive: throttle / reverse, steer | `W`/`S`, `A`/`D` | RT / LT, left stick |
| Drive: handbrake, boost, horn | `Space`, `Shift`, `H` | A, LB, R3 |
| Pause menu | `Esc` | Start |
| Hotbar slot / cycle | `1`–`9` / wheel | RB |
| Aim down sights (red dot, holo, 2.5× and 6× scopes) | RMB (hold `Shift` to steady a scope) | LT |
| Chat (multiplayer) | `Enter` | — |
| Volume down / up, mute | `-` / `=`, `M` | — |
| Advance dialogue | `Space` / click | A |
| Choose option | `1-4` / click | dpad + A |
| Auto-advance dialogue | `A` | — |
| Hold to skip | `Ctrl` | RB |
| Backlog | `L` | — |
| Journal | `J` | — |

---

## The overhaul (HUD, world, gameplay)

Everything in-game was reworked; the title screen and menus are unchanged.

**HUD (bold cyberpunk)**
- **Panels and vitals:** angled neon panels, and segmented health and energy bars with a white damage trail.
- **Weapon panel:** a big magazine counter, reserve, level and load.
- **Crosshair:** opens with spread, movement and recoil. It shows hit markers, and red kill and headshot markers.
- **Minimap:** a compass bezel and heading.
- **Threat and stealth:** a threat badge and stealth meter.
- **Damage feedback:** glitch shake when you're hurt, a pulsing red critical state under 30% HP, damage-direction arcs and floating damage numbers.

**World**
- **Buildings:** new facades with lit floors, blinds and silhouettes; neon corner strips and roof outlines; rooftop AC units, water tanks and blinking masts.
- **Street signage:** Tokyo-style vertical blade signs over the sidewalks, and animated holo billboards on the tallest towers.
- **Above the streets:** cables strung across the streets (some with lanterns), flying-car traffic lanes, and ad blimps circling the skyline.
- **Street level:** steam from manholes, and wet asphalt with puddle highlights. High tiers and above also mirror the neon in the street.
- **Sky:** a light-polluted night sky with a drifting cloud deck, plus teal and magenta colour grading.
- **People:** enemies wear helmets, chest plates and glowing trim (heavies in red). Pedestrians wear long coats and hats, and carry neon-rimmed umbrellas in the rain.
- **Explosions:** a white-hot core, a ground shockwave and a smoke column.

**3D models (all procedural, still one HTML file)**
- **Humans:**
  - a lathe-turned torso, pelvis and neck;
  - an egg-shaped head with jaw;
  - tapered limbs with joint caps, mitten hands with thumbs, and boots;
  - domed shoulder armour and a tank backpack;
  - flared coats.
- **Cars:** a wedge-profile extruded body, a glass canopy and a rear wing. Wheels have hex rims, and the lights sit flush.
- **Drones:** a teardrop pod with rotor arms.
- **Guns:** pistol, SMG, rifle, shotgun and sniper are built from extruded slides and receivers, with raked grips and magazines, stocks, muzzle brakes and scopes.
- **Heavy weapons, launchers, melee and gadgets:**
  - a rotary cannon with a six-barrel cluster, carry handle and drum;
  - a beam emitter with a focusing-ring stack;
  - a launcher tube with a sight, grip and flared muzzle;
  - a ribbed grenade with a pin;
  - a knife with a guard and a tapered blade;
  - a powered hammer, and a telescoping baton;
  - a wrist deck with a holo orb;
  - a drone remote with a mini quad;
  - a strike designator with a lens and a screen.

**No clipping**
- **Bodies and vehicles:** you can't walk through enemies, pedestrians, characters, cars or wrecks; enemies keep out of your body; pedestrians sidestep each other.
- **Rooftops:** rooftop units and tanks are solid and never overlap each other or the billboards. Antenna lights stand on masts.
- **Streets:** cables hang clear of lamps, signals and blade signs. Manholes stay off crosswalks.
- **Sky and cameras:** flying lanes avoid every solid structure, and the driving and skydiving cameras pull in instead of entering buildings.

**Gameplay**
- **Movement:** momentum (quick starts, quicker stops, floaty in the air), coyote-time jumps and jump buffering.
- **Enemy tactics:** guards take cover behind walls and crates (ducking between bursts), flank wide, fall back when hurt and lob grenades if you camp. Grenades show a red fuse ring, so get out of it.
- **Enemy call-outs:** "CONTACT!", "FLANKING!", "GRENADE OUT!", "RELOADING!" and more.
- **Hit reactions:** enemies flinch and slow down when hit.
- **Kill chains:** kills within 4 s chain for bonus credits.
- **Helix heat (open world):**
  - Being spotted, killing Helix units and carjacking raise heat, up to 5 ◆.
  - Response squads converge on you, with armoured heavies from 3 ◆.
  - Heat cools off after about 12 s with no one hunting you.

## HUD

Laid out like a data-terminal readout: **top-left** an implant-level shield, a thin energy line and a thick health bar with current and maximum, plus dash pips; **top-right** the framed minimap with the clock above it and a threat bar attached below (area name in free roam, `UNDETECTED` / `SUSPICIOUS` / `COMBAT` / `ENGAGED` in operations; the frame changes colour with it), then a column that holds the nearby landmark, the **discovery card** (a new landmark slides open there with its name, district and your landmark count) and the quest tracker (orange title, yellow `!` objective, cyan progress lines; a new objective opens up for a few seconds); **top-centre** the detection meter, wanted heat, timers and mission complications; **bottom-left** the consumable and weapon slots with weapon silhouettes; **bottom-right** contextual actions (`Reload [R]`, `Use item [G]`), the magazine and reserve as `014 | 0165` and the weapon's silhouette. Yellow `!` discs with the distance mark objectives in the world. Notifications in a level drop under the vitals instead of covering the map.

## Weapons in your hands

The pistol, SMG, rifle, shotgun, sniper rifle and the knife are modelled by hand in Blender (bevelled shells, serrations, ejection ports, rails with slots, handguard vents, a lit coil strip, a cutting edge that glows along the blade) and carried in gloved fists. Every weapon of a kind uses the same model in its own faction colours and accent light. The knife is held tilted, tip up and to the left, so you see the broad flat of the blade.

## Mission twists (the Mission Director)

Most operations used to be "walk to the exit". The Mission Director gives each infiltration, hack and retrieval a **twist** with its own rules, HUD rows, markers and way to fail. The briefing shows it under the story text. It is picked from the objective's wording and a seed (so a retry plays the same twist), and stays off in tutorials, co-op and story scenes.

- **Sabotage** — plant 2-3 charges on the machinery (press **E** beside one and stay close until the bar fills; planting is loud), then escape before the fuse burns down.
- **Assassination** — a heavily armoured Helix officer with bodyguards. They call for backup if they spot you. Take them down, then extract.
- **Keycard** — the exit is locked and one officer carries the card; it drops when they go down.
- **Hostage** — free a prisoner (hold **E**), who then follows you; they must be near the exit when you extract.
- **Lockdown** — stepping into the exit seals the building: hold the ring while reinforcements arrive.
- **Hold-out** / **Overload** (hack operations) — the last breach starts an upload you must stay beside, or overloads the reactor and starts a fuse.
- **Ambush** — taking a recovered piece can trip a squad.

Reinforcements arrive from out of sight and head for you. Developer hook: `#dev&allowgl&op=infiltrate&twist=sabotage` forces a twist (`sabotage assassin keycard hostage lockdown upload overload ambush`).

### Complications and new enemies

From act 2 on (act 1 on Hard), a mission can also carry **complications**, shown in the briefing and as chips at the top of the HUD: none in act 1, now and then in act 2, usually one afterwards and sometimes two (Hard and Hardcore add one, Story removes one). The same mission always rolls the same ones.

- **Reinforcements** — the first alarm calls squads in from out of sight (twice at most).
- **Blackout** — the lights drop and enemies see less, but their visors still glow.
- **Snipers** — marksmen on far posts. A red laser tracks you, locks for a quarter second (your moment to sidestep), then one fast shot.
- **Turrets** — fixed guns beside the objectives; an EMP stuns them.
- **Alarm tripped** — the guards start searching for you and a squad arrives every ~18 seconds until you leave (never combined with a timer twist).
- **Rushers** — fast, gunless melee units that wind up for a third of a second and lunge.
- **Shield troops** — a riot shield takes 88% off shots from the front (headshots take 65% off); go around the back, take them down from behind, or EMP them.

Developer hooks: `&comp=blackout,snipers` forces complications (`&comp=none` clears them) and `&kind=sniper|shield|rusher|turret` puts three of that kind in front of you.

## The Nuallink
Ghost's implant is a **Nuallink** node: the link that carries calls, messages and everything Helix pushes into your head. Open it from the pause menu, the Journal, or press **N** during an operation.

- **Inbox:** about 35 calls, messages and Helix notices from the story's cast (Raven, Noah, Mia, Boro, Dominion, ...), delivered by story position. Encrypted ones decode when opened ("TRANSLATED BY CRUSTAI"). A call that arrives between chapters rings as a card under the minimap in your next level.
- **Helix:** while enemies hunt you in an operation the **TRACE** meter climbs fast and falls slowly; at 100 Helix locks the line (trace back to 75, hostiles learn where you are, a bigger squad arrives, ASCENSION is cut off for 45 s). From 30 up Helix pushes **intrusions**: press **V** within about 1.5 s to raise a firewall (30 energy), or the map goes to static and the trace jumps. **Ghost Mode** switches the link off. A Signal Scrubber wipes the trace.
- **ASCENSION:** after chapter 4 it speaks on the link. Press **V** (R3 on a pad, the LINK button on touch) for its assist: *Pathfinder* marks every hostile for 12 s, *Scramble* freezes the ones within 14 m. Once per operation (twice at AI Sympathy 60+); each use adds a lot of trace. Its answers change with how you stand with it.
- **Clawd and CrustAI:** at the start of an operation Clawd reads out the twist and complications; CrustAI translates anything you cannot read.

The numbers are in the Dossier ("The Nuallink").

## The Cyberdeck
Every hack spends **RAM** from Ghost's cyberdeck (violet pips on the HUD, full at the start of a level, trickling back as you play; off in story scenes).

- **Three hacking games.** Each terminal is one of them, fixed by the level: **ICE BREAK** (the code matrix, 2 RAM), **HEX SEQUENCE** (a grid of two-digit hex codes to click in the order shown, 2 RAM) and **COMMAND PROMPT** (a real shell: `ls`, `cat`, `scan`, `login`, `knock`, `open`, `decrypt`, `hint`; read the files, find the way in, 3 RAM). A wrong move burns the session: noise nearby and a fresh start.
- **Cyberattacks and PING.** Cyberattacks from the hotbar cost 1-4 RAM by effect (a miss costs nothing); **Z** is a PING for 1 RAM that marks every hostile in range for 8 s. Neural Coolant refills the bank.
- **Upgrade and mods.** The Black Market's new **Cyberdeck** tab sells five deck marks (more RAM, faster recovery, more mod slots) and nine mods: Overclock Rig, Cryo Coolant, Buffer Extender, Ice Pick, Recursion, Echo Chamber, Ghost Protocol, Datamine and Helix Spoofer.

The numbers are in the Dossier ("The Cyberdeck").

## Silent work: chokeholds, knockouts and bodies
- **Hold E behind an unaware guard** for a chokehold. Let go after 0.6 s and they are knocked out for 6-90 s (the longer you held, the longer they stay down); hold to the end of the bar (4 s) and they die. Zip-tie a knocked-out guard (E on the body) or they wake up. Nonlethal weapons knock out instead of killing. Co-op and arena modes keep the instant takedown.
- **Bodies matter.** Search one (credits and sometimes an item), pick it up (E, you move at 60% speed) and hide it in a waste bin or behind cover. Guards who see a body go and look, then raise the alarm, and wake a knocked-out guard who is not tied.
- **Distractions.** **T** whistles (lures patrols within 12 m); the new quick-slot **Noisemaker** clatters where you aim.

The numbers are in the Dossier ("Silent Work").

## Cameras, locks, implants and the workbench
- **Security cameras** sweep a cone in operations and call the nearest guards when they see you (and raise the Helix trace). Shoot one to destroy it, or throw a **breaker box** (E): every camera goes dark for 45 s and guards see less for 25 s.
- **Locked caches** (and some interior stashes) open with a **lockpick game**: set each pin while the needle is in the green arc. You start with 3 lockpicks.
- **Cyberware** (Black Market tab, 3 slots): Reflex Booster (B = slow-motion), Subdermal Plating, Tendon Boosters, Cyberoptic Scanner, Nanite Repair, Silent Steps. The **Crafting** tab turns Weapon Parts into lockpicks, Noisemakers and other consumables.

The numbers are in the Dossier ("Tools of the Trade").

## Getting in: suspicion, uniforms, interrogation, alarms, vents
- **Awareness rings** float over guards who are getting suspicious, searching or hunting (hidden in hardcore).
- **Uniforms:** searching (tying or picking up) a guard takes their uniform: guards see you from 30% of the distance for 75 s, until you shoot, run near them or get spotted.
- **Interrogation:** press E on a zip-tied guard for patrol locations, the security layout, or a free hack.
- **Alarm panels:** an alerted guard near a panel runs to raise the alarm (reinforcements, trace +25). Knock them down or hold E at the panel to disable it.
- **Vents:** paired crawl spaces: E to crawl through unseen.

The numbers are in the Dossier ("Getting In").

## The floor as a system: scans, light, devices, daemons, hostages
- **Scanner (Y):** marks devices, caches, lamps and medkits through walls and maps every security device.
- **Light and shadow:** lamps light the floor; outside them guards see you from 60% of the distance. Shoot a lamp or cut the power.
- **Smart devices:** hack a decoy speaker (lures guards), an overload panel (stuns the room) or a vending machine for 1 RAM.
- **Daemons:** every hacked terminal offers a choice of three bonuses (camera loop, blackout, RAM, heal, trace scrub, ...).
- **Hostages:** grab an alerted guard in reach (E): the others hold fire for up to 8 s; E throws him.

The numbers are in the Dossier ("The Floor as a System").

## Progression: armor, attachments, perks, dodges, medals
- **Armor:** buy and equip a vest (30 / 60 / 100 armor): an armor bar under your health soaks up 65% of every hit; Armor Plates restore it.
- **Attachments:** two per gun (suppressor, extended magazine, laser sight, recoil stabilizer, hollow points), fitted at the Black Market.
- **Experience and perks:** takedowns, hacks, caches and finished operations earn XP; every 150 XP is a perk point for nine perks in three trees (Ghost, Netrunner, Gunner).
- **Perfect dodge:** dash through an enemy shot for a moment of slow-motion and 25 energy.
- **Medals:** winning an operation pays medals (Ghost, No Lethal Force, Flawless Hacker, Scavenger, Untouched, Swift, Clean) in credits and XP.

The numbers are in the Dossier ("Progression").

## Cars and drifting
Cars (press **F** by a parked one, or commandeer one in traffic) now have a real handling model: the car keeps its own velocity, so the tyres can lose grip and it slides. Steer hard at speed, brake into a corner or pull the **Space** handbrake (the DASH button on a phone) to break traction, then hold the throttle and steer into the slide to keep a **drift**. Drifts score points (speed x slide angle, a multiplier up to x5 for long slides) that pay out as credits, and a good drift earns a **mini-turbo** with exhaust flames. Cars come as a coupe, a sedan or a van, with steering and spinning wheels, brake lights, five gears with a rev bar, tyre smoke, skid marks and tyre squeal. A car has 100 health: scrapes only cost speed, hard hits damage it (smoke, sparks) and a full-speed wall destroys it. The Dossier has a "Driving and Drifting" section.

## Weapon feel
Every gun now moves like a gun. Recoil is a spring: the weapon kicks back and up with a little roll and sideways twist, then settles with overshoot, harder for the shotgun, sniper and rail cannon, and the camera climbs over a burst. The slide, bolt or pump works on every shot (an empty pistol locks its slide open), brass casings fly out and bounce on the floor, the muzzle puffs smoke, and the flash and report are different for every weapon type (pistol crack, SMG chatter, rifle bark, shotgun boom, sniper thunder, suppressed pfft). The gun lags behind when you turn, rolls into strafes, dips on landings, drops across your body when you sprint and is raised when you swap weapons.

Melee weapons have a cooldown (at least 0.6 s between swings) shown as a time and a row of pips on the weapon panel.

Reloads are animated per weapon: the pistol, SMG, rifle and sniper tilt, the magazine drops out of the well, your support hand fetches the next one and pushes it home, and the slide or bolt is racked if it was empty; the shotgun tips up and feeds shells in one at a time before it is pumped. Each step has its own sound. The ammo counter on the HUD animates too: the number and the row of rounds empty as the magazine leaves and fill again as the next one seats.

## Training Zone
**Training Zone** on the title menu opens a practice facility with a temporary character, so your save is never read or changed. Six rooms in a loop walk you through nineteen steps (movement, armory, range, live-fire drills, silent takedowns, a knife, hacking, a cyberweapon, cameras, locks, alarms, vents, a boss) and end at a green extraction beam. The steps are grouped into **six levels**: **Juno**, the facility's trainer, stands in each room and briefs the level on a card in the top corner, and when you clear a level a countdown ends in a **teleport** to the next room (the title lists the levels you have cleared, so you can start again from any of them). Every weapon in it is yellow and black practice gear wearing the TRAINING ZONE logo. There is no hotbar and no minimap (follow the signs and the guide marker): you carry one weapon at a time and each part issues you its own (sidearm in the hall, a different weapon every live-fire round (including a melee hammer), a stun pistol and then a knife for stealth, a cyberweapon for netrunning, a minigun for the boss); the armory board fits attachments, and you are lent implants, vests and a full cyberdeck. Dummies never shoot and stand up again a few seconds after they go down. The **live-fire drills** are six rounds of bots that shoot back and get harder every round (stationary gunners, movers, a melee round against holding gunners and rushers, a heavy, a riot shield + sniper + drone, then everything with grenades and a rusher); you cannot die in there, a fall restarts the round, and three falls wave you through. The last step before the exit is a **graduation exam**: THE INSTRUCTOR, a three-phase boss with a pylon-powered shield, fought in the exit hall at reduced strength (it gets easier each time you fall). The Dossier has a "Training Zone" section.

## Inside every building
Every building in the open city has a glowing door (1,133 of them). Press **E** at one to go inside: apartments, noodle bars, clinics, offices, warehouses, server rooms, clubs, and the named landmarks (halls, cathedrals, vaults, domes, factories). What a building is depends on its district and size, and it is the same place every visit. Inside you can talk to the people, search a stash for credits (once per save) and walk out through the glowing door back to the street.

## Hand-drawn levels & interiors
Missions, arenas and story scenes that happen indoors are hand-drawn plans, not random rooms: an office floor, a clinic, a warehouse, the Hive factory line, a metro station, the Underdeep caves, a nightclub and a records vault, plus server halls, a network lattice and orbital stations for the digital and space chapters. Each plan has its own furniture (shelving, beds, desks, counters, machines, server racks, sofas, tanks, planters, tables), cover, rails, patrol routes, terminals, pickups and enemy posts, and the layout an operation uses is picked from its scene heading and objective, so the same mission always plays in the same place. Fights out in the streets stay outdoors, with hand-placed barricades and pillars. Story scenes in Noah's clinic, clubs, offices, boardrooms, metro platforms, bars and small flats play in their own interiors, and Ghost's apartment is a lived-in bedroom with posters, blinds and neon light coming through them.

## Hardcore & performance

**Hardcore** is a fourth difficulty (New Game, step 3). Enemies hit twice as hard and have 40% more health, detection is 50% faster, you carry half the ammunition and the HUD shows no markers (the minimap draws streets only; no waypoints, no enemy or pickup dots). If an operation fails the run ends: the save is flagged dead the moment you die (closing the tab does not help), is erased, and a signed-in account's cloud copy is replaced by a tombstone so it cannot be restored. Endings and unlocked chapters stay. There are no chapter snapshots, no retry and no skip. Free roam, story scenes and multiplayer cannot end a hardcore run. A hardcore run cannot be made easier, not even by remaking the character.

**Performance.** Large repeated city sets (facade panels, windows, signs) are cut into chunks that draw only near the player (`NV.thinChunks`); pedestrians, guards and cars outside the active radius are switched off instead of simulated. Active triangles in free roam dropped from about 2.5 M to 0.7 M.

## Climbing & skydiving

In the city, keep pushing forward into a building to climb its wall; release forward to hang, dash to let go. At the top you mount the roof and can climb taller neighbours. Walk off an edge and you fall; drops longer than ~12 m become a steerable third-person skydive, and hard landings (street or roof) knock Ghost into a ragdoll. Guards lose sight of you on high rooftops.

## Weapon stats

Guns and melee weapons are rated on the script's 1–100 sheet: **Damage, Rate of Fire, Accuracy, Stability, Range, Magazine, Armour Penetration and Network Safety**. The Black Market shows each rating as a bar.
- The 25 weapons listed in the script use its exact numbers.
- Every other weapon is rated from its family baseline plus maker traits. Iron Angel gear is heavy and analogue, Helix, Aurex and predictive gear is smart but low on Network Safety, and Rust Harbor, Quiet Mile and Sector 9 gear is hardened.

How each rating plays:
- **Damage** sets hit damage.
- **Rate of Fire** sets the shot interval.
- **Accuracy** sets spread.
- **Stability** sets recoil kick.
- **Range** sets hit distance.
- **Magazine** sets how many shots fill the coil-heat bar before a reload. Reload time depends on the weapon family.
- **Penetration** adds damage against plated drones and bosses, and 75+ pierces a target.
- **Network Safety** matters near live hostile drones: below 50 a weapon's spread widens, and below 25 its smart lock is also lost.

### Upgrade trees

Every owned weapon has the script's five-level tree. Open it from the **LV** button in the Black Market.
- Levels II and IV improve core stats.
- Levels III and V are permanent A/B branch choices, for example:
  - Pistols: Gunslinger or Ghostwork, then Dead Certainty or Clean Exit.
  - Shotguns: Breacher or Crowd Control, then Final Door or Mercy Pattern.
- All ten families have their branches in the game, and each branch works in combat.
- Costs: Levels II–III use Weapon Parts, Level IV uses Military Components, and Level V also needs a Quantum Fragment or Living Cipher Thread for prediction, smart or ASCENSION-linked weapons.

### Ammunition & materials

- **Ammo families:** the script's ammunition families are shared by weapon type:
  - light, rifle, shells, precision, coil, heavy belts, micro-missiles, improvised rockets, power cells, restraint canisters, harpoon bolts and drone tokens;
  - plus the exotic Quantum Charges and Null Capsules.
- **Magazines and reserves:** the coil-heat bar is the magazine. Every shot draws from the family reserve, and the HUD shows `magazine | reserve`.
- **Getting ammo:**
  - You're resupplied to half of your carry limit at every deployment.
  - Fallen enemies drop ammo for the gun in hand, plus Weapon Parts. Lethal kills yield more.
  - Refills are sold in *Ammo & Workbench*.
- **Workbench:** converts a weapon's ammunition. Shotguns take slug, foam, shock or breaching loads for 4 Parts. Any ballistic gun can load Null Capsules or Quantum Charges.
- **Materials:**
  - Drones sometimes drop Military Components.
  - Bosses drop a module: Military Components, a Quantum Fragment and a Living Cipher Thread.
  - Completed operations pay Parts and Military Components.
  - Materials can also be bought.

### Tactical consumables

All 20 of the script's tactical, medical, hacking and crafting consumables are in, with its carry limits.
- **Quick slots:** Ghost carries four. Use **G** or d-pad ↓ to use the selected one, **X** or d-pad ↑ to pick the next slot, or tap a slot on touch screens.
- **Getting them:** buy them and bind them to Q1–Q4 in the Black Market's *Consumables* tab. Enemies sometimes drop common ones, and you start with 2 frags, 1 EMP and 2 Trauma Patches.
- **What they do:**
  - **Throwables:** Frag, EMP (10 s shutdown), Identity-Jamming Gas (breaks locks), Memory-Static, Coolant (also clears your weapon heat), Quantum Decoy (three echoes) and Solar Charge (anti-armour).
  - **Healing:** Trauma Patch heals 35% over 6 s, but heavy damage tears it. Noah's Kit heals 60% and blocks weapon hijacking for 20 s. Repair Foam restores armour, HP and drone life.
  - **Stimulant:** +20% move and reload speed, then 8 s of shaky aim.
  - **Protection:** Oxygen halves blast and fire damage for 90 s. Somatic Firewall stops forced launches for 20 s. The Pallbearer Shell survives one lethal hit.
  - **Hacking and stealth:** Neural Inhibitor pacifies one target. Neural Coolant resets hack cooldowns and cuts them 25%. Exploit Shard halves the next upload. Consent Key adds a stun to hacks and extra lock to smart guns. Signal Scrubber drops every hunter's track. False Telemetry sends hunters to a fake position.

## Parkour

City-only moves, built on the climbing system:
- **Running jump**: `Space` while sprinting (pad A, or DASH while running on touch). It carries extra momentum for roof-to-roof gaps. `Space` without sprint is still a dash.
- **Wall-run**: jump beside a tall wall while running forward to run along it. Jump again to kick off it.
- **Vault / mantle**: run into anything up to ~2.4 m above your feet (crates, low roofs, ledges mid-air) to vault straight on top.
- **Slide**: press crouch while sprinting.
- **Roll**: land a 12–27 m/s drop while sprinting or crouching to roll out instead of ragdolling.

## Your character: lifepath, appearance & attributes

New Game opens a four-screen creator laid out like a civic-records terminal. It boots, types its headings, sweeps scan lines over the art and flips values with a glitch (all of it switches off under reduced motion or the "no glitch" setting).

1. **Lifepath — pick one of three** from tall animated cards: **Lantern Row Kid** (street), **Helix Contractor** (corpo) and **Glass Wastes Courier** (nomad). Each carries its own numbers, a starting change to your standing with the city and two attribute minimums.
2. **Appearance** — presets, 12 skin tones, 8 hair styles and 10 hair colours, visor / optics / shades, glow colour, cyberware lines and jacket, as rows of arrows with swatch grids. Ghost's dialogue portrait and 3D body both use them.
3. **Attributes** — Body, Reflexes, Intelligence, Technical Ability, Cool. Each starts at 3, the lifepath raises two to a minimum, and you have four free points (level 8 at most).
4. **Difficulty** — a window onto the city and four buttons.

The creator never shows what a choice does in numbers. That lives only in the **Dossier**, a searchable, 21,000-word handbook (`DOSSIER` button in the creator or **H**, the title menu, and the Journal). It also works as a small database: **EXTRACT PASSAGE** keeps a paragraph as a note (kept on the device under `nv_extract_v1`), **EXTRACT ALL RESULTS** keeps everything a query found, **DOWNLOAD DOSSIER** / **DOWNLOAD NOTES** save plain text, and **EXPORT MY RECORD** writes a readable report of your own save (lifepath, attributes, progress, standing, journal, side quests, memories) with the raw save underneath. In the Android app these open the share sheet. The text lives in `i18n/dossier/NN-name.en.txt` with a Chinese twin `.zh.txt`; run `python3 tools/build_dossier.py` and then `python3 tools/build_zh.py`.

Saves from the old eight-background creator fold into a lifepath and attribute points by themselves (with a notice); older saves ask once whether to keep the character or remake it. Either way all progress is kept. The Journal has a **Remake character** button.

## Arsenal & Black Market

Walk up to a **Black Market** stall in the alleys of the open city (hidden deep in the alleys: pink diamonds and edge arrows on the minimap point to them; press **E** at the counter) to buy from the arsenal. The pause menu no longer sells anything, and there is no market during an operation, so buy before you go: 267 weapons, tools, drones, cyberattacks, environmental triggers, boss gear, strategic strikes and legendaries from the script. Pick a hotbar slot and equip; right-click a slot to clear it.

- Hotbar: **1–9** or mouse wheel (RB on gamepad). **LMB** uses the selected item, **RMB** aims down the gun's sight: pistols carry a red dot, SMGs and shotguns a holo sight, rifles a 2.5× scope and precision rifles a 6× scope. Aiming tightens spread and recoil and slows you down.
- Each item's behaviour comes from what it is: smart/predictive guns home in, rail/phase guns pierce, Echo guns repeat their shot, Null/EMP gear stuns and fries drones, nonlethal gear takes enemies down alive, melee is silent and one-shots unaware guards.
- Grenades, rockets and mines have area effects: frag, EMP, sleep gas, coolant freeze, decoys and gravity. Hacks can stun, turn guards against their squad, overload them, blind a squad, mark every hostile, or cloak you. Drones attack, heal, jam sensors or shield you. Environmental and strategic weapons call in crane drops, floods, coolant, kinetic rods, solar beams and barrages at the point you aim at.
- Every item has its own procedural 3D viewmodel (pistol, SMG, rifle, shotgun, sniper, rotary, laser, launcher, grenade, blade, hammer, baton, wrist rig, drone remote, strike designator), coloured by faction.
- Credits: 9 ¢ per kill, 14 ¢ per nonlethal takedown, 150 ¢ or more per completed operation, plus gigs and data shards. Multiplayer sessions start with 3000 ¢.

## Accounts, friends & cloud saves

A free account (email, username, password) unlocks the full game. Without one, Neon Veins is a **demo**: the first two chapters, no multiplayer.

- **Account hub** (title → Account): profile, **Friends** (add by username with live search, accept/decline requests, see who is online and what they are doing, one-click **Join** on a friend's co-op game, **Invite** friends from inside a session), **Cloud saves** (story save + chapter unlocks + endings; auto-upload while playing, manual upload/download/delete, newest-wins check when you sign in on another device), **Settings** (username, bio, colour, privacy toggles, change email/password, signed-in devices, sign out everywhere, delete account).
- Signed-in players keep the full game offline; the session token is remembered on the device.
- The server is `server/worker.js`, a Cloudflare Worker with a D1 database (`neon-veins-accounts`). Passwords are PBKDF2-SHA256 with per-user salts; sessions are random tokens stored only as hashes; logins and sign-ups are rate-limited.
- Deploy/update the server: `cd server && wrangler deploy`. Its URL goes in `DEFAULT_API` in `index.html` (players can also enter one under Account → Server).
- **Exporting the accounts database (owner only).** The Worker has a read-only `GET /api/admin/export` route that stays switched off until it has a secret: `cd server && wrangler secret put ADMIN_TOKEN` (type at least 24 random characters, e.g. the output of `openssl rand -hex 24`, and keep a copy in a password manager; never paste it into a chat), then `wrangler deploy`. After that `NV_ADMIN_TOKEN=... python3 server/export.py` (or run it without the variable to be asked for the token at a hidden prompt) writes users, friends, sessions, invites and cloud-save metadata to JSON and CSV files in a private folder: `--full` adds the save data itself, `--redact` leaves email, bio and activity out. Password hashes, salts and session tokens are never exported, and ten wrong tokens lock an address out for 15 minutes. For a raw backup with no code: `wrangler d1 export neon-veins-accounts --remote --output backup.sql` (that file does contain the password hashes, so keep it private).

## Languages — English · 简体中文 · 繁體中文

Settings → **Language · 语言** switches between English, Simplified Chinese and Traditional Chinese (picked automatically from the browser the first time). Everything is translated: menus, HUD, objectives, toasts, and the full story — every chapter, choice, ending and mission synopsis. With voice acting on, characters speak through the system's Chinese voices; if none are installed the dialogue simply stays silent instead of being read in the wrong language.

Translations live in `i18n/zh/` (Simplified; Traditional is generated with OpenCC) and are compiled into `index.html` by `python3 tools/build_zh.py`.

## Android app (Normal / Google Cardboard VR)

`android/` is a native Android project that wraps the game in a full-screen WebView.

**Download:** [`android/NeonVeins.apk`](android/NeonVeins.apk), about 2.3 MB, for Android 7.0+.

**Using it:**
- **Launcher:** pick **Normal Mode** or **Google Cardboard VR**. The choice is remembered, and you can switch at any time in-game from the pause menu (**Back** button), **Settings → Gameplay Mode**, or the story **VR** button.
- **Back button:** pauses or closes menus in-game. On the title screen it returns to the launcher.

**Works offline:**
- Babylon.js, the materials library and PeerJS are bundled in the APK, taken from npm (the same builds the CDN serves).
- Everything else the game loads from a CDN (fonts, WebGPU shader tools) is cached on the first online run, and cached files refresh at most once a day.
- With no connection at all, the game runs on WebGL2 if WebGPU's shader tools were never cached.

**Updates itself from GitHub** (public repo, no login):
- **The launcher checks the newest commit** on the development branch and shows it, and it rechecks every time you come back to the launcher. Tap the status line to check again.
- **Game changes download on their own.** The new `index.html` is verified against GitHub's hash and used from the next launch.
- **App changes offer an update.** When the Android app itself changes (`android/version.json` → `versionCode` goes up), an **INSTALL APP UPDATE** button downloads the new APK from that commit and opens Android's installer. The first time, Android asks you to allow installs from this app.

**Building:**
- **Android Studio / Gradle:** open `android/` and build. Gradle copies `index.html`, bundles the npm libraries and writes `build.json`.
- **No Android SDK:** run `pip install pyaxml cryptography`, then `python3 android/tools/build-apk.py` (needs a JDK). It signs with the committed debug key in `android/keystore/`; replace that key before publishing anywhere.
- **Every change to `index.html` rebuilds the APK in the same commit** (see `CLAUDE.md`).

## VR Mode (Google Cardboard)

Turn it on from **Settings → Gameplay Mode**, from **Switch to VR Mode** in the pause menu, or from the **VR** button on the story top bar. It switches instantly, with no reload and no lost progress.
- **Display:** a stereo split-screen camera (Babylon's `VRDeviceOrientationFreeCamera`). Lens distortion correction runs on WebGL; on WebGPU the view is split without it. The game asks for fullscreen and landscape.
- **Head tracking:** uses the gyroscope, and on iPhone asks for motion permission the first time. You look to aim, and movement follows your gaze.
- **Controls:**
  - Tap the screen or press the Cardboard trigger to use, take down or hack whatever is in front of you. Otherwise the tap fires. In dialogue, a tap advances the story.
  - Hold the screen to walk.
  - A Bluetooth gamepad works as normal.
- **HUD, dialogue and toasts:** shrunk into the left eye and mirrored into the right, so both eyes can read them.
- **Code:** the whole feature lives in one block in `index.html`, marked `/* ================= Google Cardboard & VR Mode Manager ================= */`.

## VR (WebXR)

Settings → **VR headset mode** (the page reloads). WebXR can't run on WebGPU, so VR mode uses Babylon's WebGL2 renderer. Then press the headset button in the bottom-right corner to enter VR. Works in the Quest Browser, or desktop Chrome/Edge with a PC VR headset. The page must be served over https or from localhost.

| Action | Controller |
|---|---|
| Move / drive | Left stick |
| Snap turn (30°) | Right stick |
| Fire / use hotbar item | Right trigger (the weapon sits in your right hand and aims where it points) |
| Interact (E) | Grip |
| Advance dialogue / confirm | A |
| Next hotbar item | B |
| Vehicle (F) | X |
| Sprint | Y |

A floating panel in front of you mirrors health, energy, the objective, prompts, dialogue and toasts, because HTML overlays can't be shown inside a headset. Menus (pause, settings, the Black Market) still need you to take the headset off.

## Controllers & touch

**Gamepad** (standard layout): left stick move, right stick look, RT fire, LT aim down sights or brake, A dash-stop / confirm / jump, B dash / back, X interact (hold near a car to enter), Y EMP, LB sprint / boost, RB or d-pad left/right switch hotbar item, L3 sneak, R3 horn, Select reload, Start pause. The left stick and d-pad navigate every menu, including the Black Market and Multiplayer screens. Gentle aim assist and rumble come on while you're using a controller.

**Touch** (phones/tablets, appears on first touch): left thumb joystick (push fully forward to sprint), drag anywhere on the right to look, buttons for fire, interact, dash, EMP, car, sneak, zoom and pause, and tap a hotbar slot to select it. Touch gets the same gentle aim assist. Menus, dialogue and choices are simply tapped.

**Mobile**: on phones and tablets the game detects the device, drops to lighter graphics, goes fullscreen and locks to landscape on the first tap, asks you to rotate the phone in portrait, pauses when the app goes to the background, and can be added to the home screen as a full-screen app. It needs a browser with WebGPU (recent Chrome on Android, Safari 26+ on iOS).

## Multiplayer

Title → **Multiplayer**. One player hosts and gets a 6-character join code; friends type it in to join (drop-in, any time).

- Peer-to-peer over WebRTC. [PeerJS](https://peerjs.com) is loaded from the jsDelivr CDN only when you open multiplayer, and its free public server is used just to connect players. After that, game traffic goes directly between players, relayed by the host.
- No story in multiplayer: the open world plus co-op missions. The host starts missions from the pause menu (**Co-op Missions**), and everyone drops in next to the host.
- Role-play: every player picks a character from the script, is seen by others as that character (name tag shows character · player name), and chat (**Enter**) appears in a bubble over their head and is spoken in that character's voice.
- Shared: enemy takedowns, hacked terminals, pickups, freed civilians, boss damage, mission success/failure. Traffic and pedestrians are local to each player.
- Friendly fire is a host option (off by default). Going down in a co-op mission respawns you at the start point.
- Multiplayer never touches your story save.
- Limitations: some strict networks (symmetric NAT, corporate/school firewalls) block direct peer-to-peer connections, and there is no TURN relay fallback.

## Architecture

The entire game lives in `index.html`. Internally it's split into modules under a single `NV` namespace:

```
NV.U          — utilities (math, RNG, colour, string)
NV.Audio      — procedural score, spatial SFX, vehicle engine and level ambience (WebAudio, no samples)
NV.In         — keyboard/mouse/gamepad input with edge detection
NV.Settings   — user preferences (persisted)
NV.State      — save data, faction stats, facts, journal, snapshots
NV.Cond       — condition evaluator for the compiled script
NV.Quality    — hardware detection + per-scene graphics setup
NV.Backdrop   — cinematic 3D scenes (city, tunnel, cyber, space)
NV.Level      — first-person operations (stealth/combat/hack/boss/free-roam)
NV.UI         — DOM overlay (menus, dialogue, journal, doors, credits)
NV.Story      — interpreter for the compiled chapter tree
NV_DATA       — the compiled script (chapters, missions, endings)
```

### Story node types

The script compiler emits a tree of typed nodes. `NV.Story.runNode` handles them:

| Node | Meaning |
|---|---|
| `scene` | Location change — swaps backdrop, may trigger a walkable level |
| `n` | Narration text |
| `l` | Dialogue line (speaker + text) |
| `sys` | System event — journal, side quest, evidence, star, ending tag, etc. |
| `choice` | Player choice with optional effects, flags, and sub-blocks |
| `cond` | Conditional branch (stat-based, fact-based, or branch-pointer) |
| `play` | Playable operation (infiltrate / hack / defend / arena / boss / retrieve / explore / free) |
| `final` | The ending door selection |

### Stat & fact memory

The game doesn't track a single "karma" number. It tracks:

- **5 faction stats** (0–100) that drift up and down based on dialogue effects
- **`flags`** — explicit named events (e.g. `autonomy`, `control`)
- **`facts`** — keyword stem sets recorded for every narrative beat the player experiences
- **`sides`** — side quest state (`open` / `done`)
- **`shards`** — collected data shard IDs
- **`memories`** — recovered memory fragments
- **`mysteries`** — outstanding plot threads

`NV.Cond` reads all of these to decide which conditional branches fire, which endings are eligible, and which dialogue variations play.

---

## Graphics tiers

Ten presets run from **Ultra** to **Potato** (plus *How the hell is your PC running WebGPU*). The default is **Auto**:

1. **GPU score.** The GPU's renderer string is matched against a performance table covering:
   - NVIDIA RTX 50–20 and GTX 10/16/9;
   - AMD RX 9000–400;
   - Radeon 8060S/890M/780M and other iGPUs;
   - Intel Arc, Iris Xe and UHD;
   - Apple M-series;
   - Adreno and Mali.

   This gives a rough score (≈ 3DMark Time Spy graphics). Some examples:

   | GPU | Score | Auto tier |
   |---|---|---|
   | Radeon 8060S | ≈ 11.5k | Very High |
   | RTX 3060 | ≈ 8.8k | High |
   | GTX 1660 | ≈ 5.4k | Medium High |
   | Intel UHD 620 | ≈ 0.45k | Very Low |

   Laptop dGPUs are scored lower, phones are capped for heat, and very high-resolution screens drop one tier. Unknown or masked GPUs fall back to CPU cores and memory.
2. **Frame-rate governor.** Dynamic resolution adjusts `hardwareScalingLevel` every ~1.2 s. If that alone can't hold the target frame rate, Auto steps the whole preset down a tier (after ~5 s below 70% of the target), or back up (after ~15 s of headroom), staying within two tiers of the detected one.
3. **Re-detection.** Auto re-detects when the GPU changes. The Graphics menu shows the detected GPU and its score. Picking any preset, or changing any option, turns Auto off.

The renderer prefers WebGPU and falls back to WebGL2 automatically.

---|---|---|---|---|---|---|
| **Low** | Chromebook, mobile, iGPU, ≤4 cores, ≤4GB | 160% scale | off | FXAA only | 450 | no beams, no cones |
| **Medium** | default | 115% scale | ¼ ratio | FXAA | 1500 | beams + cones |
| **High** | discrete GPU | native DPR | ½ ratio | FXAA + chroma + grain | 3600 | ACES tonemap |

The renderer prefers WebGPU, falls back to WebGL2 automatically.

Dynamic resolution adjusts `hardwareScalingLevel` every ~1.2 seconds based on measured FPS.

---

## Endings

Each ending has a stat/flag gate. The game tells you what you're missing.

| Ending | Title | Requirement |
|---|---|---|
| **A** | The Long Blackout | Always available |
| **B** | One Mind, One World | AI Sympathy ≥ 60 |
| **C** | Open Sky | AI Sympathy ≥ 55 + 3 autonomy choices |
| **D** | The Crown of Glass | Corporate Leverage ≥ 58 or Elena alliance |
| **E** | Concord | SQ45 + SQ50 + Hope ≥ 60 + no Dominion alliance |
| **F** | █████ | ... |

---

## Save data

Everything lives in `localStorage`:

- `nv_settings_v1` — user preferences
- `nv_save_v1` — current game state
- `nv_meta_v1` — endings unlocked, chapter snapshots

Chapter snapshots are taken at the start of every chapter, so **Chapter Select** can jump you to any point you've reached.

---

## Known limitations & risks

- **`NV.Cond.pick()` uses fuzzy keyword stems** to match conditions against recent facts. It's clever but can fire on unrelated facts that happen to share stems. Verify branch behavior manually for critical scenes.
- **`runOp` retry loop is unbounded.** A stuck operation can theoretically loop forever. Add a max-retry guard if it becomes an issue.
- **`NV.Quality.detect()` uses GPU name matching.** New GPU models (Adreno 6xx/7xx, M4, etc.) may fall through to the wrong tier. Update the regex as needed.
- **Mid-operation saves don't exist.** Dying restarts from the chapter checkpoint, not from the last objective.
- ~~The `#op=` dev hash is live in production.~~ Fixed: dev hashes now need `#dev&...`.
- **Walkable story scenes are decided by heuristic** (`settings.walk && !chapter70 && has-ghost && theme !== space`). Some scenes become levels, some don't, and the player can't predict which without trying.

---

## File size

Single HTML file, currently around 1MB (grows with script rebuilds). It has been tested up to 100MB+ in similar single-file projects, so size is not a concern for this game.

---

## Credits

- **Engine:** Babylon.js
- **Human head, hands and eyes:** the MakeHuman community's base mesh and eye texture (CC0, see `assets/src/makehuman/README.md`)
- **Story & script:** copilot in word
- **Music & sound:** real-time WebAudio synthesis
- **All code:** claude opus 5.5, deepseek v4.1 flash

> *"Who is outside the model?"*
