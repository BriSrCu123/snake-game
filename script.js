const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const scoreEl = document.getElementById("score");
const bestScoreEl = document.getElementById("bestScore");
const levelEl = document.getElementById("level");
const speedLabel = document.getElementById("speedLabel");
const levelProgress = document.getElementById("levelProgress");
const progressText = document.getElementById("progressText");
const overlay = document.getElementById("overlay");
const overlayTitle = document.getElementById("overlayTitle");
const statusLabel = document.getElementById("statusLabel");
const startBtn = document.getElementById("startBtn");
const pauseBtn = document.getElementById("pauseBtn");
const restartBtn = document.getElementById("restartBtn");
const musicBtn = document.getElementById("musicBtn");
const volumeControl = document.getElementById("volumeControl");

const GRID_SIZE = 24;
const LEVEL_STEP = 50;
const START_SPEED = 148;
const MIN_SPEED = 64;
const DIRECTIONS = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
};

let snake;
let direction;
let queuedDirection;
let food;
let score;
let level;
let running = false;
let paused = false;
let gameOver = false;
let lastStep = 0;
let particles = [];
let touchStart = null;
let bestScore = Number(localStorage.getItem("neonSnakeBest") || 0);

let audioCtx = null;
let masterGain = null;
let musicTimer = null;
let musicPlaying = false;
let beatIndex = 0;

document.title = "霓虹贪吃蛇";
bestScoreEl.textContent = bestScore;

function setupGame() {
    snake = [
        { x: 11, y: 12 },
        { x: 10, y: 12 },
        { x: 9, y: 12 },
    ];
    direction = { ...DIRECTIONS.right };
    queuedDirection = { ...DIRECTIONS.right };
    food = createFood();
    score = 0;
    level = 1;
    running = false;
    paused = false;
    gameOver = false;
    lastStep = 0;
    particles = [];
    pauseBtn.disabled = true;
    pauseBtn.setAttribute("aria-label", "暂停");
    pauseBtn.title = "暂停";
    updateHud();
    draw(performance.now());
}

function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const size = Math.max(320, Math.floor(rect.width));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(size * dpr);
    canvas.height = Math.floor(size * dpr);
    draw(performance.now());
}

function createFood() {
    let spot;
    do {
        spot = {
            x: Math.floor(Math.random() * GRID_SIZE),
            y: Math.floor(Math.random() * GRID_SIZE),
            power: Math.random() > 0.82,
        };
    } while (snake?.some((part) => part.x === spot.x && part.y === spot.y));
    return spot;
}

function startGame() {
    if (gameOver || !snake?.length) {
        setupGame();
    }

    running = true;
    paused = false;
    gameOver = false;
    lastStep = performance.now();
    pauseBtn.disabled = false;
    pauseBtn.setAttribute("aria-label", "暂停");
    pauseBtn.title = "暂停";
    overlay.classList.remove("is-visible");
    playSfx("start");
}

function endGame() {
    running = false;
    gameOver = true;
    pauseBtn.disabled = true;

    if (score > bestScore) {
        bestScore = score;
        localStorage.setItem("neonSnakeBest", String(bestScore));
    }

    updateHud();
    showOverlay("游戏结束", score > 0 ? `最终得分 ${score}` : "再来一局", "重新开始");
    playSfx("gameover");
}

function togglePause() {
    if (!running || gameOver) {
        return;
    }

    paused = !paused;
    pauseBtn.setAttribute("aria-label", paused ? "继续" : "暂停");
    pauseBtn.title = paused ? "继续" : "暂停";

    if (paused) {
        showOverlay("已暂停", "赛道冻结", "继续游戏");
    } else {
        overlay.classList.remove("is-visible");
        lastStep = performance.now();
    }
}

function showOverlay(title, status, buttonText) {
    overlayTitle.textContent = title;
    statusLabel.textContent = status;
    startBtn.textContent = buttonText;
    overlay.classList.add("is-visible");
}

function updateHud() {
    level = Math.floor(score / LEVEL_STEP) + 1;
    const progress = score % LEVEL_STEP;
    const speedMultiplier = (START_SPEED / getStepDelay()).toFixed(1);

    scoreEl.textContent = score;
    bestScoreEl.textContent = bestScore;
    levelEl.textContent = level;
    speedLabel.textContent = `${speedMultiplier}x`;
    levelProgress.style.width = `${(progress / LEVEL_STEP) * 100}%`;
    progressText.textContent = `下一等级 ${LEVEL_STEP - progress} 分`;
}

