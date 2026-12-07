# Divisions posées — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** ajouter la division posée « à la potence » (forme A, soustractions écrites) à l'écran des posées, depuis ➗ Divisions.

**Architecture :** `levels.json` gagne `posee.division` et le serveur l'exige. Côté front, une fonction pure `divisionLayout(a, b)` calcule toute la disposition : cases à saisir dans l'ordre du calcul, cases affichées. Le rendu, la saisie et la vérification de la potence en découlent, au sein de l'écran des posées existant.

**Tech Stack :** Go stdlib (tests `go test`), Vanilla JS sans modules, CSS (unités de conteneur), vérifications front par script dans le navigateur intégré.

**Spec :** `docs/superpowers/specs/2026-12-07-division-posee-design.md`

## Global Constraints

- UI en français accentué, code en anglais, commentaires en français, messages de commit sans accents, terminés par `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Zéro dépendance externe, front comme back.
- Toute modification de `static/` : bump de `CACHE_NAME` dans `static/sw.js` (une fois pour la branche, qui part en un bloc : `chronomaths-v23` → `chronomaths-v24`), et redémarrage de `go run .` avant toute vérification navigateur (`//go:embed`), cache du Service Worker purgé.
- Diviseur de **2 à 9** ; dividende de 2 chiffres (premier chiffre ≥ diviseur), 3 chiffres ou 4 chiffres selon la difficulté ; niveaux d'entrée **facile CM1, moyen CM1, difficile CM2**.
- En moyen et en difficile, au moins **une division sur quatre** en moyenne a un 0 au quotient.
- Corrigé : « La bonne réponse est 157 ÷ 6 = 26, reste 1 » ; liste des erreurs : « 157 ÷ 6 = 26, reste 1 » ; nombres par `formatNumber`, pour les quatre posées.
- Hover uniquement sous `@media (hover: hover)` ; `prefers-reduced-motion` respecté ; pas de défilement horizontal à 320 px.
- Le serveur de dev est arrêté en fin de travail.

## Review Focus

1. **Classe de la potence qui fuit** : après une division posée, une addition posée doit retrouver ses cases normales (la classe et les variables de la potence sont retirées). → test Tâche 4, étape 1 (`leak`).
2. **Saisie de plusieurs caractères** (collage, double frappe) dans une case : seule la dernière frappe est gardée, un non-chiffre est effacé, comme dans les autres posées. → test Tâche 4 (`paste`).
3. **Vérification d'une potence vide** : toutes les cases rouges avec leur bon chiffre, division comptée fausse, corrigé affiché. → test Tâche 4 (`empty`).
4. **Rotation ou redimensionnement** sans nouveau rendu : les cases suivent la largeur. → test Tâche 5 (`resize`).
5. **Lecteur d'écran et clavier** : l'ordre de tabulation suit l'ordre du calcul (ordre du DOM = ordre de saisie), et chaque case dit ce qu'elle attend (« quotient », « produit », « reste », « chiffre abaissé »). → test Tâche 4 (`a11y`).

---

### Tâche 1 : la division rejoint les posées exigées par le serveur

**Files :**
- Modify : `levels.go` (`poseeOps`, `validatePosee`)
- Modify : `static/levels.json` (bloc `posee`)
- Modify : `static/sw.js` (`CACHE_NAME` → `chronomaths-v24`)
- Test : `levels_test.go`

**Interfaces :**
- Consumes : `levelTable.available(op, level string) bool`, `levelTable.knownLevel(id string) bool`.
- Produces : `levelsData.posee.division = {easy: "cm1", medium: "cm1", hard: "cm2"}`, lu par la Tâche 3.

