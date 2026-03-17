// --- State & Config ---
const state = {
    players: 1,
    isPlaying: false,
    startTime: 0,
    audioCtx: null,
    bpm: 125, // beats per minute
    scrollSpeed: 400, // pixels per second
    spawnY: 800, // starts below screen
    targetY: 80, // matched to CSS receptors top
    hitWindow: 50, // +/- pixels from targetY to consider a hit
    perfectWindow: 15,
    greatWindow: 30,
    goodWindow: 50,
    
    p1: {
        score: 0,
        combo: 0,
        maxCombo: 0,
        difficulty: 'normal',
        stats: { perfect: 0, great: 0, good: 0, miss: 0 },
        keys: { left: 'a', down: 's', up: 'w', right: 'd' },
        activeKeys: { left: false, down: false, up: false, right: false },
        notes: [] // { id, dir, hitTime, active, handled }
    },
    p2: {
        score: 0,
        combo: 0,
        maxCombo: 0,
        difficulty: 'normal',
        stats: { perfect: 0, great: 0, good: 0, miss: 0 },
        keys: { left: 'ArrowLeft', down: 'ArrowDown', up: 'ArrowUp', right: 'ArrowRight' },
        activeKeys: { left: false, down: false, up: false, right: false },
        notes: []
    },
    
    nextNoteTime: 0,
    current16thNote: 0,
    maxSteps: 640,
    gameDuration: 76800, // 640 steps * 120ms
    
    // Config binding state
    listeningBtn: null
};

const DIRS = ['left', 'down', 'up', 'right'];

// --- DOM Elements ---
const screens = {
    start: document.getElementById('screen-start'),
    config: document.getElementById('screen-config'),
    game: document.getElementById('screen-game'),
    result: document.getElementById('screen-result')
};

const dom = {
    p2Config: document.getElementById('config-p2'),
    listenMsg: document.getElementById('listen-msg'),
    
    p1Board: document.getElementById('board-p1'),
    p2Board: document.getElementById('board-p2'),
    p1Score: document.getElementById('score-p1'),
    p2Score: document.getElementById('score-p2'),
    p1Combo: document.getElementById('combo-p1'),
    p2Combo: document.getElementById('combo-p2'),
    p1Notes: document.getElementById('notes-p1'),
    p2Notes: document.getElementById('notes-p2'),
    p1Judge: document.getElementById('judgement-p1'),
    p2Judge: document.getElementById('judgement-p2'),
    
    resP2: document.getElementById('result-p2')
};


// --- Screen Navigation ---
function showScreen(screenId) {
    Object.values(screens).forEach(s => s.classList.remove('active'));
    screens[screenId].classList.add('active');
}

// Start screen selection
document.querySelectorAll('.menu-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        if (e.target.id === 'btn-back-home') {
            showScreen('start');
            return;
        }

        state.players = parseInt(e.target.dataset.players || "1");
        
        // Setup config screen
        if (state.players === 2) {
            dom.p2Config.style.display = 'block';
            dom.p2Board.classList.remove('hidden');
            dom.p2Score.classList.remove('hidden');
            dom.p2Combo.classList.remove('hidden');
            dom.resP2.classList.remove('hidden');
        } else {
            dom.p2Config.style.display = 'none';
            dom.p2Board.classList.add('hidden');
            dom.p2Score.classList.add('hidden');
            dom.p2Combo.classList.add('hidden');
            dom.resP2.classList.add('hidden');
        }
        
        showScreen('config');
    });
});

// --- Key Binding Logic ---
document.querySelectorAll('.key-bind-btn').forEach(btn => {
    btn.addEventListener('click', (e) => {
        // Clear previous listening state
        if (state.listeningBtn) {
            state.listeningBtn.classList.remove('listening');
        }
        
        state.listeningBtn = e.target;
        state.listeningBtn.classList.add('listening');
        dom.listenMsg.classList.remove('hidden');
    });
});

