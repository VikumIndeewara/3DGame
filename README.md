# Dungeon Escape

A 3D browser game that builds its own levels. You describe a dungeon in plain words, an AI designs it, and the system checks, playtests and repairs the level before you play it.

**[Play it in your browser](https://3-d-game-five.vercel.app)** (you need a keyboard and a mouse)

![The start screen: a bot plays a dungeon in 3D next to the menu](dungeon-escape/screenshots/start-screen.png)

**The idea behind it:** an AI often designs levels that can't be won. Automatic checking and repair can make its answers reliable, and the improvement can be measured.

## The game

Collect the keys, unlock the doors and reach the exit before the monsters get you.

![The explorer carries a lantern through a dungeon while a red monster notices them](dungeon-escape/screenshots/gameplay.png)

- **Six ready-made levels**, two each for easy, medium and hard, all designed by the AI
- **Custom levels:** describe a dungeon and choose how hard it should be
- **Monsters** that patrol, see, hear, chase and attack
- **Ways to escape:** sneak, sprint, or leap over a monster
- **Stars and records** for finishing quickly
- **Share links** that hold the whole level, so no database is needed
- **Settings** for the keys, the music and the sound effects

| Key | Action |
| --- | --- |
| W A S D | Move |
| Mouse | Turn the camera |
| Shift | Run |
| C (hold) | Sneak |
| Space | Leap |
| E | Tap to pick up a key, hold to unlock a door |
| M | Sound on or off |

## How a level is made

```mermaid
flowchart TD
    A[Your wish and difficulty] --> B[AI plans rooms, keys, doors and monsters]
    B --> C[Code draws the plan as a map]
    C --> D{Checker: can it be won?}
    D -- yes --> E[Bot plays it 100 times]
    E --> F{Right difficulty and water?}
    F -- yes --> G[You play it]
    D -- no --> H[Problems in plain words]
    F -- no --> H
    H -- at most 3 repairs --> B
```

- **The AI plans, the code draws.** The AI (`gpt-oss-120b` on Groq) describes rooms and how they connect. Drawing the tiles is left to normal code, because the AI made more mistakes when it drew them itself.
- **The checker** proves that a level can be won, by searching every position together with the keys held and the doors opened. It ignores the monsters.
- **The bot** plays with the real game rules, but it isn't perfect: it reacts late and takes wrong turns. How often it wins decides the difficulty: easy is 80–95%, medium 50–79% and hard 20–49%.
- **The repair loop** sends every problem back to the AI. After three repairs you get the best level so far, even if its difficulty is a little off. If no try gives a level that can be won, you get a ready-made one instead.

The panel "How this level was made" shows every try, the prompt and the problems that were found.

## Results so far

**Repairing levels.** An early test with only 5 wishes, so these numbers are a first sign and not proof:

| | Levels that can be won |
| --- | --- |
| First try | 2 of 5 |
| After repair | 5 of 5 |

**Guessing the difficulty.** A model learns to guess the bot's win rate from the map alone. It was trained on 4,000 randomly generated levels and tested on 1,000 others:

| Model | Average error in percentage points |
| --- | --- |
| Always guess the average | 23.7 |
| Linear regression | 11.5 |
| **XGBoost** | **10.2** |

These test levels were made by a script, not by the AI. The website shows the model's guess next to the bot's result, but the bot decides.

## Run it yourself

You need [Node.js](https://nodejs.org) (I use version 24) and internet access.

```bash
git clone https://github.com/VikumIndeewara/3DGame.git
cd 3DGame/dungeon-escape
npm install
npm run dev
```

Then open <http://localhost:3000>.

The ready-made levels work right away. For custom levels, create a key at [Groq](https://console.groq.com) and put it in a file called `.env` in the `dungeon-escape` folder:

```
GROQ_API_KEY=your-key
```

The key is only used on the server and never reaches the browser.

| Command | What it does |
| --- | --- |
| `npm run check` | Checks that every ready-made level can be won |
| `npm run bot` | Lets the bot play every level |
| `npm run make -- "a flooded cave with two monsters" hard` | Makes a level in the terminal |
| `npm run build` | Builds the finished website |

## How the code is organized

| Folder in `dungeon-escape/` | What is in it |
| --- | --- |
| `src/rules/` | The game rules, without any graphics. The game, the checker and the bot all use the same code |
| `src/bot/` | The bot that playtests levels |
| `src/maker/` | The prompt, the drawing and the repair loop |
| `src/difficulty/` | Describes a level in numbers and guesses its difficulty |
| `src/render/`, `src/input/`, `src/audio/` | 3D graphics, controls and sound |
| `src/app/`, `src/server/` | The website and its server part |
| `model/` | Python code that trains the difficulty model |

Built with TypeScript, Three.js, Next.js and React. The model is trained in Python with scikit-learn and XGBoost.

## Credits

- Explorer, and most ready-made movements: [Quaternius](https://quaternius.com) (CC0)
- Drawing the sword: this work is based on ["Animation Sword Draw"](https://sketchfab.com/3d-models/animation-sword-draw-19f3505f867a49fd973883022c1261ee) by [neutralize](https://sketchfab.com/neutralize), licensed under [CC BY 4.0](http://creativecommons.org/licenses/by/4.0/). Changed: fitted to other characters and shortened.

## Status

This is a student project and still in progress. It is [online on Vercel](https://3-d-game-five.vercel.app). Custom levels use a free AI service with a daily limit, so they can be unavailable for a while. It grew out of a [2D Java game](https://github.com/VikumIndeewara/2DGame) that I made to learn object-oriented programming.
