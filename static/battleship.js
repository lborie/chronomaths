// ============================================================
// BATAILLE NAVALE EN LIGNE
// Le serveur fait autorité : le client envoie une case et n'affiche que le
// snapshot renvoyé. Il ne calcule jamais le résultat d'un tir.
// ============================================================

screens.battleship = document.getElementById('screen-battleship');

const BS_SIZE = 8;
const BS_COLS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];

// Dessin de chaque bateau, par son nom serveur (bsFleetSpec) : id d'un <g> de
// index.html. Un nom absent d'ici garde l'ancien carré plein.
const BS_SHIP_ART = {
    'Porte-avions': 'bs-ship-carrier',
    'Croiseur': 'bs-ship-cruiser',
    'Sous-marin': 'bs-ship-submarine',
    'Torpilleur': 'bs-ship-torpedo'
};
const BS_UNIT = 60; // unités de dessin par case

const bsEl = {
    score: document.getElementById('bs-score'),
    status: document.getElementById('bs-status'),
    grid: document.getElementById('bs-grid'),
    gridTitle: document.getElementById('bs-grid-title'),
    minimap: document.getElementById('bs-minimap'),
    minimapTitle: document.getElementById('bs-minimap-title'),
    minimapWrap: document.getElementById('bs-minimap-wrap'),
    aimLabel: document.getElementById('bs-aim-label'),
    fire: document.getElementById('btn-bs-fire'),
    shuffle: document.getElementById('btn-bs-shuffle'),
    ready: document.getElementById('btn-bs-ready'),
    replay: document.getElementById('btn-bs-replay'),
    replayLabel: document.getElementById('bs-replay-label'),
    rematchStatus: document.getElementById('bs-rematch-status'),
    back: document.getElementById('btn-bs-back'),
    reactions: document.getElementById('bs-reactions'),
    reaction: document.getElementById('bs-reaction')
};

// bsFocusCell est en portée MODULE et non locale au rendu : la grille est
// entièrement reconstruite à chaque snapshot, une capture locale perdrait donc
// la case focalisée entre deux rendus. Même raison que c4FocusCol.
let bsFocusCell = null;
// Case visée mais pas encore tirée, ou null. C'est le « viser » de
// « viser puis confirmer ».
let bsAimed = null;
// Dernier état rendu, pour pouvoir redessiner après une visée sans attendre un
// nouveau snapshot serveur.
let bsCurrentState = null;

// Le snapshot serveur est SYMÉTRIQUE : il ne dit pas quel siège je suis, parce
// que `ready`, `wins` et `winner` sont indexés par siège et identiques pour les
// deux joueuses. Deux drapeaux dérivés comblent ce manque, posés avant chaque
// rendu par applyBsState :
//   state.iAmReady = state.ready[bsOnline.seat - 1]
//   state.iWon     = state.winner === bsOnline.seat

// bsCellLabel donne le repère humain d'une case : colonne en lettre, ligne
// en numéro 1-indexé. (1, 6) -> "G2".
function bsCellLabel(row, col) {
    return BS_COLS[col] + (row + 1);
}

// bsKeyOf sert de clé de Set/Map pour une case.
function bsKeyOf(cell) {
    return cell.row + ',' + cell.col;
}

function bsCellSet(cells) {
    return new Set((cells || []).map(bsKeyOf));
}

// bsShipCellMap indexe les cases de MA flotte par clé, pour retrouver en O(1) le
// bateau qui occupe une case. Partagé par la grande grille (phase placement) et
// par la minimap (phase bataille), qui construisaient la même Map par la même
// boucle.
function bsShipCellMap(state) {
    const map = new Map();
    for (const ship of state.you.ships || []) {
        for (const c of ship.cells) map.set(bsKeyOf(c), ship);
    }
    return map;
}

