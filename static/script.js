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
let lbData = { daily: [], weekly: [], overall: [] };
let hasActiveCaseOpen = false;

let playerStats = { weeklyScore: 0, weekId: "", streak: 0, lastWinDate: null };
let freeClueUsedToday = false;

const RANKS = [
    { name: "Pripravnik", min: 0, perk: "Osnovni uvjeti istrage (iskaz -50, UV -150).", clueCost: 50, hintCost: 150, freeFirstClue: false },
    { name: "Detektiv", min: 1500, perk: "Popust na ispitivanje: skriveni iskaz stoji 40 bodova.", clueCost: 40, hintCost: 150, freeFirstClue: false },
    { name: "Inspektor", min: 4000, perk: "Dodatni popust za UVk: iskaz stoji 40, a UV laboratorij 125 bodova.", clueCost: 40, hintCost: 125, freeFirstClue: false },
    { name: "Načelnik odjela", min: 7000, perk: "Prvi skriveni iskaz u spisu je besplatan, svi ostvareni popusti.", clueCost: 40, hintCost: 125, freeFirstClue: true }
];

function getRankForScore(pts) {
    let current = RANKS[0];
    for (const r of RANKS) {
        if (pts >= r.min) current = r;
    }
    return current;
}

function getCurrentWeekId() {
    const now = new Date();
    const day = now.getDay() || 7;
    const monday = new Date(now);
    monday.setDate(now.getDate() - day + 1);
    return monday.toISOString().split('T')[0];
}

function getDateIso(offsetDays = 0) {
    const d = new Date();
    d.setDate(d.getDate() + offsetDays);
    return d.toISOString().split('T')[0];
}

function getCurrentRank() {
    return getRankForScore(playerStats.weeklyScore);
}

function getMetaStorageKey() {
    return `dosje_meta_${(currentNick || "guest").toLowerCase()}`;
}

function loadPlayerMeta() {
    const currentWeek = getCurrentWeekId();
    const today = getDateIso(0);
    const yesterday = getDateIso(-1);
    const raw = localStorage.getItem(getMetaStorageKey());

    if (!raw) {
        playerStats = { weeklyScore: 0, weekId: currentWeek, streak: 0, lastWinDate: null };
        savePlayerMeta();
        return;
    }

    const parsed = JSON.parse(raw);

    if (parsed.weekId !== currentWeek) {
        playerStats.weeklyScore = 0;
        playerStats.weekId = currentWeek;
    } else {
        playerStats.weeklyScore = parsed.weeklyScore || 0;
        playerStats.weekId = parsed.weekId;
    }

    if (parsed.lastWinDate !== today && parsed.lastWinDate !== yesterday) {
        playerStats.streak = 0;
        playerStats.lastWinDate = parsed.lastWinDate;
    } else {
        playerStats.streak = parsed.streak || 0;
        playerStats.lastWinDate = parsed.lastWinDate;
    }

    savePlayerMeta();
}

function savePlayerMeta() {
    localStorage.setItem(getMetaStorageKey(), JSON.stringify(playerStats));
}

function updateProgressAfterCase(won, earnedScore, dayOfMonth) {
    const todayNum = new Date().getDate();
    if (dayOfMonth !== todayNum) return;

    const todayIso = getDateIso(0);
    const yesterdayIso = getDateIso(-1);

    if (!won) {
        playerStats.streak = 0;
        playerStats.lastWinDate = todayIso;
    } else {
        if (playerStats.lastWinDate !== todayIso) {
            playerStats.streak = (playerStats.lastWinDate === yesterdayIso) ? playerStats.streak + 1 : 1;
            playerStats.lastWinDate = todayIso;
        }
        playerStats.weeklyScore += earnedScore;
    }

    savePlayerMeta();
    updateHudBadges();
}

function updateHudBadges() {
    const rank = getCurrentRank();
    const sEl = document.getElementById("hudStreak");
    const rEl = document.getElementById("hudRank");
    if (sEl) sEl.textContent = `${playerStats.streak}`;
    if (rEl) rEl.textContent = rank.name;
}

