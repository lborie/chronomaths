# Niveaux du CP au CM2 — plan d'implémentation

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal :** adapter la difficulté des calculs de Chronomaths à chaque niveau du primaire, du CP au CM2, à partir d'une table unique `static/levels.json`, avec un sélecteur de niveau et une course de fusées à handicap.

**Architecture :** une table de familles de calculs pondérées, `static/levels.json`, embarquée par le serveur Go (`embed.FS`) et chargée par le front. Deux interpréteurs à la sémantique identique : `levels.go` pour la course, `app.js` pour le solo, qui reste hors ligne grâce au precache du Service Worker. Le niveau voyage avec la joueuse (`Player.Level`) et non avec la partie : l'appariement de la course reste par opération.

**Tech Stack :** Go 1.24, bibliothèque standard seule ; HTML/CSS/JS vanilla, sans module ni dépendance.

**Spec :** `docs/superpowers/specs/2026-10-02-niveaux-cp-cm2-design.md` — les sections citées (§5.3, §7.3…) renvoient à ce document.

## Global Constraints

- Zéro dépendance externe, ni côté Go, ni côté front.
- Interface en français accentué ; code en anglais ; commentaires en français ; messages de commit **sans accents**.
- Tout commit se termine par la ligne `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- Toute modification de `static/` s'accompagne d'un bump de `CACHE_NAME` dans `static/sw.js` (aujourd'hui `chronomaths-v18`).
- Après toute modification de `static/`, redémarrer `go run .` : `//go:embed` fige les fichiers à la compilation.
- Identifiants de niveau : `cp`, `ce1`, `ce2`, `cm1`, `cm2`, dans cet ordre. Niveau par défaut côté serveur : `ce2`.
- Les deux interpréteurs appliquent **exactement** la sémantique du §5.3 du spec. Un intervalle `{min, max, step}` n'est **jamais** déplié en liste : certaines familles couvrent près d'un million de valeurs.
- Ne jamais réutiliser la classe `.operation-card` hors des quatre cartes d'opération (voir `CLAUDE.md`). Les pastilles de niveau utilisent `.level-btn`.
- `localStorage` est toujours lu et écrit dans un `try/catch`.
- Les nombres affichés à l'enfant passent par `formatNumber` (`toLocaleString('fr-FR')`).
- Ordre de chargement des scripts inchangé : `app.js`, puis `games.js`, puis `battleship.js`.
- Vérifications à chaque tâche Go : `gofmt -l .` silencieux, `go vet ./...` silencieux, `go test -race ./...` vert.

## Review Focus

Les cinq situations que le spec implique, qu'aucun test automatique n'exerce, et qui piqueraient le plus une utilisatrice :

1. **Un niveau mémorisé inconnu** (clé `chronomaths-level` restée d'une ancienne version, ou modifiée à la main) : rien n'est présélectionné, et l'appli reste utilisable. → Tâche 4, étape 7, point 5.
2. **Un `levels.json` périmé dans le cache du Service Worker** alors que le serveur est neuf : `opponentLevel` peut porter un identifiant que le client ne connaît pas. La piste affiche alors le prénom seul, sans erreur. → Tâche 5, étape 7.
3. **Une question du CM2 à 7 ou 8 chiffres sur un écran de 320 px** : elle ne doit pas casser la ligne ni faire défiler horizontalement. → Tâche 5, étape 6.
4. **Un clic sur une carte avant que `levels.json` soit chargé** : les cartes sont inactives tant que la table n'est pas là, donc aucun `TypeError` sur `levelsData.operations`. → Tâche 4, étape 7, point 7.
5. **La navigation privée, où `localStorage` lève une exception** : le choix du niveau marche, il n'est simplement pas retenu. → Tâche 4, étape 7, point 6.

---

## Structure des fichiers

| Fichier | Rôle | Tâche |
|---|---|---|
| `static/levels.json` (créé) | la table : niveaux, familles par opération et par niveau, niveaux d'entrée des posées | 1 |
| `levels.go` (créé) | chargement, validation et interpréteur Go de la table | 1 |
| `levels_test.go` (créé) | validation, propriétés de chaque famille, retenue, poids | 1 |
| `session.go` | interface `LevelGame`, `JoinData.Level`, `Player.Level`, `joinLevel` | 2 |
| `race.go` | `Variant` et `Level` sur la table, question par joueuse, `opponentLevel` ; suppression des quatre générateurs | 2 |
| `race_test.go` (créé) | niveau par défaut, refus, handicap, jonction HTTP | 2 |
| `static/app.js` | chargement de la table, interpréteur JS, sélecteur, cartes, posées, course, formatage | 3, 4, 5 |
| `static/index.html` | sous-titre de l'accueil (3), conteneur du sélecteur et cartes inactives au départ (4) | 3, 4 |
| `static/style.css` | styles du sélecteur, états grisés, gardes de survol, questions longues | 4, 5 |
| `static/sw.js` | precache de `levels.json` (3), bump de `CACHE_NAME` à chaque tâche du front | 3, 4, 5 |
| `README.md`, `CLAUDE.md` | documentation | 6 |

---

### Task 1 : la table des niveaux côté Go — chargement, validation, tirage

**Files :**
- Create : `static/levels.json`
- Create : `levels.go`
- Create : `levels_test.go`

**Interfaces :**
- Consumes : `staticFiles embed.FS` (`main.go`) ; `Question{A, B, Answer int}` (`race.go`).
- Produces :
  - `var levels *levelTable` — la table chargée au démarrage ;
  - `const defaultLevel = "ce2"` ;
  - `func (t *levelTable) knownLevel(id string) bool` ;
  - `func (t *levelTable) available(op, level string) bool` ;
  - `func (t *levelTable) draw(rng intner, op, level string) Question` ;
  - `type intner interface{ Intn(n int) int }` et `type globalRandSource struct{}`, sûr entre goroutines ;
  - `t.Operations map[string]map[string]levelCfg` (lu par `raceGame.Variant`).

- [ ] **Step 1 : créer `static/levels.json` à partir de l'annexe A du spec**

L'annexe A contient la table validée, à recopier telle quelle. C'est le second bloc ```` ```json ```` du spec :

```bash
cd /Users/bodul/Workspace/chronomaths && python3 - <<'PY'
import json, re
spec = open('docs/superpowers/specs/2026-10-02-niveaux-cp-cm2-design.md').read()
table = re.findall(r"```json\n(.*?)\n```", spec, flags=re.S)[1]
json.loads(table)  # échoue bruyamment si l'extraction a mal tourné
open('static/levels.json', 'w').write(table + '\n')
print(len(table.splitlines()), "lignes")
PY
```

Attendu : `187 lignes`.

- [ ] **Step 2 : écrire les tests qui échouent — `levels_test.go`**

```go
package main

import (
	"bytes"
	"encoding/json"
	"math/rand"
	"strings"
	"testing"
)

// realLevelsJSON relit le fichier livré, tel que le serveur l'embarque.
func realLevelsJSON(t *testing.T) []byte {
	t.Helper()
	raw, err := staticFiles.ReadFile("static/levels.json")
	if err != nil {
		t.Fatal(err)
	}
	return raw
}

// mutateLevels part du fichier livré, applique une modification et
// re-sérialise : chaque cas de refus ne diffère du fichier valide que par
// le défaut qu'il teste.
//
// UseNumber est indispensable : sans lui les nombres deviennent des float64,
// que Marshal réécrit 1e+06. Le fichier re-sérialisé ne se décoderait plus
// dans des int, et chaque cas de refus échouerait pour une autre raison que
// la sienne.
func mutateLevels(t *testing.T, edit func(m map[string]any)) []byte {
	t.Helper()
	var m map[string]any
	dec := json.NewDecoder(bytes.NewReader(realLevelsJSON(t)))
	dec.UseNumber()
	if err := dec.Decode(&m); err != nil {
		t.Fatal(err)
	}
	edit(m)
	out, err := json.Marshal(m)
	if err != nil {
		t.Fatal(err)
	}
	return out
}

// path descend dans la table décodée : path(m, "operations", "addition", "cp").
func path(m map[string]any, keys ...string) map[string]any {
	for _, k := range keys {
		m = m[k].(map[string]any)
	}
	return m
}

// firstFamily renvoie la première famille d'un couple opération-niveau.
func firstFamily(m map[string]any, op, level string) map[string]any {
	return path(m, "operations", op, level)["families"].([]any)[0].(map[string]any)
}

func TestLevelsFileLoads(t *testing.T) {
	tbl, err := parseLevels(realLevelsJSON(t))
	if err != nil {
		t.Fatalf("le fichier livré est refusé : %v", err)
	}
	var ids []string
	for _, l := range tbl.Levels {
		ids = append(ids, l.ID)
	}
	if got := strings.Join(ids, ","); got != "cp,ce1,ce2,cm1,cm2" {
		t.Fatalf("niveaux = %s, attendu cp,ce1,ce2,cm1,cm2", got)
	}
}

// TestLevelsOperationStarts épingle les niveaux d'entrée du programme : × au
// CE1, ÷ au CE2. Le front en déduit ses cartes grisées « dès le … ».
func TestLevelsOperationStarts(t *testing.T) {
	start := map[string]string{"addition": "cp", "subtraction": "cp", "multiplication": "ce1", "division": "ce2"}
	for op, first := range start {
		reached := false
		for _, l := range levels.Levels {
			if l.ID == first {
				reached = true
			}
			if got := levels.available(op, l.ID); got != reached {
				t.Errorf("%s au %s : disponible = %v, attendu %v", op, l.ID, got, reached)
			}
		}
	}
}

func TestLevelsRejectsInvalidFiles(t *testing.T) {
	cases := []struct {
		name string
		edit func(m map[string]any)
		want string // sous-chaîne attendue dans l'erreur
	}{
		{"opération inconnue", func(m map[string]any) { path(m, "operations")["modulo"] = map[string]any{} }, "unknown operation"},
		{"niveau inconnu", func(m map[string]any) {
			path(m, "operations", "addition")["cm9"] = path(m, "operations", "addition", "cp")
		}, "unknown level"},
		{"opération qui disparaît", func(m map[string]any) { delete(path(m, "operations", "addition"), "ce1") }, "missing at ce1"},
		{"niveau par défaut absent", func(m map[string]any) {
			m["levels"] = m["levels"].([]any)[:2]
			for _, op := range []string{"addition", "subtraction", "multiplication", "division"} {
				for _, id := range []string{"ce2", "cm1", "cm2"} {
					delete(path(m, "operations", op), id)
				}
			}
		}, "default level"},
		{"opération absente du niveau par défaut", func(m map[string]any) {
			for _, id := range []string{"ce2", "cm1", "cm2"} {
				delete(path(m, "operations", "division"), id)
			}
		}, "default level"},
		{"poids nul", func(m map[string]any) { firstFamily(m, "addition", "cp")["w"] = 0 }, "weight"},
		{"pas nul", func(m map[string]any) {
			firstFamily(m, "addition", "cp")["a"] = map[string]any{"min": 1, "max": 9, "step": 0}
		}, "step"},
		{"intervalle inversé", func(m map[string]any) {
			firstFamily(m, "addition", "cp")["a"] = map[string]any{"min": 9, "max": 1}
		}, "min > max"},
		{"liste vide", func(m map[string]any) { firstFamily(m, "addition", "cp")["a"] = []any{} }, "empty"},
		{"opérande négatif", func(m map[string]any) { firstFamily(m, "addition", "cp")["a"] = []any{-3} }, "negative"},
		{"diviseur nul", func(m map[string]any) { firstFamily(m, "division", "ce2")["b"] = []any{0, 2} }, "divisor"},
		{"division sans q", func(m map[string]any) {
			f := firstFamily(m, "division", "ce2")
			f["a"] = f["q"]
			delete(f, "q")
		}, "needs q"},
		{"addition avec q", func(m map[string]any) { firstFamily(m, "addition", "cp")["q"] = []any{2} }, "needs a"},
		{"retenue sur une multiplication", func(m map[string]any) { firstFamily(m, "multiplication", "ce1")["carry"] = false }, "carry"},
		{"swap sur une soustraction", func(m map[string]any) { firstFamily(m, "subtraction", "cp")["swap"] = true }, "swap"},
		{"swap sur une division", func(m map[string]any) { firstFamily(m, "division", "ce2")["swap"] = true }, "swap"},
		{"rmax sous rmin", func(m map[string]any) {
			f := firstFamily(m, "addition", "cp")
			f["rmin"], f["rmax"] = 50, 10
		}, "rmax"},
		{"famille infaisable", func(m map[string]any) {
			f := firstFamily(m, "addition", "cp")
			f["a"], f["b"], f["rmax"] = []any{50}, []any{50}, 10
		}, "infeasible"},
		{"champ inconnu (faute de frappe)", func(m map[string]any) { firstFamily(m, "addition", "cp")["rmaxx"] = 10 }, "unknown field"},
		{"libellé vide", func(m map[string]any) { path(m, "operations", "addition", "cp")["label"] = "" }, "label"},
		{"aucune famille", func(m map[string]any) { path(m, "operations", "addition", "cp")["families"] = []any{} }, "no families"},
		{"posée vers un niveau inconnu", func(m map[string]any) { path(m, "posee", "addition")["easy"] = "cm9" }, "posee"},
		{"posée sans difficulté", func(m map[string]any) { delete(path(m, "posee", "addition"), "hard") }, "posee"},
		{"posée en division", func(m map[string]any) {
			path(m, "posee")["division"] = map[string]any{"easy": "cm1", "medium": "cm1", "hard": "cm1"}
		}, "posee"},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			_, err := parseLevels(mutateLevels(t, c.edit))
			if err == nil {
				t.Fatalf("fichier invalide accepté")
			}
			if !strings.Contains(err.Error(), c.want) {
				t.Fatalf("erreur = %q, attendu une mention de %q", err, c.want)
			}
		})
	}
}

