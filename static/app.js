// ============================================================
// CONFIGURATION GLOBALE
// ============================================================
const config = {
    operation: 'multiplication', // 'multiplication' | 'addition' | 'subtraction' | 'division'
    level: null // 'cp' | 'ce1' | 'ce2' | 'cm1' | 'cm2' ; null tant qu'aucun niveau n'est choisi
};

function getOperatorSymbol() {
    return { multiplication: '×', addition: '+', subtraction: '−', division: '÷' }[config.operation] || '×';
}

function randInt(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
}

// formatNumber écrit un nombre à la française (720 163), comme le programme.
// Sans séparateur, une enfant de CM ne lit pas un nombre à six chiffres.
function formatNumber(n) {
    return n.toLocaleString('fr-FR');
}

// markLongQuestion passe la question en police réduite (.question-long) quand
// ses deux opérandes dépassent 7 caractères à eux deux, séparateurs compris :
// « 47 + 8 » garde sa grande police, « 99 999 + 39 » passe en 1,8 rem. Seuil
// mesuré sur des questions-témoins du CP au CM2, à 320 et 375 px.
function markLongQuestion(container, a, b) {
    container.classList.toggle('question-long', formatNumber(a).length + formatNumber(b).length > 7);
}

// ============================================================
// SOLO MODE - État du jeu
// ============================================================
const state = {
    totalTime: 0,
    totalQuestions: 0,
    currentQuestion: 0,
    timeRemaining: 0,
    startTime: null,
    timerInterval: null,
    questions: [],
    answers: [],
    correct: 0,
    wrong: 0
};

// Éléments DOM - Solo
const screens = {
    home: document.getElementById('screen-home'),
    modes: document.getElementById('screen-modes'),
    game: document.getElementById('screen-game'),
    results: document.getElementById('screen-results'),
    poseeDifficulty: document.getElementById('screen-posee-difficulty'),
    posee: document.getElementById('screen-posee'),
    poseeResults: document.getElementById('screen-posee-results'),
    tableSelect: document.getElementById('screen-table-select'),
    multiJoin: document.getElementById('screen-multi-join'),
    multiWaiting: document.getElementById('screen-multi-waiting'),
    multiRace: document.getElementById('screen-multi-race'),
    multiWin: document.getElementById('screen-multi-win')
};

// Registre de nettoyage extensible : les écrans définis hors de ce fichier
// (jeux) y enregistrent leur propre fonction de nettoyage.
const screenCleanups = {};

const elements = {
    timerDisplay: document.getElementById('timer-display'),
    timer: document.querySelector('.timer'),
    currentQuestion: document.getElementById('current-question'),
    totalQuestions: document.getElementById('total-questions'),
    progressFill: document.getElementById('progress-fill'),
    num1: document.getElementById('num1'),
    num2: document.getElementById('num2'),
    soloOperator: document.getElementById('solo-operator'),
    answerInput: document.getElementById('answer-input'),
    answerForm: document.getElementById('answer-form'),
    feedback: document.getElementById('feedback'),
    resultsHeader: document.getElementById('results-header'),
    statCorrect: document.getElementById('stat-correct'),
    statWrong: document.getElementById('stat-wrong'),
    statTime: document.getElementById('stat-time'),
    statScore: document.getElementById('stat-score'),
    errorsSection: document.getElementById('errors-section'),
    errorsList: document.getElementById('errors-list'),
    playAgain: document.getElementById('play-again')
};

// ============================================================
// GÉNÉRATION DE QUESTIONS
// ============================================================

// ============================================================
// NIVEAUX — table unique static/levels.json
// Lue ici pour le solo et par levels.go pour la course : les plages de nombres
// n'existent qu'à un seul endroit. levelDrawFamily doit garder EXACTEMENT la
// sémantique de drawFamily (levels.go), celle du §5.3 du spec des niveaux.
// ============================================================

// levelsData reste null tant que levels.json n'est pas chargé : les cartes
// d'opération restent alors inactives.
let levelsData = null;

const LEVEL_MAX_TRIES = 100;  // aligné sur maxDrawTries (levels.go)
const LEVEL_DEDUP_TRIES = 20; // retirages pour éviter un doublon dans une série

// levelPick tire uniformément une valeur d'un opérande. Un intervalle n'est
// jamais déplié en liste : certaines familles couvrent près d'un million de
// valeurs.
function levelPick(spec) {
    if (Array.isArray(spec)) return spec[randInt(0, spec.length - 1)];
    const step = spec.step || 1;
    return spec.min + step * randInt(0, Math.floor((spec.max - spec.min) / step));
}

// levelHasCarry dit si l'opération posée en colonnes produit une retenue.
function levelHasCarry(op, a, b) {
    while (a > 0 || b > 0) {
        const da = a % 10, db = b % 10;
        if (op === 'addition' && da + db >= 10) return true;
        if (op === 'subtraction' && da < db) return true;
        a = Math.floor(a / 10);
        b = Math.floor(b / 10);
    }
    return false;
}

// levelDrawFamily applique le §5.3 à une famille. Après LEVEL_MAX_TRIES rejets,
// il garde le dernier tirage : les tests Go rendent ce cas impossible avec le
// fichier livré.
function levelDrawFamily(op, fam) {
    let q = null;
    for (let i = 0; i < LEVEL_MAX_TRIES; i++) {
        const b = levelPick(fam.b);
        let a, r;
        if (op === 'division') {
            r = levelPick(fam.q);
            a = r * b;
        } else {
            a = levelPick(fam.a);
            r = op === 'addition' ? a + b : op === 'subtraction' ? a - b : a * b;
        }
        q = { a, b, answer: r };
        if (r < (fam.rmin || 0)) continue;
        if (fam.rmax !== undefined && r > fam.rmax) continue;
        if (fam.carry === false && levelHasCarry(op, a, b)) continue;
        if (fam.swap && Math.random() < 0.5) q = { a: b, b: a, answer: r };
        return q;
    }
    console.warn('levels.json : tirage épuisé', op, fam.note);
    return q;
}

// levelPickFamily choisit une famille avec une probabilité w / Σw.
function levelPickFamily(families) {
    const total = families.reduce((sum, f) => sum + f.w, 0);
    let x = randInt(0, total - 1);
    for (const f of families) {
        if (x < f.w) return f;
        x -= f.w;
    }
    return families[families.length - 1];
}

function levelDraw(op, level) {
    return levelDrawFamily(op, levelPickFamily(levelsData.operations[op][level].families));
}

// generateLevelQuestions tire une série. Une question déjà posée dans la série
// est retirée jusqu'à LEVEL_DEDUP_TRIES fois : c'est l'absence de doublons
// qu'offrait le mélange des 81 combinaisons des anciens générateurs.
function generateLevelQuestions(op, level, count) {
    const seen = new Set();
    const questions = [];
    while (questions.length < count) {
        let q = levelDraw(op, level);
        for (let i = 0; i < LEVEL_DEDUP_TRIES && seen.has(`${q.a},${q.b}`); i++) {
            q = levelDraw(op, level);
        }
        seen.add(`${q.a},${q.b}`);
        questions.push(q);
    }
    return questions;
}

function generateQuestions(count) {
    return generateLevelQuestions(config.operation, config.level, count);
}

// loadLevels charge la table au démarrage. Le Service Worker la sert depuis son
// cache : le solo reste jouable hors ligne.
async function loadLevels() {
    try {
        const res = await fetch('levels.json');
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        levelsData = await res.json();
    } catch (err) {
        console.error('levels.json :', err);
        document.getElementById('home-subtitle').textContent =
            'Impossible de charger les niveaux. Vérifie ta connexion.';
        return;
    }
    onLevelsLoaded();
}

const LEVEL_STORAGE_KEY = 'chronomaths-level';
const POSEE_DIFFS = ['easy', 'medium', 'hard'];

function levelIndex(id) {
    return levelsData.levels.findIndex(l => l.id === id);
}

// levelName renvoie le nom affiché d'un niveau, '' s'il est inconnu — par
// exemple un identifiant venu d'un serveur plus récent que le levels.json en
// cache.
function levelName(id) {
    const l = levelsData && levelsData.levels.find(x => x.id === id);
    return l ? l.name : '';
}

function levelAvailable(op, level) {
    return Boolean(levelsData.operations[op] && levelsData.operations[op][level]);
}

// levelStartOf donne le nom du premier niveau où l'opération existe, pour les
// cartes grisées « dès le CE1 ».
function levelStartOf(op) {
    const l = levelsData.levels.find(x => levelAvailable(op, x.id));
    return l ? l.name : '';
}

// levelReached dit si le niveau choisi atteint le niveau d'entrée `min`.
function levelReached(min) {
    return Boolean(config.level) && levelIndex(config.level) >= levelIndex(min);
}

function readStoredLevel() {
    try {
        return localStorage.getItem(LEVEL_STORAGE_KEY);
    } catch (err) {
        return null; // navigation privée : rien n'est retenu
    }
}

function storeLevel(id) {
    try {
        localStorage.setItem(LEVEL_STORAGE_KEY, id);
    } catch (err) {
        // navigation privée : le choix vaut pour la visite, il n'est pas retenu
    }
}

function onLevelsLoaded() {
    const stored = readStoredLevel();
    // Un niveau mémorisé inconnu (ancienne version, clé modifiée) est ignoré.
    config.level = stored && levelIndex(stored) >= 0 ? stored : null;
    renderLevelPicker();
    updateOperationCards();
}

function renderLevelPicker() {
    const box = document.getElementById('level-options');
    box.textContent = '';
    levelsData.levels.forEach(l => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'level-btn';
        btn.setAttribute('role', 'radio');
        btn.dataset.level = l.id;
        btn.textContent = l.name;
        btn.addEventListener('click', () => selectLevel(l.id));
        box.appendChild(btn);
    });
    refreshLevelPicker();
}

// refreshLevelPicker reflète config.level. Un radiogroup n'offre qu'un arrêt de
// tabulation : la pastille choisie, ou la première s'il n'y en a aucune ; les
// flèches déplacent ensuite le choix.
function refreshLevelPicker() {
    const btns = document.querySelectorAll('.level-btn');
    btns.forEach((btn, i) => {
        const on = btn.dataset.level === config.level;
        btn.setAttribute('aria-checked', String(on));
        btn.tabIndex = on || (!config.level && i === 0) ? 0 : -1;
    });
}