document.addEventListener('keydown', (e) => {
    // If we're listening for a binding
    if (state.listeningBtn) {
        e.preventDefault();
        
        // Prevent generic keys like space or enter from messing up bindings
        let key = e.key;
        if (key === ' ') key = 'Space';
        
        const player = state.listeningBtn.dataset.player;
        const action = state.listeningBtn.dataset.action;
        
        // Update state
        if (player === '1') state.p1.keys[action] = key;
        else state.p2.keys[action] = key;
        
        // Update UI
        state.listeningBtn.textContent = key.length === 1 ? key.toUpperCase() : key;
        state.listeningBtn.classList.remove('listening');
        state.listeningBtn = null;
        dom.listenMsg.classList.add('hidden');
        return; // Don't process as game input
    }
    
    // Game Input Handling
    if (state.isPlaying && !e.repeat) {
        handleGameInput(e, true);
    }
});

document.addEventListener('keyup', (e) => {
    if (state.isPlaying) {
        handleGameInput(e, false);
    }
});

document.getElementById('btn-start-game').addEventListener('click', startGame);
document.getElementById('btn-restart').addEventListener('click', () => showScreen('start'));
document.getElementById('btn-back-home').addEventListener('click', () => showScreen('start'));

document.querySelectorAll('.diff-select').forEach(select => {
    select.addEventListener('change', (e) => {
        const player = e.target.dataset.player;
        if (player === '1') state.p1.difficulty = e.target.value;
        else state.p2.difficulty = e.target.value;
    });
});

// --- Audio Engine (Synthwave Web Audio Synthesizer) ---

const SECTIONS = {
    INTRO: 0,
    VERSE1: 1,
    CHORUS1: 2,
    VERSE2: 3,
    CHORUS2: 4,
    OUTRO: 5
};

function getSection(step16) {
    if (step16 < 64) return SECTIONS.INTRO;
    if (step16 < 192) return SECTIONS.VERSE1;
    if (step16 < 320) return SECTIONS.CHORUS1;
    if (step16 < 448) return SECTIONS.VERSE2;
    if (step16 < 576) return SECTIONS.CHORUS2;
    return SECTIONS.OUTRO;
}

function getChord(step16) {
    const sec = getSection(step16);
    const m = Math.floor(step16 / 16) % 4;
    
    if (sec === SECTIONS.VERSE1 || sec === SECTIONS.VERSE2) {
        // Verse: Am - G - F - E
        const verseChords = [
            [220.00, 261.63, 329.63],
            [196.00, 246.94, 293.66],
            [174.61, 220.00, 261.63],
            [164.81, 207.65, 246.94]
        ];
        return verseChords[m];
    } else {
        // Chorus/Intro/Outro: C - G - Am - F
        const chorusChords = [
            [261.63, 329.63, 392.00],
            [196.00, 246.94, 293.66],
            [220.00, 261.63, 329.63],
            [174.61, 220.00, 261.63],
        ];
        return chorusChords[m];
    }
}

function getLeadFreq(step16) {
    const sec = getSection(step16);
    const s = step16 % 64; 
    
    if (sec === SECTIONS.INTRO) {
        return null;
    } else if (sec === SECTIONS.VERSE1 || sec === SECTIONS.VERSE2) {
        const verseLeads = [
            { step: 0, freq: 440.00 }, { step: 6, freq: 440.00 }, { step: 12, freq: 329.63 },
            { step: 16, freq: 392.00 }, { step: 22, freq: 392.00 }, { step: 28, freq: 293.66 },
            { step: 32, freq: 349.23 }, { step: 38, freq: 349.23 }, { step: 44, freq: 261.63 },
            { step: 48, freq: 329.63 }, { step: 52, freq: 415.30 }, { step: 56, freq: 493.88 }
        ];
        const note = verseLeads.find(n => n.step === s);
        return note ? note.freq : null;
    } else {
        const chorusLeads = [
            { step: 0, freq: 523.25 }, { step: 3, freq: 523.25 }, { step: 6, freq: 659.25 }, { step: 10, freq: 523.25 },
            { step: 16+0, freq: 587.33 }, { step: 16+3, freq: 587.33 }, { step: 16+6, freq: 783.99 }, { step: 16+10, freq: 587.33 },
            { step: 32+0, freq: 659.25 }, { step: 32+3, freq: 659.25 }, { step: 32+6, freq: 880.00 }, { step: 32+10, freq: 659.25 },
            { step: 48+0, freq: 523.25 }, { step: 48+4, freq: 587.33 }, { step: 48+8, freq: 659.25 }, { step: 48+12, freq: 698.46 }
        ];
        const note = chorusLeads.find(n => n.step === s);
        return note ? note.freq : null;
    }
}

