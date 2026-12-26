# Tarkmap

A map and quest log for Escape from Tarkov. Take a screenshot in raid and it shows where you are, on your second monitor.

![Tarkmap showing the player's position on Customs, with extracts, quests and safes](docs/screenshot.png)

Early version, feedback welcome.

## Features

- Your position, facing direction and floor, updated with each screenshot
- Extracts for PMCs and Scavs, with what each one needs
- Quest locations, grouped by trader
- Safes, locked doors with the key they need, hidden stashes and other loot containers
- Downloads the latest data on startup and lists what changed

Tarkmap only reads the names of your screenshot files, because Tarkov puts your coordinates in them. It doesn't open the images, touch the game, or draw over it.

## Getting started

You need Windows, [Node.js](https://nodejs.org) 22 or newer, and an internet connection.

1. Download or clone this repo.
2. Double-click `start.bat`. It opens in your browser.
3. Pick the map you're about to play.
4. Take a screenshot in raid with the game's own screenshot key.

If your screenshots aren't in `Documents\Escape from Tarkov\Screenshots`, run `node server.js "D:\path\to\Screenshots"` instead.

## Good to know

- The quest data is for PvE. For PvP, change `GAME_MODE` in `tools/sources.js`.
- A dashed extract with a "?" isn't on the wiki, so check your in-game list before relying on it.
- Untick a quest or trader to hide its pins. Click a quest's name to highlight them.
- The arrow button under + and - zooms in on you.

## Development

`npm start` runs the app, `npm test` runs the tests, and `npm run update-data` refreshes the data by hand.

| Path | What it does |
|---|---|
| `server.js` | Watches the screenshots folder and serves the page |
| `position.js` | Reads the position from a screenshot's name |
| `public/` | The page: map, pins, side panel and Updates window |
| `tools/` | Downloads, checks and converts the data |
| `data/` | Downloaded data, created on first start |

An update is rejected if the new data looks broken, for example if a map loses over 40% of its quests. If the change is real, add `-- --force` to the update command.

The short extract notes in `tools/extract-notes.js` are only used while the wiki text they were based on stays the same. After editing them, run the update with `-- --notes-reviewed`.

## Credits

- Maps and game data: [tarkov.dev](https://tarkov.dev) and its [SVG maps](https://github.com/the-hideout/tarkov-dev-svg-maps) ([CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/))
- Extract details: adapted from the [Escape from Tarkov Wiki](https://escapefromtarkov.fandom.com/) ([CC BY-NC-SA](https://www.fandom.com/licensing))

## License

The code is [MIT](LICENSE). The maps and wiki text keep their own non-commercial licenses.

Unofficial fan project, not affiliated with Battlestate Games.