function selectLevel(id) {
    config.level = id;
    storeLevel(id);
    refreshLevelPicker();
    updateOperationCards();
}

document.getElementById('level-options').addEventListener('keydown', (e) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (!step || !levelsData) return;
    e.preventDefault();
    const ids = levelsData.levels.map(l => l.id);
    const from = ids.indexOf(config.level);
    const next = from < 0
        ? ids[step > 0 ? 0 : ids.length - 1]
        : ids[(from + step + ids.length) % ids.length];
    selectLevel(next);
    document.querySelector(`.level-btn[data-level="${next}"]`).focus();
});

// updateOperationCards adapte les quatre cartes au niveau choisi : le libellé
// du niveau, ou une carte grisée « dès le CE1 » si l'opération n'y existe pas
// encore. Sans niveau choisi (première visite), toutes restent inactives.
function updateOperationCards() {
    document.getElementById('home-subtitle').textContent = config.level
        ? 'Que veux-tu travailler ?'
        : "Choisis d'abord ta classe";
    document.querySelectorAll('.operation-card').forEach(card => {
        const op = card.dataset.operation;
        const desc = card.querySelector('.operation-desc');
        const open = Boolean(config.level) && levelAvailable(op, config.level);
        card.disabled = !open;
        if (!config.level) desc.textContent = '';
        else desc.textContent = open ? levelsData.operations[op][config.level].label : `dès le ${levelStartOf(op)}`;
    });
}

// Révision par table (multiplications) — tables: array de nombres
function generateTableQuestions(tables, count) {
    const factors = [2, 3, 4, 5, 6, 7, 8, 9, 10];
    const combinations = [];
    tables.forEach(t => factors.forEach(f => {
        combinations.push({ a: t, b: f, answer: t * f });
        if (t !== f) combinations.push({ a: f, b: t, answer: t * f });
    }));
    shuffleArray(combinations);

    const questions = [];
    while (questions.length < count) {
        const remaining = count - questions.length;
        questions.push(...combinations.slice(0, remaining));
        shuffleArray(combinations);
    }
    return questions;
}

// Révision par nombre (additions) — numbers: array de nombres
function generateNumberQuestions(numbers, count) {
    const addends = [2, 3, 4, 5, 6, 7, 8, 9];
    const combinations = [];
    numbers.forEach(n => addends.forEach(b => {
        combinations.push({ a: n, b, answer: n + b });
        if (n !== b) combinations.push({ a: b, b: n, answer: n + b });
    }));
    shuffleArray(combinations);

    const questions = [];
    while (questions.length < count) {
        const remaining = count - questions.length;
        questions.push(...combinations.slice(0, remaining));
        shuffleArray(combinations);
    }
    return questions;
}

// Révision par nombre (soustractions) — numbers: array de nombres
function generateSubtractionNumberQuestions(numbers, count) {
    const combinations = [];
    numbers.forEach(n => {
        for (let a = n + 2; a <= n + 20; a++) {
            combinations.push({ a, b: n, answer: a - n });
        }
        for (let b = 2; b < n; b++) {
            combinations.push({ a: n, b, answer: n - b });
        }
    });
    shuffleArray(combinations);
    const questions = [];
    while (questions.length < count) {
        const remaining = count - questions.length;
        questions.push(...combinations.slice(0, remaining));
        shuffleArray(combinations);
    }
    return questions;
}

// Révision par table (divisions) — tables: array de nombres
function generateDivisionTableQuestions(tables, count) {
    const factors = [2, 3, 4, 5, 6, 7, 8, 9, 10];
    const combinations = [];
    tables.forEach(t => factors.forEach(f => {
        combinations.push({ a: t * f, b: t, answer: f });
        if (t !== f) combinations.push({ a: t * f, b: f, answer: t });
    }));
    shuffleArray(combinations);
    const questions = [];
    while (questions.length < count) {
        const remaining = count - questions.length;
        questions.push(...combinations.slice(0, remaining));
        shuffleArray(combinations);
    }
    return questions;
}

