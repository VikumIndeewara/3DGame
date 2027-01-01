# Dungeon Escape: AI level designer

A 3D browser game that builds its own levels. A player describes a dungeon in plain words, an LLM designs it, and the system checks, playtests and repairs the level before anyone plays it.

The portfolio claim to prove: **automatic checking and repair makes unreliable AI output reliable, and the improvement can be measured.**

This is an AI engineer portfolio project. It grew out of an old Java 2D game (github.com/VikumIndeewara/2DGame) that I built to learn OOP.

---

## Current status

- **Phase:** Phase 4, the LLM level maker. Phases 1 to 3 are done.
- **Step:** 2, the repair loop, done and tested. A patrol may lead through a locked door: the monster skips those rooms until the player opens the door (built). The amount of water is checked against the wish too (built, waiting for my test): the LLM says how much the wish means, our code measures the map. `npm run make` sends a wish to Groq's `gpt-oss-120b`, draws the plan, lets the bot play it and sends problems back, at most 3 times. Step 1 (drawing plans) is done; the first level designed by an LLM is `data/old-levels/4-prison.json`. Early test with 5 prompts: 2 of 5 levels could be won on the first try and 5 of 5 after repair; when the model drew the tiles itself it was 1 and 3.
- **Difficulty model:** wrong by 10.2 points on the 1,000 test levels. Its final test on LLM-made levels comes in this phase. Python trains it; the website uses it in TypeScript (`predict.ts`) and shows its guess next to the bot's result (built, waiting for my test). The bot decides, not the model.
- **Website:** the game runs on a Next.js page; Vite is gone. The game can be stopped and started again. The server part, `/api/levels`, takes a wish and sends back a finished level. The start screen has a wish box, and the panel "How this level was made" shows every try, the prompt and the LLM's details (built, waiting for my test). A new level can be shared with a link that holds the whole level, so there is no database (built, waiting for my test). The main menu shows the bot playing `data/menu-level.json` in 3D, with Play (cards of the 6 ready-made levels, two for each difficulty, all designed by the LLM), Custom level (the wish box) and Settings (keys and sound, kept in the browser). A win earns 1 to 3 stars for its time, and each level card shows the player's record (built, waiting for my test). It is online at https://3-d-game-five.vercel.app (Vercel, publishes `main`). There are no limits per visitor; I decided to host it like this for now, because only a few people will get the link. Kept for later: the limits, and the final exam of the difficulty model.
- **100-wish test:** the wishes and `npm run evaluate` are ready, but it has not started. Once it starts, do not change `scripts/wishes.json`, the prompt or the model until it is done.
- **Version 1** is frozen as `v1.0`. New work happens on the branch `version-2`. Open work from version 1 is in `LEFTOVERS.md`.
- Keep this section up to date: when a step is finished and tested, update it.

---

## How to work with me

I'm a student building this to learn, and I need to understand every part I ship.

- **Work in small steps.** One step at a time from the build plan below. Don't jump ahead or build several steps at once.
- **Explain before you code.** Say what you'll change, which files, and why. Keep it short.
- **Explain new ideas.** If you use a Three.js, TypeScript or game-dev idea I may not know, explain it in one or two plain sentences.
- **End each step with a test I can do myself**, such as "walk into a wall, you should stop", and wait for me to confirm it works.
- **Suggest a commit** after each working step, with a clear message.
- **Ask when something is unclear.** Don't guess at design decisions; give me 2–3 options with your recommendation.
- **Stay in scope.** If an idea isn't in the plan, note it under "Ideas for later" at the end of this file instead of building it.
- Use simple English in explanations.

---

## Hard rules

