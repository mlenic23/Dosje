let currentNick = null;
let currentCase = null;
let score = 1000;
let seconds = 0;
let timerInterval = null;
let gameOver = false;
let unlockedClues = {};
let unlockedHints = [];
let suspectMarks = {};
let pinnedNotes = [];
let pendingAccuseId = null;
let accusedSuspectId = null;
let soundEnabled = true;
let lbData = { daily: [], overall: [] };

const SOUND_ON_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M19.07 4.93a10 10 0 0 1 0 14.14"/><path d="M15.54 8.46a5 5 0 0 1 0 7.07"/></svg>`;
const SOUND_OFF_SVG = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#dc2626" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>`;

const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playSound(type) {
    if (!soundEnabled) return;
    if (audioCtx.state === 'suspended') audioCtx.resume();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain); gain.connect(audioCtx.destination);
    const now = audioCtx.currentTime;

    if (type === 'clue') {
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(520, now);
        osc.frequency.exponentialRampToValueAtTime(760, now + 0.08);
        gain.gain.setValueAtTime(0.1, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
        osc.start(now); osc.stop(now + 0.09);
    } else if (type === 'hint') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(240, now);
        osc.frequency.exponentialRampToValueAtTime(460, now + 0.2);
        gain.gain.setValueAtTime(0.15, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
        osc.start(now); osc.stop(now + 0.22);
    } else if (type === 'mark') {
        osc.type = 'sine';
        osc.frequency.setValueAtTime(340, now);
        gain.gain.setValueAtTime(0.06, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
        osc.start(now); osc.stop(now + 0.05);
    } else if (type === 'jail') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(140, now);
        osc.frequency.exponentialRampToValueAtTime(55, now + 0.28);
        gain.gain.setValueAtTime(0.22, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
        osc.start(now); osc.stop(now + 0.3);
    } else if (type === 'win') {
        [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
            const o = audioCtx.createOscillator();
            const g = audioCtx.createGain();
            o.connect(g); g.connect(audioCtx.destination);
            o.frequency.setValueAtTime(freq, now + i * 0.1);
            g.gain.setValueAtTime(0.1, now + i * 0.1);
            g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.1 + 0.35);
            o.start(now + i * 0.1); o.stop(now + i * 0.1 + 0.35);
        });
    } else if (type === 'lose') {
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(160, now);
        osc.frequency.linearRampToValueAtTime(95, now + 0.38);
        gain.gain.setValueAtTime(0.14, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
        osc.start(now); osc.stop(now + 0.4);
    }
}

function updateSoundUI() {
    document.getElementById("soundIcon").innerHTML = soundEnabled ? SOUND_ON_SVG : SOUND_OFF_SVG;
    document.getElementById("soundLabel").textContent = soundEnabled ? "Zvuk" : "Tiho";
}

function toggleSound() {
    soundEnabled = !soundEnabled;
    updateSoundUI();
}

function getStorageKey(dayNum) {
    const safeUser = (currentNick || "guest").toLowerCase();
    return `dosje_played_${safeUser}_${dayNum}`;
}

function getCaseDate(c) {
    if (c && c.date) return c.date;
    const dayNum = c ? Number(c.day) : 1;
    const base = new Date(2026, 11, 1);
    base.setDate(base.getDate() + (dayNum - 1));
    const dd = String(base.getDate()).padStart(2, '0');
    const mm = String(base.getMonth() + 1).padStart(2, '0');
    const yyyy = base.getFullYear();
    return `${dd}.${mm}.${yyyy}.`;
}

function toggleCaseDropdown(e) {
    e.stopPropagation();
    document.getElementById("caseDropdown").classList.toggle("open");
}

document.addEventListener("click", () => {
    const dd = document.getElementById("caseDropdown");
    if (dd) dd.classList.remove("open");
});

