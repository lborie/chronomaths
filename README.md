# 🧮 Chronomaths

Application web ludique pour apprendre les 4 opérations (additions, soustractions, multiplications, divisions), destinée aux élèves de l'école primaire, du CP au CM2.

## Aperçu

Chronomaths propose des sessions chronométrées de calcul mental où l'enfant doit résoudre des additions, soustractions, multiplications ou divisions contre la montre. L'interface colorée et les animations rendent l'apprentissage amusant et motivant.

## Fonctionnalités

### Choix du niveau

Sur l'accueil, l'enfant choisit sa classe : **CP, CE1, CE2, CM1 ou CM2**. Les calculs suivent le programme officiel de son année (programmes de 2024 pour le cycle 2, de 2025 pour le cycle 3) : nombres jusqu'à 100 au CP, 1 000 au CE1, 10 000 au CE2, puis les grands nombres au CM. Une opération qui n'est pas encore au programme est grisée — « dès le CE1 » pour la multiplication, « dès le CE2 » pour la division.

Le dernier niveau choisi est retenu par l'appareil et présélectionné à la visite suivante : un clic suffit pour en changer, ce qui convient aussi à une tablette partagée entre frères et sœurs. Les opérations posées suivent le même principe, chaque difficulté ouvrant à partir de son niveau.

Pour l'instant, tous les calculs portent sur des nombres entiers. Les décimaux du CM viendront dans une prochaine version.

### Choix de l'opération

L'enfant choisit ensuite l'opération qu'elle souhaite travailler. Chaque carte rappelle ce que l'opération couvre à son niveau (« Jusqu'à 100 » en addition au CP, « Tables, × 10 » en multiplication au CE1…) :
- **Additions** (+) — dès le CP
- **Soustractions** (−) — dès le CP, résultat toujours positif
- **Multiplications** (×) — dès le CE1, des tables jusqu'aux grands produits du CM2
- **Divisions** (÷) — dès le CE2, résultat toujours exact

### Modes de jeu

Tous les modes sont disponibles pour chaque opération ouverte au niveau choisi. Chaque difficulté des opérations posées ouvre à partir de son niveau : l'addition posée dès le CP, la soustraction dès le CE1, la multiplication dès le CE2, la division dès le CM1 (4 chiffres au CM2).

La **division posée** se fait à la potence, soustractions écrites, avec un diviseur de 2 à 9 comme au programme : chaque chiffre qu'on écrirait sur son cahier est une case — quotient, produits, restes, chiffres abaissés — et le curseur avance dans l'ordre du calcul. Après vérification, une case fausse garde ce qu'on a tapé et montre le bon chiffre dans une pastille verte, pour voir où le calcul a dérapé ; le corrigé donne le quotient et le reste (« 157 ÷ 6 = 26, reste 1 »). Le bouton **❓ Comment poser ?** rappelle les étapes sur la division en cours — je partage, je multiplie (c'est ce qui va sur la ligne du −), je soustrais, j'abaisse — sans donner la réponse.

| Mode | Durée | Calculs | Difficulté |
|------|-------|---------|------------|
| 🚀 Sprint | 5 min | 24 | Rapide |
| 🏃 Course | 10 min | 48 | Modéré |
| 🏆 Marathon | 15 min | 72 | Endurance |
| 📐 Opérations posées | — | 10 | 3 niveaux |
| 📖 Révision par table/nombre | 2 min | 18 | Ciblé |
| 🏁 Multi joueur | — | 20 pts | Course |

Le mode **🏁 Multi joueur** oppose deux joueurs, chacun sur son écran : on saisit son prénom, puis on attend un adversaire — le bouton **« ← Annuler »** permet de quitter l'attente à tout moment. La course de calcul démarre dès qu'un second joueur rejoint. C'est une **course à handicap** : chaque joueur reçoit des calculs de son niveau, et la ligne d'arrivée reste à 20 points. Une enfant de CP peut donc défier une enfant de CM2.

