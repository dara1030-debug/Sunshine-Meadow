const socket = io();

const lobbyScreen = document.getElementById("lobby-screen");
const gameScreen = document.getElementById("game-screen");
const joinForm = document.getElementById("join-form");
const playerNameInput = document.getElementById("player-name");
const formMessage = document.getElementById("form-message");
const statusElement = document.getElementById("connection-status") || document.getElementById("header-connection-text");
const playerCountElement = document.getElementById("player-count") || document.getElementById("hud-farmers");
const scoreCounterElement = document.getElementById("score-counter");
const scoresElement = document.getElementById("scores");
const leaveButton = document.getElementById("leave-button");
const onlineFarmersElement = document.getElementById("online-farmers");
const currentPlayerNameElement = document.getElementById("current-player-name");
const currentAvatarElement = document.getElementById("current-avatar");
const hudPlayerNameElement = document.getElementById("hud-player-name");
const hudScoreElement = document.getElementById("hud-score");
const hudFarmersElement = document.getElementById("hud-farmers");
const headerConnectionElement = document.getElementById("header-connection");
const headerConnectionTextElement = document.getElementById("header-connection-text");
const hudConnectionElement = document.getElementById("hud-connection");
const soundButton = document.getElementById("sound-button");
const fullscreenButton = document.getElementById("fullscreen-button");
const helpButton = document.getElementById("help-button");
const helpModal = document.getElementById("help-modal");
const helpClose = document.getElementById("help-close");
const eventFeedElement = document.getElementById("event-feed");
const chatForm = document.getElementById("chat-form");
const chatInput = document.getElementById("chat-input");
const chatMessagesElement = document.getElementById("chat-messages");
const achievementToast = document.getElementById("achievement-toast");
const winnerOverlay = document.getElementById("winner-overlay");
const winnerNameElement = document.getElementById("winner-name");
const winnerScoreElement = document.getElementById("winner-score");
const winnerMessageElement = document.getElementById("winner-message");
const playAgainButton = document.getElementById("play-again-button");
const minimapElement = document.getElementById("minimap");
const minimapContext = minimapElement?.getContext("2d");

let playerName = "";
let gameStarted = false;
let gameScene;
let localPlayer;
let otherPlayers = {};
let coins = [];
let coinsById = {};
let collectedCoins = new Set();
let cursors;
let wasd;
let playerScores = {};
let playerNames = {};
let gameInstance;
let hasJoined = false;
let roundOver = false;
let lastMovementSentAt = 0;
let lastSentPosition = { x: 400, y: 300 };
const touchState = { up: false, down: false, left: false, right: false };
let soundEnabled = true;
let audioContext;
const seenChatMessages = new Set();

function showWinner(winner) {
    if (!winner) return;
    roundOver = true;
    winnerNameElement.textContent = winner.playerName;
    winnerScoreElement.textContent = `${winner.score}`;
    winnerMessageElement.textContent = winner.message;
    playAgainButton.disabled = false;
    winnerOverlay.classList.remove("hidden");
    playTone("achievement");
}

function hideWinner() {
    roundOver = false;
    winnerOverlay.classList.add("hidden");
}

playAgainButton.addEventListener("click", () => {
    if (socket.connected) playAgainButton.disabled = true;
    socket.emit("playAgain");
});

socket.on("winnerDeclared", showWinner);
socket.on("roundState", ({ winner }) => {
    if (winner) showWinner(winner);
    else hideWinner();
});

socket.on("connect", () => {
    if (!gameStarted) return;

    setConnectionUi("Connected to Sunshine Meadow", false);

    if (gameScene) {
        hasJoined = false;
        gameScene.clearRemotePlayers();
        playerScores = {};
        playerNames = {};
        gameScene.updatePlayerCount();
        gameScene.updateLeaderboard();
        gameScene.joinServer();
    }
});

socket.on("disconnect", () => {
    if (!gameStarted) return;

    hasJoined = false;
    setConnectionUi("Reconnecting...", true);
    gameScene?.clearRemotePlayers();
    playerScores = {};
    playerNames = {};
    gameScene?.updatePlayerCount();
    gameScene?.updateLeaderboard();
});

