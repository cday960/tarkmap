# Tarkmap

A map and quest log for Escape from Tarkov. Shows where you are each time you take an in-game screenshot.

1. Double-click `start.bat` and move the browser window to your second monitor.
2. Pick the map you're about to play.
3. Take a screenshot in raid with the game's own screenshot key.

It only reads screenshot file names, which contain your coordinates and facing direction. It doesn't open the images or interact with the game. Needs Node.js, and an internet connection for the map images.

Follow me keeps you centred without changing your zoom. The arrow button under + and - zooms in on you.

The side panel filters extracts, loot and quests. Click a trader's name to fold their quests away, or use the box beside it to show or hide all their pins. Click a quest name to zoom to it and highlight its pins, and again to clear the highlight. Untick quests you aren't doing; your choices are remembered.

Quest data is for PvE. For PvP, change `GAME_MODE` in `tools/sources.js` and run the update.

## Updates

The app refreshes its data from [tarkov.dev](https://tarkov.dev/api) and the wiki each time it starts. The **Updates** button lists what changed and can check on the spot. New maps appear once tarkov.dev has drawn them.

- If the new data looks broken (a map loses over 40% of its extracts or quests, say), the old data is kept and the Updates window says why. If the change is real, run `npm run update-data -- --force`.
- If the wiki changes an extract's requirements, the app shows the wiki's text instead of our note. To bring the note back, edit it in `tools/extract-notes.js`, then run `npm run update-data -- --notes-reviewed`.

If your screenshots are somewhere unusual, run `node server.js "D:\path\to\Screenshots"`.

## Files

- `server.js` watches the screenshots folder and pushes positions to the page
- `position.js` parses a screenshot name into coordinates and facing (`npm test`)
- `public/app.js` draws the map, floor and player marker
- `public/markers.js` draws extracts and quests and runs the side panel
- `public/loot.js` draws safes, locked doors and other containers
- `public/updates.js` runs the Updates window
- `data/` holds the downloaded data. It's created on first start, so don't edit it
- `tools/update-data.js` runs an update: `sources.js` downloads, `build-markers.js` converts, `compare.js` checks and lists changes

## Credits

- Maps and game data: [tarkov.dev](https://tarkov.dev) and its [SVG maps](https://github.com/the-hideout/tarkov-dev-svg-maps) ([CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/))
- Extract details: adapted from the [Escape from Tarkov Wiki](https://escapefromtarkov.fandom.com/) ([CC BY-NC-SA](https://www.fandom.com/licensing))

## License

The code is [MIT](LICENSE). The maps and wiki text keep their own non-commercial licenses.

Unofficial fan project, not affiliated with Battlestate Games.