function shuffleArray(array) {
    for (let i = array.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
}

// ============================================================
// NAVIGATION & ÉCRANS
// ============================================================

function showScreen(screenName, pushToHistory = true) {
    Object.values(screens).forEach(screen => screen.classList.remove('active'));
    screens[screenName].classList.add('active');
    if (pushToHistory) {
        history.pushState({ screen: screenName }, '', '#' + screenName);
    }
}

function getActiveScreen() {
    for (const [name, el] of Object.entries(screens)) {
        if (el.classList.contains('active')) return name;
    }
    return 'home';
}

function cleanupScreen(screenName) {
    if (screenCleanups[screenName]) screenCleanups[screenName]();
    switch (screenName) {
        case 'game':
            clearInterval(state.timerInterval);
            break;
    }
}

// Écrans calculés pour un couple opération-niveau. Le niveau se change sur
// l'accueil SANS entrée d'historique : Retour puis Avancer, ou un rechargement
// suivi de Retour, ramenaient sur un écran calculé pour un autre couple — Sprint
// y levait une TypeError (levelsData.operations.division.cp n'existe pas).
const LEVEL_SCREENS = ['modes', 'poseeDifficulty', 'posee', 'tableSelect'];

// needsLevel dit si l'écran cible dépend du niveau. L'écran de jonction est
// partagé avec le Puissance 4 et la bataille navale, qui l'ignorent : seule la
// course, reconnaissable à son retour vers les modes, en dépend.
function needsLevel(target) {
    return LEVEL_SCREENS.includes(target) || (target === 'multiJoin' && onlineFlow.back === 'modes');
}

// poseeGridMatches dit si la grille des posées affichée vaut encore pour
// l'opération et le niveau courants.
function poseeGridMatches() {
    const op = config.operation;
    return poseeState.op === op && levelReached(levelsData.posee[op][poseeState.difficulty]);
}

window.addEventListener('popstate', (event) => {
    let target = event.state && event.state.screen ? event.state.screen : 'home';
    if (needsLevel(target)) {
        if (levelsData && config.level && levelAvailable(config.operation, config.level)) {
            updateModesScreen();
            // L'écran des posées garde la grille de la dernière posée tirée. Si
            // elle est d'une autre opération (Vérifier y choisirait la mauvaise
            // correction, et plantait en division) ou d'une difficulté fermée au
            // niveau actuel, on repart du choix de la difficulté.
            if (target === 'posee' && !poseeGridMatches()) {
                target = 'poseeDifficulty';
                history.replaceState({ screen: target }, '', '#' + target);
            }
        } else {
            target = 'home';
            history.replaceState({ screen: 'home' }, '', '#home');
        }
    }
    cleanupScreen(getActiveScreen());
    showScreen(target, false);
});

history.replaceState({ screen: 'home' }, '', '#home');

function formatTime(seconds) {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
}

// Met à jour l'écran des modes selon l'opération choisie
function updateModesScreen() {
    const op = config.operation;
    const labels = {
        addition: { emoji: '➕', title: 'Additions', subtitle: 'Deviens une championne des additions!' },
        subtraction: { emoji: '➖', title: 'Soustractions', subtitle: 'Deviens une championne des soustractions!' },
        multiplication: { emoji: '🧮', title: 'Multiplications', subtitle: 'Deviens une championne des multiplications!' },
        division: { emoji: '➗', title: 'Divisions', subtitle: 'Deviens une championne des divisions!' }
    };
    const l = labels[op];
    document.getElementById('modes-emoji').textContent = l.emoji;
    document.getElementById('modes-title-text').textContent = `${l.title} · ${levelName(config.level)}`;
    document.getElementById('modes-subtitle').textContent = l.subtitle;

    // Section des posées, présente pour les quatre opérations
    const poseeLabels = {
        multiplication: { title: 'Multiplications posées', desc: 'Apprends à poser les multiplications avec retenue', singular: 'Multiplication posée' },
        addition: { title: 'Additions posées', desc: 'Apprends à poser les additions avec retenue', singular: 'Addition posée' },
        subtraction: { title: 'Soustractions posées', desc: 'Apprends à poser les soustractions avec retenue', singular: 'Soustraction posée' },
        division: { title: 'Divisions posées', desc: 'Apprends à poser les divisions avec reste', singular: 'Division posée' }
    };
    const pl = poseeLabels[op];
    document.getElementById('posee-btn-title').textContent = pl.title;
    document.getElementById('posee-btn-desc').textContent = pl.desc;
    document.getElementById('posee-diff-title').textContent = pl.singular;
    document.getElementById('posee-screen-title').textContent = pl.singular;

    // Posée difficulty details
    const poseeDetails = {
        multiplication: {
            easy: { details: '× 1 chiffre', example: 'ex: 47 × 3' },
            medium: { details: '× 2 chiffres', example: 'ex: 47 × 23' },
            hard: { details: '× 3 chiffres', example: 'ex: 234 × 123' }
        },
        addition: {
            easy: { details: '2 chiffres', example: 'ex: 47 + 38' },
            medium: { details: '3 chiffres', example: 'ex: 247 + 385' },
            hard: { details: '4 chiffres', example: 'ex: 2345 + 1678' }
        },
        subtraction: {
            easy: { details: '2 chiffres', example: 'ex: 74 − 28' },
            medium: { details: '3 chiffres', example: 'ex: 547 − 283' },
            hard: { details: '4 chiffres', example: 'ex: 5432 − 2876' }
        },
        division: {
            easy: { details: '2 chiffres', example: 'ex: 87 ÷ 4' },
            medium: { details: '3 chiffres', example: 'ex: 157 ÷ 6' },
            hard: { details: '4 chiffres', example: `ex: ${formatNumber(7452)} ÷ 6` }
        }
    };
    // Une difficulté au-dessus du niveau est grisée « dès le CE2 » ; quand les
    // trois le sont, c'est le bouton des posées lui-même qui l'est.
    const poseeEntry = levelsData.posee[op];
    if (poseeDetails[op] && poseeEntry) {
        const pd = poseeDetails[op];
        POSEE_DIFFS.forEach(d => {
            const open = levelReached(poseeEntry[d]);
            const btn = document.querySelector(`.difficulty-btn[data-difficulty="${d}"]`);
            btn.disabled = !open;
            document.getElementById(`posee-${d}-details`).textContent = pd[d].details;
            document.getElementById(`posee-${d}-example`).textContent =
                open ? pd[d].example : `dès le ${levelName(poseeEntry[d])}`;
        });
        const first = POSEE_DIFFS.map(d => poseeEntry[d])
            .sort((x, y) => levelIndex(x) - levelIndex(y))[0];
        const poseeOpen = levelReached(first);
        document.getElementById('btn-posee').disabled = !poseeOpen;
        if (!poseeOpen) document.getElementById('posee-btn-desc').textContent = `dès le ${levelName(first)}`;
    }

    // Bouton révision
    const isTableBased = op === 'multiplication' || op === 'division';
    document.getElementById('practice-btn-title').textContent = isTableBased
        ? 'Révision par table' : 'Révision par nombre';
    document.getElementById('practice-btn-desc').textContent = isTableBased
        ? 'Entraîne-toi sur une table au choix'
        : 'Entraîne-toi avec un nombre au choix';

    updateTableSelectScreen();
}

function updateTableSelectScreen() {
    const op = config.operation;
    const isTableBased = op === 'multiplication' || op === 'division';
    const grid = document.getElementById('table-grid');
    const startBtn = document.getElementById('btn-table-start');
    const selected = new Set();

    document.getElementById('table-select-title').textContent = isTableBased
        ? 'Révision par table' : 'Révision par nombre';
    document.getElementById('table-select-subtitle').textContent = isTableBased
        ? 'Quelles tables veux-tu réviser ?' : 'Quels nombres veux-tu travailler ?';
    document.getElementById('table-select-heading').textContent = isTableBased
        ? 'Choisis tes tables :' : 'Choisis tes nombres :';

    const values = isTableBased
        ? [2, 3, 4, 5, 6, 7, 8, 9, 10]
        : [2, 3, 4, 5, 6, 7, 8, 9];

    function updateStartBtn() {
        startBtn.disabled = selected.size === 0;
    }

    grid.textContent = '';
    values.forEach(val => {
        const btn = document.createElement('button');
        btn.className = 'table-btn';
        btn.dataset.table = val;
        const span = document.createElement('span');
        span.className = 'table-number';
        span.textContent = val;
        btn.appendChild(span);
        btn.addEventListener('click', () => {
            if (selected.has(val)) {
                selected.delete(val);
                btn.classList.remove('selected');
            } else {
                selected.add(val);
                btn.classList.add('selected');
            }
            updateStartBtn();
        });
        grid.appendChild(btn);
    });

    startBtn.disabled = true;
    startBtn.onclick = () => {
        if (selected.size === 0) return;
        const vals = Array.from(selected);
        const totalQuestions = 18;
        const totalTime = 120;
        const generators = {
            multiplication: () => generateTableQuestions(vals, totalQuestions),
            addition: () => generateNumberQuestions(vals, totalQuestions),
            subtraction: () => generateSubtractionNumberQuestions(vals, totalQuestions),
            division: () => generateDivisionTableQuestions(vals, totalQuestions)
        };
        startGame(totalTime, totalQuestions, generators[op]());
    };
}

// ============================================================
// SOLO GAME LOGIC
// ============================================================

function startGame(totalTime, totalQuestions, customQuestions) {
    state.totalTime = totalTime;
    state.totalQuestions = totalQuestions;
    state.currentQuestion = 0;
    state.timeRemaining = totalTime;
    state.startTime = Date.now();
    state.questions = customQuestions || generateQuestions(totalQuestions);
    state.answers = [];
    state.correct = 0;
    state.wrong = 0;

    elements.soloOperator.textContent = getOperatorSymbol();
    elements.totalQuestions.textContent = totalQuestions;
    elements.timerDisplay.textContent = formatTime(totalTime);
    elements.timer.classList.remove('warning', 'danger');
    elements.feedback.textContent = '';
    elements.feedback.className = 'feedback';

    showScreen('game');
    showQuestion();
    state.timerInterval = setInterval(updateTimer, 1000);
    elements.answerInput.focus();
}

function updateTimer() {
    state.timeRemaining--;
    elements.timerDisplay.textContent = formatTime(state.timeRemaining);

    if (state.timeRemaining <= 30) {
        elements.timer.classList.add('danger');
        elements.timer.classList.remove('warning');
    } else if (state.timeRemaining <= 60) {
        elements.timer.classList.add('warning');
    }

    if (state.timeRemaining <= 0) {
        endGame(true);
    }
}

function showQuestion() {
    const question = state.questions[state.currentQuestion];
    elements.num1.textContent = formatNumber(question.a);
    elements.num2.textContent = formatNumber(question.b);
    markLongQuestion(elements.num1.parentElement, question.a, question.b);
    elements.currentQuestion.textContent = state.currentQuestion + 1;

    const progress = (state.currentQuestion / state.totalQuestions) * 100;
    elements.progressFill.style.width = `${progress}%`;

    elements.answerInput.value = '';
    elements.answerInput.focus();
}

function checkAnswer(userAnswer) {
    const question = state.questions[state.currentQuestion];
    const isCorrect = userAnswer === question.answer;
    const op = getOperatorSymbol();

    state.answers.push({ question, userAnswer, isCorrect });

    if (isCorrect) {
        state.correct++;
        elements.feedback.textContent = 'Bravo ! 🎉';
        elements.feedback.className = 'feedback correct';
    } else {
        state.wrong++;
        elements.feedback.textContent = `${formatNumber(question.a)} ${op} ${formatNumber(question.b)} = ${formatNumber(question.answer)}`;
        elements.feedback.className = 'feedback wrong';
    }

    setTimeout(() => {
        elements.feedback.textContent = '';
        elements.feedback.className = 'feedback';

        state.currentQuestion++;

        if (state.currentQuestion >= state.totalQuestions) {
            endGame(false);
        } else {
            showQuestion();
        }
    }, isCorrect ? 500 : 1200);
}

function endGame(timeout) {
    clearInterval(state.timerInterval);
    const op = getOperatorSymbol();

    const timeElapsed = Math.floor((Date.now() - state.startTime) / 1000);
    const displayTime = timeout ? state.totalTime : timeElapsed;

    elements.statCorrect.textContent = state.correct;
    elements.statWrong.textContent = state.wrong;
    elements.statTime.textContent = formatTime(displayTime);

    const score = Math.round((state.correct / state.totalQuestions) * 100);
    elements.statScore.textContent = `${score}%`;

    const resultsIcon = elements.resultsHeader.querySelector('.results-icon');
    const resultsTitle = elements.resultsHeader.querySelector('h2');

    if (timeout) {
        resultsIcon.textContent = '\u23F1\uFE0F';
        resultsTitle.textContent = 'Temps \u00e9coul\u00e9!';
    } else if (score >= 80) {
        resultsIcon.textContent = '\uD83C\uDFC6';
        resultsTitle.textContent = 'Excellent!';
    } else if (score >= 50) {
        resultsIcon.textContent = '\uD83D\uDC4D';
        resultsTitle.textContent = 'Bien jou\u00e9!';
    } else {
        resultsIcon.textContent = '\uD83D\uDCAA';
        resultsTitle.textContent = 'Continue!';
    }

    const errors = state.answers.filter(a => !a.isCorrect);
    if (errors.length > 0) {
        elements.errorsSection.classList.add('visible');
        elements.errorsList.textContent = '';
        errors.forEach(e => {
            const span = document.createElement('span');
            span.className = 'error-item';
            span.textContent = `${formatNumber(e.question.a)} ${op} ${formatNumber(e.question.b)} = ${formatNumber(e.question.answer)}`;
            elements.errorsList.appendChild(span);
        });
    } else {
        elements.errorsSection.classList.remove('visible');
    }

    showScreen('results');
}

// ============================================================
// SOLO EVENTS
// ============================================================

// Choix d'opération
document.querySelectorAll('.operation-card').forEach(card => {
    card.addEventListener('click', () => {
        config.operation = card.dataset.operation;
        updateModesScreen();
        showScreen('modes');
    });
});

// Retour depuis les modes
document.getElementById('btn-modes-back').addEventListener('click', () => {
    showScreen('home');
});

// Modes chronométrés
document.querySelectorAll('.mode-btn[data-time][data-questions]').forEach(btn => {
    btn.addEventListener('click', () => {
        const time = parseInt(btn.dataset.time);
        const questions = parseInt(btn.dataset.questions);
        startGame(time, questions);
    });
});

elements.answerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const answer = parseInt(elements.answerInput.value);
    if (!isNaN(answer)) {
        checkAnswer(answer);
    }
});

elements.playAgain.addEventListener('click', () => {
    showScreen('modes');
});

document.getElementById('btn-stop-game').addEventListener('click', () => {
    clearInterval(state.timerInterval);
    showScreen('modes');
});

document.addEventListener('touchstart', () => {}, { passive: true });

// ============================================================
// TABLE/NUMBER PRACTICE MODE
// ============================================================

document.getElementById('btn-table-practice').addEventListener('click', () => {
    updateTableSelectScreen();
    showScreen('tableSelect');
});

document.getElementById('btn-table-back').addEventListener('click', () => {
    showScreen('modes');
});

// ============================================================
// OP\u00c9RATION POS\u00c9E MODE
// ============================================================

const poseeState = {
    a: 0,
    b: 0,
    difficulty: 'easy',
    correctCount: 0,
    wrongCount: 0,
    history: [],
    validated: false,
    validatedAt: 0, // instant de la dernière vérification (performance.now)
    op: null, // opération de la grille affichée, qui peut différer de config.operation
    layout: null // disposition de la division en cours (divisionLayout)
};

const poseeEl = {
    btnPosee: document.getElementById('btn-posee'),
    btnPoseeBack: document.getElementById('btn-posee-back'),
    difficultyBtns: document.querySelectorAll('.difficulty-btn'),
    grid: document.getElementById('posee-grid'),
    feedback: document.getElementById('posee-feedback'),
    btnValidate: document.getElementById('btn-posee-validate'),
    btnNext: document.getElementById('btn-posee-next'),
    btnStop: document.getElementById('btn-posee-stop'),
    correctCount: document.getElementById('posee-correct-count'),
    wrongCount: document.getElementById('posee-wrong-count'),
    resultsIcon: document.getElementById('posee-results-icon'),
    resultsTitle: document.getElementById('posee-results-title'),
    statCorrect: document.getElementById('posee-stat-correct'),
    statWrong: document.getElementById('posee-stat-wrong'),
    errorsSection: document.getElementById('posee-errors-section'),
    errorsList: document.getElementById('posee-errors-list'),
    btnReplay: document.getElementById('btn-posee-replay')
};