socket.on("farmEvent", (event) => {
    if (event.type === "join") addFarmEvent(`${event.playerName} joined the farm.`);
    if (event.type === "leave") addFarmEvent(`${event.playerName} left the farm.`);
    if (event.type === "coin") addFarmEvent(`${event.playerName} collected a coin.`);
});

socket.on("chatMessage", (message) => {
    if (message.id && seenChatMessages.has(message.id)) return;
    if (message.id) seenChatMessages.add(message.id);
    appendChatMessage(message.playerName, message.text);
});

socket.on("achievementUnlocked", (achievement) => {
    addFarmEvent(`${achievement.playerName} earned ${achievement.label}.`);
    showAchievement(achievement);
    playTone("achievement");
});

socket.on("playerEmote", ({ playerId, emote }) => {
    if (playerId === socket.id) showEmote(gameScene?.localDecor, emote);
    else {
        const other = otherPlayers[playerId];
        if (other) showEmote(other.decor, emote);
    }
});

joinForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const name = playerNameInput.value.replace(/\s+/g, " ").trim();

    if (!name) {
        formMessage.textContent = "Please enter a farmer name.";
        playerNameInput.focus();
        return;
    }

    playerName = name.slice(0, 16);
    currentPlayerNameElement.textContent = playerName;
    hudPlayerNameElement.textContent = playerName;
    currentAvatarElement.textContent = playerName.charAt(0).toUpperCase();
    currentAvatarElement.style.setProperty("--avatar", `#${colorForPlayer(socket.id).toString(16).padStart(6, "0")}`);
    formMessage.textContent = "";
    gameStarted = true;
    lobbyScreen.classList.add("hidden");
    gameScreen.classList.remove("hidden");
    setConnectionUi(socket.connected ? "Connected to Sunshine Meadow" : "Connecting...", !socket.connected);
    startGame();
});

leaveButton.addEventListener("click", () => {
    if (!window.confirm("Leave Sunshine Meadow?")) return;
    clearSocketConnection();
    window.location.reload();
});

soundButton?.addEventListener("click", () => {
    soundEnabled = !soundEnabled;
    soundButton.textContent = soundEnabled ? "🔊" : "🔇";
    soundButton.setAttribute("aria-label", soundEnabled ? "Mute sound" : "Enable sound");
    if (soundEnabled) playTone("click");
});

fullscreenButton.addEventListener("click", async () => {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.();
    else await document.exitFullscreen?.();
});

helpButton.addEventListener("click", () => helpModal.classList.remove("hidden"));
helpClose.addEventListener("click", () => helpModal.classList.add("hidden"));
helpModal.addEventListener("click", (event) => {
    if (event.target === helpModal) helpModal.classList.add("hidden");
});

chatForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const message = chatInput.value.trim();
    if (!message) return;
    if (!socket.connected) {
        appendChatMessage("System", "You are not connected to the farm server.");
        return;
    }
    socket.emit("chatMessage", message, (response) => {
        if (response && !response.ok) appendChatMessage("System", response.reason || "Message could not be sent.");
    });
    chatInput.value = "";
});

document.querySelectorAll("[data-emote]").forEach((button) => {
    button.addEventListener("click", () => {
        socket.emit("playerEmote", button.dataset.emote);
        playTone("click");
    });
});

function startGame() {
    if (gameInstance) return;

    gameInstance = new Phaser.Game({
        type: Phaser.WEBGL,
        width: 800,
        height: 600,
        parent: "game-container",
        scale: {
            mode: Phaser.Scale.FIT,
            autoCenter: Phaser.Scale.CENTER_BOTH
        },
        physics: {
            default: "arcade",
            arcade: { debug: false }
        },
        scene: [FarmScene],
        backgroundColor: "#91c96b"
    });
}

function clearSocketConnection() {
    hasJoined = false;
    socket.disconnect();
}

function setConnectionUi(label, offline) {
    statusElement.textContent = label;
    statusElement.classList.toggle("offline", offline);
    headerConnectionTextElement.textContent = label;
    hudConnectionElement.textContent = label;
    headerConnectionElement.classList.toggle("offline", offline);
}

function setScoreUi(score) {
    if (scoreCounterElement) scoreCounterElement.textContent = `Your coins: ${score}`;
    if (hudScoreElement) hudScoreElement.textContent = `${score} coins`;
}