function renderCaseDropdown() {
    const menu = document.getElementById("caseDropdownMenu");
    menu.innerHTML = "";
    CASES.forEach(c => {
        const dateLabel = getCaseDate(c);
        const saved = localStorage.getItem(getStorageKey(c.day));
        let dotClass = "";
        if (saved) {
            const p = JSON.parse(saved);
            dotClass = p.won ? "won" : "lost";
        }
        const item = document.createElement("div");
        item.className = "custom-option" + (currentCase && currentCase.day == c.day ? " selected" : "");
        item.innerHTML = `
            <span>${dateLabel}</span>
            <span class="opt-status-dot ${dotClass}"></span>
        `;
        item.onclick = (e) => {
            e.stopPropagation();
            document.getElementById("caseDropdown").classList.remove("open");
            loadDay(c.day);
        };
        menu.appendChild(item);
    });
    if (currentCase) {
        document.getElementById("selectedCaseDate").textContent = getCaseDate(currentCase);
    }
}

const AVATARS = {
    man1: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/><path d="M9 4l3-2 3 2"/></svg>`,
    man2: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/><rect x="8" y="6" width="8" height="3" rx="1"/></svg>`,
    woman1: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/><path d="M6 12c0-5 2-8 6-8s6 3 6 8"/></svg>`,
    woman2: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/><circle cx="12" cy="3" r="1.5"/></svg>`
};

const PIN_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>`;

function init() {
    updateSoundUI();
    const savedNick = localStorage.getItem("dosje_nick");
    if (savedNick) {
        enterGameAs(savedNick);
    } else {
        document.getElementById("authGate").classList.remove("hidden");
    }
}

async function submitAuth() {
    const nickVal = document.getElementById("authNickInput").value.trim();
    const passVal = document.getElementById("authPassInput").value.trim();
    const errBox = document.getElementById("authError");
    const btn = document.getElementById("authSubmitBtn");

    errBox.style.display = "none";
    if (!nickVal || !passVal) {
        errBox.textContent = "Upiši i nadimak i lozinku za pristup dosjeima.";
        errBox.style.display = "block";
        return;
    }

    btn.disabled = true;
    btn.textContent = "Provjera identiteta...";

    try {
        const res = await fetch("/api/auth", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ nickname: nickVal, password: passVal })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
            errBox.textContent = data.error || "Neuspješna prijava.";
            errBox.style.display = "block";
            btn.disabled = false;
            btn.textContent = "Uđi u istragu";
            return;
        }

        localStorage.setItem("dosje_nick", data.nickname);
        document.getElementById("authPassInput").value = "";
        btn.disabled = false;
        btn.textContent = "Uđi u istragu";
        await enterGameAs(data.nickname);
    } catch (e) {
        errBox.textContent = "Greška u povezivanju sa serverom.";
        errBox.style.display = "block";
        btn.disabled = false;
        btn.textContent = "Uđi u istragu";
    }
}

async function enterGameAs(nick) {
    currentNick = nick;
    document.getElementById("navNick").textContent = nick;
    document.getElementById("authGate").classList.add("hidden");

    try {
        const res = await fetch(`/api/player/${encodeURIComponent(nick)}`);
        const data = await res.json();
        if (data && Array.isArray(data.history)) {
            const dbDays = new Set(data.history.map(h => Number(h.day_num)));

            // 1. Preuzmi iz baze u localStorage ako fali lokalno
            data.history.forEach(h => {
                const key = getStorageKey(h.day_num);
                if (!localStorage.getItem(key)) {
                    const cObj = CASES.find(x => x.day == h.day_num);
                    localStorage.setItem(key, JSON.stringify({
                        won: h.won,
                        score: h.score,
                        seconds: h.time_sec,
                        unlockedClues: {},
                        accusedId: h.won && cObj ? cObj.culprit : null
                    }));
                }
            });

            // 2. Pošalji iz localStorage u bazu ako fali u bazi
            for (const c of CASES) {
                const localRaw = localStorage.getItem(getStorageKey(c.day));
                if (localRaw && !dbDays.has(Number(c.day))) {
                    const p = JSON.parse(localRaw);
                    await fetch("/api/submit", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                            nickname: nick,
                            day_num: c.day,
                            score: p.score,
                            time_sec: p.seconds || 0,
                            won: p.won
                        })
                    });
                }
            }
        }
    } catch (e) {}

    await refreshPlayerHeaderStats(nick);
    loadDay(1);
}

//streak
const FIRE_SVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13.5.67s.74 2.65.74 4.8c0 2.06-1.35 3.73-3.41 3.73-2.07 0-3.63-1.67-3.63-3.73l.03-.36C5.21 7.51 4 10.62 4 14c0 4.42 3.58 8 8 8s8-3.58 8-8C20 8.61 17.41 3.8 13.5.67z"/></svg>`;