function getStepDelay() {
    return Math.max(MIN_SPEED, START_SPEED - (level - 1) * 10);
}

function gameLoop(time) {
    if (running && !paused) {
        const delay = getStepDelay();
        if (time - lastStep >= delay) {
            step();
            lastStep = time;
        }
    }

    draw(time);
    requestAnimationFrame(gameLoop);
}

function step() {
    direction = queuedDirection;
    const head = snake[0];
    const nextHead = {
        x: head.x + direction.x,
        y: head.y + direction.y,
    };

    const willEat = nextHead.x === food.x && nextHead.y === food.y;
    const bodyToCheck = willEat ? snake : snake.slice(0, -1);
    const hitWall = nextHead.x < 0 || nextHead.x >= GRID_SIZE || nextHead.y < 0 || nextHead.y >= GRID_SIZE;
    const hitSelf = bodyToCheck.some((part) => part.x === nextHead.x && part.y === nextHead.y);

    if (hitWall || hitSelf) {
        addBurst(head.x, head.y, "#ff6b5f", 22);
        endGame();
        return;
    }

    snake.unshift(nextHead);

    if (willEat) {
        const points = food.power ? 20 : 10;
        score += points;
        addBurst(food.x, food.y, food.power ? "#ffce58" : "#9cff6e", food.power ? 28 : 18);
        food = createFood();
        updateHud();
        playSfx(food.power ? "bonus" : "eat");
    } else {
        snake.pop();
    }
}

function setDirection(next) {
    const newDirection = DIRECTIONS[next];
    if (!newDirection || !running || paused || gameOver) {
        return;
    }

    const isOpposite = newDirection.x + direction.x === 0 && newDirection.y + direction.y === 0;
    if (!isOpposite) {
        queuedDirection = { ...newDirection };
    }
}

function draw(time) {
    if (!ctx) {
        return;
    }

    const size = canvas.width;
    const cell = size / GRID_SIZE;
    const t = time * 0.001;

    drawBoard(size, cell, t);
    drawFood(cell, t);
    drawSnake(cell, t);
    drawParticles(cell);
}

function drawBoard(size, cell, time) {
    const bg = ctx.createLinearGradient(0, 0, size, size);
    bg.addColorStop(0, "#10150f");
    bg.addColorStop(0.52, "#141611");
    bg.addColorStop(1, "#0f1713");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    ctx.lineWidth = Math.max(1, size / 720);
    ctx.strokeStyle = "rgba(247, 242, 231, 0.045)";
    for (let i = 1; i < GRID_SIZE; i += 1) {
        const p = i * cell;
        ctx.beginPath();
        ctx.moveTo(p, 0);
        ctx.lineTo(p, size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, p);
        ctx.lineTo(size, p);
        ctx.stroke();
    }

    ctx.strokeStyle = `rgba(156, 255, 110, ${0.12 + Math.sin(time * 2) * 0.03})`;
    ctx.lineWidth = Math.max(2, size / 260);
    ctx.strokeRect(cell * 0.42, cell * 0.42, size - cell * 0.84, size - cell * 0.84);
}

function drawSnake(cell, time) {
    snake.forEach((part, index) => {
        const x = part.x * cell;
        const y = part.y * cell;
        const pad = cell * 0.1;
        const radius = cell * 0.22;
        const isHead = index === 0;
        const shade = index / Math.max(1, snake.length - 1);
        const pulse = isHead ? Math.sin(time * 8) * cell * 0.02 : 0;

        ctx.save();
        ctx.shadowBlur = isHead ? cell * 0.38 : cell * 0.16;
        ctx.shadowColor = isHead ? "rgba(156, 255, 110, 0.75)" : "rgba(68, 226, 161, 0.35)";
        ctx.fillStyle = isHead ? "#c7ff6d" : mixColors("#44e2a1", "#2b8f69", shade);
        roundRect(x + pad - pulse, y + pad - pulse, cell - pad * 2 + pulse * 2, cell - pad * 2 + pulse * 2, radius);
        ctx.fill();

        if (isHead) {
            drawEyes(x, y, cell);
        }

        ctx.restore();
    });
}