poseeEl.btnPosee.addEventListener('click', () => {
    showScreen('poseeDifficulty');
});

poseeEl.btnPoseeBack.addEventListener('click', () => {
    showScreen('modes');
});

poseeEl.difficultyBtns.forEach(btn => {
    btn.addEventListener('click', () => {
        poseeState.difficulty = btn.dataset.difficulty;
        poseeState.correctCount = 0;
        poseeState.wrongCount = 0;
        poseeState.history = [];
        poseeEl.correctCount.textContent = '0';
        poseeEl.wrongCount.textContent = '0';
        // L'écran d'abord : le rendu donne le focus à la première case, et le
        // navigateur ignore focus() sur un élément encore en display: none.
        showScreen('posee');
        generatePosee();
    });
});

function generatePosee() {
    const diff = poseeState.difficulty;
    const op = config.operation;
    poseeState.op = op;

    if (op === 'division') {
        ({ a: poseeState.a, b: poseeState.b } = drawDivisionPosee(diff));
        poseeState.layout = divisionLayout(poseeState.a, poseeState.b);
    } else if (op === 'multiplication') {
        if (diff === 'easy') {
            poseeState.a = randInt(10, 99);
            poseeState.b = randInt(2, 9);
        } else if (diff === 'medium') {
            poseeState.a = randInt(10, 99);
            poseeState.b = randInt(11, 99);
        } else {
            poseeState.a = randInt(100, 999);
            poseeState.b = randInt(101, 999);
        }
    } else if (op === 'subtraction') {
        if (diff === 'easy') {
            poseeState.a = randInt(20, 99);
            poseeState.b = randInt(10, poseeState.a - 1);
        } else if (diff === 'medium') {
            poseeState.a = randInt(200, 999);
            poseeState.b = randInt(100, poseeState.a - 1);
        } else {
            poseeState.a = randInt(2000, 9999);
            poseeState.b = randInt(1000, poseeState.a - 1);
        }
    } else {
        // addition
        if (diff === 'easy') {
            // Somme plafonnée à 100 : au-delà, un CP ne sait pas lire le
            // résultat. 47 + 38 reste l'exemple affiché.
            poseeState.a = randInt(10, 90);
            poseeState.b = randInt(10, 100 - poseeState.a);
        } else if (diff === 'medium') {
            poseeState.a = randInt(100, 999);
            poseeState.b = randInt(100, 999);
        } else {
            poseeState.a = randInt(1000, 9999);
            poseeState.b = randInt(1000, 9999);
        }
    }

    poseeState.validated = false;
    poseeEl.feedback.textContent = '';
    poseeEl.feedback.className = 'feedback';
    poseeEl.btnValidate.style.display = '';
    poseeEl.btnNext.style.display = 'none';

    // Le bouton d'aide n'existe qu'en division ; son état ouvert ou fermé
    // persiste d'une division à l'autre.
    poseeHelp.btn.hidden = op !== 'division';
    poseeHelp.panel.hidden = op !== 'division' || poseeHelp.btn.getAttribute('aria-expanded') !== 'true';
    if (op === 'division') {
        renderDivisionPosee();
        renderDivisionHelp();
        return;
    }
    // Les autres posées retirent les réglages de la potence : sans cela, une
    // addition posée après une division garderait sa grille.
    poseeEl.grid.classList.remove('posee-division');
    if (op === 'multiplication') {
        renderMultiplicationPosee();
    } else {
        renderSimplePosee();
    }
}

// ============================================================
// DIVISION POSÉE - Disposition et tirage
// ============================================================

// divisionLayout calcule toute la potence d'une division posée, forme A
// (soustractions écrites) : c'est la seule source de la disposition, le rendu
// et la vérification en découlent. Un seul repère pour la grille : ligne 0 =
// dividende, colonne 0 réservée aux « − », chiffre i du dividende en colonne
// i + 1 ; diviseur en (0, leftCols), chiffre i du quotient en (1, leftCols + i).
// inputs suit l'ordre du calcul, qui est aussi l'ordre de saisie.
function divisionLayout(a, b) {
    const digits = String(a);
    const n = digits.length;
    const leftCols = n + 1;
    const inputs = [];
    const fixed = [...digits].map((d, i) => ({ row: 0, col: i + 1, text: d, kind: 'dividend' }));
    fixed.push({ row: 0, col: leftCols, text: String(b), kind: 'divisor' });

    // Le premier nombre partagé prend un chiffre s'il suffit, deux sinon : le
    // quotient ne commence jamais par 0. end est la colonne de son dernier
    // chiffre, row la ligne où il est écrit.
    let end = Number(digits[0]) >= b ? 1 : 2;
    const first = Number(digits.slice(0, end));
    let partial = first;
    let row = 0;
    let quotient = 0;
    let qCount = 0;
    for (;;) {
        const q = Math.floor(partial / b);
        quotient = quotient * 10 + q;
        inputs.push({ row: 1, col: leftCols + qCount++, digit: String(q), kind: 'quotient' });
        // Un 0 au quotient n'écrit pas de ligne « − 0 » : on abaisse le
        // chiffre suivant sur la même ligne.
        if (q > 0) {
            const product = String(q * b);
            const start = end - product.length + 1;
            fixed.push({ row: row + 1, col: start - 1, text: '−', kind: 'minus' });
            [...product].forEach((d, j) => inputs.push({ row: row + 1, col: start + j, digit: d, kind: 'product' }));
            partial -= q * b;
            row += 2;
            // Le reste est inférieur au diviseur, donc d'un seul chiffre, 0 compris.
            inputs.push({ row, col: end, digit: String(partial), kind: 'remainder' });
        }
        if (end === n) break;
        end++;
        const down = digits[end - 1];
        inputs.push({ row, col: end, digit: down, kind: 'down' });
        partial = partial * 10 + Number(down);
    }
    return { quotient, remainder: partial, first, leftCols, cols: leftCols + qCount, rows: row + 1, inputs, fixed };
}

// drawDivisionPosee tire une division posée. Le diviseur va de 2 à 9 : le
// programme ne pose pas de diviseur à deux chiffres avant la 6e. En moyen et en
// difficile, une division sur quatre au moins garde un 0 au quotient, le cas le
// plus délicat de la potence, qui sortirait sinon trop rarement.
function drawDivisionPosee(diff) {
    const b = randInt(2, 9);
    // En facile, le premier chiffre suffit à partager : deux étapes.
    if (diff === 'easy') return { a: randInt(10 * b, 99), b };
    const [min, max] = diff === 'medium' ? [100, 999] : [1000, 9999];
    const wantZero = Math.random() < 0.25;
    let a = randInt(min, max);
    for (let t = 0; wantZero && t < 100 && !String(Math.floor(a / b)).includes('0'); t++) {
        a = randInt(min, max);
    }
    return { a, b };
}

// Helpers pour créer les éléments de la grille
function createCarryRow(maxLen, carryStart, carryEnd, groupIdx) {
    const row = document.createElement('div');
    row.className = 'posee-row posee-carry-row';
    row.dataset.group = groupIdx;
    for (let i = 0; i < maxLen; i++) {
        const cell = document.createElement('div');
        cell.className = 'posee-cell posee-carry-cell';
        if (i >= carryStart && i <= carryEnd) {
            const input = document.createElement('input');
            input.type = 'text';
            input.inputMode = 'numeric';
            input.maxLength = 1;
            input.className = 'posee-carry-input';
            input.autocomplete = 'off';
            input.dataset.col = i;
            input.dataset.group = groupIdx;
            cell.appendChild(input);
        }
        row.appendChild(cell);
    }
    return row;
}

function createDigitRow(maxLen, numStr, padLeft, extraClass) {
    const row = document.createElement('div');
    row.className = 'posee-row' + (extraClass ? ' ' + extraClass : '');
    for (let i = 0; i < maxLen; i++) {
        const cell = document.createElement('div');
        cell.className = 'posee-cell';
        if (i >= padLeft && (i - padLeft) < numStr.length) {
            cell.textContent = numStr[i - padLeft];
            cell.classList.add('posee-digit');
        }
        row.appendChild(cell);
    }
    return row;
}

function createInputRow(maxLen, numStr, padLeft, inputClass, groupIdx, trailingZeros) {
    const row = document.createElement('div');
    row.className = 'posee-row posee-result-row';
    row.dataset.group = groupIdx;
    for (let i = 0; i < maxLen; i++) {
        const cell = document.createElement('div');
        cell.className = 'posee-cell';
        if (i >= padLeft) {
            const pos = i - padLeft;
            if (pos < numStr.length) {
                const input = document.createElement('input');
                input.type = 'text';
                input.inputMode = 'numeric';
                input.maxLength = 1;
                input.className = inputClass;
                input.autocomplete = 'off';
                input.dataset.pos = pos;
                input.dataset.col = i;
                input.dataset.group = groupIdx;
                if (trailingZeros && pos >= numStr.length - trailingZeros) {
                    input.value = '0';
                    input.readOnly = true;
                    input.classList.add('posee-input-prefilled');
                }
                cell.appendChild(input);
            }
        }
        row.appendChild(cell);
    }
    return row;
}

function setupInputNavigation(grid) {
    const allInputs = Array.from(grid.querySelectorAll('input:not([readonly])'));

    allInputs.forEach((inp) => {
        inp.addEventListener('input', () => {
            inp.value = inp.value.replace(/[^0-9]/g, '').slice(-1);
            if (inp.value) {
                const sameGroup = allInputs.filter(i => i.dataset.group === inp.dataset.group && i.className === inp.className);
                const idxInGroup = sameGroup.indexOf(inp);
                if (idxInGroup > 0) sameGroup[idxInGroup - 1].focus();
            }
        });
        inp.addEventListener('keydown', (e) => {
            const sameGroup = allInputs.filter(i => i.dataset.group === inp.dataset.group && i.className === inp.className);
            const idxInGroup = sameGroup.indexOf(inp);
            if (e.key === 'Backspace' && !inp.value && idxInGroup > 0) {
                sameGroup[idxInGroup - 1].focus();
            }
            if (e.key === 'ArrowLeft' && idxInGroup > 0) {
                sameGroup[idxInGroup - 1].focus();
            }
            if (e.key === 'ArrowRight' && idxInGroup < sameGroup.length - 1) {
                sameGroup[idxInGroup + 1].focus();
            }
            if (e.key === 'Enter') {
                e.preventDefault();
                if (poseeState.validated) nextPosee();
                else validatePosee();
            }
        });
    });
}