const lyrics = {
    64: "Welcome to the neon zone.",
    96: "Step to the beat.",
    128: "Don't stop now.",
    160: "Feel the heat.",
    192: "Dance! Dance! Revolution!",
    224: "Feel the synthetic groove!",
    256: "Dance! Dance! Evolution!",
    288: "Everybody make your move!",
    320: "You can do it.",
    352: "Just keep moving.",
    384: "Feel the rhythm.",
    416: "Nothing to lose.",
    448: "Dance! Dance! Revolution!",
    480: "Feel the synthetic groove!",
    512: "Dance! Dance! Evolution!",
    544: "Everybody make your move!",
    576: "Game over. Well done."
};

function playVocals(step16) {
    if (lyrics[step16]) {
        const u = new SpeechSynthesisUtterance(lyrics[step16]);
        u.pitch = 0.8; 
        u.rate = 1.1;
        const voices = speechSynthesis.getVoices();
        const engVoice = voices.find(v => v.lang.includes('en-US')) || voices.find(v => v.lang.includes('en'));
        if (engVoice) u.voice = engVoice;
        speechSynthesis.speak(u);
    }
}

function initAudio() {
    if (!state.audioCtx) {
        state.audioCtx = new (window.AudioContext || window.webkitAudioContext)();
        speechSynthesis.getVoices();
    }
    if (state.audioCtx.state === 'suspended') {
        state.audioCtx.resume();
    }
}

function playDrumStep(step16, time) {
    if (!state.audioCtx) return;
    const m = step16 % 16;
    const sec = getSection(step16);
    
    const isBuild = (sec === SECTIONS.INTRO || sec === SECTIONS.OUTRO);
    
    const pKick = isBuild 
        ? [1,0,0,0, 0,0,0,0, 1,0,0,0, 0,0,0,0] 
        : [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,1,0];
        
    const pSnare = isBuild
        ? [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0]
        : [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0];

    const pHat = isBuild
        ? [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0]
        : [1,0,1,0, 1,0,1,0, 1,0,1,1, 1,0,1,0];
    
    // Kick
    if (pKick[m]) {
        const osc = state.audioCtx.createOscillator();
        const gain = state.audioCtx.createGain();
        osc.connect(gain); gain.connect(state.audioCtx.destination);
        osc.frequency.setValueAtTime(150, time);
        osc.frequency.exponentialRampToValueAtTime(0.01, time + 0.4);
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.9, time + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.4);
        osc.start(time); osc.stop(time + 0.4);
    }
    
    // Snare
    if (pSnare[m]) {
        const osc = state.audioCtx.createOscillator();
        const noiser = state.audioCtx.createOscillator();
        const gain = state.audioCtx.createGain();
        osc.type = 'triangle'; osc.frequency.setValueAtTime(200, time);
        noiser.type = 'square'; 
        const filter = state.audioCtx.createBiquadFilter(); filter.type = 'highpass'; filter.frequency.value = 1500;
        
        osc.connect(gain);
        noiser.connect(filter); filter.connect(gain);
        gain.connect(state.audioCtx.destination);
        
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.4, time + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.2);
        osc.start(time); osc.stop(time + 0.2);
        noiser.start(time); noiser.stop(time + 0.2);
    }
    
    // Hat
    if (pHat[m]) {
        const osc = state.audioCtx.createOscillator();
        const gain = state.audioCtx.createGain();
        osc.type = 'square'; osc.frequency.setValueAtTime(8000, time);
        const filter = state.audioCtx.createBiquadFilter(); filter.type = 'bandpass'; filter.frequency.value = 10000;
        osc.connect(filter); filter.connect(gain); gain.connect(state.audioCtx.destination);
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.15, time + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.05);
        osc.start(time); osc.stop(time + 0.05);
    }
}