1. **`src/rules/` must never import Three.js** or touch the DOM. It holds pure game logic: state in, state out. The 3D view, the bot and the checker all reuse this exact code later. Breaking this rule breaks the AI phase.
2. **Levels always come from JSON files.** Never hard-code a map in game code.
3. **One source of truth for game rules.** Write them once, in TypeScript. Never copy the rules into another language.
4. **Fixed timestep.** Game logic updates at a fixed rate (60 updates per second), separate from rendering, so results are the same on every computer. The old Java game had a speed bug from mixing these.
5. **Seeded randomness only.** Anything random in `rules/` uses a seeded random generator passed in, never `Math.random()`, so a game can be replayed exactly.
6. **Error messages in plain words** with positions, e.g. `The gold key at [6, 2] is inside a wall.` Later the LLM reads these messages to fix its own levels.
7. **No copyrighted assets.** No Mario sprites, no "Adventure Time" name. Use original or properly licensed models, textures and sounds.

---

## Tech stack

| Part | Technology |
| --- | --- |
| Game | TypeScript + Three.js |
| Rules, checker, bot | TypeScript (browser and Node) |
| Website and server | Next.js: shows the game, will run the level maker and its limits |
| Difficulty model | Trained in Python (scikit-learn, XGBoost), used in TypeScript |
| Level maker | An LLM API with structured output (Groq, `gpt-oss-120b`) |
| Later: database | PostgreSQL |
| Later: deployment | Docker |

Commands:

```bash
npm run dev      # start the dev server on localhost:3000
                 # localhost:3000/?dev=2 starts level 2 in developer mode: god mode, pause, slow motion
                 # localhost:3000/?dev=characters opens the character viewer
                 # in developer mode, saved code changes appear at once and the game goes on
npm run build    # type-check and build the finished website
npm run preview  # start the finished website (after npm run build)
npm run check    # check that every level can be won
npm run bot      # let the bot play every level 100 times per skill
npm run generate -- 50   # make 50 random levels in generated/
npm run plan -- my-plan.json   # draw a plan of rooms as a level and check it
npm run make -- "a flooded cave with two monsters" hard   # let the LLM make a level (needs GROQ_API_KEY in .env)
npm run evaluate # the 100-wish test; run it again each day until all wishes are done
npm run evaluate -- report   # only show the results so far
npm run dataset  # make the training data in data/ (about half an hour; can be resumed)
npm run dataset -- refresh   # after changing features.ts: measure again, keep the win rates
npm run shrink -- model.glb public/models/imp.glb Imp_Mace   # make a 3D model small; the last words are parts to leave out
npm run movements # fit all ready-made movements to our characters, for the character viewer
model/.venv/Scripts/python model/train.py   # train and test the difficulty model
```

---

## Folder structure