function getDetectiveRank(winsCount, totalScore) {
    if (winsCount >= 8 || totalScore >= 7000) return "Šef odjela";
    if (winsCount >= 5 || totalScore >= 4000) return "Glavni istražitelj";
    if (winsCount >= 2 || totalScore >= 1500) return "Inspektor";
    return "Pripravnik";
}

function calculateStreak(history) {
    if (!Array.isArray(history) || !history.length) return 0;
    const sorted = [...history].sort((a, b) => Number(a.day_num) - Number(b.day_num));
    let streak = 0;
    for (const item of sorted) {
        if (item.won) {
            streak++;
        } else {
            streak = 0;
        }
    }
    return streak;
}

function renderPlayerBadges(history) {
    const safeHistory = Array.isArray(history) ? history : [];
    const winsCount = safeHistory.filter(h => h.won).length;
    const totalScore = safeHistory.reduce((sum, h) => sum + Number(h.score || 0), 0);
    const rank = getDetectiveRank(winsCount, totalScore);
    const streak = calculateStreak(safeHistory);

    const streakHtml = streak > 0
        ? `<span class="streak-badge" title="Niz uzastopnih točnih uhićenja">${FIRE_SVG} ${streak}</span>`
        : "";

    return `<span class="rank-badge">${rank}</span>${streakHtml}`;
}

async function refreshPlayerHeaderStats(nick) {
    if (!nick) return [];
    const nickEl = document.getElementById("navNick");
    try {
        const res = await fetch(`/api/player/${encodeURIComponent(nick)}`);
        const data = await res.json();
        const history = Array.isArray(data.history) ? data.history : [];
        if (nickEl) {
            nickEl.innerHTML = `${nick} <span class="nav-badges">${renderPlayerBadges(history)}</span>`;
        }
        return history;
    } catch (e) {
        if (nickEl) nickEl.textContent = nick;
        return [];
    }
}


// stoperica
const SPEED_BONUS_LIMIT_SEC = 120; // 2 minute
const SPEED_BONUS_POINTS = 50;