function playSynthStep(step16, time) {
    if (!state.audioCtx) return;
    const chord = getChord(step16);
    const m = step16 % 16;
    
    // Driven Bassline (8th notes: steps 0, 2, 4, 6, 8, 10, 12, 14)
    if (m % 2 === 0) {
        const osc = state.audioCtx.createOscillator();
        const gain = state.audioCtx.createGain();
        osc.type = 'sawtooth';
        // alternate octaves
        const root = chord[0] / 4; 
        osc.frequency.setValueAtTime((m%4===0) ? root : root * 2, time);
        
        const filter = state.audioCtx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1500, time);
        filter.frequency.exponentialRampToValueAtTime(100, time + 0.15);
        
        osc.connect(filter); filter.connect(gain); gain.connect(state.audioCtx.destination);
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.2, time + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.15);
        osc.start(time); osc.stop(time + 0.15);
    }

    // Lead Melody
    const leadFreq = getLeadFreq(step16);
    if (leadFreq) {
        // Layered synth
        const gain = state.audioCtx.createGain();
        gain.connect(state.audioCtx.destination);
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.2, time + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 0.3);
        
        [leadFreq, leadFreq * 1.01].forEach(f => {
            const osc = state.audioCtx.createOscillator();
            osc.type = 'square';
            osc.frequency.setValueAtTime(f, time);
            osc.connect(gain);
            osc.start(time); osc.stop(time + 0.3);
        });
    }

    // Pad / Chord on downbeats (0)
    if (m === 0) {
        const gain = state.audioCtx.createGain();
        gain.connect(state.audioCtx.destination);
        gain.gain.setValueAtTime(0, time);
        gain.gain.linearRampToValueAtTime(0.1, time + 0.1);
        gain.gain.exponentialRampToValueAtTime(0.01, time + 1.8);
        
        chord.forEach(freq => {
            const osc = state.audioCtx.createOscillator();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, time);
            osc.connect(gain);
            osc.start(time); osc.stop(time + 1.8);
        });
    }
}


// --- Game Logic ---

function startGame() {
    initAudio();
    showScreen('game');
    
    // Reset state
    resetPlayerState(state.p1);
    resetPlayerState(state.p2);
    updateHUD(1);
    if (state.players === 2) updateHUD(2);
    
    dom.p1Notes.innerHTML = '';
    dom.p2Notes.innerHTML = '';
    
    state.isPlaying = true;
    
    // Lookahead Scheduler Variables
    state.current16thNote = 0;
    state.maxSteps = 640; // 40 measures
    
    // Schedule the first note slightly in the future
    state.nextNoteTime = state.audioCtx.currentTime + 0.1;

    // Start loop
    requestAnimationFrame(gameLoop);
}

function resetPlayerState(pState) {
    pState.score = 0;
    pState.combo = 0;
    pState.maxCombo = 0;
    pState.stats = { perfect: 0, great: 0, good: 0, miss: 0 };
    pState.notes = [];
    Object.keys(pState.activeKeys).forEach(k => pState.activeKeys[k] = false);
}

function updateHUD(playerNum) {
    const p = playerNum === 1 ? state.p1 : state.p2;
    const sDisplay = playerNum === 1 ? dom.p1Score : dom.p2Score;
    const cDisplay = playerNum === 1 ? dom.p1Combo : dom.p2Combo;
    
    sDisplay.querySelector('span').textContent = p.score;
    let comboNodes = cDisplay.querySelectorAll('span');
    comboNodes.forEach(node => node.textContent = p.combo);
}

function shouldSpawnArrow(playerNum, step16) {
    const diff = playerNum === 1 ? state.p1.difficulty : state.p2.difficulty;
    const m = step16 % 16;
    const lead = getLeadFreq(step16) !== null;
    
    if (diff === 'easy') {
        return m % 4 === 0;
    } else if (diff === 'normal') {
        return lead || m % 8 === 0;
    } else if (diff === 'hard') {
        return lead || (m === 2 || m === 6 || m === 10 || m === 14);
    }
    return false;
}