function addFarmEvent(message) {
    if (!eventFeedElement) return;
    const item = document.createElement("div");
    item.className = "event-item";
    item.textContent = message;
    eventFeedElement.prepend(item);
    while (eventFeedElement.children.length > 5) eventFeedElement.lastElementChild.remove();
}

function appendChatMessage(player, message) {
    const row = document.createElement("div");
    row.className = "chat-message";
    const name = document.createElement("strong");
    name.textContent = `${player}: `;
    row.append(name, document.createTextNode(message));
    chatMessagesElement.append(row);
    while (chatMessagesElement.children.length > 8) chatMessagesElement.firstElementChild.remove();
    chatMessagesElement.scrollTop = chatMessagesElement.scrollHeight;
}

function showAchievement(achievement) {
    achievementToast.textContent = `${achievement.label} · ${achievement.playerName}`;
    achievementToast.classList.add("visible");
    clearTimeout(showAchievement.timeout);
    showAchievement.timeout = setTimeout(() => achievementToast.classList.remove("visible"), 3500);
}

function playTone(kind) {
    if (!soundEnabled) return;
    try {
        audioContext ||= new AudioContext();
        const oscillator = audioContext.createOscillator();
        const gain = audioContext.createGain();
        const frequency = kind === "coin" ? 720 : kind === "achievement" ? 920 : 420;
        oscillator.frequency.value = frequency;
        oscillator.type = kind === "achievement" ? "triangle" : "sine";
        gain.gain.setValueAtTime(0.0001, audioContext.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.07, audioContext.currentTime + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, audioContext.currentTime + 0.16);
        oscillator.connect(gain).connect(audioContext.destination);
        oscillator.start();
        oscillator.stop(audioContext.currentTime + 0.17);
    } catch (error) {
        // Audio is optional and may be blocked until the user interacts with the page.
    }
}

function showEmote(target, emote) {
    if (!target || !gameScene) return;
    const bubble = gameScene.add.text(target.x, target.y - 50, emote, { fontSize: "24px" })
        .setOrigin(0.5)
        .setDepth(12);
    gameScene.tweens.add({
        targets: bubble,
        y: target.y - 78,
        alpha: 0,
        duration: 1000,
        onComplete: () => bubble.destroy()
    });
}

function renderMinimap() {
    if (!minimapContext || !gameScene) return;
    const width = minimapElement.width;
    const height = minimapElement.height;
    minimapContext.clearRect(0, 0, width, height);
    minimapContext.fillStyle = "#8fbe70";
    minimapContext.fillRect(0, 0, width, height);
    minimapContext.fillStyle = "rgba(213,181,123,.85)";
    minimapContext.fillRect(0, height * .442, width, height * .116);
    minimapContext.fillRect(width * .442, 0, width * .116, height);
    coins.forEach((coin) => {
        if (coin.visible) {
            minimapContext.fillStyle = "#f5d35e";
            minimapContext.beginPath();
            minimapContext.arc(coin.x / 800 * width, coin.y / 600 * height, 3, 0, Math.PI * 2);
            minimapContext.fill();
        }
    });
    if (localPlayer) {
        minimapContext.fillStyle = "#f07e45";
        minimapContext.beginPath();
        minimapContext.arc(localPlayer.x / 800 * width, localPlayer.y / 600 * height, 4, 0, Math.PI * 2);
        minimapContext.fill();
    }
    Object.values(otherPlayers).forEach((other) => {
        minimapContext.fillStyle = "#5d9bd5";
        minimapContext.beginPath();
        minimapContext.arc(other.circle.x / 800 * width, other.circle.y / 600 * height, 3, 0, Math.PI * 2);
        minimapContext.fill();
    });
}

function colorForPlayer(id) {
    const palette = [0xff9d4d, 0x62a8e8, 0xe77b9b, 0x9a7bd1, 0x62b58b, 0xe4bd4d];
    let hash = 0;
    for (let index = 0; index < id.length; index += 1) {
        hash = id.charCodeAt(index) + ((hash << 5) - hash);
    }
    return palette[Math.abs(hash) % palette.length];
}

class FarmScene extends Phaser.Scene {
    constructor() {
        super("FarmScene");
    }