// renderBsSnapshot reconstruit TOUTE l'interface depuis l'état complet reçu.
// C'est ce qui permet aux trois phases de partager un seul chemin de rendu, et
// ce qui rend l'affichage auto-réparant si un snapshot est perdu.
function renderBsSnapshot(state) {
    bsCurrentState = state;
    const placement = state.phase === 'placement';
    // En placement, les deux boutons ne servent que tant que MA flotte n'est
    // pas verrouillée — d'où le drapeau dérivé iAmReady.
    const locked = state.iAmReady === true;

    bsEl.grid.innerHTML = '';
    bsEl.grid.appendChild(bsBuildGrid(state, placement));
    bsEl.gridTitle.textContent = bsGridTitleText(state);

    bsEl.minimapWrap.style.display = placement ? 'none' : 'block';
    if (!placement) {
        bsEl.minimap.innerHTML = '';
        bsEl.minimap.appendChild(bsBuildMinimap(state));
        bsEl.minimapTitle.textContent = bsMinimapTitleText(state);
    }
    bsDrawFleets(state, placement);

    bsEl.shuffle.style.display = placement && !locked ? 'block' : 'none';
    bsEl.ready.style.display = placement && !locked ? 'block' : 'none';
    bsEl.replay.style.display = state.over ? 'block' : 'none';
    bsEl.aimLabel.textContent = bsAimed ? bsCellLabel(bsAimed.row, bsAimed.col) : '';
    bsEl.fire.style.display = state.phase === 'battle' ? 'block' : 'none';
    bsEl.fire.disabled = !(state.yourTurn && bsAimed);

    // bsStatusText n'a pas de terme "lost" (elle appartient à la tâche 3, qui
    // ignore le mode en ligne) : sans ce || , un snapshot tardif après
    // showBsLost écraserait le message reçu par un texte de tour de jeu, alors
    // même que la grille reste verrouillée par le fold de yourTurn ci-dessus.
    bsEl.status.textContent = bsOnline.lost || bsStatusText(state);
    bsUpdateScore(state);

    bsRestoreFocus();
}

// bsUpdateScore rend le score dans l'ORDRE DES SIÈGES, jamais « moi d'abord » :
// wins est indexé par siège, donc les deux clientes affichent la MÊME chaîne
// dans le même ordre et l'une peut lire le score sur l'écran de l'autre.
// Inverser au profit du « je » local produirait deux scores en miroir, illisibles
// à deux. Même choix que updateC4OnlineScore, qui indexe par couleur.
function bsUpdateScore(state) {
    const first = bsOnline.seat === 1 ? bsOnline.myName : bsOnline.opponentName;
    const second = bsOnline.seat === 1 ? bsOnline.opponentName : bsOnline.myName;
    bsEl.score.textContent = `🚢 ${first} ${state.wins[0]} – ${state.wins[1]} ${second} 🚢`;
}

// bsGridTitleText libelle la grande grille, qui change de propriétaire selon la
// phase. En bataille elle montre la flotte ADVERSE, et enemy.remaining en compte
// les bateaux encore à flot : c'est le seul consommateur de ce champ.
//
// Le compteur adverse et le mien ne mesurent pas la même chose — « à flot » chez
// l'adversaire, « coulés » chez moi. C'est délibéré : de son côté je ne sais rien
// de ses dégâts partiels, et de mon côté le nombre de pertes est ce qui inquiète.
function bsGridTitleText(state) {
    if (state.phase === 'placement') return 'Ta flotte';
    const n = state.enemy.remaining;
    // « à flot » est invariable là où « coulé » s'accorde : les deux compteurs ne
    // peuvent pas partager un helper d'accord.
    return `Flotte adverse — ${n} bateau${n > 1 ? 'x' : ''} à flot`;
}

// bsMinimapTitleText compte MES pertes, comme le demande le spec de la
// mini-carte. you.ships porte le drapeau sunk par bateau.
function bsMinimapTitleText(state) {
    const n = (state.you.ships || []).filter((s) => s.sunk).length;
    return `Ta flotte — ${n} bateau${n > 1 ? 'x' : ''} coulé${n > 1 ? 's' : ''}`;
}

