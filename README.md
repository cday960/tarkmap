# Tarkmap

A map and quest log for Escape from Tarkov. Take a screenshot in raid and it shows where you are, on your second monitor or in a small window pinned on top.

![Tarkmap showing the player's position on Customs, with extracts, quests and safes](assets/screenshot.png)

Early version, feedback welcome.

## Features

- Your position, facing direction and floor, updated with each screenshot
- Extracts for PMCs and Scavs, with what each one needs
- Quest locations, grouped by trader
- Safes, locked doors with the key they need, hidden stashes and other loot containers
- Downloads the latest data on startup and lists what changed

Tarkmap only reads the names of your screenshot files, because Tarkov puts your coordinates in them. It doesn't open the images, read the game's memory, or change its files.

## Getting started

You need Windows and an internet connection. Download one of these from [Releases](https://github.com/cday960/tarkmap/releases):

- **Tarkmap-Setup** installs it like a normal app.
- **Tarkmap-Portable** runs without installing. Unzip it anywhere and open `Tarkmap.exe`. Everything stays in that folder, including your settings.

Windows may warn about an unknown publisher, because the app isn't code signed.

1. Open Tarkmap and pick the map you're about to play.
2. Take a screenshot in raid with the game's own screenshot key.

It opens on your second monitor if you have one, and remembers where you move it. If your screenshots are somewhere unusual, change the folder in **Settings**.

### Run from source

Install [Node.js](https://nodejs.org) 22.12 or newer, download or clone this repo, and double-click `start.bat`. The first start takes a minute while it installs what it needs.

## Good to know

- The quest data is for PvE. For PvP, change `GAME_MODE` in `src/updater/sources.js`.
- A dashed extract with a "?" isn't on the wiki, so check your in-game list before relying on it.
- Untick a quest or trader to hide its pins. Click a quest's name to highlight them.
- The arrow button under + and - zooms in on you.
- **Hide menu** at the bottom left leaves just the map. Zoom with the scroll wheel.
- With one monitor, run Tarkov in borderless mode and press **Pin on top**. Tarkmap shrinks into a corner and stays above the game. Drag it wherever you like; it remembers its place. The faint slider at its top right changes how see-through it is, and **Settings** has which buttons it shows.

## Development

| Command | What it does |
|---|---|
| `npm start` | Runs the app |
| `npm run web` | Runs it in a browser instead, at http://localhost:5173 |
| `npm test` | Runs the tests |
| `npm run dist` or `scripts/build.bat` | Runs the tests, then builds the installer and portable zip in `dist/` |
| `npm run update-data` | Refreshes the data by hand |

| Folder | What's in it |
|---|---|
| `src/desktop/` | The Electron window |
| `src/server/` | Watches the screenshots folder and serves the page |
| `src/page/` | The page: map, pins, side panel, Updates and Settings |
| `src/updater/` | Downloads, checks and converts the game data |
| `data/` | The downloaded data, created on first start |

An update is rejected if the new data looks broken, for example if a map loses over 40% of its quests. If the change is real, add `-- --force` to the update command.

The short extract notes in `src/updater/extract-notes.js` are only used while the wiki text they were based on stays the same. After editing them, run the update with `-- --notes-reviewed`.

## Credits

- Maps and game data: [tarkov.dev](https://tarkov.dev) and its [SVG maps](https://github.com/the-hideout/tarkov-dev-svg-maps) ([CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/))
- Extract details: adapted from the [Escape from Tarkov Wiki](https://escapefromtarkov.fandom.com/) ([CC BY-NC-SA](https://www.fandom.com/licensing))

## License

The code is [MIT](LICENSE). The maps and wiki text keep their own non-commercial licenses.

Unofficial fan project, not affiliated with Battlestate Games.