### Déroulement d'une partie

1. **Choix de l'opération** : Additions, Soustractions, Multiplications ou Divisions
2. **Choix du mode** : L'enfant sélectionne son défi (ou une table/nombre spécifique en mode Révision)
3. **Calculs** : Les opérations s'affichent une par une
4. **Feedback immédiat** : Chaque réponse est validée avec un retour visuel
5. **Fin de partie** : Quand tous les calculs sont faits OU quand le temps est écoulé

### 🎮 Jeux

Une section détente, accessible depuis l'accueil via le bouton **🎮 Jeux**.

**Dans les jeux en ligne, on peut s'envoyer des réactions** : 😂 😱 😡 👏 🐟. Un tap, et l'emoji surgit en grand sur l'écran de l'autre, avec ton prénom. On peut réagir à tout moment de la partie, une fois toutes les 3 secondes au plus : l'emoji ne cache donc jamais le plateau longtemps. Ces cinq-là seulement : il n'y a pas de texte libre.

#### Puissance 4

On clique (ou on touche) une colonne pour y laisser tomber son jeton. Le premier à aligner **4 jetons** — horizontalement, verticalement ou en diagonale — gagne : l'alignement gagnant se met à clignoter. Si le plateau se remplit sans alignement, c'est **match nul**. Deux façons d'y jouer :

- **🔴 Puissance 4** — 2 joueurs sur le même appareil, chacun son tour. Score de manches conservé, le joueur qui commence alterne à chaque nouvelle partie.
- **🌍 Puissance 4 en ligne** — 2 joueurs, chacun sur son écran. Chaque joueur saisit son prénom, le premier arrivé attend un adversaire. Le premier connecté joue 🔴 Rouge, le second 🟡 Jaune. Le score de manches est conservé et, pour relancer une manche, **les deux joueurs doivent cliquer sur « Nouvelle manche »** ; le joueur qui commence alterne.

Si un joueur quitte la partie, l'autre est prévenu et peut revenir au hub Jeux. Un joueur qui laisse simplement son onglet ouvert sans jouer bloque la partie : il n'y a pas de minuteur de tour.

#### Bataille navale en ligne

2 joueuses, chacune sur son écran. Le jeu n'existe qu'en ligne : chacune doit pouvoir cacher sa flotte à l'autre.

- Chaque joueuse saisit son prénom, la première arrivée attend une adversaire.
- Le serveur place les 4 bateaux au hasard — **Porte-avions** (4 cases), **Croiseur** (3), **Sous-marin** (3), **Torpilleur** (2). Le bouton **« 🎲 Mélanger »** retire une flotte autant de fois qu'on veut, puis **« ✓ Je suis prête »** la verrouille. La bataille commence quand les deux sont prêtes.
- **Chaque bateau a son dessin**, vu de dessus : le porte-avions et ses avions, le croiseur et ses canons, le sous-marin jaune, le petit torpilleur. Sur ta mini-carte, une flamme marque une case touchée et un fond sombre un bateau coulé. Sur la grille adverse, un bateau n'apparaît qu'**une fois coulé** : avant, une case rouge ne dit pas lequel tu as touché.
- On tape une case de la grille adverse, elle se met en surbrillance avec ses coordonnées, et le bouton **« 🎯 Feu ! »** tire. Cette confirmation évite qu'un doigt qui glisse gâche un tour.
- **Touché → on rejoue.** Dans l'eau → la main passe. Quand un bateau est coulé, son nom est annoncé.
- **Couler un bateau se voit.** Dans l'eau comme sur un simple touché, la case tressaute et c'est tout — c'est sa couleur qui parle. Mais quand un bateau coule, **un 💥 déborde largement sur la grille et une ☠️ s'envole**, la même tête de mort que celle du message. Quand c'est un de tes bateaux qui coule, la ☠️ **sombre** au lieu de monter, et une salve d'explosions court le long de la coque sur ta mini-carte. Tout s'arrête si le système est réglé sur « animations réduites ».
- Chaque grille porte son compteur : **« Flotte adverse — *n* bateaux à flot »** au-dessus de la grille de tir, **« Ta flotte — *n* bateaux coulés »** au-dessus de la mini-carte. Des dégâts de l'adversaire on ne sait rien tant qu'un bateau n'est pas coulé, d'où deux compteurs qui ne comptent pas la même chose.
- La première à couler les 4 bateaux adverses gagne. Le score de manches est conservé et affiche les deux prénoms, dans le même ordre sur les deux écrans. **Les deux joueuses doivent cliquer sur « Nouvelle manche »** pour relancer ; celle qui a déjà cliqué voit son bouton grisé et « ⏳ En attente de … », l'autre voit « 🔄 … veut rejouer ». La joueuse qui commence alterne.