func TestHasCarry(t *testing.T) {
	cases := []struct {
		op   string
		a, b int
		want bool
	}{
		{"addition", 32, 4, false},
		{"addition", 47, 8, true},
		{"addition", 234, 60, false},
		{"addition", 746, 80, true},
		{"subtraction", 541, 20, false},
		{"subtraction", 347, 90, true},
		{"subtraction", 765, 200, false},
		{"subtraction", 50, 6, true},
		{"subtraction", 100, 30, true},
		{"subtraction", 9876, 1234, false},
	}
	for _, c := range cases {
		if got := hasCarry(c.op, c.a, c.b); got != c.want {
			t.Errorf("hasCarry(%s, %d, %d) = %v, attendu %v", c.op, c.a, c.b, got, c.want)
		}
	}
}

// operandHas dit si v appartient à l'opérande — seulement pour les tests :
// la production n'a jamais besoin de cette question.
func operandHas(o *operand, v int) bool {
	if o.isRange {
		return v >= o.min && v <= o.max && (v-o.min)%o.step == 0
	}
	for _, x := range o.list {
		if x == v {
			return true
		}
	}
	return false
}

// producibleBy dit si la famille f peut avoir produit la question q.
func producibleBy(op string, f *family, q Question) bool {
	r := q.Answer
	if r < f.Rmin || (f.Rmax != nil && r > *f.Rmax) {
		return false
	}
	if op == "division" {
		return q.B != 0 && q.A == q.Answer*q.B && operandHas(f.Q, q.Answer) && operandHas(f.B, q.B)
	}
	want := map[string]int{"addition": q.A + q.B, "subtraction": q.A - q.B, "multiplication": q.A * q.B}[op]
	if want != r {
		return false
	}
	ordered := operandHas(f.A, q.A) && operandHas(f.B, q.B) && !(f.noCarry() && hasCarry(op, q.A, q.B))
	swapped := f.Swap && operandHas(f.A, q.B) && operandHas(f.B, q.A) && !(f.noCarry() && hasCarry(op, q.B, q.A))
	return ordered || swapped
}

// producibleAt dit si au moins une famille du niveau peut avoir produit q.
func producibleAt(op, level string, q Question) bool {
	for i := range levels.Operations[op][level].Families {
		if producibleBy(op, &levels.Operations[op][level].Families[i], q) {
			return true
		}
	}
	return false
}

// TestLevelFamiliesDrawWithinBounds parcourt TOUTES les familles du fichier,
// quel qu'en soit le nombre : un adulte qui en ajoute une ne doit pas faire
// échouer un test sans rapport avec sa modification.
func TestLevelFamiliesDrawWithinBounds(t *testing.T) {
	rng := rand.New(rand.NewSource(42))
	const draws = 2000
	for _, op := range levelOps {
		for level, cfg := range levels.Operations[op] {
			for i := range cfg.Families {
				f := &cfg.Families[i]
				tries := 0
				for k := 0; k < draws; k++ {
					q, n, ok := drawFamily(rng, op, f)
					tries += n
					if !ok {
						t.Fatalf("%s/%s « %s » : tirage épuisé", op, level, f.Note)
					}
					if !producibleBy(op, f, q) {
						t.Fatalf("%s/%s « %s » : question hors famille %+v", op, level, f.Note, q)
					}
				}
				if rate := float64(draws) / float64(tries); rate < 0.2 {
					t.Errorf("%s/%s « %s » : taux d'acceptation %.0f %%, plancher 20 %%", op, level, f.Note, rate*100)
				}
			}
		}
	}
}