```
dungeon-escape/
├─ CLAUDE.md
├─ LEFTOVERS.md        # open work from version 1
├─ data/               # training data, and evaluation.jsonl with the 100-wish test
│  ├─ menu-level.json  # the level behind the main menu
│  ├─ movements.json   # which ready-made movements the game uses
│  ├─ viewer-level.json # the hall of the character viewer
│  └─ old-levels/      # the first ready-made levels, no longer in the game
├─ model/              # Python: trains the difficulty model (train.py)
├─ scripts/            # commands for the terminal
│  ├─ check-levels.ts  # npm run check
│  ├─ run-bot.ts       # npm run bot
│  ├─ generate-levels.ts # npm run generate
│  ├─ make-dataset.ts  # npm run dataset
│  ├─ draw-plan.ts     # npm run plan
│  ├─ make-level.ts    # npm run make
│  ├─ evaluate.ts      # npm run evaluate, the 100-wish test
│  ├─ evaluation-report.ts # prints its results
│  ├─ wishes.json      # the 100 wishes, and what each one clearly asks for
│  ├─ shrink-model.ts  # npm run shrink
│  ├─ convert-sword.ts # npm run sword
│  ├─ take-movements.ts # npm run movements
│  ├─ show-map.ts      # prints a level in the terminal
│  ├─ plans/           # an example plan
│  └─ level-files.ts   # finds and reads level files
├─ screenshots/        # pictures for the README
├─ public/
│  ├─ models/          # 3D models; only the explorer is in Git, because of the licenses
│  ├─ levels/          # level JSON files, played in order of file name
│  └─ sounds/          # optional custom sounds, see its README.md
└─ src/
   ├─ app/             # the website (Next.js)
   │  ├─ layout.tsx    # the frame around every page (styles in global.css)
   │  ├─ page.tsx      # the home page
   │  ├─ Home.tsx      # switches between the screens and the game
   │  ├─ MainMenu.tsx  # the first screen, with the living map behind it
   │  ├─ SettingsWindow.tsx # change keys, volume and mute
   │  ├─ CustomScreen.tsx # the wish box, waiting, and how the level turned out
   │  ├─ LevelsScreen.tsx # a card for every ready-made level
   │  ├─ LevelButtons.tsx # play a level or copy its link
   │  ├─ shareLink.ts  # puts a level into a link and reads it again
   │  ├─ LevelReport.tsx # the panel "How this level was made"
   │  ├─ LevelMap.tsx  # a small flat map of a level
   │  ├─ requestLevel.ts # sends the wish to our server
   │  ├─ CharacterViewer.tsx # the buttons of the character viewer
   │  ├─ moveLibrary.ts # asks our server for the ready-made movements
   │  ├─ Game.tsx      # starts the game in the browser and stops it again
   │  ├─ api/levels/route.ts # takes a wish, sends back a finished level
   │  ├─ api/movements/route.ts # lists and chooses ready-made movements, in developer mode
   │  ├─ levels/index.json/route.ts # the list of level files
   │  └─ sounds/index.json/route.ts # the list of sound files
   ├─ server/          # runs on the server only, never in the browser
   │  ├─ readyMade.ts  # lets the bot test the ready-made levels when the site is built
   │  ├─ moveFiles.ts  # reads the ready-made movements and saves the choices
   │  ├─ difficultyModel.ts # reads the trained model
   │  ├─ groq.ts       # asks the LLM; the only file that reads the secret key
   │  └─ savedLevels.ts # reads public/levels, to fall back on if the LLM fails
   ├─ listFiles.ts     # lists the files in a public folder; server only
   ├─ savedGame.ts     # keeps the running game when the code changes, in developer mode
   ├─ developer.ts     # developer mode: god mode, pause, slow motion; only with npm run dev
   ├─ viewer.ts        # the character viewer: plays one movement again and again
   ├─ movements.ts     # every movement it can show
   ├─ main.ts          # startGame(): connects rules + render + input + audio
   ├─ livingMap.ts     # the map behind the menu: the bot plays a level in 3D
   ├─ settings.ts      # the player's keys and sound, saved in the browser
   ├─ stars.ts         # how fast you must be for 1, 2 or 3 stars
   ├─ records.ts       # the player's best times, saved in the browser
   ├─ loadLevels.ts    # fetches and checks every level file
   ├─ rules/           # PURE game logic, no Three.js, no DOM
   │  ├─ level.ts      # level types, parseLevel(), validation
   │  ├─ state.ts      # game state type and createGame(level, seed)
   │  ├─ step.ts       # step(state, input, dt): one fixed update
   │  ├─ items.ts      # picking up keys, unlocking doors
   │  ├─ monster.ts    # patrol, sight, hearing, chase, attack
   │  ├─ checker.ts    # proves a level can be won
   │  ├─ random.ts     # seeded random numbers
   │  ├─ path.ts       # grid pathfinding (BFS)
   │  └─ tiles.ts      # what is solid, clear lines of sight
   ├─ bot/             # plays levels without graphics; uses rules/ only
   │  ├─ bot.ts        # how it decides, and the three skill levels
   │  └─ playtest.ts   # plays many games and sums them up
   ├─ difficulty/
   │  ├─ features.ts   # describes a level in numbers for the model
   │  ├─ predict.ts    # guesses the win rate with the trained model
   │  ├─ route.ts      # the whole way through a level
   │  └─ timedWalk.ts  # walks the route past the patrolling monsters
   ├─ maker/           # turns a wish into a level; no secret key in here
   │  ├─ make.ts       # makeLevel(): the repair loop
   │  ├─ prompt.ts     # everything the LLM gets to read
   │  ├─ difficulty.ts # the win rates for easy, medium and hard
   │  ├─ plan.ts       # what a plan looks like, parsePlan()
   │  ├─ shapes.ts     # rooms, corridors, caves, water as tiles
   │  ├─ wish.ts       # the rules for a wish, for the page and the server
   │  ├─ water.ts      # does the amount of water fit the wish?
   │  └─ draw.ts       # drawPlan(): places everything and checks the level
   ├─ generator/
   │  └─ generate.ts   # makes random levels that can be won
   ├─ render/          # everything Three.js
   │  ├─ view.ts       # everything in 3D for one level
   │  ├─ world.ts      # walls, floor, water, lights
   │  ├─ actors.ts     # player and monster models + animation
   │  ├─ ranger.ts     # the 3D model of the explorer; without its files, the block explorer stays
   │  ├─ clips.ts      # plays ready-made movements on a model
   │  ├─ joints.ts     # moves arms, legs and hands, for the Imp and the explorer
   │  ├─ imp.ts        # the 3D model of the monster; without its file, the block monster stays
   │  ├─ sword.ts      # the sword, its sheath and drawing it; without its file, it uses its claws
   │  ├─ swing.ts      # the three sword swings
   │  ├─ effects.ts    # glow and screen colours
   │  ├─ renderer.ts   # starts and removes a 3D canvas
   │  ├─ rubber.ts     # pulls and swings back, for the map behind the menu
   │  ├─ camera.ts     # follow camera
   │  ├─ freeCamera.ts # flies anywhere, for god mode
   │  ├─ items.ts      # keys and doors
   │  ├─ minimap.ts    # small flat map
   │  └─ hud.ts        # bars, keys, timer, hints, end screen (styles in hud.css)
   ├─ input/
   │  ├─ keyboard.ts   # turns keys into an Input object
   │  └─ mouse.ts      # turns the camera
   └─ audio/
      ├─ sound.ts      # built-in sounds and music, and when each one plays
      └─ customSounds.ts # loads files from public/sounds
```