    create() {
        gameScene = this;

        this.drawEnvironment();
        this.createCoins();

        localPlayer = this.add.circle(400, 300, 15, 0xffa64d);
        localPlayer.setStrokeStyle(3, 0xffffff);
        localPlayer.setDepth(5);
        this.localDecor = this.createFarmerDecor(400, 300, colorForPlayer(socket.id));
        this.localNameLabel = this.add.text(400, 270, playerName, {
            fontSize: "13px", color: "#fffdf2", stroke: "#40543a", strokeThickness: 3
        }).setOrigin(0.5).setDepth(8);

        cursors = this.input.keyboard.createCursorKeys();
        wasd = this.input.keyboard.addKeys("W,A,S,D");
        this.physics.world.setBounds(15, 15, 770, 570);
        this.physics.add.existing(localPlayer);
        localPlayer.body.setCollideWorldBounds(true);

        coins.forEach((coin) => this.physics.add.overlap(localPlayer, coin, () => this.collectCoin(coin)));

        // Register listeners before joining so the initial player snapshot cannot be missed.
        socket.on("currentPlayers", (players) => {
            this.clearRemotePlayers();
            playerScores = {};
            playerNames = {};
            Object.values(players).forEach((player) => {
                playerNames[player.id] = player.name;
                if (player.id === socket.id) {
                    playerScores[player.id] = player.score || 0;
                    localPlayer.setPosition(player.x, player.y);
                    lastSentPosition = { x: player.x, y: player.y };
                } else {
                    this.addOtherPlayer(player);
                }
            });
            this.updatePlayerCount();
            this.updateLeaderboard();
        });
        socket.on("currentCoins", (coinStates) => this.applyCoinStates(coinStates));
        socket.on("coinState", (coinStates) => this.applyCoinStates(coinStates));
        socket.on("playerJoined", (player) => {
            playerNames[player.id] = player.name;
            playerScores[player.id] = player.score || 0;
            if (player.id !== socket.id) this.addOtherPlayer(player);
            this.updateLeaderboard();
        });
        socket.on("playerMoved", (player) => {
            const other = otherPlayers[player.id];
            if (other) {
                other.targetX = player.x;
                other.targetY = player.y;
            }
        });
        socket.on("playerLeft", (id) => {
            if (otherPlayers[id]) {
                otherPlayers[id].circle.destroy();
                otherPlayers[id].label.destroy();
                otherPlayers[id].decor.destroy();
                delete otherPlayers[id];
                delete playerScores[id];
                delete playerNames[id];
                this.updatePlayerCount();
                this.updateLeaderboard();
            }
        });
        socket.on("scoreUpdated", (data) => {
            playerScores[data.id] = data.score;
            if (data.id === socket.id) setScoreUi(data.score);
            if (data.winner) showWinner(data.winner);
            this.updateLeaderboard();
        });
        socket.on("leaderboardUpdated", (players) => {
            playerScores = {};
            playerNames = {};
            players.forEach((player) => {
                playerScores[player.id] = player.score || 0;
                playerNames[player.id] = player.name;
            });
            if (playerScores[socket.id] !== undefined) {
                setScoreUi(playerScores[socket.id]);
            }
            this.updateLeaderboard();
        });
        socket.on("coinCollected", (payload) => this.setCoinCollected(payload.id ?? payload.coinId, payload.by));
        socket.on("coinRespawned", (payload) => this.setCoinRespawned(payload.id ?? payload.coinId));
        socket.on("coinCollectionRejected", ({ id, coinId }) => {
            const coin = coinsById[id ?? coinId];
            if (coin) coin.pendingCollection = false;
        });
        socket.on("newRound", ({ players, coins: coinStates }) => {
            playerScores = {};
            playerNames = {};
            Object.values(players).forEach((player) => {
                playerScores[player.id] = player.score || 0;
                playerNames[player.id] = player.name;
            });
            this.applyCoinStates(coinStates);
            setScoreUi(0);
            roundOver = false;
            playAgainButton.disabled = false;
            hideWinner();
            this.updateLeaderboard();
        });

        this.registerTouchControls();
        this.updatePlayerCount();
        this.joinServer();
    }