Aucun calcul n'est demandé : c'est une récompense entre deux séries d'entraînement.

### Écran de résultats

- ✅ Nombre de bonnes réponses
- ❌ Nombre d'erreurs
- ⏱️ Temps total (si terminé avant la limite)
- 🎯 Score en pourcentage
- 📝 Liste des erreurs à réviser

### Interface

- Design moderne et coloré adapté aux enfants
- Alertes visuelles pour le temps (orange < 1 min, rouge < 30 sec)
- Barre de progression
- Responsive : fonctionne sur ordinateur, tablette et téléphone
- **Progressive Web App** : installable sur l'écran d'accueil, fonctionne hors ligne (modes solo)

## Installation

### Prérequis

- Go 1.21 ou supérieur

### Compilation

```bash
# Cloner le projet
git clone <repo-url>
cd chronomaths

# Compiler
go build -o chronomaths .
```

### Lancement

```bash
# Avec go run
go run .

# Ou avec le binaire
./chronomaths
```

L'application est accessible sur http://localhost:8080

## Architecture technique

```
chronomaths/
├── main.go              # Serveur HTTP : embed, routes, main()
├── session.go           # Session générique 2 joueurs : matchmaking, SSE, déconnexion
├── session_test.go      # Tests de la session générique
├── race.go              # Course de fusées : jeu à handicap
├── race_test.go         # Tests de la course à handicap
├── levels.go            # Niveaux : chargement, validation et tirage de static/levels.json
├── levels_test.go       # Tests de la table des niveaux
├── connect4.go          # Puissance 4 : logique pure + jeu en ligne
├── connect4_test.go     # Tests de la logique de plateau et du jeu en ligne
├── battleship.go        # Bataille navale : logique pure + jeu en ligne
├── battleship_test.go   # Tests du plateau, du jeu en ligne et de la confidentialité
├── reactions.go         # Réactions emoji communes aux jeux en ligne
├── reactions_test.go    # Tests des réactions
├── go.mod               # Module Go
├── README.md
└── static/
    ├── index.html       # Structure HTML
    ├── style.css        # Styles CSS
    ├── games.css        # Styles du hub Jeux et du Puissance 4
    ├── app.js           # Logique JavaScript
    ├── games.js         # Section Jeux : logique pure + rendu du Puissance 4
    ├── battleship.js    # Bataille navale en ligne : rendu par snapshot
    ├── battleship.css   # Styles des grilles de la bataille navale
    ├── levels.json      # Niveaux du CP au CM2 : familles de calculs par opération
    ├── manifest.json    # Web App Manifest (PWA)
    ├── sw.js            # Service Worker
    └── icon.svg         # Icône application
```

### Backend (Go)