The flow every frame: `keyboard → Input → step(state, input, dt) → new state → render(state)`.
The renderer only reads the state. It never changes game logic.

---

## Level format

Every level is one JSON file, whether written by hand, by a script, or by the LLM.

```json
{
  "name": "The original dungeon",
  "grid": [
    "################",
    "#..##....###...#",
    "#..##....###...#",
    "#..##....###...#",
    "#..............#",
    "#........#.....#",
    "#........#.....#",
    "##..######..#..#",
    "#~~~~~#~~~~~#...",
    "#~~~~~#~~~~~#..#",
    "#~##~~#~~~~~#..#",
    "################"
  ],
  "start": [1, 1],
  "exit": [15, 8],
  "keys": [
    { "color": "gold", "at": [2, 9] },
    { "color": "blue", "at": [7, 10] }
  ],
  "doors": [
    { "color": "gold", "at": [9, 4] },
    { "color": "blue", "at": [14, 8] }
  ],
  "monsters": [
    { "patrol": [[8, 10], [8, 8]] }
  ]
}
```

- `#` wall, `.` floor, `~` water.
- Positions are `[column, row]`, counted from 0. In 3D, column → x and row → z, one tile = one unit.
- Each key opens one door of the same colour and is used up.
- The exit may sit on the edge of the map; every other edge tile is a wall.

---

## Game rules (Phase 1)

The player wins by collecting keys, unlocking doors and reaching the exit before losing all health.

**Controls** (starting keys; players can change them in the settings): WASD move, Shift run, C (held) sneak, Space leap, E use (tap to pick up a key, hold to unlock a door). Movement is relative to the camera; the mouse turns the camera. (Not Ctrl for sneak: Ctrl+W closes the browser tab.)

