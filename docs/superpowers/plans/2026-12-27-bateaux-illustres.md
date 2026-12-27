# Bateaux illustrés Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** dessiner les bateaux de la bataille navale, vus de dessus, à la place des carrés.

**Architecture:** le serveur nomme, sur chaque case adverse touchée, le bateau coulé qu'elle forme. Le front pose un calque SVG par bateau sur les grilles CSS existantes, à partir du snapshot complet, sans toucher au placement des cases.

**Tech Stack:** Go stdlib, Vanilla JS sans modules, CSS, SVG en ligne.

**Spec:** `docs/superpowers/specs/2026-12-27-bateaux-illustres-design.md`

## Global Constraints

- UI en français accentué, code en anglais, commentaires en français, commits sans accents, terminés par `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>`.
- Zéro dépendance externe. `CACHE_NAME` passe une fois de `v24` à `v25` pour la branche.
- `bsEnemyView` ne gagne aucun champ ; l'état part par `sendEvent`, jamais par `broadcast`.
- Tout rendu part du snapshot complet, jamais d'un delta.
- Aucun défilement horizontal à 320 px ; `prefers-reduced-motion` respecté.

## Review Focus

1. Deux bateaux adjacents, un seul coulé : seul le coulé est nommé et dessiné. → Task 1.
2. La case d'impact ne masque pas le bateau après l'explosion. → Task 2.
3. Les 64 cases gardent leur place et leurs clics malgré les calques. → Task 2.
4. Snapshot sans `sunk` ou nom de bateau inconnu : pas d'erreur, carrés d'avant. → Task 2.
5. Revanche : aucun bateau ni flamme de la manche précédente. → Task 2.

---

### Task 1: le serveur nomme le bateau coulé sur ses cases touchées

**Files:** Modify `battleship.go` ; Test `battleship_test.go`

**Interfaces:**
- Produces : `enemy.hits = [{row, col, sunk}]`, `sunk` vaut `""` ou un nom de `bsFleetSpec`. Type Go `bsEnemyHit{bsCell; Sunk string}`.

- [ ] **Step 1:** `TestBsEnemyHitsNameOnlySunkShips` : flotte cible posée à la main, Croiseur et Torpilleur adjacents. Une touche sur chacun → tous les `sunk` vides. Croiseur coulé → `sunk == "Croiseur"` sur ses 3 cases, `""` sur la case du Torpilleur. Clés de chaque élément verrouillées à `col, row, sunk`. Lecture sur les octets envoyés.
- [ ] **Step 2:** le voir échouer (clé `sunk` absente).
- [ ] **Step 3:** implémenter dans `viewFor` via `bsShipAt` et `bsSunk`.
- [ ] **Step 4:** suite entière verte ; contrôle négatif : nommer aussi les bateaux à flot fait échouer le test.
- [ ] **Step 5:** commit `feat: le serveur nomme le bateau coule sur ses cases touchees`.

### Task 2: dessins et calques

**Files:** Modify `static/index.html`, `static/battleship.js`, `static/battleship.css`, `static/sw.js` ; Test `battleship_test.go`, script navigateur

**Interfaces:**
- Consumes : `enemy.hits[].sunk`, `you.ships[].{name,cells,sunk}`.
- Produces : `<g id="bs-ship-…">` et `<g id="bs-flame">` ; `BS_SHIP_ART` (nom → id) ; `bsOverlay(grid, el, cells)`, `bsDrawShip(grid, name, cells)`.

- [ ] **Step 1:** `TestBsFleetHasArt` : chaque nom de `bsFleetSpec` figure dans `battleship.js` avec un id présent dans `index.html`. Script navigateur : les cinq points du Review Focus. Les voir échouer.
- [ ] **Step 2:** implémenter selon le §3 du spec. Les calques sont en `position: absolute` et placés par `grid-area`, donc hors du placement automatique des cases.
- [ ] **Step 3:** Go et navigateur verts, puis une vraie partie à deux.
- [ ] **Step 4:** mesures et captures à 320, 375, 740×360 et sur ordinateur.
- [ ] **Step 5:** commit `feat: bateaux illustres dans la bataille navale`.

### Task 3: documentation

**Files:** Modify `README.md`, `CLAUDE.md`

- [ ] **Step 1:** documenter les calques, la source des dessins, l'argument de confidentialité de `sunk` ; corriger ce que CLAUDE.md dit du socle 💥 s'il ne vit plus sur la case.
- [ ] **Step 2:** commit `doc: bateaux illustres`.
