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
		{"posée inconnue", func(m map[string]any) {
			path(m, "posee")["modulo"] = map[string]any{"easy": "cm1", "medium": "cm1", "hard": "cm1"}
		}, "unknown operation"},
		{"posée sans division", func(m map[string]any) { delete(path(m, "posee"), "division") }, "missing operation"},
		// Au CE1 la carte ➗ est grisée : une posée de division ouverte au CE1
		// serait inatteignable.
		{"posée avant son opération", func(m map[string]any) {
			path(m, "posee")["division"] = map[string]any{"easy": "ce1", "medium": "cm1", "hard": "cm2"}
		}, "not available"},
		// encoding/json associe les champs sans tenir compte de la casse : Go
		// lirait « W » comme w, app.js non — les deux interpréteurs liraient
		// alors deux tables différentes.
		{"clé à la mauvaise casse", func(m map[string]any) {
			f := firstFamily(m, "addition", "cp")
			f["W"] = f["w"]
			delete(f, "w")
		}, "case-sensitive"},
		// Go lit null comme « absent », app.js compare r > null, soit r > 0.
		{"rmax null", func(m map[string]any) { firstFamily(m, "addition", "cp")["rmax"] = nil }, "null"},
		{"posée absente", func(m map[string]any) { delete(m, "posee") }, "posee"},
		{"posée sans soustraction", func(m map[string]any) { delete(path(m, "posee"), "subtraction") }, "posee"},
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

// TestLevelsRejectsTrailingData : un seul Decode lit la première valeur et
// ignore la suite ; app.js, lui, échoue sur JSON.parse et affiche « Vérifie ta
// connexion », alors que la connexion n'y est pour rien.
func TestLevelsRejectsTrailingData(t *testing.T) {
	raw := append(realLevelsJSON(t), []byte(" }}} garbage")...)
	if _, err := parseLevels(raw); err == nil || !strings.Contains(err.Error(), "trailing") {
		t.Fatalf("erreur = %v, attendu un refus des données après la table", err)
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