function formatTime(sec) {
    const safeSec = Math.max(0, Number(sec) || 0);
    const mins = Math.floor(safeSec / 60);
    const rem = safeSec % 60;
    return `${String(mins).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function updateTimerUI() {
    const el = document.getElementById("timerDisplay");
    if (!el) return;
    el.textContent = formatTime(seconds);
    el.classList.toggle("urgent", !gameOver && seconds > SPEED_BONUS_LIMIT_SEC);
}


function logoutPlayer() {
    closeModal("nickModal");
    clearInterval(timerInterval);
    localStorage.removeItem("dosje_nick");
    currentNick = null;
    gameOver = false;
    pinnedNotes = [];
    accusedSuspectId = null;
    renderPinned();
    document.getElementById("evidenceBoard").classList.remove("solved");
    document.getElementById("resultBox").style.display = "none";
    document.getElementById("authNickInput").value = "";
    document.getElementById("authPassInput").value = "";
    document.getElementById("authError").style.display = "none";
    document.getElementById("authGate").classList.remove("hidden");
}

function loadDay(dayNum) {
    currentCase = CASES.find(c => c.day == dayNum);
    renderCaseDropdown();
    pinnedNotes = [];
    accusedSuspectId = null;
    renderPinned();

    document.getElementById("caseTitle").textContent = currentCase.title;
    document.getElementById("caseStory").textContent = currentCase.story;
    const board = document.getElementById("evidenceBoard");

    const savedState = localStorage.getItem(getStorageKey(dayNum));
    if (savedState) {
        const parsed = JSON.parse(savedState);
        gameOver = true;
        score = parsed.score;
        seconds = parsed.seconds || 0;
        unlockedClues = parsed.unlockedClues || {};
        accusedSuspectId = parsed.accusedId;
        unlockedHints = currentCase.hints.map((_, i) => i);
        clearInterval(timerInterval);
        updateScoreUI();
        renderHints();
        renderSuspects();
        board.classList.add("solved");
        showResultBanner(parsed.won, parsed.accusedId);
        return;
    }

    score = 1000;
    seconds = 0;
    gameOver = false;
    unlockedClues = {};
    unlockedHints = [];
    suspectMarks = {};
    currentCase.suspects.forEach(s => {
        unlockedClues[s.id] = [];
        suspectMarks[s.id] = 'neutral';
    });

    updateScoreUI();
    updateTimerUI();
    board.classList.remove("solved");
    document.getElementById("resultBox").style.display = "none";

    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
        if (!gameOver) {
            seconds++;
            updateTimerUI();
        }
    }, 1000);

    renderHints();
    renderSuspects();
}

function updateScoreUI() {
    document.getElementById("scoreDisplay").textContent = score;
    document.getElementById("scoreBar").style.width = `${(score / 1000) * 100}%`;
}

function renderHints() {
    const box = document.getElementById("hintsContainer");
    box.innerHTML = "";
    currentCase.hints.forEach((h, idx) => {
        const isOpen = unlockedHints.includes(idx);
        const div = document.createElement("div");
        div.className = "hint-item" + (isOpen ? " open" : "");
        div.innerHTML = `
            <div class="hint-head">
                <div class="hint-meta">
                    <span class="hint-code">UZORAK #0${idx+1} • FORENZIČKI TRAG</span>
                    <span class="hint-title">${h.title}</span>
                </div>
                ${!isOpen && !gameOver ? `<button class="btn-decrypt" onclick="unlockHint(${idx})">OTPEČATI (-150)</button>` : ""}
            </div>
            ${isOpen 
                ? `<div style="font-size:0.81rem; color:#f5efe6; line-height:1.42; animation: fadeUp 0.25s ease;">${h.text}</div>`
                : `<div class="redacted"><span>UV SKENER POTREBAN</span><span>[ ZAPEČAĆENO ]</span></div>`
            }
        `;
        box.appendChild(div);
    });
}

function setMark(suspectId, mark) {
    if (gameOver) return;
    playSound('mark');
    suspectMarks[suspectId] = mark;
    renderSuspects();
}

function togglePin(text) {
    const idx = pinnedNotes.indexOf(text);
    if (idx > -1) pinnedNotes.splice(idx, 1);
    else pinnedNotes.push(text);
    playSound('mark');
    renderPinned();
}

function renderPinned() {
    const list = document.getElementById("pinnedList");
    const counter = document.getElementById("pinCounter");
    counter.textContent = pinnedNotes.length === 1 ? "1 BILJEŠKA" : `${pinnedNotes.length} BILJEŠKI`;

    if (!pinnedNotes.length) {
        list.innerHTML = `<div class="pin-empty">Klikni na pribadaču pokraj bilo koje izjave da je izdvojiš ovdje.</div>`;
        return;
    }
    list.innerHTML = pinnedNotes.map((note, i) => `
        <div class="pin-note">
            <span>${note}</span>
            <button onclick="pinnedNotes.splice(${i},1); renderPinned();">✕</button>
        </div>
    `).join("");
}

function renderSuspects() {
    const grid = document.getElementById("suspectsContainer");
    grid.innerHTML = "";
    currentCase.suspects.forEach((s, index) => {
        const revealedList = Array.isArray(unlockedClues[s.id]) ? unlockedClues[s.id] : [];
        const mark = suspectMarks[s.id] || 'neutral';
        const card = document.createElement("div");
        card.className = "dossier-sheet";

        const isCulprit = s.id === currentCase.culprit;
        const isAccused = s.id === accusedSuspectId;

        if (!gameOver) {
            if (mark === 'suspect') card.classList.add("marked-suspect");
            if (mark === 'clear') card.classList.add("marked-clear");
        } else {
            if (!isCulprit && !isAccused) card.classList.add("faded");
        }

        let jailOverlay = "";
        if (gameOver && isCulprit) {
            jailOverlay = `
                <div class="jail-bars"></div>
                <div class="arrest-stamp">UHIĆEN</div>
            `;
        } else if (gameOver && isAccused && !isCulprit) {
            jailOverlay = `<div class="arrest-stamp" style="border-color:#a89b8c; color:#a89b8c;">NEVIN</div>`;
        }

        let cluesHtml = "";
        s.clues.forEach((clueText, i) => {
            const isRevealed = gameOver || revealedList.includes(i);
            if (isRevealed) {
                const fullNote = `${s.name}: "${clueText}"`;
                cluesHtml += `
                    <div class="extra-clue">
                        <button class="pin-action" title="Prikvači u radni blok" onclick='togglePin(${JSON.stringify(fullNote)})'>${PIN_SVG}</button>
                        <strong>Iskaz #${i+2}:</strong> "${clueText}"
                    </div>`;
            } else {
                cluesHtml += `
                    <div class="redacted-clue">
                        <div class="redacted-bars">
                            <div class="redacted-line" style="width: 92%;"></div>
                            <div class="redacted-line" style="width: 68%;"></div>
                        </div>
                        <button class="btn-reveal-inline" onclick="unlockClue('${s.id}', ${i})">Otkrij (-50)</button>
                    </div>`;
            }
        });

        let footerHtml = "";
        if (!gameOver) {
            footerHtml = `<button class="btn-accuse" onclick="openAccuseModal('${s.id}')">Uhiti osumnjičenika</button>`;
        }

        const initNote = `${s.name}: "${s.initial}"`;
        card.innerHTML = `
            <div class="board-pin"></div>
            ${jailOverlay}
            <div>
                <div class="mugshot-header">
                    <div class="mugshot-left">
                        <div class="mugshot-photo" style="border-color:${s.color}; color:${s.color};">
                            ${AVATARS[s.avatar]}
                            <span class="mugshot-id">#0${currentCase.day}-${index+1}</span>
                        </div>
                        <div>
                            <div class="s-name">${s.name}</div>
                            <div class="s-role">${s.role}</div>
                        </div>
                    </div>
                    ${!gameOver ? `
                    <div class="status-toggle">
                        <button class="st-btn ${mark==='neutral'?'active-neutral':''}" onclick="setMark('${s.id}','neutral')">?</button>
                        <button class="st-btn ${mark==='clear'?'active-clear':''}" onclick="setMark('${s.id}','clear')">Čist</button>
                        <button class="st-btn ${mark==='suspect'?'active-suspect':''}" onclick="setMark('${s.id}','suspect')">Sumnjiv</button>
                    </div>` : ''}
                </div>
                <div class="statement" style="border-color:${s.color};">
                    <button class="pin-action" title="Prikvači u radni blok" onclick='togglePin(${JSON.stringify(initNote)})'>${PIN_SVG}</button>
                    "${s.initial}"
                </div>
                ${cluesHtml}
            </div>
            <div class="card-footer">${footerHtml}</div>
        `;
        grid.appendChild(card);
    });
}

function unlockClue(suspectId, clueIndex) {
    if (gameOver || score < 50) return;
    if (unlockedClues[suspectId].includes(clueIndex)) return;
    playSound('clue');
    score -= 50;
    unlockedClues[suspectId].push(clueIndex);
    updateScoreUI();
    renderSuspects();
}

function unlockHint(idx) {
    if (gameOver || score < 150) return;
    playSound('hint');
    score -= 150;
    unlockedHints.push(idx);
    updateScoreUI();
    renderHints();
}

function openAccuseModal(suspectId) {
    pendingAccuseId = suspectId;
    const suspect = currentCase.suspects.find(x => x.id === suspectId);
    document.getElementById("accuseTargetName").textContent = `${suspect.name} (${suspect.role})`;
    document.getElementById("accuseModal").style.display = "flex";
}

function confirmAccuse() {
    closeModal("accuseModal");
    if (!pendingAccuseId || gameOver) return;
    const suspectId = pendingAccuseId;
    accusedSuspectId = suspectId;
    gameOver = true;
    clearInterval(timerInterval);

    playSound('jail');
    const won = suspectId === currentCase.culprit;
    let earnedSpeedBonus = false;
    if (!won) {
        score = 0;
        setTimeout(() => playSound('lose'), 220);
        document.getElementById("mainContainer").classList.add("shake-screen");
        setTimeout(() => document.getElementById("mainContainer").classList.remove("shake-screen"), 450);
    } else {
        if (seconds <= SPEED_BONUS_LIMIT_SEC && score < 1000) {
            score = Math.min(1000, score + SPEED_BONUS_POINTS);
            earnedSpeedBonus = true;
        }
        setTimeout(() => playSound('win'), 250);
        if (typeof confetti === "function") {
            confetti({ particleCount: 85, spread: 65, origin: { y: 0.6 } });
        }
    }

    updateTimerUI();

    localStorage.setItem(getStorageKey(currentCase.day), JSON.stringify({
        won, score, seconds, earnedSpeedBonus, unlockedClues, accusedId: suspectId
    }));

    renderCaseDropdown();
    updateScoreUI();
    unlockedHints = currentCase.hints.map((_, i) => i);
    renderHints();
    renderSuspects();

    setTimeout(() => {
        document.getElementById("evidenceBoard").classList.add("solved");
        showResultBanner(won, suspectId);
    }, 550);

    if (currentNick) {
        fetch("/api/submit", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({ nickname: currentNick, day_num: currentCase.day, score, time_sec: seconds, won })
        }).then(() => refreshPlayerHeaderStats(currentNick));
    }
}

function showResultBanner(won, accusedId) {
    const resBox = document.getElementById("resultBox");
    resBox.style.display = "block";
    resBox.className = "result-box" + (won ? "" : " lost");

    const savedRaw = localStorage.getItem(getStorageKey(currentCase.day));
    const savedObj = savedRaw ? JSON.parse(savedRaw) : {};
    const timeStr = formatTime(seconds);
    const bonusText = won
        ? (savedObj.earnedSpeedBonus
            ? `Vrijeme istrage: ${timeStr} • Ostvaren vremenski bonus +${SPEED_BONUS_POINTS} bodova (unutar 02:00).`
            : `Vrijeme istrage: ${timeStr} • Bonus +${SPEED_BONUS_POINTS} bodova vrijedi za rješavanje unutar 02:00 uz utrošene bodove.`)
        : `Vrijeme istrage: ${timeStr} • Pogrešna optužba poništava bodove slučaja.`;

    const culpritObj = currentCase.suspects.find(x => x.id === currentCase.culprit);
    document.getElementById("resVerdict").textContent = won
        ? "ISPRAVNA OPTUŽBA"
        : "POGREŠNA OPTUŽBA";

    document.getElementById("resTitle").textContent = `Krivac je ${culpritObj.name}`;
    document.getElementById("resScoreNum").textContent = `${score}/1000`;
    document.getElementById("resDesc").innerHTML = `${currentCase.explanation}<div class="result-bonus-note">${bonusText}</div>`;
}

function shareResult() {
    const totalClues = Object.values(unlockedClues).reduce((a, b) => a + (Array.isArray(b) ? b.length : b), 0);
    const text = `DOSJE (${getCaseDate(currentCase)}) — ${currentNick}\nBodovi: ${score}/1000\nIskaza: ${totalClues} | Laboratorij: ${unlockedHints.length}`;
    navigator.clipboard.writeText(text);
    alert("Rezultat kopiran u međuspremnik.");
}

function openProfileModal() {
    if (!currentNick) {
        document.getElementById("authGate").classList.remove("hidden");
        return;
    }
    document.getElementById("profileNickTitle").textContent = currentNick;
    document.getElementById("profileActiveNick").textContent = currentNick;
    document.getElementById("nickModal").style.display = "flex";

    const box = document.getElementById("playerHistoryBox");
    box.innerHTML = `<p class="history-empty">Učitavanje arhive...</p>`;

    fetch(`/api/player/${encodeURIComponent(currentNick)}`)
        .then(r => r.json())
        .then(data => {
            const history = Array.isArray(data.history) ? data.history : [];
            const winsCount = history.filter(h => h.won).length;
            const totalScore = history.reduce((sum, h) => sum + Number(h.score || 0), 0);
            const rank = getDetectiveRank(winsCount, totalScore);
            const streak = calculateStreak(history);

            document.getElementById("profileNickTitle").innerHTML =
                `${currentNick} <span class="nav-badges">${renderPlayerBadges(history)}</span>`;

            const summaryHtml = `
                <div class="profile-stats-bar">
                    <div class="profile-stat-card">
                        <div class="profile-stat-label">Čin</div>
                        <div class="profile-stat-value">${rank}</div>
                    </div>
                    <div class="profile-stat-card">
                        <div class="profile-stat-label">Ukupno bodova</div>
                        <div class="profile-stat-value">${totalScore}</div>
                    </div>
                    <div class="profile-stat-card">
                        <div class="profile-stat-label">Niz pobjeda</div>
                        <div class="profile-stat-value ${streak > 0 ? "streak-hot" : ""}">
                            ${streak > 0 ? `${FIRE_SVG} ${streak}` : "0"}
                        </div>
                    </div>
                </div>
            `;

            if (!history.length) {
                box.innerHTML = `${summaryHtml}<p class="history-empty">Još nema spremljenih rezultata za ovaj nadimak.</p>`;
                return;
            }

            const rows = history.map(h => {
                const cObj = CASES.find(x => x.day == h.day_num);
                const dateStr = cObj ? getCaseDate(cObj) : `Spis #${h.day_num}`;
                return `
                    <div class="history-row">
                        <span class="history-date">${dateStr}</span>
                        <span class="history-score">${h.score} BODOVA</span>
                    </div>
                `;
            }).join("");

            box.innerHTML = `${summaryHtml}<div class="panel-label history-section-label"><span>RIJEŠENI DOSJEI</span><span>${history.length} UKUPNO</span></div><div class="history-grid">${rows}</div>`;
        });
}