// bsBuildGrid construit la grande grille : ma flotte en placement, la grille de
// tir en bataille. Les en-têtes A–H et 1–8 aident au repérage.
function bsBuildGrid(state, placement) {
    const frag = document.createDocumentFragment();

    // Coin vide, puis les lettres de colonnes.
    frag.appendChild(bsHeaderCell(''));
    for (const letter of BS_COLS) frag.appendChild(bsHeaderCell(letter));

    const myShipCells = bsShipCellMap(state);
    // Mes tirs sur l'adversaire : c'est tout ce que je sais de sa grille.
    // La valeur est le nom du bateau coulé, '' tant qu'il flotte.
    const myHits = new Map((state.enemy.hits || []).map((h) => [bsKeyOf(h), h.sunk]));
    const myMisses = bsCellSet(state.enemy.misses);

    for (let row = 0; row < BS_SIZE; row++) {
        frag.appendChild(bsHeaderCell(String(row + 1)));
        for (let col = 0; col < BS_SIZE; col++) {
            const key = bsKeyOf({ row, col });
            let cell;
            if (placement) {
                // Ma flotte : non cliquable, on regarde seulement.
                cell = document.createElement('div');
                cell.className = 'bs-cell';
                const ship = myShipCells.get(key);
                if (ship && !BS_SHIP_ART[ship.name]) cell.classList.add('bs-cell-ship');
            } else {
                // Grille de tir : un bouton par case, verrouillé par le DOM.
                cell = document.createElement('button');
                cell.className = 'bs-cell bs-cell-target';
                cell.dataset.row = String(row);
                cell.dataset.col = String(col);
                cell.setAttribute('aria-label', bsCellLabel(row, col));
                if (myHits.has(key)) cell.classList.add(myHits.get(key) ? 'bs-cell-sunk' : 'bs-cell-hit');
                else if (myMisses.has(key)) cell.classList.add('bs-cell-miss');
                if (bsAimed && bsAimed.row === row && bsAimed.col === col) {
                    cell.classList.add('bs-cell-aimed');
                }
                // Une case déjà tirée ou un tour qui n'est pas le mien : le
                // verrou est porté par le DOM, sans drapeau de lock.
                cell.disabled = !state.yourTurn || myHits.has(key) || myMisses.has(key);
                cell.addEventListener('click', () => bsAim(row, col));
            }
            frag.appendChild(cell);
        }
    }
    return frag;
}

function bsHeaderCell(text) {
    const el = document.createElement('span');
    el.className = 'bs-head';
    el.textContent = text;
    return el;
}

// bsBuildMinimap montre ma flotte en petit pendant la bataille : non cliquable,
// juste pour voir les dégâts reçus.
function bsBuildMinimap(state) {
    const frag = document.createDocumentFragment();
    const shipCells = bsShipCellMap(state);
    const hits = bsCellSet(state.you.hits);
    const misses = bsCellSet(state.you.misses);

    for (let row = 0; row < BS_SIZE; row++) {
        for (let col = 0; col < BS_SIZE; col++) {
            const key = bsKeyOf({ row, col });
            const cell = document.createElement('div');
            cell.className = 'bs-mini-cell';
            const ship = shipCells.get(key);
            if (hits.has(key)) cell.classList.add(ship && ship.sunk ? 'bs-mini-sunk' : 'bs-mini-hit');
            else if (ship && !BS_SHIP_ART[ship.name]) cell.classList.add('bs-mini-ship');
            else if (misses.has(key)) cell.classList.add('bs-mini-miss');
            frag.appendChild(cell);
        }
    }
    return frag;
}

// bsOverlay pose un élément PAR-DESSUS les cases données (alignées, de la
// première à la dernière). Il est en position: absolute et placé par grid-area :
// un enfant absolu d'une grille se cale sur cette zone sans participer au
// placement automatique, donc sans décaler les 64 cases. La grande grille a une
// ligne et une colonne d'en-têtes, la mini-carte n'en a pas.
function bsOverlay(grid, el, cells) {
    const offset = grid === bsEl.grid ? 2 : 1;
    const first = cells[0];
    const last = cells[cells.length - 1];
    el.style.gridArea = [first.row + offset, first.col + offset,
        last.row + offset + 1, last.col + offset + 1].join(' / ');
    grid.appendChild(el);
}

// bsArt instancie un dessin de index.html, cols × rows cases. Un bateau vertical
// est tourné DANS son SVG, proue en bas : la boîte garde ainsi la forme de ses
// cases, ce qu'une rotation CSS ne ferait pas.
function bsArt(id, className, cols, rows) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', `0 0 ${cols * BS_UNIT} ${rows * BS_UNIT}`);
    svg.setAttribute('class', className);
    const use = document.createElementNS(ns, 'use');
    use.setAttribute('href', '#' + id);
    if (rows > cols) use.setAttribute('transform', `translate(${BS_UNIT} 0) rotate(90)`);
    svg.appendChild(use);
    return svg;
}