// TestLevelDrawFollowsWeights vérifie le choix pondéré des familles sur une
// table construite pour : deux familles disjointes de poids 3 et 1.
func TestLevelDrawFollowsWeights(t *testing.T) {
	raw := mutateLevels(t, func(m map[string]any) {
		path(m, "operations", "addition", "cp")["families"] = []any{
			map[string]any{"note": "petits", "w": 3, "a": []any{1}, "b": []any{1}},
			map[string]any{"note": "grands", "w": 1, "a": []any{50}, "b": []any{50}},
		}
	})
	tbl, err := parseLevels(raw)
	if err != nil {
		t.Fatal(err)
	}
	rng := rand.New(rand.NewSource(7))
	small := 0
	const n = 8000
	for i := 0; i < n; i++ {
		if tbl.draw(rng, "addition", "cp").Answer == 2 {
			small++
		}
	}
	if got := float64(small) / n; got < 0.72 || got > 0.78 {
		t.Fatalf("part de la famille de poids 3 = %.3f, attendu 0,75 ± 0,03", got)
	}
}
```

- [ ] **Step 3 : vérifier qu'ils échouent**

Run : `go test ./... 2>&1 | head -5`
Attendu : échec de compilation, `undefined: parseLevels` (ainsi que `levels`, `levelOps`, `drawFamily`, `hasCarry`, `operand`, `family`).

- [ ] **Step 4 : écrire `levels.go`**

```go
package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"math/rand"
)

// ============================================================
// NIVEAUX SCOLAIRES — table unique static/levels.json
// Lue ici pour la course de fusées, et par app.js pour le solo : les plages de
// nombres n'existent qu'à un seul endroit. Les deux interpréteurs (drawFamily
// ici, levelDrawFamily dans app.js) doivent garder EXACTEMENT la même
// sémantique, celle du §5.3 du spec des niveaux.
// ============================================================

// defaultLevel remplace un niveau absent à la jonction. Le Service Worker sert
// en cache-first : un ancien bundle encore en cache rejoint sans `level`, et un
// refus le casserait. CE2 est le niveau le plus proche des réglages d'avant les
// niveaux, et le chargement vérifie que les quatre opérations y existent.
const defaultLevel = "ce2"

// maxDrawTries borne le rejet d'un tirage hors bornes. Les tests imposent un
// taux d'acceptation d'au moins 20 % par famille : 100 échecs d'affilée ont une
// probabilité inférieure à 0,8^100.
const maxDrawTries = 100

var levelOps = []string{"addition", "subtraction", "multiplication", "division"}

var poseeDiffs = []string{"easy", "medium", "hard"}

// intner abstrait la source d'aléa. Les tests passent un *rand.Rand à graine
// fixe ; la course passe globalRandSource. Un *rand.Rand partagé ne serait pas
// sûr : deux rooms tirent en parallèle, chacune sous son propre room.mu.
type intner interface{ Intn(n int) int }

type globalRandSource struct{}

func (globalRandSource) Intn(n int) int { return rand.Intn(n) }

// operand est une liste de valeurs ou un intervalle {min, max, step}. Un
// intervalle n'est JAMAIS déplié en liste : certaines familles couvrent près
// d'un million de valeurs.
type operand struct {
	list           []int
	isRange        bool
	min, max, step int
}

func (o *operand) UnmarshalJSON(b []byte) error {
	if bytes.HasPrefix(bytes.TrimSpace(b), []byte("[")) {
		return json.Unmarshal(b, &o.list)
	}
	var r struct {
		Min  *int `json:"min"`
		Max  *int `json:"max"`
		Step *int `json:"step"`
	}
	dec := json.NewDecoder(bytes.NewReader(b))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&r); err != nil {
		return fmt.Errorf("operand %s: %w", b, err)
	}
	if r.Min == nil || r.Max == nil {
		return fmt.Errorf("operand %s: range needs min and max", b)
	}
	o.isRange, o.min, o.max, o.step = true, *r.Min, *r.Max, 1
	if r.Step != nil {
		o.step = *r.Step
	}
	return nil
}

func (o *operand) validate() error {
	if !o.isRange {
		if len(o.list) == 0 {
			return errors.New("empty operand list")
		}
		for _, v := range o.list {
			if v < 0 {
				return fmt.Errorf("negative operand value %d", v)
			}
		}
		return nil
	}
	switch {
	case o.step < 1:
		return fmt.Errorf("step %d < 1", o.step)
	case o.min > o.max:
		return fmt.Errorf("range min > max (%d > %d)", o.min, o.max)
	case o.min < 0:
		return fmt.Errorf("negative operand value %d", o.min)
	}
	return nil
}

// smallest renvoie la plus petite valeur de l'opérande.
func (o *operand) smallest() int {
	if o.isRange {
		return o.min
	}
	m := o.list[0]
	for _, v := range o.list {
		m = min(m, v)
	}
	return m
}

func (o *operand) pick(rng intner) int {
	if o.isRange {
		return o.min + o.step*rng.Intn((o.max-o.min)/o.step+1)
	}
	return o.list[rng.Intn(len(o.list))]
}

type family struct {
	Note  string   `json:"note"`
	W     int      `json:"w"`
	A     *operand `json:"a"`
	Q     *operand `json:"q"`
	B     *operand `json:"b"`
	Rmin  int      `json:"rmin"`
	Rmax  *int     `json:"rmax"`
	Swap  bool     `json:"swap"`
	Carry *bool    `json:"carry"`
}

// noCarry dit si la famille refuse les tirages avec retenue.
func (f *family) noCarry() bool { return f.Carry != nil && !*f.Carry }

type levelCfg struct {
	Label    string   `json:"label"`
	Families []family `json:"families"`
}

type levelTable struct {
	Levels []struct {
		ID   string `json:"id"`
		Name string `json:"name"`
	} `json:"levels"`
	Operations map[string]map[string]levelCfg `json:"operations"`
	Posee      map[string]map[string]string   `json:"posee"`
	rank       map[string]int
}

// levels est chargée au démarrage. Un fichier invalide arrête le serveur
// plutôt que de produire des questions fausses en pleine partie.
var levels *levelTable

func init() {
	raw, err := staticFiles.ReadFile("static/levels.json")
	if err != nil {
		log.Fatalf("static/levels.json illisible : %v", err)
	}
	if levels, err = parseLevels(raw); err != nil {
		log.Fatalf("static/levels.json invalide : %v", err)
	}
}

// parseLevels décode et valide la table. Les champs inconnus sont refusés :
// une faute de frappe comme « rmaxx » serait sinon ignorée en silence.
func parseLevels(raw []byte) (*levelTable, error) {
	var t levelTable
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&t); err != nil {
		return nil, err
	}
	if err := t.validate(); err != nil {
		return nil, err
	}
	return &t, nil
}

func (t *levelTable) validate() error {
	if len(t.Levels) == 0 {
		return errors.New("no levels")
	}
	t.rank = make(map[string]int, len(t.Levels))
	for i, l := range t.Levels {
		if l.ID == "" || l.Name == "" {
			return fmt.Errorf("level %d: empty id or name", i)
		}
		if _, dup := t.rank[l.ID]; dup {
			return fmt.Errorf("duplicate level %q", l.ID)
		}
		t.rank[l.ID] = i
	}
	if !t.knownLevel(defaultLevel) {
		return fmt.Errorf("default level %q missing", defaultLevel)
	}
	for op := range t.Operations {
		if !isLevelOp(op) {
			return fmt.Errorf("unknown operation %q", op)
		}
	}
	// Graine fixe : le contrôle de faisabilité est déterministe, un démarrage
	// ne réussit pas un jour pour échouer le lendemain.
	rng := rand.New(rand.NewSource(1))
	for _, op := range levelOps {
		byLevel := t.Operations[op]
		for id := range byLevel {
			if !t.knownLevel(id) {
				return fmt.Errorf("%s: unknown level %q", op, id)
			}
		}
		if _, ok := byLevel[defaultLevel]; !ok {
			return fmt.Errorf("%s: unavailable at default level %q", op, defaultLevel)
		}
		started := false
		for _, l := range t.Levels {
			cfg, ok := byLevel[l.ID]
			if !ok {
				if started {
					return fmt.Errorf("%s: missing at %s after its first level", op, l.ID)
				}
				continue
			}
			started = true
			if err := cfg.validate(op, rng); err != nil {
				return fmt.Errorf("%s/%s: %w", op, l.ID, err)
			}
		}
	}
	return t.validatePosee()
}

// validatePosee contrôle aussi la partie que seul le front lit : c'est le
// serveur qui embarque le fichier, c'est donc lui qui le garde cohérent.
func (t *levelTable) validatePosee() error {
	for op, diffs := range t.Posee {
		if op != "addition" && op != "subtraction" && op != "multiplication" {
			return fmt.Errorf("posee: unknown operation %q", op)
		}
		if len(diffs) != len(poseeDiffs) {
			return fmt.Errorf("posee %s: want easy, medium and hard", op)
		}
		for _, d := range poseeDiffs {
			id, ok := diffs[d]
			if !ok {
				return fmt.Errorf("posee %s: missing %q", op, d)
			}
			if !t.knownLevel(id) {
				return fmt.Errorf("posee %s/%s: unknown level %q", op, d, id)
			}
		}
	}
	return nil
}