Starting values (tune after playing; they came from the gameplay preview where a near-escape felt right):

| Setting | Value |
| --- | --- |
| Walk speed | 1.75 tiles/s |
| Run speed (sprint) | 3.4 tiles/s |
| Sneak speed | 1.15 tiles/s |
| Water speed | × 0.72 |
| Stamina | drains 1/3 per second while running (3 s from full), refills 0.15/s; when empty, drops to walk speed until partly refilled |
| Monster patrol speed | 1.25 tiles/s |
| Monster chase speed | 2.35 tiles/s (× 0.8 in water) |
| Monster sight | 3.5 tiles, about 70° cone, blocked by walls |
| Monster hearing | running in water 3.2 tiles, running on floor 2, walking in water 1.8, landing a leap in water 3.2; sneaking is silent |
| Alert pause | about 1.5 s between spotting and chasing |
| Leap | 0.5 s in the air, 1.75 tiles, costs 0.4 stamina; can't cross walls or closed doors |
| Monster confused | 1 s after the player leaps over it, then it chases |
| Player health | 3; each claw hit takes 1, then 1 s of safety |
| Claw attack | starts within 0.75 tiles, slashes after 0.4 s with 0.95 reach, 1.2 s in total |
| Use action | tap E to pick up a key; hold E 0.75 s to unlock a door |

**Monster behaviour:** patrol → (sees or hears player) → alert → chase using grid pathfinding → if the player escapes its sight for a while, search, then return to patrol (searching can come later).

**Leap:** the player can't be hit in the air, so they can leap over a monster. A confused monster can't attack. Space must be released between leaps.

**Doors:** once unlocked, a door opens and stays open. Monsters are blocked by locked doors but can walk through open ones.

**Movement:** the player moves freely, not tile by tile.

**On losing all health:** "You lost!" screen with a restart button (or R). Touching a monster does no damage by itself, but it notices.

**Look:** cosy low-poly dungeon at night: blue stone walls, dirt floor, glowing water, torches, a hooded explorer carrying a lantern, a red block monster with horns. Keep it simple; graphics are not the focus.

---

## Build plan

### Phase 1: playable game (done)

| Step | Build | Done when |
| --- | --- | --- |
| 0 | Vite + TS + Three.js project | Dev server runs |
| 1 | Level types, `parseLevel()`, loader | Map prints in console; a key placed in a wall shows a clear error |
| 2 | Draw the level in 3D | Walls, floor, water, lights visible from above |
| 3 | Player, keyboard, fixed-step movement, wall collision | Character walks, runs, sneaks, and is stopped by walls; slower in water |
| 4 | Follow camera | Camera stays behind the player smoothly and doesn't hide behind walls |
| 5 | Keys and doors | Keys can be picked up; the right key unlocks its door; HUD shows keys held |
| 6 | Monster | Patrols, spots/hears the player, alerts, chases around walls, attacks with claws |
| 7 | Win, lose, HUD | "Escaped!" and "You lost!" screens, restart, stamina bar, timer, minimap |
| 8 | Sound + 2 more levels | Footsteps, splashes, doors, roar, music; 3 levels load from JSON |

**Phase 1 is done when:** all 3 levels are playable start to finish, and a new level works just by adding a JSON file.

### Phase 2: checker and bot (done)
- **Checker:** proves a level can be won (ignoring monsters) by searching position + keys held + doors opened. Also validates closed walls, nothing inside walls, no monster begins where it can see the start (within its sight distance and no wall between). Returns plain-word errors.
- **Bot:** plays a level using `rules/` with no graphics. Must be imperfect (seeded random reaction time, wrong turns, imperfect timing) with three skills: beginner, average, expert. Reports win rate, time and near misses over 100 runs.
- **Known limit of the expert bot:** it saves stamina for a leap, so it walks when it should run if two monsters chase it through a narrow path. Its games are also nearly identical, so one bad moment can decide all of them (6% on one LLM-made level, average bot 59%). Tested on 90 random levels: always running fixes that level but lowers its win rate from 90% to 87%, so the rule stays. Judge difficulty with the **average** bot only.
- **Random level script:** makes valid levels for testing and training data.