// status complète le nom pour les lecteurs d'écran : c'est le seul endroit où la
// mini-carte leur dit l'état d'un bateau.
function bsDrawShip(grid, name, cells, status) {
    if (!BS_SHIP_ART[name]) return;
    const vertical = cells.length > 1 && cells[0].col === cells[1].col;
    const svg = bsArt(BS_SHIP_ART[name], 'bs-ship', vertical ? 1 : cells.length, vertical ? cells.length : 1);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', status ? `${name}, ${status}` : name);
    bsOverlay(grid, svg, cells);
}

// bsDrawFleets dessine tout ce que je SAIS des deux flottes : la mienne, et de
// l'adversaire ses seules épaves. Un bateau adverse encore à flot n'est jamais
// esquissé, même touché : le serveur ne dit ni lequel c'est ni son sens.
function bsDrawFleets(state, placement) {
    const mine = placement ? bsEl.grid : bsEl.minimap;
    const hits = bsCellSet(state.you.hits);
    for (const ship of state.you.ships || []) {
        const damaged = ship.cells.filter((c) => hits.has(bsKeyOf(c)));
        bsDrawShip(mine, ship.name, ship.cells, ship.sunk ? 'coulé'
            : damaged.length ? `touché ${damaged.length} fois` : '');
        // La case touchée est rouge SOUS le bateau, qui la couvre presque : la
        // flamme redit la touche par-dessus. Une épave se lit à son fond sombre.
        if (ship.sunk) continue;
        for (const c of damaged) {
            const flame = bsArt('bs-flame-art', 'bs-flame', 1, 1);
            flame.setAttribute('aria-hidden', 'true'); // déjà dit par le bateau
            bsOverlay(mine, flame, [c]);
        }
    }

    // enemy.hits est trié ligne par ligne, les cases d'une épave y sont donc dans
    // l'ordre attendu par bsOverlay.
    const wrecks = new Map();
    for (const h of state.enemy.hits || []) {
        if (h.sunk) wrecks.set(h.sunk, [...(wrecks.get(h.sunk) || []), h]);
    }
    for (const [name, cells] of wrecks) bsDrawShip(bsEl.grid, name, cells, 'coulé');
}

// bsAim est le « viser » de « viser puis confirmer ». Les cases font ~35 px sur
// téléphone, sous le seuil tactile de 44 px : sans cette confirmation, un doigt
// qui glisse coûterait un tour.
function bsAim(row, col) {
    bsAimed = { row, col };
    bsFocusCell = { row, col };
    if (bsCurrentState) renderBsSnapshot(bsCurrentState);
}

// bsRestoreFocus rend le focus à la grille après sa reconstruction.
//
// bsFocusCell n'est qu'une ANCRE, pas nécessairement une case focalisable : une
// case tirée reste `disabled` DÉFINITIVEMENT, et pendant le tour adverse la
// grille entière l'est. Sans repli, l'ancre restait épinglée sur la case qu'on
// venait de tirer et plus AUCUN rendu ultérieur ne pouvait rendre le focus, y
// compris au retour de la main — il fallait re-tabuler jusqu'à 64 fois par tour,
// les écrans inactifs étant en display:none donc non tabulables.
//
// Le repli suit l'ORDRE DU DOM depuis l'ancre, donc « là où Tab aurait mené » :
// cette grille ne s'explore qu'à la tabulation, il n'y a pas de navigation aux
// flèches, et la case utile après un tir est la suivante de la séquence de
// tabulation — pas la voisine géométrique du dessous, à huit tabulations de là.
// Démarrer la boucle SUR l'ancre (i = 0) donne gratuitement « on la garde si
// elle est encore jouable, sinon on prend la suivante ».
//
// Deux gardes complètent le mécanisme :
//   - aucune case jouable (placement, tour adverse, partie verrouillée) : on
//     GARDE l'ancre sans rien focaliser, et c'est précisément ce qui ramènera le
//     focus dans la grille au retour de la main ;
//   - on ne prend le focus que s'il est sur <body>, sinon on le volerait à
//     « ← Retour » ou au bouton « 🎯 Feu ! ». L'heuristique peut être fausse
//     (chargement de page, focus perdu ailleurs), d'où les remises à null de
//     bsFocusCell à la sortie du plateau et au nettoyage d'écran.
function bsRestoreFocus() {
    if (!bsFocusCell) return;
    const cells = bsEl.grid.querySelectorAll('.bs-cell-target');
    if (!cells.length) return; // phase placement : la grille n'a aucun bouton

    // Les 64 boutons sont en ordre ligne par ligne, comme les cases de la
    // minimap indexées par bsAddBoom.
    const start = bsFocusCell.row * BS_SIZE + bsFocusCell.col;
    for (let i = 0; i < cells.length; i++) {
        const cell = cells[(start + i) % cells.length];
        if (cell.disabled) continue;
        // L'ancre suit la case retenue même quand on ne prend pas le focus :
        // elle désigne alors toujours une case jouable, prête pour le rendu
        // suivant.
        bsFocusCell = { row: Number(cell.dataset.row), col: Number(cell.dataset.col) };
        if (document.activeElement === document.body) cell.focus();
        return;
    }
}