func (c *levelCfg) validate(op string, rng intner) error {
	if c.Label == "" {
		return errors.New("empty label")
	}
	if len(c.Families) == 0 {
		return errors.New("no families")
	}
	for i := range c.Families {
		f := &c.Families[i]
		if err := f.validate(op); err != nil {
			return fmt.Errorf("family %q: %w", f.Note, err)
		}
		// 10 × maxDrawTries essais : une famille à 1 % d'acceptation n'est
		// refusée à tort qu'avec une probabilité de 0,99^1000 ≈ 4·10⁻⁵.
		feasible := false
		for k := 0; k < 10 && !feasible; k++ {
			_, _, feasible = drawFamily(rng, op, f)
		}
		if !feasible {
			return fmt.Errorf("family %q: infeasible, no draw satisfies its bounds", f.Note)
		}
	}
	return nil
}

func (f *family) validate(op string) error {
	switch {
	case f.Note == "":
		return errors.New("empty note")
	case f.W < 1:
		return fmt.Errorf("weight %d < 1", f.W)
	case f.B == nil:
		return errors.New("missing b")
	case op == "division" && (f.Q == nil || f.A != nil):
		return errors.New("division needs q and no a")
	case op != "division" && (f.A == nil || f.Q != nil):
		return errors.New("needs a and no q")
	case f.Carry != nil && op != "addition" && op != "subtraction":
		return errors.New("carry is only allowed on addition and subtraction")
	case f.Swap && op != "addition" && op != "multiplication":
		// En − comme en ÷, l'enfant verrait 7 − 523 pendant qu'on attend la
		// réponse de 523 − 7.
		return errors.New("swap is only allowed on addition and multiplication")
	case f.Rmax != nil && *f.Rmax < f.Rmin:
		return fmt.Errorf("rmax %d < rmin %d", *f.Rmax, f.Rmin)
	}
	for _, o := range []*operand{f.A, f.Q, f.B} {
		if o == nil {
			continue
		}
		if err := o.validate(); err != nil {
			return err
		}
	}
	if op == "division" && f.B.smallest() < 1 {
		return errors.New("divisor must be >= 1")
	}
	return nil
}

func isLevelOp(op string) bool {
	for _, o := range levelOps {
		if o == op {
			return true
		}
	}
	return false
}

func (t *levelTable) knownLevel(id string) bool {
	_, ok := t.rank[id]
	return ok
}

// available dit si l'opération existe au niveau donné.
func (t *levelTable) available(op, level string) bool {
	_, ok := t.Operations[op][level]
	return ok
}

// hasCarry dit si l'opération posée en colonnes produit une retenue : en
// addition, une colonne dont la somme atteint 10 ; en soustraction, une colonne
// où le chiffre de a est inférieur à celui de b.
func hasCarry(op string, a, b int) bool {
	for a > 0 || b > 0 {
		da, db := a%10, b%10
		if op == "addition" && da+db >= 10 {
			return true
		}
		if op == "subtraction" && da < db {
			return true
		}
		a, b = a/10, b/10
	}
	return false
}

// drawFamily applique le §5.3 à une famille : tirage, calcul, rejet. Il
// renvoie aussi le nombre d'essais consommés, dont les tests tirent le taux
// d'acceptation, et faux quand maxDrawTries tirages ont tous été rejetés.
func drawFamily(rng intner, op string, f *family) (Question, int, bool) {
	var q Question
	for i := 1; i <= maxDrawTries; i++ {
		b := f.B.pick(rng)
		var a, r int
		switch op {
		case "division":
			r = f.Q.pick(rng)
			a = r * b
		case "addition":
			a = f.A.pick(rng)
			r = a + b
		case "subtraction":
			a = f.A.pick(rng)
			r = a - b
		default:
			a = f.A.pick(rng)
			r = a * b
		}
		q = Question{A: a, B: b, Answer: r}
		if r < f.Rmin || (f.Rmax != nil && r > *f.Rmax) || (f.noCarry() && hasCarry(op, a, b)) {
			continue
		}
		if f.Swap && rng.Intn(2) == 0 {
			q.A, q.B = q.B, q.A
		}
		return q, i, true
	}
	return q, maxDrawTries, false
}

// pickFamily choisit une famille avec une probabilité w / Σw.
func pickFamily(rng intner, fams []family) *family {
	total := 0
	for i := range fams {
		total += fams[i].W
	}
	x := rng.Intn(total)
	for i := range fams {
		if x < fams[i].W {
			return &fams[i]
		}
		x -= fams[i].W
	}
	return &fams[len(fams)-1]
}

// draw tire une question de l'opération op au niveau level, supposés valides.
// Après maxDrawTries rejets — impossible avec un fichier validé par les tests —
// le dernier tirage est gardé et journalisé.
func (t *levelTable) draw(rng intner, op, level string) Question {
	f := pickFamily(rng, t.Operations[op][level].Families)
	q, _, ok := drawFamily(rng, op, f)
	if !ok {
		log.Printf("[LEVELS] tirage épuisé : %s/%s « %s »", op, level, f.Note)
	}
	return q
}
```

- [ ] **Step 5 : vérifier que les tests passent**

Run : `gofmt -l . ; go vet ./... && go test -race -count=1 -run 'Levels|HasCarry|LevelFamilies|LevelDraw' ./...`
Attendu : rien sur `gofmt` ni `go vet`, puis `ok  chronomaths`.

Le cas « niveau par défaut absent » coupe la liste à `cp` et `ce1` et retire les niveaux suivants des opérations. Le refus doit venir de `default level "ce2" missing`, la première règle rencontrée — d'où la sous-chaîne `default level`.

- [ ] **Step 6 : vérifier que toute la suite passe encore**

Run : `go test -race -count=1 ./...`
Attendu : `ok  chronomaths`. `race.go` n'est pas encore modifié, ses générateurs codés en dur cohabitent avec la table jusqu'à la tâche 2.

- [ ] **Step 7 : commit**

```bash
git add static/levels.json levels.go levels_test.go
git commit -m "feat: table des niveaux du CP au CM2, chargement et tirage cote Go" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

> ⚠️ `static/levels.json` est un fichier de `static/`, mais il n'est encore lu par aucun client : le bump de `CACHE_NAME` vient avec la tâche 3, qui le met dans le precache.

---

### Task 2 : la course de fusées à handicap

**Files :**
- Modify : `session.go` (interfaces, `Player`, `JoinData`, `join`, `handleJoinHTTP`)
- Modify : `race.go` (`Variant`, `Level`, `Start`, `Action`, `StartMsg`, générateurs)
- Create : `race_test.go`

**Interfaces :**
- Consumes : `levels`, `defaultLevel`, `levels.knownLevel`, `levels.available`, `levels.draw`, `globalRandSource` (tâche 1) ; `producibleAt` (helper de test de la tâche 1).
- Produces :
  - `type LevelGame interface { Level(variant, level string) (string, error) }` ;
  - `Player.Level string` ;
  - `JoinData.Level string` (JSON `level`, optionnel) ;
  - `func joinLevel(gameName, variant, level, name string) (*Player, *Room, error)` ;
  - `StartMsg.OpponentLevel string` (JSON `opponentLevel`) ;
  - `func generateQuestion(op, level string) Question`.

- [ ] **Step 1 : écrire les tests qui échouent — `race_test.go`**