Le serveur gère les fichiers statiques et les jeux à deux joueurs via SSE (Server-Sent Events) :
- `embed.FS` pour embarquer les fichiers statiques dans le binaire
- `http.FileServer` pour servir les fichiers
- SSE (`GET /api/events`) pour les mises à jour serveur→client en temps réel
- `POST /api/join` et `POST /api/action` pour les actions client→serveur
- Support des quatre opérations (addition, soustraction, multiplication, division) côté serveur
- Zéro dépendance externe (standard library uniquement)
- Port par défaut : 8080

`session.go` porte le matchmaking et le flux SSE sans connaître aucune règle de jeu : il délègue aux jeux, qui s'y enregistrent chacun de leur côté. Trois jeux l'utilisent aujourd'hui : la **course de fusées** (`race.go`, une file d'attente par opération), le **Puissance 4 en ligne** (`connect4.go`, une seule file) et la **bataille navale en ligne** (`battleship.go`, une seule file). Pour le Puissance 4, le plateau qui fait foi est celui du serveur : le client envoie la colonne jouée et n'affiche que l'état complet renvoyé, ce qui rend impossible de jouer hors de son tour depuis un client modifié. La bataille navale va plus loin : le serveur place la flotte au hasard et n'envoie à chaque joueuse qu'une **vue partielle** de l'état — la sienne au complet, celle de l'adversaire réduite aux tirs déjà joués — ce qui rend la flotte adverse invisible même en lisant le flux SSE brut.

```go
//go:embed static/*
var staticFiles embed.FS
```

### Frontend (Vanilla JS)

**Pas de framework, pas de dépendances.**

| Fichier | Rôle |
|---------|------|
| `index.html` | Écrans : accueil, modes, jeu, résultats, posée, multi, jeux |
| `style.css` | Variables CSS, responsive, animations |
| `games.css` | Styles du hub Jeux et du plateau Puissance 4 |
| `app.js` | Machine à états, génération questions (+, −, ×, ÷), timer |
| `games.js` | Puissance 4 : logique pure (sans DOM), rendu et interactions, mode en ligne |
| `battleship.js` | Bataille navale en ligne : rendu par snapshot, interactions |
| `battleship.css` | Styles des grilles de la bataille navale |

`games.css` et `games.js` sont chargés **après** `style.css` et `app.js` : ce sont des scripts classiques, et `games.js` résout `screens`, `showScreen` et `screenCleanups` par portée lexicale globale.

#### Génération des questions

Toutes les plages de nombres vivent dans **`static/levels.json`**, lu à la fois par le solo (`app.js`) et par la course (`levels.go`). Pour chaque opération et chaque niveau, le fichier décrit quelques *familles* de calculs pondérées : « ajouter 9, 19 ou 29 au CE1 », « soustraire des centaines entières, sans retenue », « un nombre de 11 à 99 par un nombre inférieur à 10 ». Chaque famille fixe ses deux opérandes (liste de valeurs ou intervalle), peut borner le résultat, interdire la retenue, ou échanger l'ordre d'affichage. Une division tombe toujours juste : elle est décrite par son quotient et son diviseur. Dans une même série, une question n'est pas reposée tant que le niveau offre autre chose.

Les nombres s'affichent à la française (`720 163`), avec une espace fine insécable qui ne coupe jamais un nombre en fin de ligne.

#### Gestion du temps

- `setInterval` pour le décompte (1 seconde)
- Alertes visuelles progressives
- Arrêt automatique à 0

## Personnalisation

### Modifier un niveau

Toutes les plages de nombres vivent dans `static/levels.json`, lu à la fois par le solo et par la course. Chaque niveau y est décrit par des familles de calculs pondérées, et chaque famille porte une note qui cite la procédure du programme qu'elle entraîne. Le serveur vérifie le fichier au démarrage et refuse de démarrer s'il est mal formé.

### Modifier les modes

Dans `index.html`, attributs `data-time` (secondes) et `data-questions` :
```html
<button class="mode-btn" data-time="300" data-questions="24">
```

### Modifier le port

Dans `main.go`, ligne 20 :
```go
port := "8080"
```

## Licence

MIT