function bsStatusText(state) {
    if (state.phase === 'placement') {
        if (state.iAmReady) return '⏳ En attente de ton adversaire…';
        return 'Place ta flotte, puis valide';
    }
    if (state.over) {
        return state.iWon ? '🏆 Tu gagnes !' : '😢 Ton adversaire gagne !';
    }
    return state.yourTurn ? '🎯 À toi de tirer !' : '⏳ Au tour de ton adversaire';
}

document.getElementById('btn-battleship-online').addEventListener('click', () => {
    showJoinScreen({
        emojiLeft: '🚢',
        title: 'Bataille navale en ligne',
        emojiRight: '💥',
        subtitle: 'Trouve un adversaire !',
        waitingEmoji: '🚢',
        back: 'games',
        onSubmit: joinBattleshipOnline
    });
});

// ------------------------------------------------------------
// MODE EN LIGNE
// Le serveur fait autorité : on envoie une case, on affiche le snapshot.
// ------------------------------------------------------------
const bsOnline = {
    seat: 0,            // 1 ou 2
    myName: '',
    opponentName: '',
    state: null,        // dernier snapshot rendu
    lost: ''            // message de fin anormale, '' si tout va bien
};

function joinBattleshipOnline(name) {
    bsOnline.seat = 0;
    bsOnline.myName = name;
    bsOnline.opponentName = '';
    bsOnline.state = null;
    bsOnline.lost = '';
    bsAimed = null;
    bsFocusCell = null;

    // Affiche l'écran d'attente tout de suite, sans attendre la réponse du
    // serveur : sans cet appel, l'écran de jonction resterait affiché jusqu'à
    // l'event "start", et le waitingTilt d'une précédente course de fusées
    // pourrait rester posé sur l'emoji (voir toggle dans showWaitingScreen).
    showWaitingScreen(name);

    sessionJoin({
        game: 'battleship',
        name,
        on: {
            waiting: () => setWaitingStatus(''),
            start: (msg) => {
                bsOnline.seat = msg.seat;
                bsOnline.opponentName = msg.opponent;
                bsEl.reactions.style.display = '';
                showScreen('battleship');
                applyBsState(msg.state);
            },
            bsState: (msg) => applyBsState(msg.state),
            bsReaction: (msg) => bsShowReaction(msg.emoji),
            opponentLeft: () => showBsLost('🚪 Adversaire déconnecté')
        },
        onLost: () => showBsLost('📡 Connexion perdue'),
        onError: () => setWaitingStatus('Connexion impossible')
    });
}

// applyBsState pose les deux drapeaux dérivés que le snapshot symétrique ne
// porte pas, décide s'il y a lieu d'animer, puis rend.
//
// L'animation ne se déclenche que si les COORDONNÉES de lastShot ont changé
// depuis le snapshot précédemment rendu. Deux discriminants seraient faux :
//   - le nom de l'event : une demande de revanche rediffuse le même lastShot,
//     ce qui rejouerait l'explosion du tir de la manche déjà terminée ;
//   - state.round : il s'incrémente précisément sur le seul snapshot qui ne
//     doit PAS s'animer, le début d'une manche neuve.
// C'est la leçon du commit fd3cd29 sur le Puissance 4, transposée.
function applyBsState(state) {
    state.iAmReady = state.ready[bsOnline.seat - 1] === true;
    state.iWon = state.winner === bsOnline.seat;
    // Un bsState tardif n'est pas sérialisé par le même verrou qu'un
    // opponentLeft côté serveur (handleDisconnect tient globalMu, Action tient
    // room.mu) : il peut donc arriver APRÈS que showBsLost ait déjà verrouillé
    // la partie. Ce terme unique protège cell.disabled et fire.disabled, tous
    // deux dérivés de yourTurn dans renderBsSnapshot, sans quoi un tel snapshot
    // réactiverait silencieusement la grille.
    state.yourTurn = state.yourTurn && !bsOnline.lost;

    const previous = bsOnline.state;
    const animate = bsShotChanged(previous && previous.lastShot, state.lastShot);

    bsOnline.state = state;
    renderBsSnapshot(state);
    bsUpdateRematch(state);
    if (animate) {
        bsAnnounceSunk(state);
        bsAnimateShot(state);
    }
}