```go
package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRaceLevelDefaultsToCE2(t *testing.T) {
	resetHub()
	p, _, err := joinLevel("race", "addition", "", "Ludo")
	if err != nil {
		t.Fatal(err)
	}
	if p.Level != defaultLevel {
		t.Fatalf("Level = %q, attendu %q", p.Level, defaultLevel)
	}
}

func TestRaceLevelRejectsUnknownOrUnavailable(t *testing.T) {
	cases := []struct{ op, level string }{
		{"addition", "cm9"},     // niveau inconnu
		{"addition", "CP"},      // la casse compte
		{"multiplication", "cp"}, // × dès le CE1
		{"division", "cp"},       // ÷ dès le CE2
		{"division", "ce1"},
	}
	for _, c := range cases {
		resetHub()
		if _, _, err := joinLevel("race", c.op, c.level, "Ludo"); err == nil {
			t.Errorf("%s au niveau %q accepté", c.op, c.level)
		}
		if len(players) != 0 || len(waitingRooms) != 0 {
			t.Errorf("%s/%s : un join refusé a laissé des traces", c.op, c.level)
		}
	}
}

// TestOtherGamesIgnoreLevel : le niveau n'a de sens que pour la course. La
// session le porte sans l'interpréter, et un jeu qui n'implémente pas
// LevelGame ne doit jamais refuser une jonction à cause de lui.
func TestOtherGamesIgnoreLevel(t *testing.T) {
	resetHub()
	p, _, err := joinLevel("connect4", "", "cm9", "Ludo")
	if err != nil {
		t.Fatalf("connect4 refuse un niveau qu'il n'utilise pas : %v", err)
	}
	if p.Level != "" {
		t.Fatalf("Level = %q, attendu vide hors de la course", p.Level)
	}
}

// joinRaceLevels apparie une CP et une CM2 sur une course d'additions.
func joinRaceLevels(t *testing.T) (*Player, *Player, *Room) {
	t.Helper()
	resetHub()
	cp, _, err := joinLevel("race", "addition", "cp", "Léa")
	if err != nil {
		t.Fatal(err)
	}
	expectEvent(t, cp, "waiting")
	cm2, r, err := joinLevel("race", "addition", "cm2", "Anne")
	if err != nil {
		t.Fatal(err)
	}
	return cp, cm2, r
}

func TestRaceStartSendsOpponentLevel(t *testing.T) {
	cp, cm2, _ := joinRaceLevels(t)
	for _, c := range []struct {
		p    *Player
		want string
	}{{cp, "cm2"}, {cm2, "cp"}} {
		var msg struct {
			OpponentLevel string `json:"opponentLevel"`
		}
		json.Unmarshal(expectEvent(t, c.p, "start"), &msg)
		if msg.OpponentLevel != c.want {
			t.Errorf("%s : opponentLevel = %q, attendu %q", c.p.Name, msg.OpponentLevel, c.want)
		}
	}
}

// TestRaceHandicapEachPlayerAtOwnLevel : chacune reçoit, au départ comme après
// chaque réponse, des questions de SON niveau. Les réponses sont volontairement
// fausses : le score reste à 0, la partie ne se termine jamais, et chaque coup
// tire une nouvelle question.
func TestRaceHandicapEachPlayerAtOwnLevel(t *testing.T) {
	cp, cm2, r := joinRaceLevels(t)
	beyondCP := false
	check := func(p *Player, level string) {
		t.Helper()
		q := p.State.(*raceState).Question
		if !producibleAt("addition", level, q) {
			t.Fatalf("%s (%s) a reçu %+v, que son niveau ne produit pas", p.Name, level, q)
		}
		if level == "cm2" && !producibleAt("addition", "cp", q) {
			beyondCP = true
		}
	}
	check(cp, "cp")
	check(cm2, "cm2")
	for i := 0; i < 60; i++ {
		act(t, r, cp, map[string]int{"answer": raceAnswer(t, cp) + 1})
		act(t, r, cm2, map[string]int{"answer": raceAnswer(t, cm2) + 1})
		check(cp, "cp")
		check(cm2, "cm2")
	}
	if !beyondCP {
		t.Fatal("en 61 questions, la CM2 n'a rien reçu qu'une CP n'aurait pu recevoir : le handicap ne joue pas")
	}
}

// TestRaceDoesNotRepeatPreviousQuestion : la question suivante n'est jamais
// celle qu'on vient de voir, tant que le niveau offre autre chose.
func TestRaceDoesNotRepeatPreviousQuestion(t *testing.T) {
	cp, _, r := joinRaceLevels(t)
	for i := 0; i < 200; i++ {
		before := cp.State.(*raceState).Question
		act(t, r, cp, map[string]int{"answer": before.Answer + 1})
		if after := cp.State.(*raceState).Question; after == before {
			t.Fatalf("question reposée deux fois de suite : %+v", after)
		}
	}
}

// TestHandleJoinHTTPLevel passe par le vrai handler HTTP.
func TestHandleJoinHTTPLevel(t *testing.T) {
	cases := []struct {
		body string
		want int
	}{
		// Ancien bundle servi par le cache du Service Worker : pas de level.
		{`{"game":"race","operation":"division","name":"X"}`, http.StatusOK},
		{`{"game":"race","operation":"addition","level":"cp","name":"X"}`, http.StatusOK},
		{`{"game":"race","operation":"addition","level":"cm9","name":"X"}`, http.StatusBadRequest},
		{`{"game":"race","operation":"division","level":"cp","name":"X"}`, http.StatusBadRequest},
	}
	for _, c := range cases {
		resetHub()
		req := httptest.NewRequest(http.MethodPost, "/api/join", strings.NewReader(c.body))
		rec := httptest.NewRecorder()
		handleJoinHTTP(rec, req)
		if rec.Code != c.want {
			t.Errorf("body=%s : status = %d, attendu %d", c.body, rec.Code, c.want)
		}
	}
}
```

- [ ] **Step 2 : vérifier qu'ils échouent**

Run : `go test ./... 2>&1 | head -5`
Attendu : échec de compilation, `undefined: joinLevel` et `p.Level undefined`.

- [ ] **Step 3 : `session.go` — l'interface et les champs**

Ajouter après `VariantGame` :

```go
// LevelGame est implémentée par les jeux qui adaptent leurs questions au
// niveau scolaire de chaque joueuse (la course de fusées). Level valide le
// niveau demandé pour la variante déjà résolue et retourne le niveau retenu.
// La session porte ce niveau sur la joueuse sans jamais l'interpréter.
type LevelGame interface {
	Level(variant, level string) (string, error)
}
```

Dans `Player`, après `Name` :

```go
	Level        string // niveau scolaire retenu par le jeu (LevelGame), vide sinon
```

Dans `JoinData`, après `Operation` :

```go
	// Level est optionnel : un ancien bundle encore servi par le cache du
	// Service Worker ne l'envoie pas, le jeu applique alors son défaut.
	Level string `json:"level"`
```

- [ ] **Step 4 : `session.go` — `join` devient `joinLevel`**

Remplacer l'en-tête de `join` et la création du joueur :

```go
// join apparie une joueuse sans niveau scolaire : la course retient alors son
// niveau par défaut, les autres jeux n'en ont pas l'usage.
func join(gameName, variant, name string) (*Player, *Room, error) {
	return joinLevel(gameName, variant, "", name)
}

// joinLevel crée une joueuse et l'apparie. La première arrivée attend, la
// seconde démarre la partie. globalMu est relâché avant tout appel au jeu.
func joinLevel(gameName, variant, level, name string) (*Player, *Room, error) {
	key, resolved, g, err := resolveKey(gameName, variant)
	if err != nil {
		return nil, nil, err
	}

	resolvedLevel := ""
	if lg, ok := g.(LevelGame); ok {
		if resolvedLevel, err = lg.Level(resolved, level); err != nil {
			return nil, nil, err
		}
	}

	p := &Player{
		ID:     generatePlayerID(),
		Name:   sanitizeName(name),
		Level:  resolvedLevel,
		events: make(chan []byte, 16),
		done:   make(chan struct{}),
	}
```

Le reste du corps de l'ancienne fonction `join` est inchangé.

Dans `handleJoinHTTP`, remplacer `p, _, err := join(d.Game, d.Operation, d.Name)` par :

```go
	p, _, err := joinLevel(d.Game, d.Operation, d.Level, d.Name)
```

- [ ] **Step 5 : `race.go` — variante et niveau sur la table**

Supprimer `validOperations`. Remplacer `Variant` et ajouter `Level` :

```go
// Variant : une file d'attente par opération. Le niveau, lui, n'entre pas dans
// la clé : une CP et une CM2 font la même course, chacune à son niveau.
func (raceGame) Variant(op string) (string, error) {
	if _, ok := levels.Operations[op]; !ok {
		return "", fmt.Errorf("unknown operation %q", op)
	}
	return op, nil
}

// Level retient le niveau de la joueuse. Absent, il devient defaultLevel : un
// ancien bundle encore servi par le cache du Service Worker ne l'envoie pas, et
// un refus le casserait. Inconnu, ou sans l'opération demandée, il est refusé :
// l'interface grise déjà ces cas, seul un client modifié les envoie.
func (raceGame) Level(op, level string) (string, error) {
	if level == "" {
		level = defaultLevel
	}
	if !levels.knownLevel(level) {
		return "", fmt.Errorf("unknown level %q", level)
	}
	if !levels.available(op, level) {
		return "", fmt.Errorf("operation %q not available at level %q", op, level)
	}
	return level, nil
}
```

- [ ] **Step 6 : `race.go` — une question par joueuse**

Dans `StartMsg`, après `Opponent` :

```go
	// OpponentLevel est l'identifiant du niveau de l'adversaire. Le client en
	// tire le nom affiché depuis levels.json : rien de ce qu'envoie l'autre
	// joueuse n'est affiché tel quel.
	OpponentLevel string `json:"opponentLevel"`
```

Remplacer `Start` :

```go
func (raceGame) Start(r *Room) {
	// Une première question PAR joueuse, à son niveau : c'est la course à
	// handicap. Avant les niveaux, une seule question servait aux deux.
	for _, p := range r.Players {
		p.State = &raceState{Question: generateQuestion(r.Variant, p.Level)}
	}
	for _, p := range r.Players {
		opp := r.Opponent(p)
		sendEvent(p, "start", StartMsg{
			You:           p.Name,
			Opponent:      opp.Name,
			OpponentLevel: opp.Level,
			Question:      p.State.(*raceState).Question,
		})
	}
}
```

Dans `Action`, remplacer `next := generateQuestion(r.Variant)` par :

```go
	next := nextQuestion(r.Variant, p.Level, me.Question)
```

