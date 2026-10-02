# Niveaux du CP au CM2 — design

**Date** : 2026-10-02
**Statut** : design validé section par section, spec à relire

## 1. Objectif

Chronomaths visait jusqu'ici une enfant de CM1, avec des réglages implicites qui tournent en réalité autour du CE1 en addition et en soustraction (résultats jusqu'à 198), du CE1–CE2 en multiplication et du CE2–CM1 en division. On veut qu'il serve **toute l'école primaire, du CP au CM2**, avec une difficulté calée sur les programmes officiels, et un moyen simple de choisir son niveau.

**Utilisateurs visés** (réponse de l'utilisatrice : « tout ça à la fois ») : une même enfant qui change de niveau en grandissant, des frères et sœurs d'âges différents sur les mêmes appareils, et des enfants sur des appareils différents qui jouent ensemble.

**Critères de réussite**
- une enfant de chaque niveau ne reçoit que des calculs que le programme de son année prévoit, dans le champ numérique de son année ;
- choisir son niveau coûte zéro clic si on garde le dernier, un clic sinon ;
- deux enfants de niveaux différents peuvent toujours faire la course de fusées ensemble ;
- les plages de nombres n'existent qu'à un seul endroit, lu par le solo comme par la course.

## 2. Ce que disent les programmes

Sources lues en texte intégral :
- [Programme de mathématiques du cycle 2](https://www.education.gouv.fr/bo/2024/Hebdo41/MENE2415135A), BO n° 41 du 31 octobre 2024, en vigueur en CP, CE1 et CE2 depuis la rentrée 2025 ;
- [Programme de mathématiques du cycle 3](https://www.education.gouv.fr/bo/2025/Hebdo16/MENE2504620A), BO n° 16 du 17 avril 2025, en vigueur en CM1 depuis la rentrée 2025 et en CM2 depuis la rentrée 2026.

Les deux sont organisés **année par année**, avec des exemples de réussite chiffrés.

| | Nombres | Ce qui apparaît en calcul |
|---|---|---|
| CP | jusqu'à 100 | `+` et `−` seulement : tables d'addition, ±10, complément à la dizaine, 47 + 8, 47 + 28, 50 − 6. Pas de `×` écrit |
| CE1 | jusqu'à 1 000 | `×` : tables apprises toute l'année, ×10, 13 × 7, doubles, multiples de 25 ; 234 + 60, 523 − 7 ; soustraction posée |
| CE2 | jusqu'à 10 000 | `÷` comme inverse de `×` ; ×100, ×4, ×8, 23 × 7, 9 × 40 ; multiplication posée |
| CM1 | jusqu'à 999 999, décimaux | ×1 000, ×5, 7 × 300 ; ÷10 ; division euclidienne posée |
| CM2 | jusqu'à 9 chiffres, décimaux | 30 × 400, ±99, ×50, ÷4, ÷8, ÷100, ÷1 000 ; divisions décimales posées |

Au cycle 2, « les nombres en jeu et les résultats cherchés » du calcul mental restent dans le champ de l'année. Les soustractions de nombres ronds n'y sont nommées que **sans retenue** (« calculs sans retenue comme les suivants : 234 + 60 ; 541 − 20 ; 354 + 500 ; 765 − 200 »), la retenue n'étant citée que pour l'addition (« 746 + 80 »).

## 3. Décisions

| Sujet | Décision | Raison |
|---|---|---|
| Architecture | une table unique `static/levels.json`, lue par un interpréteur JS et un interpréteur Go | seule option qui supprime la duplication des plages tout en gardant le solo hors ligne ; générer côté serveur casserait le hors-ligne, des `switch` par niveau multiplieraient la duplication actuelle par cinq |
| Choix du niveau | à chaque visite, présélectionné sur le dernier choix de l'appareil | demande de l'utilisatrice ; convient à une tablette partagée |
| Première visite | rien de présélectionné, cartes inactives, « Choisis d'abord ta classe » | un niveau par défaut arbitraire jetterait une CP sur du CM2 |
| Opération absente d'un niveau | carte grisée « dès le CE1 » / « dès le CE2 » | mise en page stable, l'enfant voit ce qui vient |
| Course entre niveaux différents | course à handicap : chacune ses questions, même ligne d'arrivée | une file par niveau empêcherait deux sœurs de jouer ensemble et viderait la file |
| Nombres décimaux | **hors de ce chantier** ; second chantier dédié | l'appli est entière de bout en bout (saisie, validation, format réseau, grilles posées) |
| Nombre de calculs et durée des modes | inchangés | le niveau change la difficulté de chaque calcul, pas la longueur de la série |

## 4. Périmètre

**Dans le périmètre** : sélecteur de niveau, `levels.json` et ses deux interpréteurs, modes chronométrés, opérations posées (niveau d'entrée par difficulté), révision (accès conditionné), course de fusées à handicap, affichage des grands nombres, documentation.

**Hors périmètre** : nombres décimaux ; division posée ; profils nominatifs par enfant ; adaptation automatique de la difficulté ; Puissance 4 et bataille navale, qui ne génèrent pas de calculs.

## 5. Le fichier `static/levels.json`

### 5.1 Structure

```json
{
  "levels": [{ "id": "cp", "name": "CP" }, …, { "id": "cm2", "name": "CM2" }],
  "operations": {
    "<addition|subtraction|multiplication|division>": {
      "<id de niveau>": { "label": "Jusqu'à 100", "families": [ <famille>, … ] }
    }
  },
  "posee": {
    "<addition|subtraction|multiplication>": { "easy": "<id>", "medium": "<id>", "hard": "<id>" }
  }
}
```

- `levels` est **ordonné** : l'ordre définit « au-dessus » et « en dessous ».
- Une opération **absente** d'un niveau n'y est pas disponible. Son « dès le X » se déduit du premier niveau où elle est présente. Une opération présente à un niveau l'est à tous les niveaux suivants (vérifié par test).
- `label` est la ligne descriptive de la carte d'opération à ce niveau.
- `posee` donne le niveau d'entrée de chaque difficulté d'opération posée.

### 5.2 Une famille

| Champ | Type | Défaut | Sens |
|---|---|---|---|
| `note` | texte | requis | la procédure du programme, pour l'adulte qui lit le fichier |
| `w` | entier ≥ 1 | requis | poids relatif dans le niveau |
| `a` | opérande | requis sauf en `÷` | premier terme |
| `q` | opérande | requis en `÷` seulement | quotient |
| `b` | opérande | requis | second terme, ou diviseur en `÷` |
| `rmin` | entier | 0 | borne basse du résultat |
| `rmax` | entier | aucune | borne haute du résultat |
| `swap` | booléen | false | échange aléatoirement l'ordre d'affichage de `a` et `b` ; permis en `+` et `×` seulement — en `−` comme en `÷`, l'enfant verrait `7 − 523` pendant qu'on attend la réponse de `523 − 7` |
| `carry` | booléen | true | `false` refuse tout tirage avec retenue ; permis en `+` et `−` seulement |

Un **opérande** est soit une liste d'entiers (`[9, 19, 29]`), soit un intervalle `{ "min": m, "max": M, "step": s }` avec `s ≥ 1` (défaut 1) et `m ≤ M`, qui désigne `m, m+s, m+2s, …, ≤ M`.

### 5.3 Sémantique du tirage

Les deux interpréteurs doivent produire exactement la même distribution :

1. choisir une famille avec une probabilité `w / Σw` du niveau ;
2. tirer uniformément `x` dans `a` (ou `q` en division) et `b` dans `b` ;
3. calculer : `+` : `r = x + b` ; `−` : `r = x − b` ; `×` : `r = x × b` ; `÷` : `a = x × b`, `r = x` — **la division tombe toujours juste** ;
4. rejeter si `r < rmin`, si `rmax` est défini et `r > rmax`, ou si `carry` vaut `false` et que l'opération posée en colonnes produit une retenue ;
5. recommencer à l'étape 2 jusqu'à 100 essais ; au-delà, renvoyer le dernier tirage et le journaliser. Les tests garantissent un taux d'acceptation d'au moins 20 % par famille, donc une probabilité d'échec inférieure à 0,8¹⁰⁰ ;
6. si `swap`, échanger l'ordre d'affichage avec une chance sur deux.

**Retenue** : en addition, une colonne dont la somme des chiffres atteint 10 ; en soustraction, une colonne où le chiffre de `a` est inférieur à celui de `b`.

Le contenu validé des 78 familles est en **annexe A**. Les vérifications qui l'ont validé sont en **annexe B**.

## 6. Front

### 6.1 Sélecteur de niveau (écran d'accueil)
- Rangée « Je suis en : CP · CE1 · CE2 · CM1 · CM2 » au-dessus des quatre cartes d'opération, dans un `role="radiogroup"`, avec des boutons `role="radio"` et `aria-checked`, et des cibles de 44 px. Les cinq pastilles tiennent sur une ligne à 320 px.
- Classe dédiée **`.level-btn`**. Ne **jamais** réutiliser `.operation-card`, qui est branchée globalement sur `config.operation` (voir `CLAUDE.md`).
- `config.level` à côté de `config.operation`. Il est mémorisé dans `localStorage` sous la clé `chronomaths-level`, avec lecture et écriture protégées par `try/catch`. Un niveau mémorisé inconnu est ignoré.
- Sans niveau choisi, les cartes d'opération sont inactives et le sous-titre devient « Choisis d'abord ta classe ».

### 6.2 Cartes d'opération et écran des modes
- La ligne descriptive de chaque carte prend le `label` du niveau. Une opération absente est désactivée et affiche « dès le CE1 » ou « dès le CE2 », avec un style grisé.
- L'écran des modes affiche le niveau à côté du titre : « Additions · CE1 ».

### 6.3 Génération des questions
- `app.js` charge `levels.json` au démarrage. Les quatre générateurs `generate{Multiplication,Addition,Subtraction,Division}Questions` sont remplacés par l'interpréteur de §5.3.
- Dans une même série, une question déjà posée (même opération, mêmes `a` et `b`) est retirée jusqu'à 20 fois avant d'être acceptée : c'est l'absence de doublons qu'offre aujourd'hui le mélange des 81 combinaisons en `×` et en `÷`.
- Les générateurs de **révision** (`generateTableQuestions`, etc.) sont conservés tels quels : ils répondent à un choix explicite de tables.

### 6.4 Opérations posées
- Une difficulté dont le niveau d'entrée (`posee`) est au-dessus du niveau choisi est grisée « dès le X ». Quand les trois le sont, c'est le bouton « … posées » de l'écran des modes qui est grisé.
- Seul réglage modifié : l'**addition facile** plafonne sa somme à 100 (aujourd'hui jusqu'à 198, au-delà de ce que lit un CP).

### 6.5 Révision
Inchangée. Elle n'est accessible qu'à travers une carte d'opération active.

### 6.6 Affichage des nombres
- Les nombres sont formatés avec `toLocaleString('fr-FR')` (`720 163`) dans la question, le corrigé et la liste des erreurs, en solo comme en course. La saisie reste sans espace.
- À mesurer à 320 px avec une question longue du CM2 (« 8 999 000 + 5 000 000 = ? »). Si elle passe à la ligne, une classe réduit la police des questions longues. On mesure d'abord, puis on corrige.

### 6.7 Service Worker
`/levels.json` entre dans `STATIC_ASSETS`, avec un bump de `CACHE_NAME`.

## 7. Course de fusées à handicap

### 7.1 Protocole
- `POST /api/join` accepte un champ **optionnel** `level`.
- La file reste **`race:<opération>`** : l'appariement ne dépend pas du niveau.
- `StartMsg` gagne `opponentLevel` (l'**identifiant** du niveau de l'adversaire). Le client en tire le nom affiché depuis `levels.json` : « Léa · CP » face à « Anne · CM2 ».

### 7.2 Couche de session
- `JoinData.Level` (JSON `level`) et `Player.Level` : la session les **porte sans les interpréter**.
- Nouvelle interface optionnelle, sur le modèle de `VariantGame` : `LevelGame { Level(variant, level string) (string, error) }`. Elle est appelée à la jonction et renvoie le niveau résolu, stocké dans `Player.Level`. Les jeux qui ne l'implémentent pas (Puissance 4, bataille navale) ignorent le niveau.

### 7.3 Validation (dans `raceGame.Level`)
- niveau **absent** : remplacé par **`ce2`**. Le Service Worker sert en cache-first, donc un ancien bundle encore en cache enverra une jonction sans `level`, et un refus le casserait. CE2 est le niveau le plus proche des réglages actuels, avec les quatre opérations. C'est le même raisonnement qui a fait garder le nom de champ réseau `operation` ;
- niveau **inconnu** : refusé en 400, comme une opération inconnue ;
- opération **absente du niveau** : refusée en 400. L'interface la grise déjà ; seul un client modifié l'envoie.

### 7.4 Génération par joueuse
- `raceGame.Start` tire **une première question par joueuse**, à son niveau. Aujourd'hui elle en tire une seule, partagée par les deux.
- `Action` tire la question suivante au niveau de la joueuse, en évitant de reposer celle qu'elle vient de voir (jusqu'à 20 retirages).
- Score de victoire (20) et pénalité (3) inchangés.

### 7.5 Générateur Go
- `levels.json` est lu dans l'`embed.FS` au démarrage, puis validé entièrement : opérations et niveaux connus, opérandes bien formés, `step ≥ 1`, `min ≤ max`, `w ≥ 1`, pas de diviseur nul, `carry` uniquement en `+`/`−`, `swap` uniquement en `+`/`×`, présence monotone des opérations, niveaux d'entrée de `posee` existants, et existence du niveau `ce2` sur lequel le serveur se rabat (§7.3) — sans ce dernier contrôle, renommer un niveau casserait en silence tous les anciens clients. **Un fichier invalide empêche le serveur de démarrer** — y compris pour la partie `posee`, que seul le front lit : c'est le serveur qui embarque le fichier, c'est donc lui qui le garde cohérent.
- Les quatre générateurs codés en dur de `race.go` disparaissent. `generateQuestion(op)` devient `generateQuestion(op, level)`.

## 8. Cas d'erreur

| Cas | Comportement |
|---|---|
| `levels.json` invalide | le serveur ne démarre pas ; un test Go échoue |
| `levels.json` injoignable (première visite hors ligne) | message sur l'accueil, cartes inactives |
| `localStorage` indisponible | rien n'est présélectionné, l'appli fonctionne |
| niveau mémorisé inconnu | ignoré |
| 100 tirages rejetés d'affilée | dernier tirage renvoyé et journalisé (rendu impossible par les tests) |

## 9. Tests et vérification

**Tests Go**
- `levels.json` se charge et passe la validation de §7.5 ; une opération n'existe qu'à partir de son niveau d'entrée (`×` au CE1, `÷` au CE2) ;
- pour **chaque famille présente dans le fichier**, quel qu'en soit le nombre (78 aujourd'hui), 2 000 tirages respectent opérandes, bornes et absence de retenue, les divisions tombent juste, et le taux d'acceptation est d'au moins 20 %. Les tests parcourent le fichier au lieu de figer ses effectifs : un adulte qui ajoute une famille ne doit pas faire échouer un test sans rapport avec sa modification ;
- jonction : niveau absent → `ce2` ; niveau inconnu → 400 ; opération hors niveau → 400 ;
- handicap : une joueuse CP et une joueuse CM2 dans la même partie reçoivent chacune, au départ comme après une réponse, des questions de **leur** niveau ;
- les tests existants de la course passent toujours.

**Vérification navigateur** (serveur relancé, Service Worker et caches purgés)
- en console, l'interpréteur JS tire 2 000 questions pour chaque couple opération-niveau du fichier (17 aujourd'hui) et respecte les mêmes bornes que le test Go ;
- sélecteur : présélection après rechargement, première visite sans choix, navigation privée ;
- cartes et difficultés posées grisées aux bons niveaux ;
- une course réelle à deux onglets, CP contre CM2 : chacune reçoit ses questions, les niveaux s'affichent ;
- audit responsive à 320 px (pastilles, questions longues) et `prefers-reduced-motion` ;
- audit sécurité : le niveau est validé par liste blanche côté serveur ; le nom affiché de l'adversaire vient de `levels.json`, jamais d'un texte envoyé par l'autre joueuse, et passe par `textContent`.

## 10. Documentation
- **README** : « du CP au CM2 » ; présentation du sélecteur et de la course à handicap ; la section « Personnalisation » pointe vers `levels.json` au lieu de « app.js, ligne 20 ».
- **CLAUDE.md** : public « du CP au CM2 » ; `levels.json` est la seule source des plages ; les deux interpréteurs doivent garder une sémantique identique (§5.3) ; la raison du `ce2` par défaut ; la classe `.level-btn` ; la règle « sans retenue » des soustractions de nombres ronds.

## 11. Second chantier : les nombres décimaux

À spécifier séparément. Au CM, l'essentiel du calcul mental porte sur les décimaux (« ajouter deux nombres décimaux inférieurs à 10 », « multiplier un nombre décimal par 10, 100 ou 1 000 », « calculer la moitié d'un nombre décimal »…). Il faudra alors toucher la saisie (virgule), la validation, le format `Question` côté Go et les grilles posées.