    joinServer() {
        if (hasJoined || !socket.connected) return;
        hasJoined = true;
        socket.emit("joinGame", playerName);
    }

    clearRemotePlayers() {
        Object.values(otherPlayers).forEach((other) => {
            other.circle.destroy();
            other.label.destroy();
            other.decor.destroy();
        });
        otherPlayers = {};
    }

    registerTouchControls() {
        document.querySelectorAll("[data-direction]").forEach((button) => {
            const direction = button.dataset.direction;
            const setPressed = (pressed) => { touchState[direction] = pressed; };
            button.addEventListener("pointerdown", (event) => {
                event.preventDefault();
                setPressed(true);
            });
            ["pointerup", "pointercancel", "pointerleave"].forEach((eventName) => {
                button.addEventListener(eventName, () => setPressed(false));
            });
        });
    }

    drawEnvironment() {
        this.add.rectangle(400, 300, 800, 600, 0x8fbe70).setDepth(-10);
        this.add.rectangle(400, 300, 800, 600, 0xa5cf7e, 0.16).setDepth(-9);

        // Deterministic grass texture keeps the meadow cohesive for every player.
        for (let index = 0; index < 150; index += 1) {
            const x = 14 + ((index * 83) % 772);
            const y = 14 + ((index * 137) % 572);
            const color = index % 3 === 0 ? 0x6ea95a : 0xb5d987;
            this.add.circle(x, y, index % 4 === 0 ? 2 : 1.5, color, 0.72).setDepth(-8);
        }

        // Crossroads with soft grass edges and small stepping stones.
        this.add.rectangle(400, 300, 800, 70, 0xd5b57b).setDepth(-7);
        this.add.rectangle(400, 300, 70, 600, 0xd5b57b).setDepth(-7);
        this.add.rectangle(400, 300, 800, 5, 0xb88d5f).setDepth(-6);
        this.add.rectangle(400, 300, 5, 600, 0xb88d5f).setDepth(-6);
        [230, 285, 340, 455, 510, 565].forEach((x) => {
            this.add.ellipse(x, 300, 30, 8, 0xc09a68, 0.55).setDepth(-5);
        });
        [230, 285, 340, 455, 510, 565].forEach((y) => {
            this.add.ellipse(400, y, 8, 30, 0xc09a68, 0.55).setDepth(-5);
        });

        [[92, 88], [708, 88], [92, 512], [708, 512]].forEach(([x, y]) => this.createTree(x, y));
        [[175, 95], [625, 95], [175, 505], [625, 505], [82, 305], [718, 305]].forEach(([x, y]) => this.createBush(x, y));
        [[185, 205], [615, 205], [185, 395], [615, 395], [325, 225], [475, 375]].forEach(([x, y], index) => this.createFlower(x, y, index % 2 ? 0xf1d36a : 0xf39aa4));
        [[285, 105], [515, 495], [120, 390], [675, 205]].forEach(([x, y]) => this.createRock(x, y));
        [[265, 375], [535, 225]].forEach(([x, y]) => this.createLog(x, y));
        [[220, 255], [580, 345]].forEach(([x, y]) => this.createMushroom(x, y));

        for (let x = 285; x <= 515; x += 46) {
            this.createFence(x, 48);
            this.createFence(x, 552);
        }
    }

    createTree(x, y) {
        this.add.ellipse(x, y + 30, 54, 16, 0x416a43, 0.32).setDepth(-4);
        this.add.rectangle(x, y + 20, 14, 38, 0x80552d).setDepth(-3);
        this.add.rectangle(x - 5, y + 20, 4, 38, 0xa16a3d).setDepth(-2);
        this.add.circle(x, y - 2, 30, 0x347a3b).setDepth(-2);
        this.add.circle(x - 20, y - 12, 21, 0x4c9946).setDepth(-1);
        this.add.circle(x + 19, y - 14, 22, 0x5ba34e).setDepth(-1);
        this.add.circle(x + 4, y - 25, 18, 0x6daf56).setDepth(-1);
        this.add.circle(x - 11, y - 19, 4, 0xb7d978).setDepth(0);
    }