function openLeaderboard() {
    document.getElementById("lbDayDate").textContent = getCaseDate(currentCase);
    document.getElementById("lbModal").style.display = "flex";
    fetch(`/api/leaderboard?day=${currentCase.day}`)
        .then(r => r.json())
        .then(data => {
            lbData = data;
            switchLbTab("daily");
        });
}

function switchLbTab(tab) {
    document.getElementById("tabDaily").className = tab === "daily" ? "lb-tab-btn active" : "lb-tab-btn";
    document.getElementById("tabOverall").className = tab === "overall" ? "lb-tab-btn active" : "lb-tab-btn";
    const container = document.getElementById("lbContent");
    const list = lbData[tab];
    const myNick = (currentNick || "").toLowerCase();

    if (!list.length) {
        container.innerHTML = "<p style='color:#a89b8c; padding:18px 0; text-align:center; font-size:0.88rem;'>Još nema rezultata u ovoj kategoriji.</p>";
        return;
    }

container.innerHTML = list.map((r, i) => {
        const rankClass = i === 0 ? "top-1" : (i === 1 ? "top-2" : (i === 2 ? "top-3" : ""));
        const isMe = myNick && r.nickname.toLowerCase() === myNick;
        const pointsText = tab === "daily" ? `${r.score} BOD` : `${r.total_score} BOD`;
        const timeBadgeHtml = tab === "daily" && typeof r.time_sec === "number"
            ? `<span class="lb-time-pill" title="Vrijeme rješavanja">${formatTime(r.time_sec)}</span>`
            : "";
        const subInfo = tab === "overall"
            ? `<div class="lb-meta">Riješeno dosjea: ${r.games_played}</div>`
            : "";

        return `
            <div class="lb-row ${rankClass} ${isMe ? 'is-me' : ''}">
                <div class="lb-left">
                    <div class="lb-rank">${i + 1}</div>
                    <div>
                        <div class="lb-name">${r.nickname} ${isMe ? '<span class="me-tag">TI</span>' : ''}</div>
                        ${subInfo}
                    </div>
                </div>
                <div class="lb-right">
                    ${timeBadgeHtml}
                    <div class="lb-score-pill">${pointsText}</div>
                </div>
            </div>
        `;
    }).join("");
}