## Annexe A — Contenu validé de `static/levels.json`

Le fichier à créer, tel quel, à raison d'une famille par ligne :

```json
{
  "levels": [
    {"id": "cp", "name": "CP"},
    {"id": "ce1", "name": "CE1"},
    {"id": "ce2", "name": "CE2"},
    {"id": "cm1", "name": "CM1"},
    {"id": "cm2", "name": "CM2"}
  ],
  "operations": {
    "addition": {
      "cp": {
        "label": "Jusqu'à 100",
        "families": [
          {"note": "tables d'addition", "w": 4, "a": {"min": 1, "max": 10}, "b": {"min": 1, "max": 10}},
          {"note": "ajouter 10 ou des dizaines entières (37 + 10, 46 + 30)", "w": 2, "a": {"min": 1, "max": 89}, "b": {"min": 10, "max": 80, "step": 10}, "rmax": 100},
          {"note": "ajouter 1, 2 ou un nombre inférieur à 9 (47 + 8)", "w": 2, "a": {"min": 11, "max": 89}, "b": {"min": 1, "max": 8}, "rmax": 100},
          {"note": "ajouter 9 (37 + 9)", "w": 1, "a": {"min": 10, "max": 90}, "b": [9], "rmax": 100},
          {"note": "ajouter deux nombres inférieurs à 100 (47 + 28)", "w": 2, "a": {"min": 10, "max": 89}, "b": {"min": 10, "max": 89}, "rmax": 100},
          {"note": "ajouter deux dizaines entières, dont les doubles (40 + 40)", "w": 1, "a": {"min": 10, "max": 50, "step": 10}, "b": {"min": 10, "max": 50, "step": 10}}
        ]
      },
      "ce1": {
        "label": "Jusqu'à 1 000",
        "families": [
          {"note": "tables d'addition", "w": 2, "a": {"min": 2, "max": 10}, "b": {"min": 2, "max": 10}},
          {"note": "ajouter des dizaines entières (234 + 60, 746 + 80)", "w": 2, "a": {"min": 100, "max": 989}, "b": {"min": 10, "max": 90, "step": 10}, "rmax": 1000},
          {"note": "ajouter des centaines entières (354 + 500)", "w": 2, "a": {"min": 100, "max": 899}, "b": {"min": 100, "max": 800, "step": 100}, "rmax": 1000},
          {"note": "ajouter 9, 19 ou 29", "w": 2, "a": {"min": 20, "max": 960}, "b": [9, 19, 29], "rmax": 1000},
          {"note": "ajouter deux nombres inférieurs à 100", "w": 2, "a": {"min": 10, "max": 99}, "b": {"min": 10, "max": 99}},
          {"note": "ajouter un nombre inférieur à 9 (347 + 8)", "w": 1, "a": {"min": 100, "max": 989}, "b": {"min": 2, "max": 8}, "rmax": 1000}
        ]
      },
      "ce2": {
        "label": "Jusqu'à 10 000",
        "families": [
          {"note": "tables d'addition", "w": 1, "a": {"min": 2, "max": 10}, "b": {"min": 2, "max": 10}},
          {"note": "ajouter 8, 9, 18, 19, 28, 29, 38 ou 39", "w": 3, "a": {"min": 100, "max": 9950}, "b": [8, 9, 18, 19, 28, 29, 38, 39], "rmax": 10000},
          {"note": "ajouter des centaines entières", "w": 2, "a": {"min": 1000, "max": 9000}, "b": {"min": 100, "max": 900, "step": 100}, "rmax": 10000},
          {"note": "ajouter des milliers entiers", "w": 1, "a": {"min": 1000, "max": 8999}, "b": {"min": 1000, "max": 8000, "step": 1000}, "rmax": 10000},
          {"note": "ajouter deux nombres inférieurs à 100", "w": 2, "a": {"min": 10, "max": 99}, "b": {"min": 10, "max": 99}}
        ]
      },
      "cm1": {
        "label": "Jusqu'à 999 999",
        "families": [
          {"note": "ajouter 8, 9, 18, 19, 28, 29, 38 ou 39", "w": 3, "a": {"min": 1000, "max": 99999}, "b": [8, 9, 18, 19, 28, 29, 38, 39]},
          {"note": "ajouter des centaines ou des milliers entiers", "w": 2, "a": {"min": 10000, "max": 990000}, "b": [100, 200, 300, 400, 500, 600, 700, 800, 900, 1000, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000], "carry": false},
          {"note": "ajouter un nombre à deux chiffres", "w": 2, "a": {"min": 100, "max": 999}, "b": {"min": 10, "max": 99}},
          {"note": "tables d'addition", "w": 1, "a": {"min": 2, "max": 10}, "b": {"min": 2, "max": 10}}
        ]
      },
      "cm2": {
        "label": "Jusqu'aux millions",
        "families": [
          {"note": "ajouter 8, 9, 18, 19, …, 98 ou 99", "w": 3, "a": {"min": 1000, "max": 999000}, "b": [8, 9, 18, 19, 28, 29, 38, 39, 48, 49, 58, 59, 68, 69, 78, 79, 88, 89, 98, 99]},
          {"note": "ajouter des dizaines de milliers entières", "w": 2, "a": {"min": 100000, "max": 899999}, "b": {"min": 10000, "max": 90000, "step": 10000}},
          {"note": "ajouter des centaines de milliers ou des millions entiers (3 452 000 + 300 000)", "w": 2, "a": {"min": 1000000, "max": 8999000, "step": 1000}, "b": [100000, 200000, 300000, 400000, 500000, 600000, 700000, 800000, 900000, 1000000, 2000000, 3000000, 4000000, 5000000], "rmax": 9999999},
          {"note": "tables d'addition", "w": 1, "a": {"min": 2, "max": 10}, "b": {"min": 2, "max": 10}}
        ]
      }
    },
    "subtraction": {
      "cp": {
        "label": "Jusqu'à 100",
        "families": [
          {"note": "tables d'addition à l'envers (13 − 7)", "w": 3, "a": {"min": 2, "max": 20}, "b": {"min": 1, "max": 10}, "rmin": 1, "rmax": 10},
          {"note": "soustraire 10 ou des dizaines entières (37 − 10, 76 − 30)", "w": 2, "a": {"min": 11, "max": 100}, "b": {"min": 10, "max": 90, "step": 10}, "rmin": 1},
          {"note": "dizaine entière moins un nombre inférieur à 10 (50 − 6)", "w": 2, "a": {"min": 10, "max": 100, "step": 10}, "b": {"min": 1, "max": 9}},
          {"note": "soustraire 1 ou 2", "w": 1, "a": {"min": 3, "max": 100}, "b": [1, 2]}
        ]
      },
      "ce1": {
        "label": "Jusqu'à 1 000",
        "families": [
          {"note": "tables d'addition à l'envers", "w": 1, "a": {"min": 2, "max": 20}, "b": {"min": 1, "max": 10}, "rmin": 1, "rmax": 10},
          {"note": "soustraire un nombre inférieur à 9 (523 − 7)", "w": 2, "a": {"min": 100, "max": 999}, "b": {"min": 2, "max": 8}},
          {"note": "soustraire 9", "w": 2, "a": {"min": 20, "max": 999}, "b": [9]},
          {"note": "soustraire des dizaines entières, sans retenue (541 − 20)", "w": 2, "a": {"min": 100, "max": 999}, "b": {"min": 10, "max": 90, "step": 10}, "carry": false},
          {"note": "soustraire des centaines entières, sans retenue (765 − 200)", "w": 2, "a": {"min": 200, "max": 999}, "b": {"min": 100, "max": 800, "step": 100}, "rmin": 1, "carry": false}
        ]
      },
      "ce2": {
        "label": "Jusqu'à 10 000",
        "families": [
          {"note": "soustraire 9, 19, 29 ou 39", "w": 3, "a": {"min": 100, "max": 9999}, "b": [9, 19, 29, 39]},
          {"note": "soustraire des centaines entières, sans retenue", "w": 2, "a": {"min": 1000, "max": 9999}, "b": {"min": 100, "max": 900, "step": 100}, "carry": false},
          {"note": "soustraire des milliers entiers, sans retenue", "w": 1, "a": {"min": 2000, "max": 9999}, "b": {"min": 1000, "max": 8000, "step": 1000}, "rmin": 1, "carry": false},
          {"note": "soustraire un nombre inférieur à 9", "w": 1, "a": {"min": 1000, "max": 9999}, "b": {"min": 2, "max": 8}}
        ]
      },
      "cm1": {
        "label": "Jusqu'à 999 999",
        "families": [
          {"note": "soustraire 8, 9, 18, 19, 28, 29, 38 ou 39", "w": 3, "a": {"min": 1000, "max": 99999}, "b": [8, 9, 18, 19, 28, 29, 38, 39]},
          {"note": "soustraire des milliers entiers, sans retenue", "w": 2, "a": {"min": 10000, "max": 999999}, "b": {"min": 1000, "max": 9000, "step": 1000}, "carry": false}
        ]
      },
      "cm2": {
        "label": "Jusqu'aux millions",
        "families": [
          {"note": "soustraire 8, 9, 18, 19, …, 98 ou 99", "w": 3, "a": {"min": 1000, "max": 999999}, "b": [8, 9, 18, 19, 28, 29, 38, 39, 48, 49, 58, 59, 68, 69, 78, 79, 88, 89, 98, 99]},
          {"note": "soustraire des dizaines de milliers entières, sans retenue", "w": 2, "a": {"min": 100000, "max": 999999}, "b": {"min": 10000, "max": 90000, "step": 10000}, "carry": false},
          {"note": "soustraire des centaines de milliers entières, sans retenue (4 750 000 − 300 000)", "w": 2, "a": {"min": 1000000, "max": 9999000, "step": 1000}, "b": [100000, 200000, 300000, 400000, 500000, 600000, 700000, 800000, 900000], "carry": false}
        ]
      }
    },
    "multiplication": {
      "ce1": {
        "label": "Tables, × 10",
        "families": [
          {"note": "tables de multiplication", "w": 5, "a": {"min": 2, "max": 10}, "b": {"min": 2, "max": 10}},
          {"note": "multiplier par 10 un nombre inférieur à 100 (72 × 10)", "w": 2, "a": {"min": 2, "max": 99}, "b": [10], "swap": true},
          {"note": "doubles usuels", "w": 2, "a": [2], "b": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 20, 25, 30, 35, 40, 45, 50, 100, 150, 200, 250, 300, 500], "swap": true},
          {"note": "multiples de 25", "w": 1, "a": {"min": 1, "max": 4}, "b": [25], "swap": true},
          {"note": "un nombre de 11 à 19 par un nombre inférieur à 10 (13 × 7)", "w": 1, "a": {"min": 11, "max": 19}, "b": {"min": 2, "max": 9}, "swap": true}
        ]
      },
      "ce2": {
        "label": "Tables, × 4, × 8",
        "families": [
          {"note": "tables de multiplication", "w": 5, "a": {"min": 2, "max": 10}, "b": {"min": 2, "max": 10}},
          {"note": "multiplier par 10 (724 × 10)", "w": 1, "a": {"min": 2, "max": 999}, "b": [10], "swap": true},
          {"note": "multiplier par 100 (47 × 100)", "w": 1, "a": {"min": 2, "max": 100}, "b": [100], "swap": true},
          {"note": "multiplier par 4 ou par 8 (4 × 37, 8 × 27)", "w": 2, "a": {"min": 11, "max": 99}, "b": [4, 8], "swap": true},
          {"note": "un nombre inférieur à 10 par des dizaines entières (9 × 40)", "w": 2, "a": {"min": 2, "max": 9}, "b": {"min": 20, "max": 90, "step": 10}, "swap": true},
          {"note": "un nombre de 11 à 99 par un nombre inférieur à 10 (23 × 7)", "w": 2, "a": {"min": 11, "max": 99}, "b": {"min": 2, "max": 9}, "swap": true},
          {"note": "doubles usuels", "w": 1, "a": [2], "b": [11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25, 30, 35, 40, 45, 50, 60, 75, 100, 150, 200, 250, 300, 400, 500, 600], "swap": true},
          {"note": "multiples de 25", "w": 1, "a": {"min": 1, "max": 4}, "b": [25], "swap": true}
        ]
      },
      "cm1": {
        "label": "Tables, × 5, × 1 000",
        "families": [
          {"note": "tables de multiplication", "w": 3, "a": {"min": 2, "max": 10}, "b": {"min": 2, "max": 10}},
          {"note": "multiplier par 10, 100 ou 1 000", "w": 2, "a": {"min": 2, "max": 999}, "b": [10, 100, 1000], "swap": true},
          {"note": "un nombre inférieur à 10 par des dizaines ou des centaines entières (7 × 300)", "w": 2, "a": {"min": 2, "max": 9}, "b": [20, 30, 40, 50, 60, 70, 80, 90, 200, 300, 400, 500, 600, 700, 800, 900], "swap": true},
          {"note": "multiplier par 4, par 5 ou par 8", "w": 2, "a": {"min": 11, "max": 99}, "b": [4, 5, 8], "swap": true},
          {"note": "distributivité : un nombre de 11 à 99 par un nombre inférieur à 10", "w": 1, "a": {"min": 11, "max": 99}, "b": {"min": 2, "max": 9}, "swap": true}
        ]
      },
      "cm2": {
        "label": "Grands produits",
        "families": [
          {"note": "tables de multiplication", "w": 2, "a": {"min": 2, "max": 10}, "b": {"min": 2, "max": 10}},
          {"note": "dizaines, centaines ou milliers entiers entre eux (30 × 400)", "w": 3, "a": [20, 30, 40, 50, 60, 70, 80, 90, 200, 300, 400, 500, 600, 700, 800, 900, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000], "b": [20, 30, 40, 50, 60, 70, 80, 90, 200, 300, 400, 500, 600, 700, 800, 900, 2000, 3000, 4000, 5000, 6000, 7000, 8000, 9000], "swap": true},
          {"note": "multiplier par 5 ou par 50", "w": 2, "a": {"min": 11, "max": 99}, "b": [5, 50], "swap": true},
          {"note": "distributivité : un nombre de 11 à 99 par un nombre inférieur à 10", "w": 1, "a": {"min": 11, "max": 99}, "b": {"min": 2, "max": 9}, "swap": true},
          {"note": "distributivité : × 11, × 12, × 99 (23 × 11 = 230 + 23)", "w": 1, "a": {"min": 11, "max": 99}, "b": [11, 12, 99], "swap": true}
        ]
      }
    },
    "division": {
      "ce2": {
        "label": "Tables à l'envers",
        "families": [
          {"note": "tables de multiplication à l'envers (42 ÷ 7)", "w": 4, "q": {"min": 2, "max": 10}, "b": {"min": 2, "max": 10}},
          {"note": "moitiés usuelles", "w": 2, "q": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25, 30, 35, 40, 45, 50, 60, 75, 100, 150, 200, 250, 300, 400, 500, 600], "b": [2]},
          {"note": "quotient de 11 à 19 (91 ÷ 7 = 13)", "w": 1, "q": {"min": 11, "max": 19}, "b": {"min": 2, "max": 9}}
        ]
      },
      "cm1": {
        "label": "Tables, ÷ 10",
        "families": [
          {"note": "tables de multiplication à l'envers", "w": 3, "q": {"min": 2, "max": 10}, "b": {"min": 2, "max": 10}},
          {"note": "diviser par 10 (7 240 ÷ 10)", "w": 2, "q": {"min": 2, "max": 999}, "b": [10]},
          {"note": "dizaines ou centaines entières à l'envers (360 ÷ 9, 2 400 ÷ 6)", "w": 2, "q": [20, 30, 40, 50, 60, 70, 80, 90, 200, 300, 400, 500, 600, 700, 800, 900], "b": {"min": 2, "max": 9}},
          {"note": "moitiés usuelles", "w": 1, "q": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 25, 30, 35, 40, 45, 50, 60, 75, 100, 150, 200, 250, 300, 400, 500, 600], "b": [2]},
          {"note": "diviser par un nombre entier de dizaines (360 ÷ 40)", "w": 1, "q": {"min": 2, "max": 9}, "b": {"min": 20, "max": 90, "step": 10}}
        ]
      },
      "cm2": {
        "label": "÷ 4, ÷ 8, ÷ 1 000",
        "families": [
          {"note": "tables de multiplication à l'envers", "w": 2, "q": {"min": 2, "max": 10}, "b": {"min": 2, "max": 10}},
          {"note": "diviser par 4 ou par 8 (148 ÷ 4)", "w": 3, "q": {"min": 11, "max": 99}, "b": [4, 8]},
          {"note": "diviser par 10, 100 ou 1 000", "w": 2, "q": {"min": 2, "max": 999}, "b": [10, 100, 1000]},
          {"note": "produits de dizaines ou de centaines à l'envers (2 400 ÷ 60)", "w": 1, "q": [2, 3, 4, 5, 6, 7, 8, 9, 20, 30, 40, 50, 60, 70, 80, 90, 200, 300, 400, 500, 600, 700, 800, 900], "b": [20, 30, 40, 50, 60, 70, 80, 90, 200, 300, 400, 500, 600, 700, 800, 900]}
        ]
      }
    }
  },
  "posee": {
    "addition": {"easy": "cp", "medium": "ce1", "hard": "ce2"},
    "subtraction": {"easy": "ce1", "medium": "ce1", "hard": "ce2"},
    "multiplication": {"easy": "ce2", "medium": "ce2", "hard": "cm1"}
  }
}
```

