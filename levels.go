package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log"
	"math/rand"
	"slices"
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

var poseeOps = []string{"addition", "subtraction", "multiplication", "division"}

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
	// Un seul Decode lit la première valeur et ignore la suite. app.js, lui,
	// échoue sur JSON.parse : une accolade de trop en fin de fichier casserait
	// le solo tout en laissant démarrer le serveur.
	if _, err := dec.Token(); err != io.EOF {
		return nil, errors.New("trailing data after the levels table")
	}
	if err := checkShape(raw); err != nil {
		return nil, err
	}
	if err := t.validate(); err != nil {
		return nil, err
	}
	return &t, nil
}

// checkShape refuse ce qu'encoding/json laisse passer en silence alors qu'app.js
// le lirait autrement — les deux interpréteurs liraient alors deux tables
// différentes. D'une part la casse : Go associe « W » au champ w, le JS ne lit
// que f.w. D'autre part null : Go y voit un champ absent, le JS compare
// r > null, c'est-à-dire r > 0, et rejette tout.
//
// Toutes les assertions de type sont en forme sûre : une clé MANQUANTE n'est pas
// une clé null, le décodage typé l'accepte, et c'est validate qui dit ensuite ce
// qui manque. Une assertion directe ferait paniquer init() au lieu d'un refus
// propre.
func checkShape(raw []byte) error {
	var root map[string]any
	if err := json.Unmarshal(raw, &root); err != nil {
		return err
	}
	if err := exactKeys("root", root, "levels", "operations", "posee"); err != nil {
		return err
	}
	levelList, _ := root["levels"].([]any)
	for i, l := range levelList {
		if err := exactKeys(fmt.Sprintf("levels[%d]", i), l, "id", "name"); err != nil {
			return err
		}
	}
	ops, _ := root["operations"].(map[string]any)
	for op, byLevel := range ops {
		levelMap, _ := byLevel.(map[string]any)
		for level, cfg := range levelMap {
			where := op + "/" + level
			if err := exactKeys(where, cfg, "label", "families"); err != nil {
				return err
			}
			families, _ := cfg.(map[string]any)["families"].([]any)
			for i, f := range families {
				fw := fmt.Sprintf("%s family %d", where, i)
				if err := exactKeys(fw, f, "note", "w", "a", "q", "b", "rmin", "rmax", "swap", "carry"); err != nil {
					return err
				}
				for _, k := range []string{"a", "q", "b"} {
					if o, isRange := f.(map[string]any)[k].(map[string]any); isRange {
						if err := exactKeys(fw+" "+k, o, "min", "max", "step"); err != nil {
							return err
						}
					}
				}
			}
		}
	}
	posee, _ := root["posee"].(map[string]any)
	for op, diffs := range posee {
		if err := exactKeys("posee "+op, diffs, poseeDiffs...); err != nil {
			return err
		}
	}
	return nil
}

// exactKeys exige un objet dont toutes les clés figurent, à la casse près, dans
// allowed, et dont aucune valeur n'est null.
func exactKeys(where string, v any, allowed ...string) error {
	m, ok := v.(map[string]any)
	if !ok {
		return fmt.Errorf("%s: expected an object", where)
	}
	for k, val := range m {
		if !slices.Contains(allowed, k) {
			return fmt.Errorf("%s: unknown field %q (keys are case-sensitive)", where, k)
		}
		if val == nil {
			return fmt.Errorf("%s: %q is null", where, k)
		}
	}
	return nil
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
	// Les quatre opérations sont exigées : app.js lit levelsData.posee[op] sans
	// garde, et un bloc absent lèverait une TypeError à chaque clic sur une
	// carte d'opération.
	for _, op := range poseeOps {
		if _, ok := t.Posee[op]; !ok {
			return fmt.Errorf("posee: missing operation %q", op)
		}
	}
	for op, diffs := range t.Posee {
		if !slices.Contains(poseeOps, op) {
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
			// Une posée ouverte avant son opération serait inatteignable : la
			// carte de l'opération est grisée à ce niveau (÷ avant le CE2).
			if !t.available(op, id) {
				return fmt.Errorf("posee %s/%s: operation not available at %q", op, d, id)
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