// ============================================================
// DIVISION POSÉE - Rendu, saisie et vérification
// ============================================================

const DIVISION_LABELS = { quotient: 'quotient', product: 'produit', remainder: 'reste', down: 'chiffre abaissé' };

const poseeHelp = {
    btn: document.getElementById('btn-posee-help'),
    panel: document.getElementById('posee-help')
};

poseeHelp.btn.addEventListener('click', () => {
    const open = poseeHelp.btn.getAttribute('aria-expanded') !== 'true';
    poseeHelp.btn.setAttribute('aria-expanded', String(open));
    poseeHelp.panel.hidden = !open;
});

// renderDivisionHelp écrit les étapes de la potence pour la division en cours.
// Elle ne donne aucun chiffre de la réponse : seulement le premier nombre à
// partager et le diviseur, qui sont déjà à l'écran.
function renderDivisionHelp() {
    const { a, b, layout } = poseeState;
    const first = formatNumber(layout.first);
    const steps = [
        ['Je partage.', ` En ${first}, combien de fois ${b} ? J'écris ce chiffre au quotient, sous le ${b}.`],
        ['Je multiplie.', ` Ce chiffre × ${b} : j'écris le résultat sur la ligne du −, sous le ${first}.`],
        ['Je soustrais.', ` ${first} moins ce résultat : j'écris le reste juste en dessous.`],
        ["J'abaisse.", ` J'écris le chiffre suivant de ${formatNumber(a)} à côté du reste, et je recommence avec ce nouveau nombre.`],
        ['Trop petit ?', ` Si ce nombre est plus petit que ${b}, j'écris 0 au quotient et j'abaisse tout de suite le chiffre suivant, sans ligne du −.`],
        ['À la fin,', " quand il n'y a plus de chiffre à abaisser, le nombre de la dernière ligne est le reste."]
    ];
    const list = document.createElement('ol');
    steps.forEach(([verb, rest]) => {
        const item = document.createElement('li');
        const strong = document.createElement('strong');
        strong.textContent = verb;
        item.append(strong, rest);
        list.appendChild(item);
    });
    poseeHelp.panel.replaceChildren(list);
}

// renderDivisionPosee dessine la potence décrite par poseeState.layout. Chaque
// case est placée sur la grille CSS par ses coordonnées ; les cases à saisir
// sont ajoutées dans l'ordre du calcul, si bien que l'ordre du DOM — donc la
// tabulation et la lecture d'écran — suit le calcul et non les lignes.
function renderDivisionPosee() {
    const layout = poseeState.layout;
    const grid = poseeEl.grid;
    grid.textContent = '';
    grid.classList.add('posee-division');
    grid.style.setProperty('--posee-cols', layout.cols);
    const place = (el, row, col) => {
        el.style.gridRow = row + 1;
        el.style.gridColumn = col + 1;
        grid.appendChild(el);
    };

    // Les deux traits de la potence : vertical sur toute la hauteur, et
    // horizontal sous le diviseur.
    const bar = document.createElement('div');
    bar.className = 'posee-div-bar';
    bar.style.gridRow = `1 / ${layout.rows + 1}`;
    bar.style.gridColumn = layout.leftCols + 1;
    grid.appendChild(bar);
    const line = document.createElement('div');
    line.className = 'posee-div-line';
    line.style.gridRow = 1;
    line.style.gridColumn = `${layout.leftCols + 1} / ${layout.cols + 1}`;
    grid.appendChild(line);

    layout.fixed.forEach(f => {
        const cell = document.createElement('div');
        cell.className = 'posee-cell ' + (f.kind === 'minus' ? 'posee-operator' : 'posee-digit');
        cell.textContent = f.text;
        place(cell, f.row, f.col);
    });
    layout.inputs.forEach(c => {
        const input = document.createElement('input');
        input.type = 'text';
        input.inputMode = 'numeric';
        input.maxLength = 1;
        input.className = 'posee-input';
        input.autocomplete = 'off';
        input.setAttribute('aria-label', DIVISION_LABELS[c.kind]);
        place(input, c.row, c.col);
    });

    setupDivisionNavigation(grid);
    grid.querySelector('input').focus();
}

// setupDivisionNavigation : l'ordre du DOM étant celui du calcul, la case
// suivante est la suivante dans le DOM, quelle que soit sa place à l'écran.
function setupDivisionNavigation(grid) {
    const inputs = Array.from(grid.querySelectorAll('input'));
    inputs.forEach((inp, i) => {
        inp.addEventListener('input', () => {
            inp.value = inp.value.replace(/[^0-9]/g, '').slice(-1);
            if (inp.value && i < inputs.length - 1) inputs[i + 1].focus();
        });
        inp.addEventListener('keydown', (e) => {
            if ((e.key === 'Backspace' && !inp.value) || e.key === 'ArrowLeft') {
                if (i > 0) {
                    e.preventDefault();
                    inputs[i - 1].focus();
                }
            } else if (e.key === 'ArrowRight' && i < inputs.length - 1) {
                e.preventDefault();
                inputs[i + 1].focus();
            } else if (e.key === 'Enter') {
                e.preventDefault();
                if (poseeState.validated) nextPosee();
                else validatePosee();
            }
        });
    });
}

// validateDivisionPosee colore chaque case. Une case fausse ou vide garde ce que
// l'enfant a tapé, en rouge, et le bon chiffre s'affiche en pastille dans son
// coin : sans lui, une erreur sur le premier chiffre du quotient rendrait toute
// la suite rouge sans montrer où le calcul a dérapé ; sans le chiffre tapé, une
// case rouge portant le bon chiffre semblait juste et marquée fausse.
function validateDivisionPosee() {
    const grid = poseeEl.grid;
    const inputs = grid.querySelectorAll('input');
    let allCorrect = true;
    poseeState.layout.inputs.forEach((c, i) => {
        const inp = inputs[i];
        inp.readOnly = true;
        if (inp.value === c.digit) {
            inp.classList.add('posee-input-correct');
            return;
        }
        allCorrect = false;
        inp.classList.add('posee-input-wrong');
        inp.setAttribute('aria-label', `${DIVISION_LABELS[c.kind]}, attendu ${c.digit}`);
        const fix = document.createElement('div');
        fix.className = 'posee-div-fix';
        fix.textContent = c.digit;
        fix.setAttribute('aria-hidden', 'true');
        fix.style.gridRow = c.row + 1;
        fix.style.gridColumn = c.col + 1;
        grid.appendChild(fix);
    });
    finishPoseeValidation(allCorrect);
}

// ============================================================
// MULTIPLICATION POS\u00c9E - Rendu
// ============================================================

function renderMultiplicationPosee() {
    const a = poseeState.a;
    const b = poseeState.b;
    const bStr = String(b);
    const aStr = String(a);
    const result = a * b;
    const resultStr = String(result);
    const bDigits = bStr.split('').map(Number);
    const isMultiDigit = bDigits.length > 1;

    const partials = [];
    for (let d = 0; d < bDigits.length; d++) {
        const digit = bDigits[bDigits.length - 1 - d];
        const partial = a * digit;
        const shiftedStr = String(partial) + '0'.repeat(d);
        partials.push({ digit, partial, shifted: partial * Math.pow(10, d), shiftedStr, zeros: d });
    }

    const allWidths = [aStr.length + 1, bStr.length + 1, resultStr.length];
    partials.forEach(p => allWidths.push(p.shiftedStr.length));
    const maxLen = Math.max(...allWidths);

    const grid = poseeEl.grid;
    grid.textContent = '';
    grid.style.setProperty('--posee-cols', maxLen);

    const padA = maxLen - aStr.length;
    const padB = maxLen - bStr.length;

    if (!isMultiDigit) {
        const carryStart = Math.max(0, padA - 1);
        const carryEnd = padA + aStr.length - 2;
        grid.appendChild(createCarryRow(maxLen, carryStart, carryEnd, 0));
    }

    grid.appendChild(createDigitRow(maxLen, aStr, padA));

    const rowB = document.createElement('div');
    rowB.className = 'posee-row';
    for (let i = 0; i < maxLen; i++) {
        const cell = document.createElement('div');
        cell.className = 'posee-cell';
        if (i === padB - 1) {
            cell.textContent = '\u00d7';
            cell.classList.add('posee-operator');
        } else if (i >= padB) {
            cell.textContent = bStr[i - padB];
            cell.classList.add('posee-digit');
        }
        rowB.appendChild(cell);
    }
    grid.appendChild(rowB);

    const sep1 = document.createElement('div');
    sep1.className = 'posee-separator';
    grid.appendChild(sep1);

    if (!isMultiDigit) {
        const padResult = maxLen - resultStr.length;
        grid.appendChild(createInputRow(maxLen, resultStr, padResult, 'posee-input', 0, 0));
    } else {
        partials.forEach((p, idx) => {
            const carryStart = Math.max(0, padA - 1);
            const carryEnd = padA + aStr.length - 2;
            grid.appendChild(createCarryRow(maxLen, carryStart, carryEnd, idx));

            const padPartial = maxLen - p.shiftedStr.length;
            grid.appendChild(createInputRow(maxLen, p.shiftedStr, padPartial, 'posee-input posee-partial', idx, p.zeros));
        });

        const sep2 = document.createElement('div');
        sep2.className = 'posee-separator';
        grid.appendChild(sep2);

        const padResult = maxLen - resultStr.length;
        grid.appendChild(createInputRow(maxLen, resultStr, padResult, 'posee-input posee-final', 'final', 0));
    }

    setupInputNavigation(grid);

    const firstRowInputs = grid.querySelectorAll('[data-group="0"].posee-input:not([readonly])');
    if (firstRowInputs.length > 0) {
        firstRowInputs[firstRowInputs.length - 1].focus();
    }
}

// ============================================================
// ADDITION POS\u00c9E - Rendu
// ============================================================