function closeModal(id) {
    document.getElementById(id).style.display = "none";
}

const LEGAL_DOCS = {
    privacy: {
        title: "Pravila privatnosti",
        html: `
            <h4>1. Koje podatke prikupljamo?</h4>
            <p>Aplikacija <strong>DOSJE</strong> prikuplja isključivo minimalne podatke potrebne za rad igre i ljestvice rezultata:</p>
            <ul>
                <li><strong>Detektivski nadimak</strong> koji sami odaberete (preporučujemo da ne koristite pravo ime i prezime).</li>
                <li><strong>Kriptografski sažetak lozinke (hash)</strong> za zaštitu vašeg profila.</li>
                <li><strong>Rezultate igranja</strong> (ostvarene bodove, vrijeme rješavanja i status riješenih slučajeva).</li>
            </ul>
            <h4>2. Svrha i pravna osnova (GDPR)</h4>
            <p>Podaci se obrađuju isključivo radi pružanja usluge igre, spremanja vašeg napretka i prikaza javne ljestvice poretka. Ne prikupljamo e-mail adrese, brojeve telefona, lokaciju niti podatke prodajemo trećim stranama.</p>
            <h4>3. Vaša prava i brisanje podataka</h4>
            <p>U svakom trenutku možete zatražiti brisanje svog nadimka i svih povezanih rezultata iz baze podataka putem kontakta administratora aplikacije.</p>
        `
    },
    terms: {
        title: "Uvjeti korištenja",
        html: `
            <h4>1. Pravila ponašanja</h4>
            <p>Korištenjem aplikacije DOSJE pristajete na sljedeća pravila:</p>
            <ul>
                <li>Zabranjeno je korištenje uvredljivih, vulgarnih ili tuđih zaštićenih imena kao nadimaka.</li>
                <li>Zabranjeno je automatizirano slanje rezultata, manipulacija mrežnim zahtjevima ili iskorištavanje grešaka radi stjecanja nepoštene prednosti na ljestvici.</li>
            </ul>
            <h4>2. Fiktivni sadržaj</h4>
            <p>Svi slučajevi, likovi, ustanove i događaji u igri su u potpunosti izmišljeni. Svaka sličnost sa stvarnim osobama ili događajima je slučajna.</p>
            <h4>3. Dostupnost usluge</h4>
            <p>Igra se pruža u stanju „kakva jest”. Administrator zadržava pravo izmjene slučajeva, resetiranja ljestvice ili uklanjanja računa koji krše pravila fer igre.</p>
        `
    },
    cookies: {
        title: "Kolačići i lokalna pohrana",
        html: `
            <h4>1. Bez kolačića za praćenje</h4>
            <p>Ova web aplikacija <strong>ne koristi</strong> marketinške, analitičke niti kolačiće trećih strana za praćenje korisnika po internetu.</p>
            <h4>2. Tehnički nužna lokalna pohrana (localStorage)</h4>
            <p>Radi normalnog funkcioniranja igre, vaš preglednik lokalno pohranjuje isključivo tehničke podatke:</p>
            <ul>
                <li><code>dosje_nick</code> — pamti vaš aktivni nadimak kako se ne biste morali prijavljivati pri svakom osvježavanju stranice.</li>
                <li><code>dosje_played_*</code> — pamti koje ste slučajeve već odigrali na ovom uređaju.</li>
            </ul>
            <p>Klikom na <strong>Odjavi se</strong> aktivna prijava se odmah briše iz preglednika.</p>
        `
    },
    security: {
        title: "Sigurnost podataka",
        html: `
            <h4>1. Zaštita lozinki</h4>
            <p>Vaša lozinka se nikada ne sprema u čitljivom (plain-text) obliku. Prilikom registracije pretvara se u jednosmjerni <strong>SHA-256 kriptografski otisak</strong> prije pohrane u bazu podataka.</p>
            <h4>2. Preporuke za igrače</h4>
            <ul>
                <li>Koristite jedinstvenu lozinku ili PIN koji ne koristite za e-mail, bankarstvo ili društvene mreže.</li>
                <li>Ako igrate na javnom ili dijeljenom računalu, nakon igre kliknite na svoj nadimak u gornjem kutu i odaberite <strong>Odjavi se</strong>.</li>
            </ul>
        `
    }
};

function openLegal(tabKey) {
    document.getElementById("legalModal").style.display = "flex";
    switchLegalTab(tabKey || "privacy");
}

function switchLegalTab(tabKey) {
    const doc = LEGAL_DOCS[tabKey] || LEGAL_DOCS.privacy;
    document.getElementById("legalModalTitle").textContent = doc.title;
    document.getElementById("legalContent").innerHTML = doc.html;

    ["privacy", "terms", "cookies", "security"].forEach(k => {
        const btn = document.getElementById("ltab-" + k);
        if (btn) btn.className = "legal-tab" + (k === tabKey ? " active" : "");
    });
}

init();