### Phase 3: difficulty model (ML) (done)
- Dataset: ~5,000 script-made levels (plus LLM-made ones later), labelled by the average bot's win rate.
- Features: path length, monsters, water on route, key-to-monster distance, dead ends, how much of the route monsters can see.
- Models: average guess → linear regression → XGBoost. Cross-validation; final test on unseen LLM-made levels.
- Output: predicted win rate with a range.

### Phase 4: LLM level maker (now)
- Ready-made model via API, no fine-tuning. Prompt = rules + format + 3–5 example levels. Structured JSON output.
- Repair loop: checker errors and bot results go back to the LLM, max 3 rounds. Fallback to the closest saved level.
- Difficulty bands (average bot win rate): easy 80–95%, medium 50–79%, hard 20–49%.
- API key only on the server; prompt length limit, daily limit per visitor, spending cap.

### Phase 5: launch
- 100-prompt evaluation: winnable before/after repair, difficulty match, prediction error, time saved, cost, waiting time.
- "How this level was made" panel, results page, ready-made levels, share links, "too easy / just right / too hard" buttons.
- Deploy, README with diagram and results, dev.to write-up.

---

## Not doing (version 1)

Multiplayer, leaderboard, level editor, hiding spots, moving blocks, fine-tuning, reinforcement learning, fancy graphics beyond the look described above.

---

## Version 2: new graphics (now)

Ready-made 3D models with free licenses, in a darker dungeon with glowing lights. Only `src/render/` changes: the rules, the bot and the prompt stay the same.

| Step | Build | Done when |
| --- | --- | --- |
| 1 | Light and mood: glow, fog, colours, lantern shadows (built, waiting for my test) | The same level feels like a dark dungeon, and monsters are still easy to see |
| 2 | The Imp replaces the block monster. The small file and all its movements (walk, chase, claws, confused; moved in code) are built and committed. A sword in its right hand replaces the claws, in looks and sound only: same reach and timing. It hangs in a sheath on the hip; the Imp draws it when it notices the player and puts it back when it gives up (built, waiting for my test). It has three swings, used in turn: down across, back up, and from above; all hit after 0.4 s (built, waiting for my test). The sword must not go online before its license is checked. Next: getting the files onto the live site | Walking and claw attacks look right, and the claws still hit after 0.4 s |
| 3 | Explorer: the male Ranger outfit with a human head, both by Quaternius (CC0, so the files are in Git). Standing, walking, sneaking, running, leaping, picking up a key, unlocking a door, getting hurt, losing, and the lantern in its hand are built. Walking, running, getting hurt and losing now use ready-made movements from the Universal Animation Library by Quaternius (CC0), waiting for my test. In the character viewer, every movement of both libraries, and a sword draw by neutralize (CC BY 4.0, credited in the README), can be tried out on both characters and chosen for the game, also as a start, a main part and an end; the choices are in `data/movements.json` (built, waiting for my test) | Walking, sneaking and leaping look right |
| 4 | Walls and floor | Bricks and stones instead of plain blocks |
| 5 | Water, torches, sparks, splashes | Water moves, and running through it splashes |
| 6 | Keys, doors, decoration | Rooms look different from each other |
| 7 | Speed check and a graphics setting | Runs smoothly on a weaker computer |
| 8 | New screenshots, merge into `main`, `v2.0` | The live game is version 2 |

Decoration must never look like a wall you can't walk through, or hide a key or a monster. Model packs stay out of Git: some licenses forbid sharing the raw files, and the repository is public. Check the license of every pack first.

---

## Ideas for later

(Add ideas here instead of building them.)

- Throw a stone: the noise lures a monster away.
- Lantern flash: one use per level, stuns a monster for about 2 s.