function spawnArrow(playerNum, step16, hitTime) {
    // Pick a random direction
    const dir = DIRS[Math.floor(Math.random() * DIRS.length)];
    const noteId = Date.now() + Math.random() + step16;
    
    const noteEl = document.createElement('div');
    noteEl.className = 'note';
    noteEl.dataset.dir = dir;
    noteEl.dataset.id = noteId;
    noteEl.innerHTML = '<div class="arrow-shape"></div>';
    
    // Layout
    let leftOffset = '10px';
    if(dir === 'down') leftOffset = 'calc(10px + 60px + 13.33px)'; 
    if(dir === 'up') leftOffset = 'calc(10px + 120px + 26.66px)';
    if(dir === 'right') leftOffset = 'calc(100% - 10px - 60px)';
    
    noteEl.style.left = leftOffset;
    noteEl.style.top = state.spawnY + 'px';
    
    const container = playerNum === 1 ? dom.p1Notes : dom.p2Notes;
    container.appendChild(noteEl);
    
    const noteObj = {
        id: noteId,
        el: noteEl,
        dir: dir,
        hitTime: hitTime, // PERFECT SYNC! Audio time when this should hit.
        active: true,
        handled: false
    };
    
    if (playerNum === 1) state.p1.notes.push(noteObj);
    else state.p2.notes.push(noteObj);
}

function getReceptorEl(board, dir) {
    return board.querySelector(`.receptor[data-dir="${dir}"]`);
}

function handleGameInput(e, isDown) {
    let key = e.key;
    if (key === ' ') key = 'Space';
    
    // Check P1
    for (let dir in state.p1.keys) {
        if (state.p1.keys[dir].toLowerCase() === key.toLowerCase() || state.p1.keys[dir] === key) {
            e.preventDefault();
            state.p1.activeKeys[dir] = isDown;
            const rec = getReceptorEl(dom.p1Board, dir);
            if (isDown) {
                rec.classList.add('active');
                checkHitOrMiss(1, dir);
            } else {
                rec.classList.remove('active');
            }
        }
    }
    
    // Check P2
    if (state.players === 2) {
        for (let dir in state.p2.keys) {
            if (state.p2.keys[dir].toLowerCase() === key.toLowerCase() || state.p2.keys[dir] === key) {
                e.preventDefault();
                state.p2.activeKeys[dir] = isDown;
                const rec = getReceptorEl(dom.p2Board, dir);
                if (isDown) {
                    rec.classList.add('active');
                    checkHitOrMiss(2, dir);
                } else {
                    rec.classList.remove('active');
                }
            }
        }
    }
}

function showJudgement(playerNum, judge) {
    const judgeEl = playerNum === 1 ? dom.p1Judge : dom.p2Judge;
    
    // Reset animation by cloning
    const newJudgeEl = judgeEl.cloneNode(true);
    judgeEl.parentNode.replaceChild(newJudgeEl, judgeEl);
    
    if (playerNum === 1) dom.p1Judge = newJudgeEl;
    else dom.p2Judge = newJudgeEl;
    
    newJudgeEl.textContent = judge;
    newJudgeEl.className = `judgement judge-${judge.toLowerCase()}`;
}

function checkHitOrMiss(playerNum, dir) {
    const pState = playerNum === 1 ? state.p1 : state.p2;
    const now = state.audioCtx.currentTime;
    
    // Find oldest unhandled note in this direction that's roughly close to avoid hitting future notes on spam
    const noteIndex = pState.notes.findIndex(n => n.active && !n.handled && n.dir === dir && Math.abs(n.hitTime - now) < 0.5);
    
    if (noteIndex === -1) return; // No note to hit
    
    const note = pState.notes[noteIndex];
    
    // Calculate pixels difference from time (100% fair graphic vs sync)
    const diffTime = Math.abs(note.hitTime - now);
    const diffPx = diffTime * state.scrollSpeed;
    
    if (diffPx <= state.hitWindow + 20) { // Slightly generous mapping
        // It's a hit
        note.handled = true;
        note.active = false;
        note.el.remove();
        
        // Determine accuracy
        let judge = '';
        let points = 0;
        
        if (diffPx <= state.perfectWindow) {
            judge = 'Perfect';
            points = 300;
            pState.stats.perfect++;
        } else if (diffPx <= state.greatWindow) {
            judge = 'Great';
            points = 100;
            pState.stats.great++;
        } else {
            judge = 'Good';
            points = 50;
            pState.stats.good++;
        }
        
        pState.score += points + (pState.combo * 10);
        pState.combo++;
        if (pState.combo > pState.maxCombo) pState.maxCombo = pState.combo;
        
        showJudgement(playerNum, judge);
        updateHUD(playerNum);
    }
}