// bsShotChanged compare deux lastShot par leurs coordonnées et leur auteur.
function bsShotChanged(before, now) {
    if (!now) return false;
    if (!before) return true;
    return before.row !== now.row || before.col !== now.col || before.by !== now.by;
}

// bsMySunkShipAt retrouve MON bateau coulé dont les cases couvrent celles d'un
// tir. Partagé par l'annonce et par l'animation, qui faisaient la même recherche.
function bsMySunkShipAt(state, shot) {
    return (state.you.ships || []).find(
        (s) => s.sunk && s.cells.some((c) => c.row === shot.row && c.col === shot.col)
    );
}

// bsAnimateShot marque le dernier tir. Les classes sont posées sur les seules
// cases concernées, jamais sur toute la grille : sinon chaque rendu rejouerait
// l'animation de l'ensemble.
//
// Elle reçoit l'ÉTAT COMPLET et non le seul shot, parce que la mini-carte a
// besoin de state.you.ships pour connaître les cases de mon bateau. L'onde ne
// parcourt que MA coque : sur la grille de tir, l'épave apparaît au même instant
// et l'explosion ne porte que sur l'impact.
function bsAnimateShot(state) {
    const shot = state.lastShot;
    const sunk = shot.result === 'sunk';
    // Deux crans seulement : un raté comme un touché n'ont que le sursaut,
    // soit exactement le rendu d'avant, et l'emoji est réservé au coulage. Un cran
    // intermédiaire pour le touché a été essayé puis retiré — voir la raison,
    // mesurée, dans battleship.css : une étincelle qui reste dans la case tombe
    // sur le rouge plein de --bs-hit et devient illisible.
    const level = sunk ? 'bs-boom-sunk' : '';

    if (shot.by === bsOnline.seat) {
        bsAddBoom(bsEl.grid, shot, level);
        return;
    }

    bsAddBoom(bsEl.minimap, shot, level, sunk ? 'bs-boom-mine' : '');
    if (!sunk) return;

    // Le rang est la DISTANCE à l'impact et non l'index de tri : un bateau touché
    // en son milieu part alors des deux côtés à la fois, ce qui se lit comme une
    // onde et non comme un balayage de gauche à droite.
    //
    // Si you.ships perdait cells ou sunk, ship serait undefined et la boucle vide :
    // on retomberait sur la seule explosion d'impact. Dégradation, pas plantage.
    const ship = bsMySunkShipAt(state, shot);
    for (const c of (ship ? ship.cells : [])) {
        const rank = Math.abs(c.row - shot.row) + Math.abs(c.col - shot.col);
        if (rank) bsAddBoom(bsEl.minimap, c, 'bs-boom-wave', 'bs-wave-' + rank);
    }
}

// bsAddBoom fait sursauter une case et, s'il y a un niveau, pose l'emoji dans un
// calque au-dessus d'elle. L'emoji ne peut pas vivre sur la case : il faudrait la
// monter au-dessus du bateau, dont elle masquerait la tranche jusqu'au snapshot
// suivant. Un raté n'a pas de niveau, donc pas de calque : le seul sursaut.
function bsAddBoom(grid, at, ...levels) {
    // Les 64 cases des deux grilles sont en ordre ligne par ligne, comme les
    // boutons indexés par bsRestoreFocus.
    const cells = grid.querySelectorAll('.bs-cell-target, .bs-mini-cell');
    const cell = cells[at.row * BS_SIZE + at.col];
    if (!cell) return;
    cell.classList.add('bs-cell-boom');
    const classes = levels.filter(Boolean);
    if (!classes.length) return;
    const boom = document.createElement('div');
    boom.className = ['bs-boom', ...classes].join(' ');
    bsOverlay(grid, boom, [at]);
}

