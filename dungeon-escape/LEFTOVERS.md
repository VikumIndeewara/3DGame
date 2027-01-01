# Leftover work from version 1

Version 1 is frozen as `v1.0`. This is what its plan still had open on 1 January 2027. Tick a box when something is done.

## To do

Do 1 and 2 before changing the game rules, the bot, the prompt or the AI model. Both measure version 1 as it is now, so the results can later be compared with version 2.

- [ ] **1. Run the 100-wish test.** Ready, not started. Only 5 wishes back up the claim so far: 2 of 5 levels could be won on the first try, and 5 of 5 after repair.
  - Run `npm run evaluate` once a day until all wishes are done. `npm run evaluate -- report` shows the results so far.
  - Groq allows about 100 requests a day, and a wish can need four or more, so it takes a few days. Custom levels on the live site use the same requests.
  - Until it is finished, don't change `scripts/wishes.json`, the prompt, the AI model, the game rules or the bot. Menus, looks and sounds are safe to change.
- [ ] **2. Final exam of the difficulty model.** Test it on levels made by the AI. It is wrong by 10.2 points on levels made by a script; an early look at 10 AI-made levels showed about 18 points. The levels from the 100-wish test can be used for this.
- [ ] **3. Limits per visitor.** A daily limit for custom levels, so one visitor can't use up all Groq requests. Needed before sharing the link widely.
- [ ] **4. Results page.** Shows the numbers from 1 and 2 on the website.
- [ ] **5. "Too easy / just right / too hard" buttons.** Show if real players agree with the bot. Saving the answers needs a database.
- [ ] **6. dev.to article.** Needs the results from 1 and 2.

## Built, but I still have to test it myself

- [ ] The amount of water fits the wish
- [ ] The panel "How this level was made"
- [ ] Share links
- [ ] The model's guess next to the bot's result
- [ ] Stars and records

## Small ideas

- [ ] Monsters search for the player after losing sight
- [ ] Throw a stone: the noise lures a monster away
- [ ] Lantern flash: one use per level, stuns a monster for about 2 seconds