- [ ] **Étape 1 : tests qui échouent.** Dans `TestLevelsRejectsInvalidFiles`, remplacer le cas « posée en division » (qui exige aujourd'hui un refus) par :

```go
{"posée inconnue", func(m map[string]any) {
	path(m, "posee")["modulo"] = map[string]any{"easy": "cm1", "medium": "cm1", "hard": "cm1"}
}, "unknown operation"},
{"posée sans division", func(m map[string]any) { delete(path(m, "posee"), "division") }, "missing operation"},
// Au CE1 la carte ➗ est grisée : une posée de division ouverte au CE1
// serait inatteignable.
{"posée avant son opération", func(m map[string]any) { path(m, "posee", "division")["easy"] = "ce1" }, "not available"},
```

et ajouter :

```go
// TestPoseeEntryLevels épingle les niveaux d'entrée des divisions posées :
// le programme ne fixe que le diviseur à un chiffre au CM1.
func TestPoseeEntryLevels(t *testing.T) {
	want := map[string]string{"easy": "cm1", "medium": "cm1", "hard": "cm2"}
	for d, lvl := range want {
		if got := levels.Posee["division"][d]; got != lvl {
			t.Errorf("division posée %s : %q, attendu %q", d, got, lvl)
		}
	}
}
```

- [ ] **Étape 2 : les voir échouer.**
Run : `go test -run 'TestLevelsRejectsInvalidFiles|TestPoseeEntryLevels' ./...`
Expected : FAIL sur « posée sans division » (fichier accepté, la division n'y est pas encore), « posée avant son opération » (erreur `unknown operation`, pas `not available`), et `TestPoseeEntryLevels`. « posée inconnue » passe déjà.

- [ ] **Étape 3 : implémenter.**
  - Ajouter `"division"` à `poseeOps`.
  - Dans `validatePosee`, après `knownLevel`, refuser par `fmt.Errorf("posee %s/%s: operation not available at %q", op, d, id)` quand `!t.available(op, id)`.
  - Ajouter `"division": {"easy": "cm1", "medium": "cm1", "hard": "cm2"}` au bloc `posee` de `levels.json`.
  - Mettre à jour le commentaire de `validatePosee` (« Les quatre opérations sont exigées »).
  - Bump de `CACHE_NAME`.

- [ ] **Étape 4 : tout passe.**
Run : `gofmt -l . ; go vet ./... && go test -race -count=1 ./...`
Expected : aucune sortie de `gofmt` ni de `vet` ; `ok chronomaths`.

- [ ] **Étape 5 : commit** `feat: la division rejoint les operations posees de levels.json`.

### Tâche 2 : disposition et tirage d'une division posée (logique pure)

**Files :**
- Modify : `static/app.js` (section « OPÉRATION POSÉE MODE »)
- Test : script navigateur `<scratchpad>/check-division-layout.js`, exécuté par `javascript_tool` sur `http://localhost:8080`

**Interfaces :**
- Produces :
  - `divisionLayout(a, b) → { quotient, remainder, leftCols, cols, rows, inputs, fixed }`
    - `leftCols = String(a).length + 1` : la colonne 0 est réservée aux « − », le chiffre i du dividende est en colonne i + 1.
    - `cols = leftCols + String(quotient).length`.
    - `rows` : nombre de lignes de la grille, au moins 2.
    - `inputs` : `[{row, col, digit, kind}]` **dans l'ordre du calcul**, avec `digit` une chaîne d'un chiffre et `kind` parmi `'quotient' | 'product' | 'remainder' | 'down'`.
    - `fixed` : `[{row, col, text, kind}]`, avec `kind` parmi `'dividend' | 'divisor' | 'minus'`.
    - Un seul repère pour toute la grille : le dividende est en ligne 0 ; le diviseur en (0, `leftCols`) ; le chiffre i du quotient en (1, `leftCols` + i).
  - `drawDivisionPosee(diff) → {a, b}`, avec `diff` parmi `'easy' | 'medium' | 'hard'`.

- [ ] **Étape 1 : écrire le script de contrôle.** Il échoue tant que les fonctions n'existent pas, et contient :
  - **Disposition de référence** (`[row, col, digit, kind]` dans l'ordre) :
    - 618 ÷ 6 → `[1,4,'1',q] [1,1,'6',p] [2,1,'0',r] [2,2,'1',d] [1,5,'0',q] [2,3,'8',d] [1,6,'3',q] [3,2,'1',p] [3,3,'8',p] [4,3,'0',r]`, `rows 5`, `cols 7`, « − » en (1,0) et (3,1) ;
    - 157 ÷ 6 → `[1,4,'2',q] [1,1,'1',p] [1,2,'2',p] [2,2,'3',r] [2,3,'7',d] [1,5,'6',q] [3,2,'3',p] [3,3,'6',p] [4,3,'1',r]`, `rows 5`, `cols 6`, « − » en (1,0) et (3,1) ;
    - 61 ÷ 6 → `[1,3,'1',q] [1,1,'6',p] [2,1,'0',r] [2,2,'1',d] [1,4,'0',q]`, `rows 3`, `cols 5`, reste 1.
  - **Propriétés**, pour tout `a` de 10 à 9 999 et tout `b` de 2 à 9 avec `a ≥ b` :
    - `quotient === Math.floor(a / b)` et `remainder === a % b` ;
    - les chiffres `quotient` des `inputs`, concaténés, valent `String(quotient)` ;
    - pour chaque chiffre non nul du quotient, le produit saisi vaut ce chiffre × `b`, et le reste saisi vaut le nombre partagé moins ce produit ;
    - aucun `product` ni `remainder` ne suit un chiffre 0 du quotient, sauf le premier ;
    - le nombre lu sur la dernière ligne de gauche vaut `remainder` ;
    - aucune paire de cases (`inputs` et `fixed`) n'occupe la même position ;
    - toute case est dans `[0, rows) × [0, cols)`, et toute case de gauche dans `[0, leftCols)`.
  - **Tirage**, 4 000 tirages par difficulté :
    - `b` toujours dans [2, 9] ;
    - facile : `10 ≤ a ≤ 99` et `Math.floor(a / 10) ≥ b` ;
    - moyen : `a` dans [100, 999] ; difficile : `a` dans [1 000, 9 999] ;
    - en moyen et en difficile, la part des quotients contenant un 0 est ≥ 0,22, plancher de 0,25 moins la tolérance d'échantillonnage.

  Le script renvoie `{ok, failures: [...premières 10]}`.

- [ ] **Étape 2 : le voir échouer.** Redémarrer `go run .`, purger le cache, exécuter le script.
Expected : `ok: false`, `divisionLayout is not defined`.

- [ ] **Étape 3 : implémenter `divisionLayout(a, b)` et `drawDivisionPosee(diff)`** dans `app.js`, avec les règles du spec §5.1.
  - Le premier nombre partagé compte un chiffre s'il est ≥ `b`, deux sinon.
  - Pour un chiffre non nul du quotient : le produit est écrit une ligne sous le nombre partagé, aligné à droite sur son dernier chiffre, avec le « − » juste à sa gauche ; le reste est écrit une ligne plus bas, sous ce même dernier chiffre.
  - Le chiffre abaissé va à droite, sur la ligne courante.
  - Pour un chiffre 0, rien d'autre que l'abaissement.
  - Le tirage commence par `b = randInt(2, 9)`. En moyen et en difficile, `wantZero = Math.random() < 0.25`, puis on retire au plus 100 fois jusqu'à obtenir un quotient contenant un 0.

- [ ] **Étape 4 : le voir passer.** Redémarrer, purger, exécuter.
Expected : `{ok: true, failures: []}`.

- [ ] **Étape 5 : commit** `feat: disposition et tirage des divisions posees`.

### Tâche 3 : bouton, libellés et grisage des divisions posées

**Files :**
- Modify : `static/app.js` (`updateModesScreen`)
- Test : script navigateur `<scratchpad>/check-division-gating.js`

**Interfaces :**
- Consumes : `levelsData.posee.division` (Tâche 1).
- Produces : depuis ➗ Divisions, le bouton `#btn-posee` mène à `poseeDifficulty` avec les libellés de la division.

- [ ] **Étape 1 : écrire le script de contrôle.** Pour chaque niveau, il sélectionne le niveau sur l'accueil, clique la carte ➗, puis vérifie :
  - **CE2** : `#posee-section` visible ; `#btn-posee` désactivé, avec `#posee-btn-desc` = « dès le CM1 ».
  - **CM1** : bouton actif, titre « Divisions posées », description « Apprends à poser les divisions avec reste ». Facile et moyen actifs, avec « 2 chiffres » / « ex: 87 ÷ 4 » et « 3 chiffres » / « ex: 157 ÷ 6 ». Difficile désactivé, « dès le CM2 ».
  - **CM2** : les trois actifs ; difficile affiche « 4 chiffres » / « ex: 7 452 ÷ 6 », avec l'espace fine insécable de `formatNumber`.
  - **Non-régression** : au CM1, ➕ garde « Additions posées » et ses trois difficultés actives.

- [ ] **Étape 2 : le voir échouer** (section masquée en division).

- [ ] **Étape 3 : implémenter.**
  - Supprimer le masquage `op !== 'division'` et son commentaire.
  - Ajouter l'entrée `division` à `poseeLabels` : « Divisions posées », « Apprends à poser les divisions avec reste », « Division posée ».
  - Ajouter l'entrée `division` à `poseeDetails`, l'exemple difficile étant construit par `formatNumber(7452)`.

- [ ] **Étape 4 : le voir passer.**

- [ ] **Étape 5 : commit** `feat: bouton et grisage des divisions posees`.

### Tâche 4 : rendu, saisie et vérification de la potence

**Files :**
- Modify : `static/app.js` (`generatePosee`, `validatePosee`, `finishPoseeValidation`, `showPoseeResults`, nouvelles fonctions ci-dessous)
- Modify : `static/style.css` (potence : trait vertical, soulignement du diviseur, cases placées)
- Test : script navigateur `<scratchpad>/check-division-flow.js`

**Interfaces :**
- Consumes : `divisionLayout`, `drawDivisionPosee` (Tâche 2).
- Produces :
  - `poseeState.layout`, posé par `generatePosee` en division ;
  - `renderDivisionPosee()` : grille `#posee-grid` avec la classe `posee-division` et `--posee-cols = layout.cols`, cases placées par `gridRow`/`gridColumn` ;
  - `validateDivisionPosee()` ;
  - `poseeSolutionText(a, b) → string`, partagé par les quatre posées.

- [ ] **Étape 1 : écrire le script de contrôle.** Il force une division par `config.operation = 'division'`, `poseeState.a/b`, `poseeState.layout = divisionLayout(a, b)`, `renderDivisionPosee()`, puis vérifie :
  - **`order`** (618 ÷ 6) : les 10 `input` sont, dans l'ordre du DOM, ceux de `layout.inputs`. Chacun est placé en (`row + 1`, `col + 1`), et le premier a le focus.
  - **`type`** : taper la bonne séquence 1, 6, 0, 1, 0, 8, 3, 1, 8, 0 par événements `input` sur `document.activeElement` fait avancer le focus à chaque chiffre. Entrée vérifie : feedback « Bravo ! 🎉 », compteur ✅ à 1.
  - **`wrong`** : même division, quotient 2 au lieu de 1. La première case affiche « 1 » avec `posee-input-wrong`, une case juste porte `posee-input-correct`. Feedback = « La bonne réponse est 618 ÷ 6 = 103, reste 0 », compteur ❌ à 1. Puis « Arrêter » : la liste des erreurs contient « 618 ÷ 6 = 103, reste 0 ».
  - **`empty`** : Vérifier sans rien saisir. Toutes les cases sont `posee-input-wrong` et affichent leur bon chiffre, compteur ❌ incrémenté.
  - **`paste`** : `value = '45'` puis événement `input` donne « 5 » ; `value = 'a'` donne « ».
  - **`backspace`** : Retour arrière sur une case vide ramène le focus à la précédente de la séquence.
  - **`a11y`** : chaque case porte un `aria-label` parmi « quotient », « produit », « reste », « chiffre abaissé ».
  - **`leak`** : après la division, rendre une addition posée (2345 + 1678). `#posee-grid` n'a plus `posee-division`, aucune case n'a de `gridRow` en ligne, et une mauvaise réponse affiche « La bonne réponse est 2 345 + 1 678 = 4 023 » (U+202F).
  - **`mult`** : une multiplication posée 47 × 3 juste donne toujours « Bravo ! 🎉 ».

- [ ] **Étape 2 : le voir échouer** (`renderDivisionPosee is not defined`).

- [ ] **Étape 3 : implémenter.**
  - `generatePosee` : en division, `({a, b} = drawDivisionPosee(diff))`, `poseeState.layout = divisionLayout(a, b)`, puis `renderDivisionPosee()`. Les autres rendus retirent `posee-division` et les placements, et les pré-réglages de la grille sont remis à zéro.
  - `renderDivisionPosee` ajoute d'abord les cases affichées, puis les `input` dans l'ordre de `layout.inputs`.
  - Le trait vertical est un élément placé sur la colonne `leftCols + 1`, sur toutes les lignes. Le soulignement du diviseur est un élément placé en ligne 1, de `leftCols + 1` à la fin.
  - La navigation est propre à la potence : ordre du DOM, dernier chiffre gardé, Retour arrière, flèches, Entrée.
  - `validateDivisionPosee` compare chaque case à son `digit`. Une case fausse ou vide prend la valeur attendue et `posee-input-wrong`.
  - `finishPoseeValidation` et `showPoseeResults` passent par `poseeSolutionText`. `history` ne garde plus que `{text, isCorrect}`.

- [ ] **Étape 4 : le voir passer**, plus `read_console_messages` sans erreur.

- [ ] **Étape 5 : commit** `feat: potence des divisions posees`.

### Tâche 5 : potence sur écran étroit

**Files :**
- Modify : `static/style.css` (`.posee-division` : taille des cases sur la largeur ; marges rendues sous 400 px)
- Test : script navigateur `<scratchpad>/check-division-width.js`, exécuté après `resize_window`

**Interfaces :**
- Consumes : la grille `.posee-grid.posee-division` et `--posee-cols` (Tâche 4).

- [ ] **Étape 1 : écrire le script de contrôle.** Il rend la potence la plus large (9 999 ÷ 2, 9 colonnes), la moyenne la plus large (998 ÷ 2, 7 colonnes) et une facile (87 ÷ 4). Pour chacune, il mesure :
  - `document.documentElement.scrollWidth ≤ innerWidth` ;
  - `#posee-grid` : `scrollWidth ≤ clientWidth` ;
  - largeur et police d'une case.

  Critères :
  - à 320 px : aucun débordement, cases de la difficile ≥ 26 px, police ≥ 16 px ;
  - à 375 px : la facile garde au moins 40 px ;
  - sur ordinateur : cases plafonnées à la taille actuelle ;
  - **`resize`** : passer de 320 à 390 px sans nouveau rendu fait grandir les cases de la difficile.

- [ ] **Étape 2 : le voir échouer** à 320 px (la grille dépasse avec des cases fixes).

- [ ] **Étape 3 : implémenter.**
  - Les cases de la potence sont dimensionnées par `min(<plafond>, (100cqw − gouttières) / --posee-cols)`, la grille étant le conteneur (`container-type: inline-size`). La police est proportionnelle à la case.
  - La potence lève le `max-width: 320px` de `.posee-grid`.
  - Sous 400 px, le conteneur et la grille rendent leurs marges à la potence.
  - Si 26 px restent hors d'atteinte : loger les « − » dans la marge.

- [ ] **Étape 4 : le voir passer**, et relever les mesures à 320, 375, 390 px et sur ordinateur pour la doc.

- [ ] **Étape 5 : commit** `feat: potence lisible sur ecran etroit`.

### Tâche 6 : documentation

**Files :**
- Modify : `README.md` (fonctionnalités : posées en division dès le CM1, tableau des modes)
- Modify : `CLAUDE.md` (Opérations posées / Niveaux scolaires : section « Divisions posées »)

- [ ] **Étape 1 : documenter dans `CLAUDE.md`.**
  - `divisionLayout` est la seule source de la disposition, avec la règle du 0 au quotient.
  - Une case fausse affiche le bon chiffre.
  - L'ordre du DOM est l'ordre de saisie, ce qui fait de la tabulation l'ordre du calcul.
  - Les plages sont codées dans `generatePosee`, par précédent ; le contrôle « posée avant son opération » existe côté serveur.
  - La taille des cases est en unités de conteneur, avec les mesures relevées à la Tâche 5. L'écart aux 44 px est assumé.
  - La classe `posee-division` est retirée par les autres rendus.

- [ ] **Étape 2 : mettre à jour `README.md`** : phrase des posées et tableau.

- [ ] **Étape 3 : vérifier.**
Run : `go test -race -count=1 ./... && git diff --stat`
Expected : `ok`, seuls `README.md` et `CLAUDE.md` modifiés.

- [ ] **Étape 4 : commit** `doc: divisions posees dans README et CLAUDE.md`.