- [ ] **Step 7 : `race.go` — remplacer les générateurs codés en dur**

Supprimer tout le bloc « GÉNÉRATION DES QUESTIONS » : `generateQuestion(operation string)`, `generateMultiplicationQuestion`, `generateAdditionQuestion`, `generateSubtractionQuestion`, `generateDivisionQuestion`. Le remplacer par :

```go
// ============================================================
// GÉNÉRATION DES QUESTIONS — via la table des niveaux (levels.go)
// ============================================================

// generateQuestion tire une question de l'opération au niveau de la joueuse.
func generateQuestion(op, level string) Question {
	return levels.draw(globalRandSource{}, op, level)
}

// nextQuestion évite de reposer la question qu'on vient de voir, tant que le
// niveau offre autre chose.
func nextQuestion(op, level string, prev Question) Question {
	q := generateQuestion(op, level)
	for i := 0; i < 20 && q == prev; i++ {
		q = generateQuestion(op, level)
	}
	return q
}
```

Retirer `"math/rand"` des imports de `race.go`, qui ne l'utilise plus.

- [ ] **Step 8 : vérifier que tout passe**

Run : `gofmt -l . ; go vet ./... && go test -race -count=1 ./...`
Attendu : rien sur `gofmt` ni `go vet`, puis `ok  chronomaths`. Les tests existants de la course passent sans modification : `join` sans niveau donne `ce2`, et les additions y existent.

- [ ] **Step 9 : commit**

```bash
git add session.go race.go race_test.go
git commit -m "feat: course de fusees a handicap, chacune a son niveau" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 3 : l'interpréteur JS et la génération du solo

**Files :**
- Modify : `static/app.js` (configuration, section « GÉNÉRATION DE QUESTIONS »)
- Modify : `static/index.html` (identifiant du sous-titre de l'accueil)
- Modify : `static/sw.js`

**Interfaces :**
- Consumes : la structure de `static/levels.json` (tâche 1) ; `randInt(min, max)` (`app.js`, inclusif des deux bornes).
- Produces :
  - `let levelsData` — `null` tant que la table n'est pas chargée ;
  - `async function loadLevels()` ;
  - `function levelDraw(op, level)` → `{a, b, answer}` ;
  - `function generateLevelQuestions(op, level, count)` ;
  - `config.level` — `null` ou un identifiant de niveau.

- [ ] **Step 1 : `config.level`**

Dans `const config`, après `operation` :

```js
    level: null // 'cp' | 'ce1' | 'ce2' | 'cm1' | 'cm2' ; null tant qu'aucun niveau n'est choisi
```

(ajouter la virgule après la ligne `operation`).

- [ ] **Step 2 : remplacer les quatre générateurs**

Supprimer `generateMultiplicationQuestions`, `generateAdditionQuestions`, `generateSubtractionQuestions`, `generateDivisionQuestions` et `generateQuestions`. Les générateurs de révision (`generateTableQuestions`, `generateNumberQuestions`, `generateSubtractionNumberQuestions`, `generateDivisionTableQuestions`) restent. À la place des fonctions supprimées :

```js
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
```

`onLevelsLoaded` est définie par la tâche 4. Pour que la tâche 3 se vérifie seule, ajouter provisoirement, juste après `loadLevels` :

```js
function onLevelsLoaded() {}
```

La tâche 4 remplace cette définition.

- [ ] **Step 3 : lancer le chargement**

Dans `static/index.html`, donner un identifiant au sous-titre de l'accueil, que `loadLevels` utilise en cas d'échec : remplacer `<p class="subtitle">Que veux-tu travailler ?</p>` par `<p id="home-subtitle" class="subtitle">Que veux-tu travailler ?</p>`.

Tout à la fin de `static/app.js` :

```js
loadLevels();
```

- [ ] **Step 4 : `static/sw.js`**

Ajouter `'/levels.json'` à `STATIC_ASSETS`, après `'/battleship.js'`, et passer `CACHE_NAME` de `chronomaths-v18` à `chronomaths-v19`.

- [ ] **Step 5 : vérifier l'interpréteur JS dans le navigateur**

Redémarrer `go run .`, ouvrir `http://localhost:8080`, désenregistrer le Service Worker et purger les caches. En console :

```js
(() => {
  const has = (spec, v) => Array.isArray(spec) ? spec.includes(v)
    : v >= spec.min && v <= spec.max && (v - spec.min) % (spec.step || 1) === 0;
  const fits = (op, f, q) => {
    const r = q.answer;
    if (r < (f.rmin || 0) || (f.rmax !== undefined && r > f.rmax)) return false;
    if (op === 'division') return q.a === r * q.b && has(f.q, r) && has(f.b, q.b);
    const want = op === 'addition' ? q.a + q.b : op === 'subtraction' ? q.a - q.b : q.a * q.b;
    if (want !== r) return false;
    const ok = (a, b) => has(f.a, a) && has(f.b, b) && !(f.carry === false && levelHasCarry(op, a, b));
    return ok(q.a, q.b) || (f.swap === true && ok(q.b, q.a));
  };
  const report = [];
  for (const [op, byLevel] of Object.entries(levelsData.operations)) {
    for (const [level, cfg] of Object.entries(byLevel)) {
      let bad = 0;
      for (let i = 0; i < 2000; i++) {
        const q = levelDraw(op, level);
        if (!cfg.families.some(f => fits(op, f, q))) bad++;
      }
      report.push(`${op}/${level}: ${bad} hors famille`);
    }
  }
  return report.join('\n');
})()
```