    createBush(x, y) {
        this.add.ellipse(x, y + 14, 62, 17, 0x416a43, 0.28).setDepth(-4);
        this.add.circle(x - 20, y, 19, 0x3d7544).setDepth(-2);
        this.add.circle(x, y - 7, 24, 0x5b994b).setDepth(-2);
        this.add.circle(x + 22, y + 1, 18, 0x477f47).setDepth(-2);
        this.add.circle(x - 2, y - 12, 3, 0xe3b64c).setDepth(-1);
    }

    createFlower(x, y, color) {
        this.add.line(x, y + 8, 0, 0, 0, -13, 0x4d8848).setLineWidth(2).setDepth(-1);
        this.add.circle(x, y - 15, 5, color).setDepth(-1);
        this.add.circle(x - 5, y - 11, 5, color).setDepth(-1);
        this.add.circle(x + 5, y - 11, 5, color).setDepth(-1);
        this.add.circle(x, y - 11, 2.5, 0xf4d95e).setDepth(0);
    }

    createRock(x, y) {
        this.add.ellipse(x, y + 7, 28, 12, 0x416a43, 0.3).setDepth(-3);
        this.add.ellipse(x, y, 24, 16, 0x8b9a82).setDepth(-2);
        this.add.ellipse(x - 5, y - 4, 10, 5, 0xc0c9aa, 0.7).setDepth(-1);
    }

    createLog(x, y) {
        const log = this.add.rectangle(x, y, 38, 13, 0x8b5a35).setDepth(-2);
        log.setAngle(-12);
        this.add.circle(x - 17, y + 4, 7, 0xd19a62).setDepth(-1);
        this.add.line(x - 18, y + 4, -3, -3, 3, 3, 0x8b5a35).setDepth(0);
    }

    createMushroom(x, y) {
        this.add.rectangle(x, y + 9, 6, 13, 0xf4dfb2).setDepth(-1);
        this.add.ellipse(x, y + 2, 24, 15, 0xd9665d).setDepth(-1);
        this.add.circle(x - 5, y, 2, 0xffe8be).setDepth(0);
        this.add.circle(x + 5, y + 3, 2, 0xffe8be).setDepth(0);
    }

    createFence(x, y) {
        this.add.rectangle(x, y, 10, 35, 0x8e603d).setDepth(-2);
        this.add.rectangle(x, y - 5, 38, 7, 0xb47b4d).setDepth(-2);
        this.add.rectangle(x, y + 8, 34, 6, 0xb47b4d).setDepth(-2);
    }

    createFarmerDecor(x, y, color) {
        const decor = this.add.container(x, y).setDepth(6);
        decor.add(this.add.ellipse(0, 17, 31, 10, 0x355b3d, 0.35));
        decor.add(this.add.rectangle(0, 6, 22, 20, color));
        decor.add(this.add.rectangle(0, 7, 9, 17, 0x456f91, 0.85));
        decor.add(this.add.circle(0, -9, 12, 0xffd0a1));
        decor.add(this.add.rectangle(0, -19, 27, 5, 0x70462d));
        decor.add(this.add.rectangle(0, -23, 16, 7, 0x9b6037));
        decor.add(this.add.circle(-4, -10, 1.6, 0x38533d));
        decor.add(this.add.circle(4, -10, 1.6, 0x38533d));
        decor.add(this.add.rectangle(-13, 7, 5, 12, color));
        decor.add(this.add.rectangle(13, 7, 5, 12, color));
        return decor;
    }

    updateFarmerDecor(decor, x, y) {
        decor?.setPosition(x, y);
    }

    createCoins() {
        const positions = [[250, 150], [550, 150], [250, 450], [550, 450], [400, 100], [400, 500], [150, 300], [650, 300]];
        positions.forEach(([x, y], index) => {
            const glow = this.add.circle(x, y, 18, 0xffe783, 0.22).setDepth(2);
            const coin = this.add.circle(x, y, 10, 0xffd447).setDepth(4);
            coin.setStrokeStyle(3, 0xe89b25);
            const shine = this.add.circle(x - 3, y - 3, 2.5, 0xfff9c2).setDepth(5);
            this.physics.add.existing(coin, true);
            coin.coinId = index;
            coin.collected = false;
            coin.pendingCollection = false;
            coin.glow = glow;
            coin.shine = shine;
            this.tweens.add({
                targets: [coin, glow, shine],
                scaleX: 1.12,
                scaleY: 1.12,
                alpha: 0.78,
                duration: 700 + (index % 3) * 120,
                yoyo: true,
                repeat: -1,
                ease: "Sine.inOut"
            });
            coins.push(coin);
            coinsById[index] = coin;
        });
    }