const MONTHS_HR = [
    "SIJEČANJ", "VELJAČA", "OŽUJAK", "TRAVANJ", "SVIBANJ", "LIPANJ",
    "SRPANJ", "KOLOVOZ", "RUJAN", "LISTOPAD", "STUDENI", "PROSINAC"
];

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

function getCaseForDayOfMonth(dayOfMonth) {
    if (!CASES || !CASES.length) return null;
    const currentMonth = new Date().getMonth() + 1;
    const byMonthAndDay = CASES.find(c => Number(c.month) === currentMonth && Number(c.day) === dayOfMonth);
    if (byMonthAndDay) return byMonthAndDay;

    const direct = CASES.find(c => Number(c.day) === dayOfMonth);
    if (direct) return direct;
    return CASES[(dayOfMonth - 1) % CASES.length];
}

function formatDateStr(dayOfMonth, monthIndex, year) {
    const dd = String(dayOfMonth).padStart(2, '0');
    const mm = String(monthIndex + 1).padStart(2, '0');
    return `${dd}.${mm}.${year}.`;
}

function getCaseDate(c) {
    const now = new Date();
    const dayNum = c ? Number(c.day) : now.getDate();
    return formatDateStr(dayNum, now.getMonth(), now.getFullYear());
}

function showLoginBox() {
    document.getElementById("landingHero").classList.add("hidden");
    document.getElementById("authBox").classList.remove("hidden");

    const savedNick = localStorage.getItem("dosje_nick");
    if (savedNick && !document.getElementById("authNickInput").value) {
        document.getElementById("authNickInput").value = savedNick;
    }

    document.getElementById("authNickInput").focus();
}

function init() {
    updateSoundUI();
    closeCalendar();
    hideLoginBox();
    document.getElementById("landingScreen").classList.remove("hidden");
}

function hideLoginBox() {
    document.getElementById("authBox").classList.add("hidden");
    document.getElementById("landingHero").classList.remove("hidden");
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
            btn.textContent = "Otvori kalendar spisa";
            return;
        }

        localStorage.setItem("dosje_nick", data.nickname);
        document.getElementById("authPassInput").value = "";
        btn.disabled = false;
        btn.textContent = "Otvori kalendar spisa";
        await enterGameAs(data.nickname);
    } catch (e) {
        errBox.textContent = "Greška u povezivanju sa serverom.";
        errBox.style.display = "block";
        btn.disabled = false;
        btn.textContent = "Otvori kalendar spisa";
    }
}

async function enterGameAs(nick) {
    currentNick = nick;
    document.getElementById("navNick").textContent = nick;
    document.getElementById("landingScreen").classList.add("hidden");

    try {
        const res = await fetch(`/api/player/${encodeURIComponent(nick)}`);
        const data = await res.json();
        if (data && Array.isArray(data.history)) {
            data.history.forEach(h => {
                const key = getStorageKey(h.day_num);
                if (!localStorage.getItem(key)) {
                    const cObj = getCaseForDayOfMonth(h.day_num);
                    localStorage.setItem(key, JSON.stringify({
                        won: h.won,
                        score: h.score,
                        seconds: h.time_sec,
                        unlockedClues: {},
                        accusedId: h.won && cObj ? cObj.culprit : null
                    }));
                }
            });
        }
    } catch (e) {}

    loadPlayerMeta();
    updateHudBadges();
    openCalendar(true);
}

function logoutPlayer() {
    closeModal("nickModal");
    closeCalendar();
    clearInterval(timerInterval);
    localStorage.removeItem("dosje_nick");
    currentNick = null;
    gameOver = false;
    hasActiveCaseOpen = false;
    pinnedNotes = [];
    accusedSuspectId = null;
    renderPinned();
    document.getElementById("evidenceBoard").classList.remove("solved");
    document.getElementById("resultBox").style.display = "none";
    document.getElementById("authNickInput").value = "";
    document.getElementById("authPassInput").value = "";
    document.getElementById("authError").style.display = "none";
    hideLoginBox();
    document.getElementById("landingScreen").classList.remove("hidden");
}

function openCalendar(isInitialAfterLogin = false) {
    const overlay = document.getElementById("calendarOverlay");
    const closeBtn = document.getElementById("closeCalendarBtn");
    closeBtn.style.display = hasActiveCaseOpen && !isInitialAfterLogin ? "inline-flex" : "none";
    renderMonthlyCalendar();
    overlay.classList.remove("hidden");
}

