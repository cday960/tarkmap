// Short hand-written versions of what each extract needs, in place of the wiki's longer text.
// Each note is only used while the wiki still says what it said when the note was written
// (see reviewed-wiki.json). After editing notes, run: npm run update-data -- --notes-reviewed
const FLARE = 'Fire a green flare high into the sky from the signal area.';
const FLARES_LIT = 'Open only when green flares are lit.';
const CAR = 'Costs a fee per player (roubles, or euros in PvP Season), 4 players at most. Leaves once.';
const CLIMB = 'Needs a Red Rebel ice pick and paracord, and no armor vest.';
const NO_BACKPACK = "You can't be wearing a backpack.";
const codeWord = (word) => `Needs the note with code word ${word}.`;
const COOP = 'Needs a PMC and a Scav together.';

export const EXTRACT_NOTES = {
  'ground-zero': {
    'Mira Ave (Flare)': FLARE,
    'Nakatani Basement Stairs': 'In the basement of the Nakatani building.',
    'Police Cordon V-Ex': CAR,
    'Scav Checkpoint (Co-op)': COOP,
    'Tartowers Sales Office': codeWord('Adaptation'),
  },
  customs: {
    'Boiler Room Basement (Co-op)': COOP,
    'Dorms V-Ex': `Not always there. ${CAR}`,
    'Old Gas Station': 'In the basement. For PMCs, open only when green flares are lit.',
    'Railroad Passage (Flare)': FLARE,
    "Smugglers' Boat": codeWord('Voron'),
    "Smugglers' Bunker (ZB-1012)": codeWord('Voron'),
    'ZB-1013': 'Pull the lever in Warehouse 4 first. Also needs the ZB-1013 key.',
  },
  factory: {
    Cellars: 'Needs the Factory emergency exit key.',
    'Med Tent Gate': 'Needs the Factory emergency exit key.',
    "Smugglers' Passage": codeWord('Ark'),
  },
  icebreaker: {
    Helicopter: `${FLARE} The helicopter arrives shortly after.`,
  },
  interchange: {
    'Path to River (Flare)': FLARE,
    'Power Station V-Ex': `Not always there. ${CAR}`,
    'Saferoom Exfil': 'Turn on the power, flush the urinal in Burger Spot, swipe the Object #11SR keycard, then lock the door from inside.',
    'Scav Camp (Co-Op)': COOP,
  },
  lighthouse: {
    'Armored Train': 'Arrives with 20 to 15 minutes left in the raid and stays for 7 minutes.',
    'Mountain Pass': CLIMB,
    'Passage by the Lake': 'Needs the Lighthouse minefield map.',
    'Road to Military Base V-Ex': `Not always there. ${CAR.replace('4 players', '5 players')}`,
    'Side Tunnel (Co-Op)': `${COOP} In the room on the left after you enter the tunnel.`,
  },
  reserve: {
    'Armored Train': 'Not in every raid. Arrives with 16 to 12 minutes left and stays for 7 minutes.',
    'Bunker Hermetic Door': 'Pull the lever in the shack west of the white pawn barracks. Stays open for 4 minutes.',
    'Cliff Descent': CLIMB,
    'D-2': 'Turn on the power with the lever in the underground bunker, then press the button by the sliding door.',
    'Exit to Woods': 'Needs the Reserve minefield map.',
    'Scav Lands (Co-Op)': COOP,
    'Sewer Manhole': NO_BACKPACK,
  },
  shoreline: {
    "Climber's Trail": CLIMB,
    'Mountain Bunker': codeWord('Heartbeat'),
    'Pier Boat': FLARES_LIT,
    'Road to North V-Ex': CAR,
    "Smugglers' Path (Co-op)": COOP,
  },
  'streets-of-tarkov': {
    Courtyard: FLARES_LIT,
    'Klimov Shopping Mall Exfil': 'First floor of the eastern staircase.',
    'Klimov Street (Flare)': FLARE,
    'Near Kamchatskaya Arch': 'In the courtyard of the museum building.',
    'Pinewood Basement (Co-Op)': `${COOP} In the northeastern staircase of the hotel.`,
    'Primorsky Ave Taxi V-Ex': `Not always there. ${CAR}`,
    "Smugglers' Basement": codeWord('Onyx'),
    'Stylobate Building Elevator': 'Behind the bar on the 3rd floor of the Beluga restaurant.',
  },
  terminal: {
    'Zubr Boat': 'At the pier. Leaves once, and seats are limited.',
  },
  'the-lab': {
    'Cargo Elevator': 'Second floor, opposite G21. First restore power in basement room G1. Works once.',
    'Hangar Gate': 'Sector B11. First open the gate from cabin B24, on the second floor of the hangar.',
    'Main Elevator': 'Basement, between R6 and R8. First restore power opposite room R4.',
    'Medical Block Elevator': 'Basement, between G3 and G4. First restore power in room G6.',
    'Parking Gate': 'Sector Y11. First open the gate from room Y21 on the second floor.',
    'Sewage Conduit': 'Basement room B1. Drain the water with the switch on the left, which takes about 80 seconds.',
    'Ventilation Shaft': `Basement, next to G7. ${NO_BACKPACK}`,
  },
  'the-labyrinth': {
    "Ariadne's Path": 'Needs the Ariadne symbol key.',
    'The Way Up': 'Opens 15 minutes into the raid.',
  },
  woods: {
    'Bridge V-Ex': `Not always there. ${CAR}`,
    'Friendship Bridge (Co-Op)': `${COOP} On the right side.`,
    'Power Line Passage (Flare)': FLARE,
    'Railway Bridge to Tarkov': 'Needs the Woods minefield map.',
    'RUAF Gate': FLARES_LIT,
    'ZB-014': `${FLARES_LIT} Also needs the ZB-014 key.`,
    'ZB-016': FLARES_LIT,
  },
};