// bsAnnounceSunk annonce, dans le créneau de #bs-rematch-status, le nom du
// bateau qui vient d'être coulé — dans les deux sens. bsUpdateRematch (appelé
// juste avant) écrit TOUJOURS ce champ avant que cette fonction ne s'exécute —
// un message d'attente s'il y a lieu, sinon la chaîne vide : on n'annonce donc
// que si le créneau est resté vide, ce qui laisse la priorité à un message
// d'attente de revanche/placement. C'est aussi ce qui efface l'annonce au tir
// suivant : bsUpdateRematch l'aura déjà réinitialisée avant le nouvel appel.
//
// Un chemin atteignable perd donc l'annonce du bateau qui achève la manche : le
// snapshot de fin est abandonné pour moi (sendEvent abandonne sur canal plein),
// l'adversaire demande la revanche, et le snapshot suivant porte à la fois le
// lastShot inchangé — bsShotChanged le voit neuf, l'animation part — et
// « 🔄 … veut rejouer », qui occupe déjà le créneau. Acceptable : la ligne de
// statut annonce de son côté 🏆 ou 😢, et l'attente de revanche est l'information
// actionnable des deux.
function bsAnnounceSunk(state) {
    if (bsEl.rematchStatus.textContent !== '') return;
    const shot = state.lastShot;
    if (!shot || shot.result !== 'sunk') return;

    if (shot.by === bsOnline.seat) {
        // Le bateau adverse coulé : le nom vient du SERVEUR, qui l'a calculé en
        // appliquant le tir. AUCUN delta entre deux snapshots ici.
        //
        // enemy.sunkShips ne peut pas servir à le retrouver : ce tableau suit
        // l'ordre de la flotte (bsFleetSpec), pas l'ordre chronologique des
        // coulages. Le comparer au snapshot précédent annonçait donc un nom
        // FAUX — et non une annonce simplement avalée — dès qu'un snapshot
        // intermédiaire était abandonné, ce que sendEvent fait sur canal plein :
        // je coule le Croiseur (snapshot perdu) puis le Torpilleur, et le nom
        // « nouvellement apparu » remonte le Croiseur.
        //
        // shot.sunkName ne révèle rien : voir le commentaire de bsShot dans
        // battleship.go.
        if (shot.sunkName) bsEl.rematchStatus.textContent = `☠️ Tu as coulé le ${shot.sunkName} !`;
        return;
    }

    // Mon bateau coulé : déterministe et déjà sans delta, laissé inchangé — on
    // cherche celui dont les cases couvrent les coordonnées du dernier tir.
    const ship = bsMySunkShipAt(state, shot);
    if (ship) bsEl.rematchStatus.textContent = `☠️ Ton ${ship.name} est coulé !`;
}

// bsUpdateRematch affiche l'attente, en placement comme après la manche. Le
// snapshot porte ready[] et rematch[] pour les deux sièges : on peut donc dire
// précisément qui l'on attend, et dire aussi que c'est l'autre qui attend.
function bsUpdateRematch(state) {
    const meIdx = bsOnline.seat - 1;
    const otherIdx = 1 - meIdx;
    const other = bsOnline.opponentName || 'ton adversaire';
    const meAsked = state.rematch[meIdx];
    const themAsked = state.rematch[otherIdx];

    // Posé AVANT toute sortie anticipée. Le piège n'est pas la branche placement
    // — startRound remet Rematch à zéro, meAsked y est donc toujours faux — mais
    // la branche « meAsked && !themAsked » juste en dessous : elle sort, et c'est
    // précisément le cas où le bouton doit se désactiver.
    bsEl.replay.disabled = meAsked;

    if (bsOnline.lost) {
        bsEl.replay.style.display = 'none';
        bsEl.rematchStatus.textContent = '';
        return;
    }

    if (state.phase === 'placement' && state.ready[meIdx] && !state.ready[otherIdx]) {
        bsEl.rematchStatus.textContent = `⏳ En attente de ${other}…`;
        return;
    }
    if (state.over && meAsked && !themAsked) {
        bsEl.rematchStatus.textContent = `⏳ En attente de ${other}…`;
        return;
    }
    if (state.over && themAsked && !meAsked) {
        bsEl.rematchStatus.textContent = `🔄 ${other} veut rejouer`;
        return;
    }
    bsEl.rematchStatus.textContent = '';
}