function renderSimplePosee() {
    const a = poseeState.a;
    const b = poseeState.b;
    const op = getOperatorSymbol();
    const aStr = String(a);
    const bStr = String(b);
    const result = config.operation === 'subtraction' ? a - b : a + b;
    const resultStr = String(result);

    const maxLen = Math.max(aStr.length + 1, bStr.length + 1, resultStr.length);

    const grid = poseeEl.grid;
    grid.textContent = '';
    grid.style.setProperty('--posee-cols', maxLen);

    const padA = maxLen - aStr.length;
    const padB = maxLen - bStr.length;

    // Carry/borrow row
    const carryStart = Math.max(0, padA - 1);
    const carryEnd = maxLen - 2;
    grid.appendChild(createCarryRow(maxLen, carryStart, carryEnd, 0));

    // First number
    grid.appendChild(createDigitRow(maxLen, aStr, padA));

    // Second number with operator
    const rowB = document.createElement('div');
    rowB.className = 'posee-row';
    for (let i = 0; i < maxLen; i++) {
        const cell = document.createElement('div');
        cell.className = 'posee-cell';
        if (i === padB - 1) {
            cell.textContent = op;
            cell.classList.add('posee-operator');
        } else if (i >= padB) {
            cell.textContent = bStr[i - padB];
            cell.classList.add('posee-digit');
        }
        rowB.appendChild(cell);
    }
    grid.appendChild(rowB);

    // Separator
    const sep = document.createElement('div');
    sep.className = 'posee-separator';
    grid.appendChild(sep);

    // Result input row
    const padResult = maxLen - resultStr.length;
    grid.appendChild(createInputRow(maxLen, resultStr, padResult, 'posee-input', 0, 0));

    setupInputNavigation(grid);

    const inputs = grid.querySelectorAll('.posee-input:not([readonly])');
    if (inputs.length > 0) {
        inputs[inputs.length - 1].focus();
    }
}

// ============================================================
// VALIDATION POS\u00c9E
// ============================================================

function validatePosee() {
    if (poseeState.validated) return;

    if (config.operation === 'division') {
        validateDivisionPosee();
    } else if (config.operation === 'multiplication') {
        validateMultiplicationPosee();
    } else {
        validateSimplePosee();
    }
}

function validateMultiplicationPosee() {
    const a = poseeState.a;
    const b = poseeState.b;
    const result = a * b;
    const resultStr = String(result);
    const bStr = String(b);
    const bDigits = bStr.split('').map(Number);
    const isMultiDigit = bDigits.length > 1;
    const grid = poseeEl.grid;

    let allCorrect = true;

    if (!isMultiDigit) {
        const inputs = grid.querySelectorAll('.posee-input');
        let userAnswer = '';
        inputs.forEach(inp => { userAnswer += inp.value || ''; });
        if (userAnswer !== resultStr) allCorrect = false;

        inputs.forEach((inp, idx) => {
            inp.readOnly = true;
            if (inp.value === resultStr[idx]) {
                inp.classList.add('posee-input-correct');
            } else {
                inp.classList.add('posee-input-wrong');
            }
        });
    } else {
        const partials = [];
        for (let d = 0; d < bDigits.length; d++) {
            const digit = bDigits[bDigits.length - 1 - d];
            const partial = a * digit;
            const shiftedStr = String(partial) + '0'.repeat(d);
            partials.push(shiftedStr);
        }

        partials.forEach((expected, idx) => {
            const inputs = grid.querySelectorAll(`.posee-partial[data-group="${idx}"]`);
            let userVal = '';
            inputs.forEach(inp => { userVal += inp.value || ''; });
            if (userVal !== expected) allCorrect = false;

            inputs.forEach((inp, i) => {
                inp.readOnly = true;
                if (inp.value === expected[i]) {
                    inp.classList.add('posee-input-correct');
                } else if (!inp.classList.contains('posee-input-prefilled')) {
                    inp.classList.add('posee-input-wrong');
                }
            });
        });

        const finalInputs = grid.querySelectorAll('.posee-final');
        let userFinal = '';
        finalInputs.forEach(inp => { userFinal += inp.value || ''; });
        if (userFinal !== resultStr) allCorrect = false;

        finalInputs.forEach((inp, idx) => {
            inp.readOnly = true;
            if (inp.value === resultStr[idx]) {
                inp.classList.add('posee-input-correct');
            } else {
                inp.classList.add('posee-input-wrong');
            }
        });
    }

    finishPoseeValidation(allCorrect);
    validateMultiplicationCarries();
}

function validateSimplePosee() {
    const a = poseeState.a;
    const b = poseeState.b;
    const result = config.operation === 'subtraction' ? a - b : a + b;
    const resultStr = String(result);
    const grid = poseeEl.grid;

    let allCorrect = true;

    const inputs = grid.querySelectorAll('.posee-input');
    let userAnswer = '';
    inputs.forEach(inp => { userAnswer += inp.value || ''; });
    if (userAnswer !== resultStr) allCorrect = false;

    inputs.forEach((inp, idx) => {
        inp.readOnly = true;
        if (inp.value === resultStr[idx]) {
            inp.classList.add('posee-input-correct');
        } else {
            inp.classList.add('posee-input-wrong');
        }
    });

    finishPoseeValidation(allCorrect);
    if (config.operation === 'subtraction') {
        validateSubtractionCarries();
    } else {
        validateAdditionCarries();
    }
}

// poseeSolutionText écrit le corrigé d'une posée, reste compris pour la
// division (« 157 ÷ 6 = 26, reste 1 »), nombres à la française.
function poseeSolutionText(a, b) {
    const op = config.operation;
    const head = `${formatNumber(a)} ${getOperatorSymbol()} ${formatNumber(b)} = `;
    if (op === 'division') {
        return head + `${formatNumber(Math.floor(a / b))}, reste ${formatNumber(a % b)}`;
    }
    const result = op === 'multiplication' ? a * b : op === 'subtraction' ? a - b : a + b;
    return head + formatNumber(result);
}

function finishPoseeValidation(allCorrect) {
    const text = poseeSolutionText(poseeState.a, poseeState.b);

    poseeState.validated = true;
    poseeState.validatedAt = performance.now();
    poseeState.history.push({ text, isCorrect: allCorrect });

    if (allCorrect) {
        poseeState.correctCount++;
        poseeEl.correctCount.textContent = poseeState.correctCount;
        poseeEl.feedback.textContent = 'Bravo ! \uD83C\uDF89';
        poseeEl.feedback.className = 'feedback correct';
    } else {
        poseeState.wrongCount++;
        poseeEl.wrongCount.textContent = poseeState.wrongCount;
        poseeEl.feedback.textContent = `La bonne r\u00e9ponse est ${text}`;
        poseeEl.feedback.className = 'feedback wrong';
    }

    poseeEl.btnValidate.style.display = 'none';
    poseeEl.btnNext.style.display = '';
    poseeEl.btnNext.focus();
}

function validateMultiplicationCarries() {
    const a = poseeState.a;
    const b = poseeState.b;
    const aStr = String(a);
    const bStr = String(b);
    const bDigits = bStr.split('').map(Number);
    const maxLen = parseInt(poseeEl.grid.style.getPropertyValue('--posee-cols'));
    const padA = maxLen - aStr.length;

    const groups = bDigits.length > 1 ? bDigits.length : 1;
    for (let g = 0; g < groups; g++) {
        const digit = bDigits.length > 1 ? bDigits[bDigits.length - 1 - g] : b;
        const carryInputs = poseeEl.grid.querySelectorAll(`.posee-carry-input[data-group="${g}"]`);

        const expectedCarries = {};
        let carry = 0;
        for (let i = aStr.length - 1; i >= 0; i--) {
            const d = parseInt(aStr[i]);
            const product = d * digit + carry;
            carry = Math.floor(product / 10);
            if (carry > 0) {
                const col = padA + i - 1;
                if (col >= 0) expectedCarries[col] = carry;
            }
        }

        carryInputs.forEach(inp => {
            inp.readOnly = true;
            const col = parseInt(inp.dataset.col);
            const expected = expectedCarries[col];
            const userVal = inp.value.trim();

            if (expected) {
                if (userVal === String(expected)) {
                    inp.classList.add('posee-carry-correct');
                } else {
                    inp.value = expected;
                    inp.classList.add('posee-carry-shown');
                }
            } else {
                if (userVal && userVal !== '0') {
                    inp.value = '';
                    inp.classList.add('posee-carry-wrong');
                }
            }
        });
    }
}

function validateAdditionCarries() {
    const a = poseeState.a;
    const b = poseeState.b;
    const aStr = String(a);
    const bStr = String(b);
    const maxLen = parseInt(poseeEl.grid.style.getPropertyValue('--posee-cols'));

    const carryInputs = poseeEl.grid.querySelectorAll('.posee-carry-input[data-group="0"]');

    // Compute expected carries for addition
    const expectedCarries = {};
    let carry = 0;
    const maxDigits = Math.max(aStr.length, bStr.length);
    for (let i = 0; i < maxDigits; i++) {
        const dA = i < aStr.length ? parseInt(aStr[aStr.length - 1 - i]) : 0;
        const dB = i < bStr.length ? parseInt(bStr[bStr.length - 1 - i]) : 0;
        const sum = dA + dB + carry;
        carry = Math.floor(sum / 10);
        if (carry > 0) {
            const col = maxLen - 2 - i;
            if (col >= 0) expectedCarries[col] = carry;
        }
    }

    carryInputs.forEach(inp => {
        inp.readOnly = true;
        const col = parseInt(inp.dataset.col);
        const expected = expectedCarries[col];
        const userVal = inp.value.trim();

        if (expected) {
            if (userVal === String(expected)) {
                inp.classList.add('posee-carry-correct');
            } else {
                inp.value = expected;
                inp.classList.add('posee-carry-shown');
            }
        } else {
            if (userVal && userVal !== '0') {
                inp.value = '';
                inp.classList.add('posee-carry-wrong');
            }
        }
    });
}