    collectCoin(coin) {
        if (roundOver || coin.collected || coin.pendingCollection) return;
        coin.pendingCollection = true;
        socket.emit("collectCoin", coin.coinId);
    }

    applyCoinStates(coinStates) {
        coinStates.forEach((state) => {
            const coin = coinsById[state.id];
            if (!coin) return;

            coin.collected = Boolean(state.collected);
            coin.pendingCollection = false;
            this.setCoinVisible(coin, !coin.collected);
            coin.body.enable = !coin.collected;
        });
    }

    setCoinCollected(id, collectorId) {
        const coin = coinsById[id];
        if (!coin) return;

        coin.collected = true;
        coin.pendingCollection = false;
        collectedCoins.add(id);
        this.setCoinVisible(coin, false);
        coin.body.enable = false;

        if (collectorId === socket.id && localPlayer) {
            this.createCollectionEffect(localPlayer.x, localPlayer.y);
            playTone("coin");
        }
    }

    setCoinRespawned(id) {
        const coin = coinsById[id];
        if (!coin) return;

        coin.collected = false;
        coin.pendingCollection = false;
        collectedCoins.delete(id);
        this.setCoinVisible(coin, true);
        coin.body.enable = true;
    }

    setCoinVisible(coin, visible) {
        coin.setVisible(visible);
        coin.glow?.setVisible(visible);
        coin.shine?.setVisible(visible);
    }

    createCollectionEffect(x, y) {
        for (let index = 0; index < 8; index += 1) {
            const spark = this.add.circle(x, y, 3, index % 2 ? 0xfff1a6 : 0xffc94f).setDepth(9);
            const angle = (Math.PI * 2 * index) / 8;
            this.tweens.add({
                targets: spark,
                x: x + Math.cos(angle) * 28,
                y: y + Math.sin(angle) * 28,
                alpha: 0,
                scale: 0.25,
                duration: 420,
                ease: "Cubic.out",
                onComplete: () => spark.destroy()
            });
        }
        const text = this.add.text(x, y - 28, "+1 Coin!", {
            fontSize: "16px", color: "#fff8a6", stroke: "#70551c", strokeThickness: 3
        }).setOrigin(0.5).setDepth(9);
        this.tweens.add({
            targets: text,
            y: y - 52,
            alpha: 0,
            duration: 650,
            onComplete: () => text.destroy()
        });
    }

    addOtherPlayer(player) {
        if (otherPlayers[player.id]) return;
        const circle = this.add.circle(player.x, player.y, 15, 0x65a9ed);
        circle.setStrokeStyle(3, 0xffffff);
        circle.setVisible(false);
        const decor = this.createFarmerDecor(player.x, player.y, colorForPlayer(player.id));
        const label = this.add.text(player.x, player.y - 32, player.name, {
            fontSize: "13px", color: "#fffdf2", stroke: "#40543a", strokeThickness: 3
        }).setOrigin(0.5).setDepth(8);
        otherPlayers[player.id] = {
            circle,
            decor,
            label,
            targetX: player.x,
            targetY: player.y,
            name: player.name
        };
        playerNames[player.id] = player.name;
        playerScores[player.id] = player.score || 0;
        this.updatePlayerCount();
        this.updateLeaderboard();
    }

    updatePlayerCount() {
        const localPlayerCount = hasJoined ? 1 : 0;
        const count = Object.keys(otherPlayers).length + localPlayerCount;
        playerCountElement.textContent = "Players: " + count;
        hudFarmersElement.textContent = `Players: ${count}`;
    }