function closeCalendar() {
    document.getElementById("calendarOverlay").classList.add("hidden");
}

function renderMonthlyCalendar() {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const todayDate = now.getDate();

    document.getElementById("calendarMonthTitle").textContent = `${MONTHS_HR[month]} ${year}.`;

    const firstDay = new Date(year, month, 1).getDay();
    const startOffset = firstDay === 0 ? 6 : firstDay - 1;
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    const grid = document.getElementById("calendarGrid");
    grid.innerHTML = "";

    for (let i = 0; i < startOffset; i++) {
        const empty = document.createElement("div");
        empty.className = "cal-cell empty";
        grid.appendChild(empty);
    }

    for (let d = 1; d <= daysInMonth; d++) {
        const cell = document.createElement("div");
        const saved = localStorage.getItem(getStorageKey(d));
        let statusClass = "locked";
        let statusText = "ZAKLJUČANO";
        let clickable = false;

        if (saved) {
            const parsed = JSON.parse(saved);
            statusClass = parsed.won ? "won" : "lost";
            statusText = parsed.won ? `${parsed.score} BOD` : "NEUSPJEŠNO";
            clickable = true;
        } else if (d === todayDate) {
            statusClass = "today";
            statusText = "OTVORI SPIS";
            clickable = true;
        } else if (d < todayDate) {
            statusClass = "locked";
            statusText = "PROPUŠTENO";
        } else {
            statusClass = "locked";
            statusText = "USKORO";
        }

        cell.className = `cal-cell ${statusClass}`;
        cell.innerHTML = `
            <span class="cal-day-num">${d}.</span>
            <span class="cal-day-status">${statusText}</span>
        `;

        if (clickable) {
            cell.onclick = () => {
                closeCalendar();
                loadDay(d);
            };
        }

        grid.appendChild(cell);
    }
}

const AVATARS = {
    man1: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/><path d="M9 4l3-2 3 2"/></svg>`,
    man2: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/><rect x="8" y="6" width="8" height="3" rx="1"/></svg>`,
    woman1: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/><path d="M6 12c0-5 2-8 6-8s6 3 6 8"/></svg>`,
    woman2: `<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 4-6 8-6s8 2 8 6"/><circle cx="12" cy="3" r="1.5"/></svg>`
};

const PIN_SVG = `<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 17v5"/><path d="M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/></svg>`;

function updateTimerUI() {
    const mins = String(Math.floor(seconds / 60)).padStart(2, '0');
    const secs = String(seconds % 60).padStart(2, '0');
    const el = document.getElementById("timerDisplay");
    if (el) el.textContent = `${mins}:${secs}`;
}

function loadDay(dayOfMonth) {
    const baseCase = getCaseForDayOfMonth(dayOfMonth);
    currentCase = { ...baseCase, day: dayOfMonth };
    hasActiveCaseOpen = true;

    const now = new Date();
    const dateLabel = formatDateStr(dayOfMonth, now.getMonth(), now.getFullYear());
    document.getElementById("selectedCaseDate").textContent = dateLabel;
    document.getElementById("miniCalLabel").textContent = dateLabel;

    pinnedNotes = [];
    accusedSuspectId = null;
    renderPinned();

    document.getElementById("caseTitle").textContent = currentCase.title;
    document.getElementById("caseStory").textContent = currentCase.story;
    const board = document.getElementById("evidenceBoard");

    const savedState = localStorage.getItem(getStorageKey(dayOfMonth));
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
        updateTimerUI();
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
    freeClueUsedToday = false;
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
    document.getElementById("scoreBar").style.width = `${Math.min(100, (score / 1000) * 100)}%`;
}