function validateSubtractionCarries() {
    const a = poseeState.a;
    const b = poseeState.b;
    const aStr = String(a);
    const bStr = String(b);
    const maxLen = parseInt(poseeEl.grid.style.getPropertyValue('--posee-cols'));

    const carryInputs = poseeEl.grid.querySelectorAll('.posee-carry-input[data-group="0"]');

    const expectedBorrows = {};
    let borrow = 0;
    const maxDigits = Math.max(aStr.length, bStr.length);
    for (let i = 0; i < maxDigits; i++) {
        const dA = i < aStr.length ? parseInt(aStr[aStr.length - 1 - i]) : 0;
        const dB = i < bStr.length ? parseInt(bStr[bStr.length - 1 - i]) : 0;
        const diff = dA - dB - borrow;
        if (diff < 0) {
            borrow = 1;
            const col = maxLen - 2 - i;
            if (col >= 0) expectedBorrows[col] = 1;
        } else {
            borrow = 0;
        }
    }

    carryInputs.forEach(inp => {
        inp.readOnly = true;
        const col = parseInt(inp.dataset.col);
        const expected = expectedBorrows[col];
        const userVal = inp.value.trim();

        if (expected) {
            if (userVal === String(expected)) {
                inp.classList.add('posee-carry-correct');
            } else {
                inp.value = expected;
                inp.classList.add('posee-carry-shown');
            }
        } else {
            if (userVal && userVal !== '0') {
                inp.value = '';
                inp.classList.add('posee-carry-wrong');
            }
        }
    });
}

// « Suivant » prend la place de « Vérifier », au même endroit : le second tap
// d'un double tap y tombait et la correction disparaissait avant d'avoir été
// vue — pour la division, avec les pastilles des bons chiffres.
const NEXT_GUARD_MS = 400;

function nextPosee() {
    if (performance.now() - poseeState.validatedAt < NEXT_GUARD_MS) return;
    generatePosee();
}

poseeEl.btnValidate.addEventListener('click', validatePosee);
poseeEl.btnNext.addEventListener('click', nextPosee);

poseeEl.btnStop.addEventListener('click', () => {
    showPoseeResults();
});

function showPoseeResults() {
    const total = poseeState.correctCount + poseeState.wrongCount;

    poseeEl.statCorrect.textContent = poseeState.correctCount;
    poseeEl.statWrong.textContent = poseeState.wrongCount;

    if (total === 0) {
        poseeEl.resultsIcon.textContent = '\uD83D\uDC4B';
        poseeEl.resultsTitle.textContent = '\u00c0 bient\u00f4t !';
    } else if (poseeState.wrongCount === 0) {
        poseeEl.resultsIcon.textContent = '\uD83C\uDFC6';
        poseeEl.resultsTitle.textContent = 'Parfait !';
    } else if (poseeState.correctCount >= poseeState.wrongCount) {
        poseeEl.resultsIcon.textContent = '\uD83D\uDC4D';
        poseeEl.resultsTitle.textContent = 'Bien jou\u00e9 !';
    } else {
        poseeEl.resultsIcon.textContent = '\uD83D\uDCAA';
        poseeEl.resultsTitle.textContent = 'Continue !';
    }

    const errors = poseeState.history.filter(h => !h.isCorrect);
    if (errors.length > 0) {
        poseeEl.errorsSection.classList.add('visible');
        poseeEl.errorsList.textContent = '';
        errors.forEach(e => {
            const span = document.createElement('span');
            span.className = 'error-item';
            span.textContent = e.text;
            poseeEl.errorsList.appendChild(span);
        });
    } else {
        poseeEl.errorsSection.classList.remove('visible');
    }

    showScreen('poseeResults');
}

poseeEl.btnReplay.addEventListener('click', () => {
    showScreen('modes');
});

// ============================================================
// SESSION EN LIGNE (générique : course de fusées, Puissance 4)
// ============================================================

const session = {
    eventSource: null,
    playerId: null,
    name: '',
    // Identifie la tentative de connexion en cours. sessionJoin() attend la
    // réponse de POST /api/join, et pendant cette attente l'utilisateur peut
    // annuler (« ← Annuler ») ou relancer un join. Sans ce compteur, la
    // réponse tardive réinstallait un playerId et un flux SSE que plus aucun
    // écran ne pilotait : le joueur restait dans la file du serveur, puis se
    // retrouvait projeté sur le plateau alors qu'il était revenu au hub.
    epoch: 0
};

// Ouvre une session : POST /api/join puis branchement du flux SSE.
//   on      : table { nom d'event SSE -> handler(data) }
//   onLost  : appelé si le flux se ferme de façon inattendue
//   onError : appelé si le join échoue
// Retourne true si la session est ouverte.
async function sessionJoin({ game, operation, level, name, on, onLost, onError }) {
    sessionClose();
    session.name = name;
    // Capturé après sessionClose(), qui incrémente le compteur : toute
    // annulation ou relance ultérieure rendra cette valeur périmée.
    const epoch = session.epoch;

    let playerId;
    try {
        const res = await fetch('/api/join', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ game, name, operation, level })
        });
        if (!res.ok) {
            if (session.epoch === epoch && onError) onError();
            return false;
        }
        playerId = (await res.json()).playerId;
    } catch (err) {
        if (session.epoch === epoch && onError) onError();
        return false;
    }

    // Session annulée ou remplacée pendant l'aller-retour : on n'ouvre pas de
    // flux et on ne touche pas à l'état, sinon on ressuscite une session que
    // l'utilisateur a quittée. Le joueur resté côté serveur n'a jamais ouvert
    // son SSE : watchGhost le récupère au bout de 30 s.
    if (session.epoch !== epoch) return false;

    session.playerId = playerId;

    const es = new EventSource(`/api/events?playerId=${encodeURIComponent(playerId)}`);
    session.eventSource = es;

    Object.entries(on).forEach(([event, handler]) => {
        es.addEventListener(event, (e) => handler(e.data ? JSON.parse(e.data) : {}));
    });

    es.onerror = () => {
        if (es.readyState === EventSource.CLOSED) {
            session.eventSource = null;
            session.playerId = null;
            if (onLost) onLost();
        }
    };

    return true;
}

// Envoie un coup au serveur. Le format est propre à chaque jeu.
function sessionSend(payload) {
    if (!session.playerId) return;
    fetch('/api/action', {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Player-ID': session.playerId
        },
        body: JSON.stringify(payload)
    });
}

// Ferme la session. Sans effet si aucune session n'est ouverte — sauf sur
// l'époque, toujours incrémentée : c'est ce qui périme un join encore en vol.
function sessionClose() {
    session.epoch++;
    if (session.eventSource) {
        session.eventSource.close();
        session.eventSource = null;
    }
    session.playerId = null;
    closeReactions();
}

// ============================================================
// RÉACTIONS EMOJI (communes aux jeux en ligne)
// Un jeu les propose avec une <div class="reactions" hidden> dans son écran,
// openReactions() à l'event "start" et showReaction sur l'event "reaction".
// sessionClose() les referme : elles ne vivent que le temps d'une partie.
// ============================================================

// Même liste, même ordre que reactions (reactions.go) : le serveur refuse le reste.
const REACTIONS = [
    ['😂', 'Rire'],
    ['😱', 'Oh non !'],
    ['😡', 'Grrr'],
    ['👏', 'Bravo'],
    ['🐟', 'Poisson']
];
// Le délai entre deux envois est le double de l'affichage : plus court que lui, une
// adversaire qui tape sans arrêt garderait l'emoji en permanence sur le plateau de
// l'autre, qui n'a aucun moyen de le couper.
const REACTION_MS = 1500;
const REACT_GAP_MS = 2 * REACTION_MS;
const reactionBars = document.querySelectorAll('.reactions');
const reactionEl = document.getElementById('reaction');
const reaction = { from: '', timer: 0, sentAt: -REACT_GAP_MS };

reactionBars.forEach((bar) => {
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Envoyer une réaction');
    REACTIONS.forEach(([emoji, label]) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'react-btn';
        btn.textContent = emoji;
        btn.setAttribute('aria-label', `Envoyer : ${label}`);
        btn.addEventListener('click', () => sendReaction(bar, btn, emoji));
        bar.appendChild(btn);
    });
});

// Pendant l'attente, les boutons sont atténués et non désactivés : cela ferait
// perdre le focus clavier au bouton qu'on vient d'actionner.
function sendReaction(bar, btn, emoji) {
    if (performance.now() - reaction.sentAt < REACT_GAP_MS) return;
    reaction.sentAt = performance.now();
    sessionSend({ type: 'react', emoji });
    bar.classList.add('reactions-sent');
    btn.classList.add('react-sent');
    setTimeout(() => {
        bar.classList.remove('reactions-sent');
        btn.classList.remove('react-sent');
    }, REACT_GAP_MS);
}

function openReactions(opponentName) {
    reaction.from = opponentName;
    reactionBars.forEach((bar) => { bar.hidden = false; });
}

function closeReactions() {
    hideReaction();
    reactionBars.forEach((bar) => { bar.hidden = true; });
}

// showReaction fait surgir la réaction de l'adversaire. La durée vient d'un
// minuteur et non de la fin de l'animation : avec les animations réduites, celle-ci
// se termine aussitôt et l'emoji ne se verrait pas.
function showReaction({ emoji }) {
    hideReaction();
    const face = document.createElement('span');
    face.className = 'reaction-face';
    face.textContent = emoji;
    const from = document.createElement('span');
    from.className = 'reaction-from';
    from.textContent = reaction.from;
    reactionEl.append(face, from);
    reaction.timer = setTimeout(hideReaction, REACTION_MS);
}

function hideReaction() {
    clearTimeout(reaction.timer);
    reactionEl.replaceChildren();
}

// Les écrans en ligne ferment la session quand on les quitte (y compris via
// la navigation arrière du navigateur).
screenCleanups.multiWaiting = sessionClose;
screenCleanups.multiRace = sessionClose;
screenCleanups.multiWin = sessionClose;

// ------------------------------------------------------------
// Écrans « rejoindre » et « attente », partagés par les jeux en ligne.
// Chaque jeu fournit son habillage et sa destination de retour.
// ------------------------------------------------------------

const onlineEl = {
    joinEmojiLeft: document.getElementById('join-emoji-left'),
    joinTitle: document.getElementById('join-title'),
    joinEmojiRight: document.getElementById('join-emoji-right'),
    joinSubtitle: document.getElementById('join-subtitle'),
    waitingEmoji: document.getElementById('waiting-emoji'),
    waitingName: document.getElementById('waiting-name'),
    waitingStatus: document.getElementById('waiting-status'),
    btnWaitingCancel: document.getElementById('btn-waiting-cancel')
};

