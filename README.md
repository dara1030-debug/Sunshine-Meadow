# Sunshine Meadow – Multiplayer Farming Game

## 1. Project Title

**Sunshine Meadow – Multiplayer Farming Game**

Repository: <https://github.com/dara1030-debug/Sunshine-Meadow>

## 2. Project Overview

Sunshine Meadow is a browser-based multiplayer farming game. Players join a shared meadow, choose a farmer name, move around the same game world, collect coins, communicate through farm chat, and compare scores on a live leaderboard.

The project uses a Node.js server with Express and Socket.IO for shared multiplayer state. The browser client uses Phaser for the game scene and WebGL rendering.

## 3. Project Description

The game presents a cozy farm-themed environment with a lobby screen and a post-login game interface. After entering a name, a player connects to the server and enters an 800 × 600 meadow. The server tracks connected players, positions, scores, coins, achievements, and the current round winner.

Coin collection is validated by the server. When a player reaches 10 coins, the server declares the winner, broadcasts the result to connected clients, stops further coin collection for the round, and displays a winner announcement. Players can use **Play Again** to reset the shared round.

## 4. Features

- Multiplayer farmer lobby with sanitized farmer names.
- Shared player movement synchronized with Socket.IO.
- Server-validated coin collection and individual player scores.
- Eight coins placed around the meadow.
- Coin respawning after 10 seconds while a round is active.
- Live leaderboard sorted by collected coins.
- Server-authoritative winner system at 10 coins.
- Winner overlay showing **FARM CHAMPION!**, the winner name, final score, and congratulations message.
- Shared **Play Again** round reset.
- Achievement notifications for 1, 5, and 10 coins.
- Farm event feed, chat messages, and emotes.
- Phaser-rendered farmer characters and meadow environment.
- Keyboard controls and mobile touch movement controls.
- Canvas minimap showing players and visible coins.
- Optional sound effects for coin collection, achievements, and UI interactions.

## 5. Technologies Used

- **Node.js** – server runtime.
- **Express 5.3.0** – serves the static client files from `public/` and hosts the HTTP server.
- **Socket.IO 4.8.4** – real-time client/server communication.
- **Phaser** – browser game framework and Arcade Physics integration.
- **WebGL** – Phaser game rendering mode selected by the client.
- **HTML5 and CSS** – lobby, game shell, HUD, leaderboard, chat, overlays, and responsive layout.
- **JavaScript** – server logic and browser game client.

The package metadata and lockfile include Phaser `4.3.0`. The current browser page loads Phaser `3.90.0` from the jsDelivr CDN in `public/index.html`; the CDN version is therefore the version used by the browser at runtime.

## 6. Project Structure

```text
Sunshine-Meadow/
├── package.json              # Project metadata, dependencies, and npm scripts
├── package-lock.json         # Locked dependency versions
├── README.md                 # Project documentation
├── server.js                 # Express server and authoritative Socket.IO game state
├── public/
│   ├── index.html            # Lobby, game layout, styles, and external scripts
│   └── game.js               # Phaser scene and browser-side Socket.IO behavior
│   └── assets/               # Present asset directory; no required runtime files currently listed
└── pictures/
    └── sunflower.png        # Project sunflower image asset
```

The `node_modules/` directory and `CODEX_INSTRUCTIONS.md` are intentionally omitted from this project structure.

## 7. Multiplayer Implementation

### 7.1 Server and connection lifecycle

The server creates an HTTP server with Express and attaches a Socket.IO server to it. When a browser connects, the server listens for `joinGame` and creates one player record per socket ID. Joining is idempotent, so repeated join requests from the same socket do not create duplicate players.

Each player record contains:

- Socket ID
- Sanitized name, limited to 16 characters
- X and Y coordinates
- Score
- Achievement identifiers
- Last movement timestamp

The joining client receives the current players, coin states, leaderboard, and round state. Other clients receive a `playerJoined` event.

### 7.2 Movement synchronization

The client sends `playerMovement` updates containing the local player coordinates. The server validates numeric coordinates, rate-limits updates to the configured 45 millisecond movement interval, clamps coordinates to the 800 × 600 world margins, and broadcasts the accepted position to other clients as `playerMoved`.

Remote players are interpolated on the client so that their movement appears smoother between received updates.

### 7.3 Disconnections

When a socket disconnects, its player is removed from the server's in-memory player map. The server broadcasts `playerLeft` and updates the leaderboard and farm event feed.

### 7.4 Other Socket.IO events

The implementation also uses Socket.IO events for:

- `currentPlayers`, `playerJoined`, `playerMoved`, and `playerLeft`
- `currentCoins`, `coinState`, `coinCollected`, and `coinRespawned`
- `scoreUpdated` and `leaderboardUpdated`
- `farmEvent` and `achievementUnlocked`
- `chatMessage` and `playerEmote`
- `winnerDeclared`, `roundState`, and `newRound`

## 8. Game Rendering and Environment

The browser creates a Phaser game with the following configuration:

- Renderer type: `Phaser.WEBGL`
- World size: 800 × 600
- Scale mode: `Phaser.Scale.FIT`
- Auto-centering enabled
- Arcade Physics enabled
- Parent element: `game-container`

The `FarmScene` draws the environment using Phaser primitives. It includes grass texture dots, a horizontal and vertical crossroads, stepping stones, trees, bushes, flowers, rocks, logs, mushrooms, and fences. These elements are generated in code rather than loaded as a tilemap.

Farmer characters are also built from Phaser shapes. The local farmer and remote farmers have bodies, heads, hats, clothing, name labels, and colors derived from their socket IDs. The scene includes coin glow animations, collection spark effects, floating `+1 Coin!` text, emote bubbles, and player/coin markers on the minimap.

The surrounding interface is responsive CSS. It contains the farm HUD, connection status, player count, score, leaderboard, online farmer list, chat panel, farm map, help modal, winner overlay, and touch controls.

## 9. Game Rules and Mechanics

### 9.1 Movement

- Desktop players can use **W/A/S/D** or the arrow keys.
- Mobile players can use the on-screen directional movement pad.
- Movement is sent to the server and shared with other connected players.

### 9.2 Coin collection and scoring

There are eight coins at fixed starting coordinates. A client requests a collection by sending a coin ID. The server checks that:

1. The player and coin exist.
2. The coin is not already collected.
3. The round has not ended.
4. The player's server-side position is within 52 pixels of the coin.

After validation, the server marks the coin collected, increments only that player's score, broadcasts the collection, and updates the leaderboard. During an active round, the collected coin is scheduled to respawn after 10 seconds.

### 9.3 Achievements

The server emits achievement events when a player reaches exactly 1, 5, or 10 coins. The client displays an achievement toast and adds a farm event.

### 9.4 Winner and new round

The first player whose authoritative server score reaches 10 is declared the winner. The server stores one winner for the round and broadcasts the winner information to all connected players. Once the winner exists:

- Additional coin collections are rejected.
- Coin respawn timers are cleared and no new respawns are scheduled.
- Final player scores remain visible on the leaderboard.
- The winner overlay remains visible.

When a connected player selects **Play Again**, the server resets all connected player scores and achievements, clears collected coin states, clears winner state, and broadcasts the same new-round state to everyone.

## 10. Installation and Setup

### 10.1 Prerequisites

- Node.js with npm installed.
- A modern browser with WebGL support.
- Network access if Phaser must be loaded from the CDN referenced by `public/index.html`.

### 10.2 Install dependencies

From the project root:

```bash
npm install
```

This installs the dependencies listed in `package.json` and locked by `package-lock.json`.

### 10.3 Start the server

The project defines the following npm script:

```bash
npm start
```

This runs `node server.js`. The server listens on port `3000` by default, or on the numeric port supplied through the `PORT` environment variable.

## 11. Usage Instructions

1. Start the server with `npm start`.
2. Open <http://localhost:3000> in a browser.
3. Enter a farmer name and select **Join Farm**.
4. Move around the meadow with keyboard controls or the mobile movement pad.
5. Walk close to coins to collect them.
6. View scores in the farm leaderboard and the personal HUD.
7. Use farm chat to send messages and the available emote buttons to send emotes.
8. When a player reaches 10 coins, all connected clients should see the winner overlay.
9. Select **Play Again** on the winner overlay to start a synchronized new round.

### Testing multiplayer locally

1. Start the server once.
2. Open two separate browser windows, tabs, or private browsing sessions.
3. Navigate both sessions to <http://localhost:3000>.
4. Join with different farmer names.
5. Move each farmer and confirm that both sessions show the movement.
6. Collect coins and confirm that both sessions receive the coin, score, and leaderboard updates.
7. Continue until one player reaches 10 coins and verify that both sessions display the same winner.
8. Select **Play Again** and confirm that scores and coin states reset together.

## 12. Limitations

- Game state is stored in server memory. Restarting the server removes connected players, scores, coin states, achievements, and the current winner.
- There is no account system, authentication, persistent profile, database, or saved match history.
- The server is designed for the local/simple multiplayer flow in this project and does not include matchmaking or room management.
- The game client loads Phaser from a CDN, so the external script must be reachable by the browser.
- The project does not include an automated test suite in the inspected files.
- The current game is a shared coin-collection meadow; it does not implement crop planting, harvesting, inventories, or an economy system.

## 13. Group Members

This is a group project developed by:

1. Kate Nikolle Galucan
2. Darsan Genn Lumindas
3. Yisha Villarin

## 14. Conclusion

Sunshine Meadow demonstrates a small real-time multiplayer browser game built with Node.js, Express, Socket.IO, and Phaser. Its authoritative server manages player connections, movement updates, coin validation, scoring, leaderboard synchronization, and round completion, while the browser client renders the farm and provides the interactive game interface. The project can be run locally with the provided npm setup and tested using multiple browser sessions connected to the same server.