function processNotes(playerNum) {
    const pState = playerNum === 1 ? state.p1 : state.p2;
    const now = state.audioCtx.currentTime;
    
    // We iterate backwards to allow safe removal
    for (let i = pState.notes.length - 1; i >= 0; i--) {
        let note = pState.notes[i];
        
        if (note.active && !note.handled) {
            // Visual position strictly bounded to audio time! 100% Sync frame independent.
            // If now is equal to hitTime, note.y will mathematically exactly be targetY
            note.y = state.targetY + ((note.hitTime - now) * state.scrollSpeed);
            note.el.style.top = `${note.y}px`;
            
            // Miss condition (past receptor upwards)
            const passedTime = now - note.hitTime;
            const threshold = (state.hitWindow / state.scrollSpeed) + 0.1; 
            
            if (passedTime > threshold) {
                note.handled = true;
                note.active = false;
                note.el.remove();
                
                // Register miss
                pState.combo = 0;
                pState.stats.miss++;
                showJudgement(playerNum, 'Miss');
                updateHUD(playerNum);
            }
        }
    }
    
    // Clean up inactive notes array periodically
    if (pState.notes.length > 50) {
        pState.notes = pState.notes.filter(n => n.active);
    }
}

function gameLoop() {
    if (!state.isPlaying) return;
    
    const lookahead = 0.1; // schedule 100ms in advance
    
    // Sync Graphics to Audio perfectly
    processNotes(1);
    if (state.players === 2) processNotes(2);
    
    // Audio / Note Scheduler Lookahead Loop
    while (state.nextNoteTime < state.audioCtx.currentTime + lookahead) {
        
        if (state.current16thNote < state.maxSteps) {
            
            const hitTime = state.nextNoteTime + ((state.spawnY - state.targetY) / state.scrollSpeed);
            
            // Schedule audio exactly hitting the sync beat 
            playDrumStep(state.current16thNote, hitTime);
            playSynthStep(state.current16thNote, hitTime);
            playVocals(state.current16thNote);
            
            // Spawn visual arrow (takes exact travelTime to arrive)
            if (shouldSpawnArrow(1, state.current16thNote)) spawnArrow(1, state.current16thNote, hitTime);
            if (state.players === 2 && shouldSpawnArrow(2, state.current16thNote)) spawnArrow(2, state.current16thNote, hitTime);
        }
        
        // Progress sequence
        const secsPer16th = 60.0 / state.bpm / 4;
        state.nextNoteTime += secsPer16th;
        state.current16thNote++;
    }
    
    // End Game condition: Music finished and no arrows remaining
    const p1End = state.p1.notes.every(n => !n.active);
    const p2End = state.players === 1 ? true : state.p2.notes.every(n => !n.active);
    
    if (state.current16thNote >= state.maxSteps && p1End && p2End) {
        endGame();
    } else {
        requestAnimationFrame(gameLoop);
    }
}

function endGame() {
    state.isPlaying = false;
    
    // Clear remaining arrows
    document.querySelectorAll('.note').forEach(n => n.remove());
    
    // Wait a brief moment to show before flashing results
    setTimeout(() => {
        showResults();
    }, 1000);
}

function showResults() {
    showScreen('result');
    
    // Populate P1 stats
    const p1r = document.getElementById('result-p1');
    p1r.querySelector('.res-score').textContent = state.p1.score;
    p1r.querySelector('.res-combo').textContent = state.p1.maxCombo;
    p1r.querySelector('.stat-perfect span').textContent = state.p1.stats.perfect;
    p1r.querySelector('.stat-great span').textContent = state.p1.stats.great;
    p1r.querySelector('.stat-good span').textContent = state.p1.stats.good;
    p1r.querySelector('.stat-miss span').textContent = state.p1.stats.miss;
    
    // Populate P2 stats if needed
    if (state.players === 2) {
        const p2r = document.getElementById('result-p2');
        p2r.querySelector('.res-score').textContent = state.p2.score;
        p2r.querySelector('.res-combo').textContent = state.p2.maxCombo;
        p2r.querySelector('.stat-perfect span').textContent = state.p2.stats.perfect;
        p2r.querySelector('.stat-great span').textContent = state.p2.stats.great;
        p2r.querySelector('.stat-good span').textContent = state.p2.stats.good;
        p2r.querySelector('.stat-miss span').textContent = state.p2.stats.miss;
    }
}