    updateLeaderboard() {
        const entries = Object.entries(playerScores).sort((a, b) => b[1] - a[1]);
        if (scoresElement) {
            scoresElement.replaceChildren();
            entries.forEach(([id, score]) => {
                const row = document.createElement("div");
                row.className = "leader-row";
                const rank = document.createElement("span");
                rank.className = "leader-rank";
                rank.textContent = `#${entries.findIndex(([entryId]) => entryId === id) + 1}`;
                const avatar = document.createElement("span");
                avatar.className = "farmer-avatar";
                avatar.textContent = (playerNames[id] || "F").charAt(0).toUpperCase();
                avatar.style.setProperty("--avatar", `#${colorForPlayer(id).toString(16).padStart(6, "0")}`);
                const nameElement = document.createElement("span");
                nameElement.className = "leader-name";
                const name = id === socket.id ? playerName : playerNames[id] || otherPlayers[id]?.label.text || "Farmer";
                nameElement.textContent = name;
                const scoreElement = document.createElement("span");
                scoreElement.className = "leader-score";
                scoreElement.textContent = `${score} coins`;
                row.append(rank, avatar, nameElement, scoreElement);
                scoresElement.append(row);
            });
        }
        this.renderOnlineFarmers();
        if (hasJoined && playerScores[socket.id] === undefined) {
            playerScores[socket.id] = 0;
            this.updateLeaderboard();
        }
    }

    renderOnlineFarmers() {
        onlineFarmersElement.replaceChildren();
        const ids = Object.keys(playerNames).filter((id) => hasJoined || id !== socket.id);
        if (!ids.length) {
            const empty = document.createElement("p");
            empty.className = "section-kicker";
            empty.textContent = "Waiting for farmers...";
            onlineFarmersElement.append(empty);
            return;
        }

        ids.forEach((id) => {
            const row = document.createElement("div");
            row.className = "online-row";
            const avatar = document.createElement("span");
            avatar.className = "farmer-avatar";
            avatar.textContent = playerNames[id].charAt(0).toUpperCase();
            avatar.style.setProperty("--avatar", `#${colorForPlayer(id).toString(16).padStart(6, "0")}`);
            const name = document.createElement("strong");
            name.textContent = id === socket.id ? `${playerNames[id]} (you)` : playerNames[id];
            const state = document.createElement("small");
            state.textContent = "ONLINE";
            row.append(avatar, name, state);
            onlineFarmersElement.append(row);
        });
    }

    update() {
        if (!localPlayer || !localPlayer.body) return;
        const speed = 180;
        const body = localPlayer.body;
        body.setVelocity(0);
        if (cursors.left.isDown || wasd.A.isDown || touchState.left) body.setVelocityX(-speed);
        else if (cursors.right.isDown || wasd.D.isDown || touchState.right) body.setVelocityX(speed);
        if (cursors.up.isDown || wasd.W.isDown || touchState.up) body.setVelocityY(-speed);
        else if (cursors.down.isDown || wasd.S.isDown || touchState.down) body.setVelocityY(speed);
        if (body.velocity.x !== 0 && body.velocity.y !== 0) body.velocity.normalize().scale(speed);
        this.localNameLabel.setPosition(localPlayer.x, localPlayer.y - 32);
        const now = performance.now();
        const localBob = body.velocity.x !== 0 || body.velocity.y !== 0 ? Math.sin(now / 90) * 2 : 0;
        this.updateFarmerDecor(this.localDecor, localPlayer.x, localPlayer.y + localBob);

        Object.values(otherPlayers).forEach((other) => {
            const nextX = Phaser.Math.Linear(other.circle.x, other.targetX, 0.25);
            const nextY = Phaser.Math.Linear(other.circle.y, other.targetY, 0.25);
            other.circle.setPosition(nextX, nextY);
            this.updateFarmerDecor(other.decor, nextX, nextY + Math.sin(now / 110 + nextX) * 1.5);
            other.label.setPosition(nextX, nextY - 32);
        });

        const roundedX = Math.round(localPlayer.x);
        const roundedY = Math.round(localPlayer.y);
        const isMoving = body.velocity.x !== 0 || body.velocity.y !== 0;
        const hasPositionChanged = roundedX !== lastSentPosition.x || roundedY !== lastSentPosition.y;

        if (isMoving && hasPositionChanged && performance.now() - lastMovementSentAt >= 45) {
            lastMovementSentAt = performance.now();
            lastSentPosition = { x: roundedX, y: roundedY };
            socket.emit("playerMovement", { x: roundedX, y: roundedY });
        }
        renderMinimap();
    }
}
