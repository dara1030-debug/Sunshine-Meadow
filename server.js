const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = Number(process.env.PORT) || 3000;
const WORLD = Object.freeze({ width: 800, height: 600, margin: 32 });
const MOVEMENT_INTERVAL_MS = 45;
const COIN_RESPAWN_MS = 10000;

const coinPositions = [
    [250, 150], [550, 150], [250, 450], [550, 450],
    [400, 100], [400, 500], [150, 300], [650, 300]
];

app.use(express.static("public"));

const players = new Map();
let roundWinner = null;
const coins = new Map(coinPositions.map(([x, y], id) => [id, {
    id,
    x,
    y,
    collected: false,
    respawnTimer: null
}]));

function sanitizeName(value) {
    const name = String(value ?? "").replace(/\s+/g, " ").trim().slice(0, 16);
    return name || "Farmer";
}

function publicPlayer(player) {
    return {
        id: player.id,
        name: player.name,
        x: player.x,
        y: player.y,
        score: player.score,
        achievements: player.achievements
    };
}

function playerSnapshot() {
    return Object.fromEntries(
        [...players].map(([id, player]) => [id, publicPlayer(player)])
    );
}

function coinSnapshot() {
    return [...coins.values()].map((coin) => ({
        id: coin.id,
        x: coin.x,
        y: coin.y,
        collected: coin.collected
    }));
}

function broadcastLeaderboard() {
    io.emit("leaderboardUpdated", [...players.values()].map(publicPlayer));
}

function broadcastCoins() {
    io.emit("coinState", coinSnapshot());
}

function broadcastRoundState(target = io) {
    target.emit("roundState", { winner: roundWinner });
}

function broadcastFarmEvent(type, player, extra = {}) {
    io.emit("farmEvent", {
        type,
        playerId: player?.id,
        playerName: player?.name,
        ...extra
    });
}

function updateAchievements(player) {
    const milestones = [1, 5, 10];
    const milestone = milestones.find((value) => player.score === value);
    if (!milestone) return;

    const achievement = `coin-${milestone}`;
    player.achievements.push(achievement);
    io.emit("achievementUnlocked", {
        playerId: player.id,
        playerName: player.name,
        achievement,
        label: milestone === 1 ? "First Coin" : `${milestone} Coin Collector`
    });
}

function scheduleCoinRespawn(coin) {
    clearTimeout(coin.respawnTimer);
    coin.respawnTimer = setTimeout(() => {
        if (roundWinner) return;
        coin.collected = false;
        io.emit("coinRespawned", { id: coin.id, coinId: coin.id });
        broadcastCoins();
    }, COIN_RESPAWN_MS);
}

function declareWinner(player) {
    if (roundWinner || player.score < 10) return;

    roundWinner = {
        playerId: player.id,
        playerName: player.name,
        score: player.score,
        message: `Congratulations, ${player.name}! You are the Sunshine Meadow Champion!`
    };
    for (const coin of coins.values()) clearTimeout(coin.respawnTimer);
    io.emit("winnerDeclared", roundWinner);
    broadcastCoins();
}

function resetRound() {
    roundWinner = null;
    for (const coin of coins.values()) {
        clearTimeout(coin.respawnTimer);
        coin.respawnTimer = null;
        coin.collected = false;
    }
    for (const player of players.values()) {
        player.score = 0;
        player.achievements = [];
    }
    io.emit("newRound", { players: playerSnapshot(), coins: coinSnapshot() });
    broadcastLeaderboard();
}

function clamp(value, min, max) {
    return Math.max(min, Math.min(max, value));
}

function isValidCoordinate(value) {
    return Number.isFinite(value) && Math.abs(value) < 100000;
}

io.on("connection", (socket) => {
    console.log("A player connected:", socket.id);

    socket.on("joinGame", (requestedName) => {
        // Joining is idempotent so reconnects or double clicks cannot duplicate a player.
        if (players.has(socket.id)) return;

        const player = {
            id: socket.id,
            name: sanitizeName(requestedName),
            x: 400,
            y: 300,
            score: 0,
            achievements: [],
            lastMovementAt: 0
        };

        players.set(socket.id, player);

        // Send the complete snapshot only to the new player.
        socket.emit("currentPlayers", playerSnapshot());
        socket.emit("currentCoins", coinSnapshot());
        socket.emit("coinState", coinSnapshot());
        socket.emit("leaderboardUpdated", [...players.values()].map(publicPlayer));
        broadcastRoundState(socket);
        // Existing players are notified once; the joining player already has the snapshot.
        socket.broadcast.emit("playerJoined", publicPlayer(player));
        broadcastLeaderboard();
        broadcastFarmEvent("join", player);
    });

    socket.on("playerMovement", (movement = {}) => {
        const player = players.get(socket.id);
        const now = Date.now();

        if (!player || now - player.lastMovementAt < MOVEMENT_INTERVAL_MS) return;

        const x = Number(movement.x);
        const y = Number(movement.y);
        if (!isValidCoordinate(x) || !isValidCoordinate(y)) return;

        player.lastMovementAt = now;
        player.x = Math.round(clamp(x, WORLD.margin, WORLD.width - WORLD.margin));
        player.y = Math.round(clamp(y, WORLD.margin, WORLD.height - WORLD.margin));

        socket.broadcast.emit("playerMoved", {
            id: player.id,
            x: player.x,
            y: player.y
        });
    });

    socket.on("collectCoin", (coinId) => {
        const player = players.get(socket.id);
        const id = Number(coinId);
        const coin = Number.isInteger(id) ? coins.get(id) : null;

        if (!player || !coin || coin.collected || roundWinner) {
            socket.emit("coinCollectionRejected", { id });
            return;
        }

        const distance = Math.hypot(player.x - coin.x, player.y - coin.y);
        if (distance > 52) {
            socket.emit("coinCollectionRejected", { id });
            return;
        }

        coin.collected = true;
        player.score += 1;
        updateAchievements(player);
        if (player.score >= 10) declareWinner(player);
        io.emit("coinCollected", { id: coin.id, coinId: coin.id, by: player.id });
        broadcastCoins();
        io.emit("scoreUpdated", { id: player.id, score: player.score, winner: roundWinner });
        broadcastLeaderboard();
        broadcastFarmEvent("coin", player, { coinId: coin.id });
        if (!roundWinner) scheduleCoinRespawn(coin);
    });

    socket.on("playAgain", () => {
        if (!players.has(socket.id) || !roundWinner) return;
        resetRound();
    });

    socket.on("disconnect", () => {
        if (!players.delete(socket.id)) return;

        console.log("A player disconnected:", socket.id);
        io.emit("playerLeft", socket.id);
        broadcastLeaderboard();
        broadcastFarmEvent("leave", { id: socket.id, name: "A farmer" });
    });

    socket.on("chatMessage", (message, acknowledge) => {
        const player = players.get(socket.id);
        const text = String(message ?? "").replace(/\s+/g, " ").trim().slice(0, 120);
        if (!player || !text) {
            acknowledge?.({ ok: false, reason: "Join the farm before chatting." });
            return;
        }
        io.emit("chatMessage", {
            id: `${player.id}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
            playerId: player.id,
            playerName: player.name,
            text
        });
        acknowledge?.({ ok: true });
    });

    socket.on("playerEmote", (emote) => {
        const player = players.get(socket.id);
        const allowed = ["👋", "🌱", "🎉", "💚"];
        if (!player || !allowed.includes(emote)) return;
        io.emit("playerEmote", { playerId: player.id, emote });
    });
});

server.listen(PORT, () => {
    console.log(`Sunshine Meadow running at http://localhost:${PORT}`);
});