const onlineFlow = {
    waitingEmoji: '🚀',
    waitingTilt: false, // true seulement pour la course de fusées (inclinaison façon vol)
    back: 'modes',
    submit: null
};

function showJoinScreen({ emojiLeft, title, emojiRight, subtitle, waitingEmoji, waitingTilt, back, onSubmit }) {
    onlineEl.joinEmojiLeft.textContent = emojiLeft;
    onlineEl.joinTitle.textContent = title;
    onlineEl.joinEmojiRight.textContent = emojiRight;
    onlineEl.joinSubtitle.textContent = subtitle;
    onlineFlow.waitingEmoji = waitingEmoji;
    onlineFlow.waitingTilt = !!waitingTilt;
    onlineFlow.back = back;
    onlineFlow.submit = onSubmit;
    showScreen('multiJoin');
    document.getElementById('player-name').focus();
}

function showWaitingScreen(name) {
    onlineEl.waitingEmoji.textContent = onlineFlow.waitingEmoji;
    onlineEl.waitingEmoji.classList.toggle('waiting-rocket', onlineFlow.waitingTilt);
    onlineEl.waitingName.textContent = name;
    onlineEl.waitingStatus.textContent = 'Connexion...';
    showScreen('multiWaiting');
}

function setWaitingStatus(text) {
    onlineEl.waitingStatus.textContent = text;
}

// Quitte le parcours en ligne courant : ferme la session et revient à l'écran
// d'où le jeu a été lancé (Modes pour la course, hub Jeux pour le Puissance 4).
function leaveOnline() {
    sessionClose();
    showScreen(onlineFlow.back);
}

function submitOnlineName() {
    const input = document.getElementById('player-name');
    const name = input.value.trim();
    if (!name || !onlineFlow.submit) return;
    onlineFlow.submit(name);
}

document.getElementById('btn-join').addEventListener('click', submitOnlineName);
document.getElementById('player-name').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') submitOnlineName();
});
document.getElementById('btn-back-home').addEventListener('click', leaveOnline);
onlineEl.btnWaitingCancel.addEventListener('click', leaveOnline);

// ============================================================
// MULTIPLAYER MODE
// ============================================================

const WIN_SCORE = 20;

const multi = {
    playerName: '',
    opponentName: '',
    opponentLevel: '',
    myScore: 0,
    opponentScore: 0
};

const multiEl = {
    btnMulti: document.getElementById('btn-multi'),
    joinForm: document.getElementById('join-form'),
    player1Name: document.getElementById('player1-name'),
    player2Name: document.getElementById('player2-name'),
    player1Level: document.getElementById('player1-level'),
    player2Level: document.getElementById('player2-level'),
    player1Score: document.getElementById('player1-score'),
    player2Score: document.getElementById('player2-score'),
    player1Progress: document.getElementById('player1-progress'),
    player2Progress: document.getElementById('player2-progress'),
    multiNum1: document.getElementById('multi-num1'),
    multiNum2: document.getElementById('multi-num2'),
    multiOperator: document.getElementById('multi-operator'),
    multiAnswerForm: document.getElementById('multi-answer-form'),
    multiAnswerInput: document.getElementById('multi-answer-input'),
    multiFeedback: document.getElementById('multi-feedback'),
    winIcon: document.getElementById('win-icon'),
    winTitle: document.getElementById('win-title'),
    winMessage: document.getElementById('win-message'),
    winYourName: document.getElementById('win-your-name'),
    winYourScore: document.getElementById('win-your-score'),
    winOpponentName: document.getElementById('win-opponent-name'),
    winOpponentScore: document.getElementById('win-opponent-score'),
    btnPlayAgainMulti: document.getElementById('btn-play-again-multi')
};

multiEl.btnMulti.addEventListener('click', () => {
    showJoinScreen({
        emojiLeft: '🎮',
        title: 'Multi Joueur',
        emojiRight: '🚀',
        subtitle: 'Course de fusées !',
        waitingEmoji: '🚀',
        waitingTilt: true,
        back: 'modes',
        onSubmit: joinRace
    });
});

function joinRace(name) {
    multi.playerName = name;
    multi.myScore = 0;
    multi.opponentScore = 0;

    showWaitingScreen(name);

    sessionJoin({
        game: 'race',
        operation: config.operation,
        level: config.level,
        name,
        on: {
            waiting: () => {
                onlineEl.waitingName.textContent = multi.playerName;
                setWaitingStatus('');
                showScreen('multiWaiting');
            },
            start: (msg) => {
                multi.opponentName = msg.opponent;
                multi.opponentLevel = msg.opponentLevel || '';
                multi.myScore = 0;
                multi.opponentScore = 0;
                startMultiRace(msg);
            },
            scoreUpdate: (msg) => {
                multi.myScore = msg.yourScore;
                multi.opponentScore = msg.opponentScore;
                handleScoreUpdate(msg);
            },
            opponentScore: (msg) => {
                multi.opponentScore = msg.opponentScore;
                updateRaceTrack();
            },
            win: (msg) => showWinScreen(msg.winner),
            opponentLeft: () => showOpponentLeft()
        },
        onLost: () => {
            if (getActiveScreen() === 'multiRace') showOpponentLeft();
        },
        onError: () => setWaitingStatus('Erreur de connexion')
    });
}

function startMultiRace(msg) {
    multiEl.player1Name.textContent = multi.playerName;
    multiEl.player2Name.textContent = multi.opponentName;
    // Le niveau a sa propre ligne sous le prénom : la colonne des noms est de
    // largeur fixe, donc un prénom long se tronque sans emporter le niveau.
    // Un identifiant inconnu — levels.json en cache plus ancien que le serveur —
    // laisse la ligne vide (levelName renvoie '').
    multiEl.player1Level.textContent = levelName(config.level);
    multiEl.player2Level.textContent = levelName(multi.opponentLevel);

    multiEl.player1Score.textContent = '0';
    multiEl.player2Score.textContent = '0';
    multiEl.player1Progress.style.width = '0%';
    multiEl.player2Progress.style.width = '0%';

    multiEl.multiOperator.textContent = getOperatorSymbol();
    multiEl.multiNum1.textContent = formatNumber(msg.question.a);
    multiEl.multiNum2.textContent = formatNumber(msg.question.b);
    markLongQuestion(multiEl.multiNum1.parentElement, msg.question.a, msg.question.b);

    multiEl.multiFeedback.textContent = '';
    multiEl.multiFeedback.className = 'feedback';

    multiEl.multiAnswerInput.value = '';
    showScreen('multiRace');

    requestAnimationFrame(() => {
        multiEl.multiAnswerInput.focus();
    });
}

function handleScoreUpdate(msg) {
    const feedbackEl = multiEl.multiFeedback;

    if (msg.correct) {
        feedbackEl.textContent = '+1 Bravo ! \uD83D\uDE80';
        feedbackEl.className = 'feedback correct';
        animateRocket('player1');
    } else {
        feedbackEl.textContent = `-3 ! La r\u00e9ponse \u00e9tait ${formatNumber(msg.correctAnswer)}`;
        feedbackEl.className = 'feedback wrong';
        animateRocketBack('player1');
    }

    updateRaceTrack();

    multiEl.multiNum1.textContent = formatNumber(msg.question.a);
    multiEl.multiNum2.textContent = formatNumber(msg.question.b);
    markLongQuestion(multiEl.multiNum1.parentElement, msg.question.a, msg.question.b);

    multiEl.multiAnswerInput.value = '';
    multiEl.multiAnswerInput.focus();

    setTimeout(() => {
        feedbackEl.textContent = '';
        feedbackEl.className = 'feedback';
    }, msg.correct ? 600 : 1200);
}

function updateRaceTrack() {
    const myPct = Math.min((multi.myScore / WIN_SCORE) * 100, 100);
    const oppPct = Math.min((multi.opponentScore / WIN_SCORE) * 100, 100);

    multiEl.player1Progress.style.width = `${myPct}%`;
    multiEl.player2Progress.style.width = `${oppPct}%`;

    multiEl.player1Score.textContent = multi.myScore;
    multiEl.player2Score.textContent = multi.opponentScore;
}

function animateRocket(player) {
    const el = player === 'player1' ? multiEl.player1Progress : multiEl.player2Progress;
    el.classList.add('rocket-boost');
    setTimeout(() => el.classList.remove('rocket-boost'), 400);
}

function animateRocketBack(player) {
    const el = player === 'player1' ? multiEl.player1Progress : multiEl.player2Progress;
    el.classList.add('rocket-retreat');
    setTimeout(() => el.classList.remove('rocket-retreat'), 400);
}

function showWinScreen(winnerName) {
    const isMe = winnerName === multi.playerName;

    multiEl.winIcon.textContent = isMe ? '\uD83C\uDFC6' : '\uD83D\uDE22';
    multiEl.winTitle.textContent = isMe ? 'Victoire !' : 'D\u00e9faite...';
    multiEl.winMessage.textContent = isMe
        ? 'Tu as gagn\u00e9 la course de fus\u00e9es !'
        : `${winnerName} a gagn\u00e9 la course !`;

    multiEl.winYourName.textContent = multi.playerName;
    multiEl.winYourScore.textContent = multi.myScore;
    multiEl.winOpponentName.textContent = multi.opponentName;
    multiEl.winOpponentScore.textContent = multi.opponentScore;

    showScreen('multiWin');
}

function showOpponentLeft() {
    multiEl.winIcon.textContent = '\uD83D\uDEAA';
    multiEl.winTitle.textContent = 'Adversaire d\u00e9connect\u00e9';
    multiEl.winMessage.textContent = `${multi.opponentName} a quitt\u00e9 la partie.`;

    multiEl.winYourName.textContent = multi.playerName;
    multiEl.winYourScore.textContent = multi.myScore;
    multiEl.winOpponentName.textContent = multi.opponentName;
    multiEl.winOpponentScore.textContent = multi.opponentScore;

    showScreen('multiWin');
}

multiEl.multiAnswerForm.addEventListener('submit', (e) => {
    e.preventDefault();
    const answer = parseInt(multiEl.multiAnswerInput.value);
    if (isNaN(answer)) return;
    sessionSend({ answer });
});

multiEl.btnPlayAgainMulti.addEventListener('click', () => {
    sessionClose();
    showScreen('modes');
});

loadLevels();