function drawEyes(x, y, cell) {
    const eyeRadius = Math.max(2, cell * 0.055);
    const offset = cell * 0.2;
    const forward = direction;
    const side = { x: -forward.y, y: forward.x };
    const center = { x: x + cell / 2 + forward.x * cell * 0.12, y: y + cell / 2 + forward.y * cell * 0.12 };

    ctx.fillStyle = "#10200d";
    [-1, 1].forEach((sideSign) => {
        ctx.beginPath();
        ctx.arc(center.x + side.x * offset * sideSign, center.y + side.y * offset * sideSign, eyeRadius, 0, Math.PI * 2);
        ctx.fill();
    });
}

function drawFood(cell, time) {
    const cx = food.x * cell + cell / 2;
    const cy = food.y * cell + cell / 2;
    const pulse = 1 + Math.sin(time * 6) * 0.08;
    const radius = cell * (food.power ? 0.34 : 0.29) * pulse;

    ctx.save();
    ctx.shadowBlur = cell * 0.55;
    ctx.shadowColor = food.power ? "rgba(255, 206, 88, 0.7)" : "rgba(255, 107, 95, 0.7)";
    ctx.fillStyle = food.power ? "#ffce58" : "#ff6b5f";
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "rgba(255, 255, 255, 0.42)";
    ctx.beginPath();
    ctx.arc(cx - radius * 0.28, cy - radius * 0.34, radius * 0.26, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = food.power ? "rgba(255, 255, 255, 0.58)" : "rgba(156, 255, 110, 0.48)";
    ctx.lineWidth = Math.max(1, cell * 0.045);
    ctx.beginPath();
    ctx.arc(cx, cy, radius * 1.38, time * 2, time * 2 + Math.PI * 1.45);
    ctx.stroke();
    ctx.restore();
}

function drawParticles(cell) {
    particles = particles.filter((particle) => particle.life > 0);
    particles.forEach((particle) => {
        particle.x += particle.vx;
        particle.y += particle.vy;
        particle.life -= 1;

        ctx.save();
        ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
        ctx.fillStyle = particle.color;
        ctx.shadowBlur = cell * 0.24;
        ctx.shadowColor = particle.color;
        ctx.beginPath();
        ctx.arc(particle.x * cell, particle.y * cell, particle.size * cell, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
    });
}

function addBurst(x, y, color, count) {
    for (let i = 0; i < count; i += 1) {
        const angle = Math.random() * Math.PI * 2;
        const speed = 0.035 + Math.random() * 0.08;
        particles.push({
            x: x + 0.5,
            y: y + 0.5,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            size: 0.04 + Math.random() * 0.06,
            color,
            life: 18 + Math.random() * 22,
            maxLife: 40,
        });
    }
}

function roundRect(x, y, width, height, radius) {
    const r = Math.min(radius, width / 2, height / 2);
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + width, y, x + width, y + height, r);
    ctx.arcTo(x + width, y + height, x, y + height, r);
    ctx.arcTo(x, y + height, x, y, r);
    ctx.arcTo(x, y, x + width, y, r);
    ctx.closePath();
}

function mixColors(from, to, amount) {
    const a = parseColor(from);
    const b = parseColor(to);
    const mixed = a.map((value, index) => Math.round(value + (b[index] - value) * amount));
    return `rgb(${mixed[0]}, ${mixed[1]}, ${mixed[2]})`;
}

function parseColor(hex) {
    return [
        parseInt(hex.slice(1, 3), 16),
        parseInt(hex.slice(3, 5), 16),
        parseInt(hex.slice(5, 7), 16),
    ];
}

function ensureAudio() {
    if (audioCtx) {
        return;
    }

    audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = audioCtx.createGain();
    masterGain.gain.value = Number(volumeControl.value) / 100;
    masterGain.connect(audioCtx.destination);
}

function toggleMusic() {
    ensureAudio();

    if (audioCtx.state === "suspended") {
        audioCtx.resume();
    }

    musicPlaying = !musicPlaying;
    musicBtn.setAttribute("aria-pressed", String(musicPlaying));
    musicBtn.setAttribute("aria-label", musicPlaying ? "关闭背景音乐" : "开启背景音乐");

    if (musicPlaying) {
        playMusicBeat();
        musicTimer = window.setInterval(playMusicBeat, 360);
    } else {
        window.clearInterval(musicTimer);
        musicTimer = null;
    }
}

function playMusicBeat() {
    if (!musicPlaying || !audioCtx || !masterGain) {
        return;
    }

    const now = audioCtx.currentTime;
    const melody = [392, 494, 587, 494, 659, 587, 494, 440, 392, 440, 523, 659];
    const bass = [98, 98, 123, 123, 147, 147, 110, 110];
    const note = melody[beatIndex % melody.length];
    const bassNote = bass[Math.floor(beatIndex / 2) % bass.length];
    const accent = beatIndex % 4 === 0;

    scheduleTone(note, now, 0.2, accent ? 0.13 : 0.08, "triangle");

    if (beatIndex % 2 === 0) {
        scheduleTone(bassNote, now, 0.28, 0.08, "sine");
    }

    beatIndex += 1;
}

function playSfx(type) {
    if (!audioCtx || !masterGain) {
        return;
    }

    if (audioCtx.state === "suspended") {
        audioCtx.resume();
    }

    const now = audioCtx.currentTime;
    if (type === "eat") {
        scheduleTone(660, now, 0.08, 0.12, "square");
        scheduleTone(880, now + 0.06, 0.08, 0.08, "square");
    }
    if (type === "bonus") {
        [660, 880, 1175].forEach((freq, index) => scheduleTone(freq, now + index * 0.055, 0.09, 0.09, "triangle"));
    }
    if (type === "gameover") {
        [220, 175, 147].forEach((freq, index) => scheduleTone(freq, now + index * 0.1, 0.18, 0.14, "sawtooth"));
    }
    if (type === "start") {
        scheduleTone(523, now, 0.1, 0.08, "triangle");
        scheduleTone(784, now + 0.08, 0.12, 0.08, "triangle");
    }
}

function scheduleTone(frequency, start, duration, volume, type) {
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    osc.type = type;
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume), start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(start);
    osc.stop(start + duration + 0.03);
}