function renderHints() {
    const box = document.getElementById("hintsContainer");
    const hintCost = getCurrentRank().hintCost;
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
                ${!isOpen && !gameOver ? `<button class="btn-decrypt" onclick="unlockHint(${idx})">OTPEČATI (-${hintCost})</button>` : ""}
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
    const rank = getCurrentRank();
    const nextClueCost = (rank.freeFirstClue && !freeClueUsedToday) ? 0 : rank.clueCost;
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
                const btnLabel = nextClueCost === 0 ? "Otkrij (BESPLATNO)" : `Otkrij (-${nextClueCost})`;
                cluesHtml += `
                    <div class="redacted-clue">
                        <div class="redacted-bars">
                            <div class="redacted-line" style="width: 92%;"></div>
                            <div class="redacted-line" style="width: 68%;"></div>
                        </div>
                        <button class="btn-reveal-inline" onclick="unlockClue('${s.id}', ${i})">${btnLabel}</button>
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
    const rank = getCurrentRank();
    const cost = (rank.freeFirstClue && !freeClueUsedToday) ? 0 : rank.clueCost;
    if (gameOver || score < cost) return;
    if (unlockedClues[suspectId].includes(clueIndex)) return;

    playSound('clue');
    if (cost === 0) freeClueUsedToday = true;
    score -= cost;
    unlockedClues[suspectId].push(clueIndex);
    updateScoreUI();
    renderSuspects();
}

function unlockHint(idx) {
    const cost = getCurrentRank().hintCost;
    if (gameOver || score < cost) return;
    playSound('hint');
    score -= cost;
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
    let speedBonus = false;
    if (!won) {
        score = 0;
        setTimeout(() => playSound('lose'), 220);
        document.getElementById("mainContainer").classList.add("shake-screen");
        setTimeout(() => document.getElementById("mainContainer").classList.remove("shake-screen"), 450);
    } else {
        if (seconds < 120) {
            score += 50;
            speedBonus = true;
        }
        setTimeout(() => playSound('win'), 250);
        if (typeof confetti === "function") {
            confetti({ particleCount: 85, spread: 65, origin: { y: 0.6 } });
        }
    }

    localStorage.setItem(getStorageKey(currentCase.day), JSON.stringify({
        won, score, seconds, unlockedClues, accusedId: suspectId
    }));

    updateProgressAfterCase(won, score, currentCase.day);
    updateScoreUI();
    unlockedHints = currentCase.hints.map((_, i) => i);
    renderHints();
    renderSuspects();

    setTimeout(() => {
        document.getElementById("evidenceBoard").classList.add("solved");
        showResultBanner(won, suspectId, speedBonus);
    }, 550);

    if (currentNick) {
        fetch("/api/submit", {
            method: "POST",
            headers: {"Content-Type": "application/json"},
            body: JSON.stringify({ nickname: currentNick, day_num: currentCase.day, score, time_sec: seconds, won })
        });
    }
}

function showResultBanner(won, accusedId, speedBonus = false) {
    const resBox = document.getElementById("resultBox");
    resBox.style.display = "block";
    resBox.className = "result-box" + (won ? "" : " lost");

    const culpritObj = currentCase.suspects.find(x => x.id === currentCase.culprit);
    document.getElementById("resVerdict").textContent = won
        ? (speedBonus ? "ISPRAVNA OPTUŽBA (+50 BONUS BRZINE)" : "ISPRAVNA OPTUŽBA")
        : "POGREŠNA OPTUŽBA";

    document.getElementById("resTitle").textContent = `Krivac je ${culpritObj.name}`;
    document.getElementById("resScoreNum").textContent = `${score}`;
    document.getElementById("resDesc").textContent = currentCase.explanation;
}

function shareResult() {
    const totalClues = Object.values(unlockedClues).reduce((a, b) => a + (Array.isArray(b) ? b.length : b), 0);
    const rank = getCurrentRank();
    const text = `DOSJE (${getCaseDate(currentCase)}) — ${currentNick} [${rank.name}]\nBodovi: ${score} | Niz: ${playerStats.streak}d\nIskaza: ${totalClues} | Laboratorij: ${unlockedHints.length}`;
    navigator.clipboard.writeText(text);
    alert("Rezultat kopiran u međuspremnik.");
}

function openProfileModal() {
    if (!currentNick) {
        document.getElementById("landingScreen").classList.remove("hidden");
        return;
    }
    document.getElementById("profileNickTitle").textContent = currentNick;
    document.getElementById("profileActiveNick").textContent = currentNick;

    const rank = getCurrentRank();
    const nextRank = RANKS.find(r => r.min > playerStats.weeklyScore);
    const nextInfo = nextRank
        ? `Do čina ${nextRank.name}: još ${nextRank.min - playerStats.weeklyScore} tjednih bodova`
        : `Dosegnut najviši tjedni čin!`;

    const rankInfoEl = document.getElementById("profileRankInfo");
    if (rankInfoEl) {
        rankInfoEl.innerHTML = `
            <div style="background:rgba(12,9,7,0.75); border:1px solid var(--border-warm); border-radius:8px; padding:10px 12px; font-size:0.78rem;">
                <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
                    <span><strong style="color:#fbbf24;">${rank.name}</strong> (${playerStats.weeklyScore})</span>
                </div>
                <div style="color:#e7dec8; margin-top:5px;">Pogodnost: ${rank.perk}</div>
                <div style="color:var(--text-dim); font-size:0.72rem; margin-top:4px;">${nextInfo}</div>
            </div>
        `;
    }

    document.getElementById("nickModal").style.display = "flex";

    const box = document.getElementById("playerHistoryBox");
    box.innerHTML = "<p style='color:#786c5e; font-size:0.84rem;'>Učitavanje arhive...</p>";

    fetch(`/api/player/${encodeURIComponent(currentNick)}`)
        .then(r => r.json())
        .then(data => {
            if (!data.history.length) {
                box.innerHTML = "<p style='color:#786c5e; font-size:0.84rem;'>Još nema spremljenih rezultata za ovaj nadimak.</p>";
                return;
            }
            const now = new Date();
            let rows = data.history.map(h => {
                const dateStr = formatDateStr(h.day_num, now.getMonth(), now.getFullYear());
                return `
                    <div class="history-row">
                        <span style="color:#e7dec8; font-weight:700;">${dateStr}</span>
                        <span style="color:#fbbf24; font-weight:800;">${h.score} BODOVA</span>
                    </div>
                `;
            }).join("");
            box.innerHTML = `<div class="panel-label" style="margin-top:6px;"><span>RIJEŠENI DOSJEI</span><span>${data.history.length} UKUPNO</span></div><div class="history-grid">${rows}</div>`;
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
    document.getElementById("tabWeekly").className = tab === "weekly" ? "lb-tab-btn active" : "lb-tab-btn";
    document.getElementById("tabOverall").className = tab === "overall" ? "lb-tab-btn active" : "lb-tab-btn";
    const container = document.getElementById("lbContent");
    const list = lbData[tab] || [];
    const myNick = (currentNick || "").toLowerCase();

    if (!list.length) {
        container.innerHTML = "<p style='color:#a89b8c; padding:18px 0; text-align:center; font-size:0.88rem;'>Još nema rezultata u ovoj kategoriji.</p>";
        return;
    }

    container.innerHTML = list.map((r, i) => {
        const rankClass = i === 0 ? "top-1" : (i === 1 ? "top-2" : (i === 2 ? "top-3" : ""));
        const isMe = myNick && r.nickname.toLowerCase() === myNick;
        let pointsText = `${r.score} BOD`;
        let subInfo = "";

        if (tab === "weekly") {
            const wRank = getRankForScore(r.weekly_score);
            pointsText = `${r.weekly_score} BOD`;
            subInfo = `<span style="font-size:0.7rem; color:#fbbf24; display:block;">${wRank.name} • Riješeno: ${r.games_played}</span>`;
        } else if (tab === "overall") {
            pointsText = `${r.total_score} BOD`;
            subInfo = `<span style="font-size:0.7rem; color:var(--text-dim); display:block;">Riješeno dosjea: ${r.games_played}</span>`;
        }

        return `
            <div class="lb-row ${rankClass} ${isMe ? 'is-me' : ''}">
                <div class="lb-left">
                    <div class="lb-rank">${i + 1}</div>
                    <div>
                        <div class="lb-name">${r.nickname} ${isMe ? '<span class="me-tag">TI</span>' : ''}</div>
                        ${subInfo}
                    </div>
                </div>
                <div class="lb-score-pill">${pointsText}</div>
            </div>
        `;
    }).join("");
}

function closeModal(id) {
    document.getElementById(id).style.display = "none";
}

function openHelpModal() {
    document.getElementById("helpModal").style.display = "flex";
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