Attendu : une ligne par couple opération-niveau du fichier (17 aujourd'hui), toutes à `0 hors famille`. Puis vérifier qu'une série ne contient pas de doublon quand c'est possible :

```js
(() => { const s = generateLevelQuestions('multiplication', 'ce1', 24); return new Set(s.map(q => `${q.a},${q.b}`)).size; })()
```

Attendu : `24`.

- [ ] **Step 6 : commit**

```bash
git add static/app.js static/index.html static/sw.js
git commit -m "feat: interpreteur JS de la table des niveaux pour le solo" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 4 : le sélecteur de niveau, les cartes, les modes et les posées

**Files :**
- Modify : `static/index.html` (accueil)
- Modify : `static/app.js` (sélecteur, cartes, `updateModesScreen`, `generatePosee`)
- Modify : `static/style.css`
- Modify : `static/sw.js` (bump)

**Interfaces :**
- Consumes : `levelsData`, `config.level`, `onLevelsLoaded` (tâche 3).
- Produces :
  - `function levelName(id)` → nom affiché, `''` si inconnu ;
  - `function levelReached(min)` → le niveau choisi atteint-il `min` ? ;
  - `function selectLevel(id)` ;
  - `function updateOperationCards()`.

- [ ] **Step 1 : `static/index.html` — l'accueil**

Juste après `<p id="home-subtitle" class="subtitle">Que veux-tu travailler ?</p>` (posé par la tâche 3), ajouter :

```html
            <div class="level-picker">
                <span id="level-picker-label" class="level-picker-label">Je suis en :</span>
                <!-- Pastilles générées depuis levels.json par renderLevelPicker. Classe
                     dédiée .level-btn : ne jamais réutiliser .operation-card. -->
                <div id="level-options" class="level-options" role="radiogroup" aria-labelledby="level-picker-label"></div>
            </div>
```

Sur chacun des quatre `<button class="operation-card …">`, ajouter l'attribut `disabled` : les cartes restent inactives tant que `levels.json` n'est pas chargé. Vider les quatre `<span class="operation-desc">…</span>` : leur texte vient désormais du niveau.

- [ ] **Step 2 : `static/app.js` — helpers de niveau et sélecteur**

Remplacer la définition provisoire `function onLevelsLoaded() {}` de la tâche 3 par :

```js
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
```

- [ ] **Step 3 : `updateModesScreen` — niveau dans le titre et posées**

Dans `updateModesScreen`, remplacer :

```js
    document.getElementById('modes-title-text').textContent = l.title;
```

par :

```js
    document.getElementById('modes-title-text').textContent = `${l.title} · ${levelName(config.level)}`;
```

Puis remplacer le bloc qui commence par `if (poseeDetails[op]) {` et finit à son accolade fermante par :

```js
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
```

La description du bouton (`posee-btn-desc`) est posée plus haut dans la même fonction, à partir de `poseeLabels`. Le bloc ci-dessus ne la remplace que quand le bouton est grisé, d'où l'ordre : il doit rester **après** le bloc `poseeLabels`.

- [ ] **Step 4 : `generatePosee` — addition facile plafonnée à 100**

Dans la branche `// addition`, cas `diff === 'easy'`, remplacer les deux lignes de tirage par :

```js
            // Somme plafonnée à 100 : au-delà, un CP ne sait pas lire le
            // résultat. 47 + 38 reste l'exemple affiché.
            poseeState.a = randInt(10, 90);
            poseeState.b = randInt(10, 100 - poseeState.a);
```

- [ ] **Step 5 : `static/style.css` — sélecteur et états grisés**

Après le bloc `.operation-desc` :

```css
/* ============================================================
   SÉLECTEUR DE NIVEAU
   Classe dédiée .level-btn : ne jamais réutiliser .operation-card, branchée
   globalement sur config.operation.
   ============================================================ */
.level-picker {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 0.5rem;
    margin-bottom: 1.25rem;
}

.level-picker-label {
    font-weight: 600;
    color: var(--text-light);
}

.level-options {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 0.4rem;
}

.level-btn {
    min-width: 44px;
    min-height: 44px;
    padding: 0.4rem 0.7rem;
    border: 2px solid var(--primary);
    border-radius: 0.75rem;
    background: white;
    color: var(--text);
    font-size: 1rem;
    font-weight: 700;
    cursor: pointer;
    touch-action: manipulation;
}

.level-btn[aria-checked="true"] {
    background: var(--primary);
    color: white;
}

.level-btn:focus-visible {
    outline: 3px solid var(--primary-dark);
    outline-offset: 2px;
}

/* Opération, difficulté ou posée pas encore au programme du niveau choisi. */
.operation-card:disabled,
.mode-btn:disabled,
.multi-btn:disabled {
    opacity: 0.45;
    filter: grayscale(0.6);
    cursor: default;
}

.operation-card:disabled:active {
    transform: none;
}
```

Dans le bloc `@media (hover: hover) and (pointer: fine)`, garder le survol loin des boutons désactivés : remplacer `.mode-btn:hover` par `.mode-btn:not(:disabled):hover`, `.multi-btn:hover` par `.multi-btn:not(:disabled):hover`, et chacun de `.op-multiply:hover`, `.op-add:hover`, `.op-subtract:hover`, `.op-divide:hover` par sa forme `:not(:disabled):hover`, par exemple `.op-add:not(:disabled):hover`.

- [ ] **Step 6 : bump du Service Worker**

`CACHE_NAME` passe de `chronomaths-v19` à `chronomaths-v20`.

- [ ] **Step 7 : vérifier dans le navigateur**

Redémarrer `go run .`, purger le Service Worker et les caches, puis :

1. **Première visite** (exécuter `localStorage.removeItem('chronomaths-level')` puis recharger) : aucune pastille cochée, sous-titre « Choisis d'abord ta classe », les quatre cartes inactives.
2. **CP** : `+` et `−` actives avec « Jusqu'à 100 » ; `×` grisée « dès le CE1 » ; `÷` grisée « dès le CE2 ».
3. **CE1** : `×` active, « Tables, × 10 » ; `÷` grisée « dès le CE2 ». **CE2** : les quatre actives.
4. **Mémoire** : choisir CM1, recharger, CM1 est coché.
5. **Niveau mémorisé inconnu** (Review Focus 1) : `localStorage.setItem('chronomaths-level', 'cm9')`, recharger, aucune pastille cochée, aucune erreur en console.
6. **localStorage indisponible** (Review Focus 5) : en console, `Object.defineProperty(window, 'localStorage', { get() { throw new Error('privé'); } })`, puis appeler `onLevelsLoaded()` et `selectLevel('ce1')` : aucune exception, CE1 est coché.
7. **Cartes inactives avant chargement** (Review Focus 4) : en console, `document.querySelectorAll('.operation-card:disabled').length` lu **avant** `loadLevels()` — vérifier dans le HTML servi (`curl -s localhost:8080 | grep -c 'operation-card.*disabled'`) : `4`.
8. **Clavier** : tabuler jusqu'aux pastilles, flèche droite, le choix avance et le focus suit.
9. **Écran des modes** : titre « Additions · CE1 ».
10. **Posées** : au CP, « Soustractions posées » grisé « dès le CE1 », « Multiplications posées » grisé « dès le CE2 » ; additions posées au CP : Facile ouvert, Moyen « dès le CE1 », Difficile « dès le CE2 » ; multiplications posées au CE2 : Difficile « dès le CM1 ».
11. **Addition posée facile** : 20 tirages en console, `generatePosee()` avec `config.operation = 'addition'; poseeState.difficulty = 'easy'`, la somme `poseeState.a + poseeState.b` ne dépasse jamais 100.
12. **320 px** : les cinq pastilles tiennent sur une seule ligne (`document.getElementById('level-options').getBoundingClientRect().height` inférieur à 50). Sinon, ajouter dans le bloc `@media (max-width: 480px)` existant de `style.css` : `.level-btn { padding: 0.4rem 0.45rem; }`, puis remesurer.

- [ ] **Step 8 : commit**

```bash
git add static/index.html static/app.js static/style.css static/sw.js
git commit -m "feat: selecteur de niveau, cartes et posees selon le niveau" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 5 : la course côté front et l'affichage des grands nombres

**Files :**
- Modify : `static/app.js` (`sessionJoin`, `joinRace`, course, `showQuestion`, `checkAnswer`, `endGame`)
- Modify : `static/style.css`
- Modify : `static/sw.js` (bump)

**Interfaces :**
- Consumes : `levelName(id)` (tâche 4) ; `StartMsg.opponentLevel` (tâche 2).
- Produces : `function formatNumber(n)` ; `function markLongQuestion(container, a, b)`.

- [ ] **Step 1 : `sessionJoin` transmet le niveau**

Signature : `async function sessionJoin({ game, operation, level, name, on, onLost, onError })`. Corps de la requête :

```js
            body: JSON.stringify({ game, name, operation, level })
```

Le Puissance 4 et la bataille navale ne passent ni `operation` ni `level` : `JSON.stringify` omet les clés `undefined`, leur requête ne change pas.

- [ ] **Step 2 : `joinRace` envoie le niveau et garde celui de l'adversaire**

Dans `const multi`, ajouter `opponentLevel: ''`. Dans `joinRace`, après `operation: config.operation,` :

```js
        level: config.level,
```

et dans le handler `start`, après `multi.opponentName = msg.opponent;` :

```js
                multi.opponentLevel = msg.opponentLevel || '';
```

- [ ] **Step 3 : formatage et questions longues**

Après `randInt` en haut de `app.js` :

```js
// formatNumber écrit un nombre à la française (720 163), comme le programme.
// Sans séparateur, une enfant de CM ne lit pas un nombre à six chiffres.
function formatNumber(n) {
    return n.toLocaleString('fr-FR');
}

// markLongQuestion passe la question en police réduite quand ses deux
// opérandes dépassent 12 caractères à eux deux : au-delà, elle ne tient plus
// sur une ligne à 320 px en 3rem. Seuil mesuré à la tâche 5, étape 6.
function markLongQuestion(container, a, b) {
    container.classList.toggle('question-long', formatNumber(a).length + formatNumber(b).length > 12);
}

// raceLaneName affiche « Léa · CP ». Un identifiant inconnu — levels.json en
// cache plus ancien que le serveur — laisse le prénom seul.
function raceLaneName(name, levelId) {
    const level = levelName(levelId);
    return level ? `${name} · ${level}` : name;
}
```

- [ ] **Step 4 : appliquer le formatage**

`showQuestion` :

```js
    elements.num1.textContent = formatNumber(question.a);
    elements.num2.textContent = formatNumber(question.b);
    markLongQuestion(elements.num1.parentElement, question.a, question.b);
```

`checkAnswer`, branche erronée :

```js
        elements.feedback.textContent = `${formatNumber(question.a)} ${op} ${formatNumber(question.b)} = ${formatNumber(question.answer)}`;
```

`endGame`, liste des erreurs :

```js
            span.textContent = `${formatNumber(e.question.a)} ${op} ${formatNumber(e.question.b)} = ${formatNumber(e.question.answer)}`;
```

`startMultiRace` :

```js
    multiEl.player1Name.textContent = raceLaneName(multi.playerName, config.level);
    multiEl.player2Name.textContent = raceLaneName(multi.opponentName, multi.opponentLevel);
```

et, pour la question :

```js
    multiEl.multiNum1.textContent = formatNumber(msg.question.a);
    multiEl.multiNum2.textContent = formatNumber(msg.question.b);
    markLongQuestion(multiEl.multiNum1.parentElement, msg.question.a, msg.question.b);
```

`handleScoreUpdate` :

```js
        feedbackEl.textContent = `-3 ! La réponse était ${formatNumber(msg.correctAnswer)}`;
```

et

```js
    multiEl.multiNum1.textContent = formatNumber(msg.question.a);
    multiEl.multiNum2.textContent = formatNumber(msg.question.b);
    markLongQuestion(multiEl.multiNum1.parentElement, msg.question.a, msg.question.b);
```

- [ ] **Step 5 : `static/style.css` — questions longues**

Après le bloc `.operator` de l'écran de jeu :

```css
/* Questions longues du CM2 (millions) : sans cette réduction, « 8 999 000 +
   5 000 000 = ? » passe à la ligne à 320 px. La classe est posée par
   markLongQuestion (app.js) ; spécificité (0,2,0), elle l'emporte sur les
   tailles des media queries. */
.question-long .number {
    font-size: 2rem;
}

.question-long .operator,
.question-long .equals {
    font-size: 1.6rem;
}
```

Puis `CACHE_NAME` passe de `chronomaths-v20` à `chronomaths-v21`.

- [ ] **Step 6 : mesurer à 320 px** (Review Focus 3)

Redémarrer `go run .`, purger, viewport 320 × 720. Au CM2, lancer un Sprint en addition — **l'écran de jeu doit être affiché** : sur un écran masqué, tous les éléments sont à `top = 0` et la mesure dirait « une ligne » pour une mauvaise raison. Puis en console :

```js
(() => {
  // Témoins : aucune question de plus de deux chiffres n'existait avant les
  // niveaux, d'où les cas du CE2 et du CM1 en plus de ceux du CM2.
  const temoins = [[47, 8], [9950, 39], [99999, 39], [720163, 19], [999016, 99], [9000, 9000], [8999000, 5000000]];
  const box = elements.num1.parentElement;
  if (!box.offsetParent) return 'écran de jeu masqué : la mesure ne vaut rien';
  return temoins.map(([a, b]) => {
    elements.num1.textContent = formatNumber(a);
    elements.num2.textContent = formatNumber(b);
    markLongQuestion(box, a, b);
    const tops = [...box.children].map(c => Math.round(c.getBoundingClientRect().top));
    return `${a} + ${b} : long=${box.classList.contains('question-long')} uneLigne=${new Set(tops).size === 1} defilH=${document.documentElement.scrollWidth > innerWidth}`;
  }).join('\n');
})()
```

Attendu pour chaque témoin : `uneLigne=true`, `defilH=false`, et `long=false` pour `47 + 8`. Si un témoin casse encore la ligne, ajuster le seuil de `markLongQuestion` (12) et la taille de `.question-long .number` (2rem, sans descendre sous 1.6rem, en dessous de quoi les chiffres deviennent difficiles à lire pour une enfant), remesurer, puis reporter les valeurs retenues dans le commentaire de `markLongQuestion` et dans celui de `.question-long`. Refaire la même mesure sur l'écran de course, avec `multiEl.multiNum1`.

- [ ] **Step 7 : course réelle à deux onglets** (Review Focus 2)

Deux onglets : Léa au CP, Anne au CM2, toutes deux en additions.

- les deux pistes affichent « Léa · CP » et « Anne · CM2 », dans le bon sens chez chacune ;
- en console de l'onglet CP, `multiEl.multiNum1.textContent` reste dans le champ ≤ 100 pendant 10 réponses, et l'onglet CM2 reçoit des nombres à plusieurs chiffres ;
- **identifiant de niveau inconnu** : en console, `raceLaneName('Anne', 'cm9')` renvoie `'Anne'` sans erreur.

- [ ] **Step 8 : commit**

```bash
git add static/app.js static/style.css static/sw.js
git commit -m "feat: course a handicap cote front, grands nombres a la francaise" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```

---

### Task 6 : documentation et audits

**Files :**
- Modify : `README.md`
- Modify : `CLAUDE.md`

- [ ] **Step 1 : `README.md`**

- Ligne 3 : « destinée aux élèves de CM1 » devient « destinée aux élèves de l'école primaire, du CP au CM2 ».
- Avant la sous-section « Choix de l'opération », ajouter :

```markdown
### Choix du niveau

Sur l'accueil, l'enfant choisit sa classe : **CP, CE1, CE2, CM1 ou CM2**. Les calculs suivent le programme officiel de son année (programmes de 2024 pour le cycle 2, de 2025 pour le cycle 3) : nombres jusqu'à 100 au CP, 1 000 au CE1, 10 000 au CE2, puis les grands nombres au CM. Une opération qui n'est pas encore au programme est grisée — « dès le CE1 » pour la multiplication, « dès le CE2 » pour la division.

Le dernier niveau choisi est retenu par l'appareil et présélectionné à la visite suivante : un clic suffit pour en changer, ce qui convient aussi à une tablette partagée entre frères et sœurs. Les opérations posées suivent le même principe, chaque difficulté ouvrant à partir de son niveau.

Pour l'instant, tous les calculs portent sur des nombres entiers. Les décimaux du CM viendront dans une prochaine version.
```

- Dans la description de la course de fusées (paragraphe « Le mode **🏁 Multi joueur** … »), ajouter : « C'est une **course à handicap** : chaque joueur reçoit des calculs de son niveau, et la ligne d'arrivée reste à 20 points. Une enfant de CP peut donc défier une enfant de CM2. »
- Section « Personnalisation » : remplacer « Modifier les tables — Dans `app.js`, ligne 20 » et son bloc de code par :

```markdown
### Modifier un niveau

Toutes les plages de nombres vivent dans `static/levels.json`, lu à la fois par le solo et par la course. Chaque niveau y est décrit par des familles de calculs pondérées, et chaque famille porte une note qui cite la procédure du programme qu'elle entraîne. Le serveur vérifie le fichier au démarrage et refuse de démarrer s'il est mal formé.
```

- Arborescence : ajouter `levels.go`, `levels_test.go`, `race_test.go` et `static/levels.json`.

- [ ] **Step 2 : `CLAUDE.md`**

- Ligne 5 : « (CM1) » devient « (du CP au CM2) ».
- Arborescence : ajouter `levels.go`, `levels_test.go`, `race_test.go`, `static/levels.json`.
- Nouvelle sous-section après « Opération configurable » :

```markdown
### Niveaux scolaires

- `static/levels.json` est la **seule source** des plages de nombres : lu par `levels.go` (course) et par `app.js` (solo). Ne jamais réintroduire une plage codée en dur dans un générateur.
- Les deux interpréteurs (`drawFamily` dans `levels.go`, `levelDrawFamily` dans `app.js`) doivent garder une **sémantique identique**, celle du §5.3 du spec `docs/superpowers/specs/2026-10-02-niveaux-cp-cm2-design.md`. Toute évolution du format se porte des deux côtés.
- Un intervalle `{min, max, step}` n'est **jamais** déplié en liste : certaines familles couvrent près d'un million de valeurs.
- `carry: false` refuse tout tirage avec retenue. Le programme ne nomme les soustractions de nombres ronds que **sans retenue** (« 541 − 20 ; 765 − 200 »), la retenue n'étant citée que pour l'addition (« 746 + 80 ») : c'est la raison du drapeau.
- `swap` n'est permis qu'en `+` et `×` : en `−` comme en `÷`, l'enfant verrait `7 − 523` pendant qu'on attend la réponse de `523 − 7`.
- ⚠️ Le serveur se rabat sur **`ce2`** quand une jonction arrive sans `level` : le Service Worker sert en cache-first, un ancien bundle encore en cache n'envoie pas ce champ, et un refus le casserait. Le chargement vérifie que ce niveau existe et porte les quatre opérations — ne pas le renommer sans changer `defaultLevel`.
- Le serveur **refuse de démarrer** sur un `levels.json` invalide, y compris pour la partie `posee`, que seul le front lit.
- La course est **à handicap** : la file reste `race:<opération>`, le niveau voyage avec la joueuse (`Player.Level`, via l'interface optionnelle `LevelGame`), et `Start` tire une première question **par joueuse**.
- Les pastilles du sélecteur utilisent la classe `.level-btn`. Le niveau choisi est retenu dans `localStorage` (`chronomaths-level`), lu et écrit dans un `try/catch`.
- Les nombres affichés passent par `formatNumber` (`720 163`). `markLongQuestion` réduit la police des questions longues pour qu'elles tiennent sur une ligne à 320 px.
```

- [ ] **Step 3 : audit sécurité**

- le niveau est validé par liste blanche côté serveur (`levels.knownLevel`), testé par `TestRaceLevelRejectsUnknownOrUnavailable` et `TestHandleJoinHTTPLevel` ;
- le nom affiché de l'adversaire vient de `levels.json` et passe par `textContent` : `grep -n "innerHTML" static/app.js` ne doit montrer aucune ligne qui touche aux niveaux ;
- `levels.json` est servi en statique, en lecture seule, sans entrée utilisateur.

- [ ] **Step 4 : audit responsive**

À 320 px : pastilles sur une ligne (tâche 4, étape 7.12), questions longues sur une ligne (tâche 5, étape 6), aucun défilement horizontal sur l'accueil, l'écran des modes et l'écran de jeu. Cibles de 44 px : `getComputedStyle(document.querySelector('.level-btn')).minHeight` vaut `44px`. `prefers-reduced-motion` : aucune animation ajoutée par ce chantier.

- [ ] **Step 5 : vérifications finales**

Run : `gofmt -l . ; go vet ./... && go test -race -count=1 ./...`
Attendu : rien, rien, `ok  chronomaths`.

- [ ] **Step 6 : commit**

```bash
git add README.md CLAUDE.md
git commit -m "doc: niveaux du CP au CM2 dans README et CLAUDE.md" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
```