## Annexe B — Comment cette table a été validée

**Simulation.** Un interpréteur Python implémentant exactement §5.3 a tiré 20 000 questions par famille :
- aucune famille infaisable, aucun tirage épuisant ses 100 essais ;
- aucun résultat hors du champ numérique de l'année au cycle 2 (≤ 100 au CP, ≤ 1 000 au CE1, ≤ 10 000 au CE2) ;
- taux d'acceptation par essai d'au moins 49,3 % sur les 78 familles (les plus basses sont les familles « sans retenue », autour de 50 %) ;
- zéro retenue sur 5 000 tirages dans chacune des huit familles `carry: false`, contrôlée par une soustraction posée chiffre à chiffre indépendante du simulateur.

**Relecture pédagogique.** Quatre relectrices indépendantes, une par opération, ont confronté le brouillon au texte du BO, avec la consigne de citer le passage qui fonde chaque constat. Verdict unanime : le brouillon est fidèle au programme pour l'essentiel. Leurs constats, et ce qui en a été fait :

| Constat | Suite |
|---|---|
| Les soustractions de nombres ronds laissent passer une retenue sur deux, alors que le programme ne les nomme que sans retenue (CE1, CE2, CM1, CM2) | **retenu**, par le drapeau `carry: false` plutôt que par les neuf tranches proposées par famille |
| Les tables d'addition disparaissent au CM alors que « la mémorisation […] se poursuit » | retenu |
| La procédure CP « ajouter un nombre inférieur à 9 » disparaît au CE1 | retenu (347 + 8) |
| Le +1 et les doubles des dizaines (40 + 40) manquent au CP | retenus |
| Le champ du CP inclut 100, aucune soustraction ne part de 100 | retenu (100 − 6, 100 − 30) |
| Le CE2 perd les faits multiplicatifs usuels (doubles, multiples de 25) | retenu |
| Le ×100 du CE2 est filtré à 91 % par `rmax` | retenu : famille ×100 séparée |
| Le CM2 ne dépasse jamais 6 chiffres et copie une famille du CM1 | retenu : familles des millions en `+` et en `−` |
| Milliers × milliers jamais tirés au CM2 | retenu |
| La distributivité plafonne du CE2 au CM2 | retenu : ×11, ×12, ×99 au CM2 |
| Le quotient supérieur à 10 du programme (91 ÷ 7 = 13) manque au CE2 | retenu |
| Le ÷100 est placé au CM1 alors que le texte le nomme au CM2 | retenu : ÷10 seul au CM1 |
| Divisions « à l'envers » des centaines et des produits de rangs au CM | retenues |
| CM1 et CM2 portent le même libellé « Grands nombres » | retenu : « Jusqu'à 999 999 » / « Jusqu'aux millions » |
| Les décompositions de 60 du CE2 | **écarté** : écrites « a × b = ? », leur réponse vaut toujours 60 ; l'enfant apprendrait le motif, pas le fait |