function handleKeydown(event) {
    const keys = {
        ArrowUp: "up",
        KeyW: "up",
        ArrowDown: "down",
        KeyS: "down",
        ArrowLeft: "left",
        KeyA: "left",
        ArrowRight: "right",
        KeyD: "right",
    };

    if (keys[event.code]) {
        event.preventDefault();
        setDirection(keys[event.code]);
    }

    if (event.code === "Space") {
        event.preventDefault();
        if (!running || gameOver) {
            startGame();
        } else {
            togglePause();
        }
    }
}

function handleTouchStart(event) {
    const touch = event.changedTouches[0];
    touchStart = { x: touch.clientX, y: touch.clientY };
}

function handleTouchEnd(event) {
    if (!touchStart) {
        return;
    }

    const touch = event.changedTouches[0];
    const dx = touch.clientX - touchStart.x;
    const dy = touch.clientY - touchStart.y;
    const distance = Math.max(Math.abs(dx), Math.abs(dy));

    if (distance > 24) {
        setDirection(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up"));
    }

    touchStart = null;
}

startBtn.addEventListener("click", () => {
    if (paused) {
        togglePause();
    } else {
        startGame();
    }
});

pauseBtn.addEventListener("click", togglePause);
restartBtn.addEventListener("click", () => {
    setupGame();
    startGame();
});
musicBtn.addEventListener("click", toggleMusic);
volumeControl.addEventListener("input", () => {
    if (masterGain) {
        masterGain.gain.value = Number(volumeControl.value) / 100;
    }
});

document.querySelectorAll("[data-direction]").forEach((button) => {
    button.addEventListener("click", () => setDirection(button.dataset.direction));
});

window.addEventListener("keydown", handleKeydown);
canvas.addEventListener("touchstart", handleTouchStart, { passive: true });
canvas.addEventListener("touchend", handleTouchEnd, { passive: true });
window.addEventListener("resize", resizeCanvas);

setupGame();
resizeCanvas();
requestAnimationFrame(gameLoop);