// showBsLost verrouille la partie sur une fin anormale. Il affiche le MESSAGE
// REÇU et non un texte en dur : une déconnexion d'adversaire et une perte de
// connexion ne se disent pas de la même façon.
function showBsLost(message) {
    sessionClose();

    if (getActiveScreen() !== 'battleship' || !bsOnline.state) {
        setWaitingStatus(message);
        return;
    }

    bsOnline.lost = message;
    bsEl.status.textContent = message;
    bsEl.replay.style.display = 'none';
    bsEl.shuffle.style.display = 'none';
    bsEl.ready.style.display = 'none';
    bsEl.fire.style.display = 'none';
    bsEl.reactions.style.display = 'none';
    bsEl.rematchStatus.textContent = '';
    // Le verrou reste porté par le DOM : on désactive toutes les cases.
    bsEl.grid.querySelectorAll('.bs-cell-target').forEach((c) => { c.disabled = true; });
}

bsEl.shuffle.addEventListener('click', () => sessionSend({ type: 'shuffle' }));
bsEl.ready.addEventListener('click', () => sessionSend({ type: 'ready' }));
bsEl.replay.addEventListener('click', () => sessionSend({ type: 'rematch' }));

bsEl.fire.addEventListener('click', () => {
    if (!bsAimed) return;
    const { row, col } = bsAimed;
    // On efface la visée tout de suite : le bouton se désactive tant que la
    // visée reste vide. Ça n'interdit pas tout double envoi : si l'utilisatrice
    // vise une AUTRE case pendant l'aller-retour, bsAim relit l'état pré-tir
    // (yourTurn encore vrai) et réactive le bouton — un second tir peut alors
    // partir avant la réponse au premier. Sans conséquence : le serveur valide
    // chaque tir indépendamment, sans drapeau de lock côté client.
    bsAimed = null;
    if (bsOnline.state) renderBsSnapshot(bsOnline.state);
    sessionSend({ type: 'fire', row, col });
});

// Une réaction par seconde : assez pour se chamailler, pas pour mitrailler. Les
// boutons restent actifs pendant l'attente, simplement atténués : les désactiver
// ferait perdre le focus clavier au bouton qu'on vient d'actionner.
const BS_REACT_GAP_MS = 1000;
let bsReactedAt = -BS_REACT_GAP_MS;

bsEl.reactions.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-reaction]');
    if (!btn || performance.now() - bsReactedAt < BS_REACT_GAP_MS) return;
    bsReactedAt = performance.now();
    sessionSend({ type: 'react', emoji: btn.dataset.reaction });
    bsEl.reactions.classList.add('bs-reactions-sent');
    btn.classList.add('bs-react-sent');
    setTimeout(() => {
        bsEl.reactions.classList.remove('bs-reactions-sent');
        btn.classList.remove('bs-react-sent');
    }, BS_REACT_GAP_MS);
});

// bsShowReaction fait surgir la réaction de l'adversaire. La durée vient d'un
// minuteur et non de la fin de l'animation : avec les animations réduites, celle-ci
// se termine aussitôt et l'emoji ne se verrait pas.
const BS_REACTION_MS = 1800;
let bsReactionTimer = 0;

function bsShowReaction(emoji) {
    bsHideReaction();
    const face = document.createElement('span');
    face.className = 'bs-reaction-face';
    face.textContent = emoji;
    const from = document.createElement('span');
    from.className = 'bs-reaction-from';
    from.textContent = bsOnline.opponentName;
    bsEl.reaction.append(face, from);
    bsReactionTimer = setTimeout(bsHideReaction, BS_REACTION_MS);
}

function bsHideReaction() {
    clearTimeout(bsReactionTimer);
    bsEl.reaction.replaceChildren();
}

bsEl.back.addEventListener('click', () => {
    sessionClose();
    bsHideReaction();
    bsAimed = null;
    bsFocusCell = null;
    showScreen('games');
});

// Nettoyage déclenché aussi par la navigation arrière du navigateur.
screenCleanups.battleship = () => {
    sessionClose();
    bsHideReaction();
    bsAimed = null;
    bsFocusCell = null;
    bsCurrentState = null;
    bsOnline.state = null;
};
