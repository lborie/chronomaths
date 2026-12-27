package main

import (
	"encoding/json"
	"reflect"
	"regexp"
	"testing"
)

// joinStarted apparie deux joueuses et consomme leurs events de départ.
func joinStarted(t *testing.T, game string) (*Player, *Player, *Room) {
	t.Helper()
	p0, _, err := join(game, "", "Ludo")
	if err != nil {
		t.Fatal(err)
	}
	expectEvent(t, p0, "waiting")
	p1, r, err := join(game, "", "Léa")
	if err != nil {
		t.Fatal(err)
	}
	expectEvent(t, p0, "start")
	expectEvent(t, p1, "start")
	return p0, p1, r
}

// reactionGames : les jeux qui proposent les réactions.
var reactionGames = []string{"connect4", "battleship"}

// Une réaction part à l'ADVERSAIRE seule, dans les deux sens, et ne touche pas à
// l'état du jeu — y compris une fois la manche finie, où l'on applaudit.
func TestReactionReachesOnlyTheOpponent(t *testing.T) {
	for _, game := range reactionGames {
		t.Run(game, func(t *testing.T) {
			p0, p1, r := joinStarted(t, game)
			for _, over := range []bool{false, true} {
				switch s := r.State.(type) {
				case *c4Room:
					s.Over = over
				case *bsRoom:
					s.Over = over
				}
				before, _ := json.Marshal(r.State)
				for _, dir := range [][2]*Player{{p0, p1}, {p1, p0}} {
					act(t, r, dir[0], map[string]string{"type": "react", "emoji": "😂"})
					var got map[string]any
					if err := json.Unmarshal(expectEvent(t, dir[1], "reaction"), &got); err != nil {
						t.Fatal(err)
					}
					if want := map[string]any{"emoji": "😂"}; !reflect.DeepEqual(got, want) {
						t.Errorf("reçu %v, attendu %v", got, want)
					}
					expectNoEvent(t, dir[0])
					expectNoEvent(t, dir[1])
				}
				if after, _ := json.Marshal(r.State); string(after) != string(before) {
					t.Errorf("la réaction a modifié l'état du jeu")
				}
			}
		})
	}
}

// Seules les réactions prévues passent : sinon ce serait un chat, où une cliente
// modifiée afficherait n'importe quel texte en grand sur l'écran d'une enfant.
func TestReactionRefusesAnythingElse(t *testing.T) {
	for _, game := range reactionGames {
		p0, p1, r := joinStarted(t, game)
		for _, emoji := range []string{"", "coucou", "<b>x</b>", "😂😂", "🍆"} {
			act(t, r, p0, map[string]string{"type": "react", "emoji": emoji})
			expectNoEvent(t, p0)
			expectNoEvent(t, p1)
		}
	}
}

// Les réactions partagent le canal des snapshots, et sendEvent abandonne sur
// canal plein : une rafale de 😂 vers une cliente qui ne lit plus ne doit pas
// prendre la place d'un coup.
func TestReactionsNeverStarveSnapshots(t *testing.T) {
	p0, p1, r := joinStarted(t, "connect4")
	shooter, target := p0, p1
	if r.State.(*c4Room).Current == 2 {
		shooter, target = p1, p0
	}
	for i := 0; i < 3*cap(target.events); i++ {
		act(t, r, shooter, map[string]string{"type": "react", "emoji": "😂"})
	}
	if n := len(target.events); n == 0 || n > cap(target.events)/2 {
		t.Fatalf("%d réactions en attente, attendu entre 1 et %d", n, cap(target.events)/2)
	}
	act(t, r, shooter, map[string]any{"type": "drop", "col": 3})
	for len(target.events) > 1 {
		expectEvent(t, target, "reaction")
	}
	expectEvent(t, target, "c4State")
}

// Les boutons du front et la liste du serveur sont les mêmes, dans le même ordre.
func TestReactionsMatchFront(t *testing.T) {
	js, err := staticFiles.ReadFile("static/app.js")
	if err != nil {
		t.Fatal(err)
	}
	block := regexp.MustCompile(`(?s)const REACTIONS = \[(.*?)\n\];`).FindSubmatch(js)
	if block == nil {
		t.Fatal("REACTIONS introuvable dans app.js")
	}
	var front []string
	for _, m := range regexp.MustCompile(`\['([^']+)',`).FindAllSubmatch(block[1], -1) {
		front = append(front, string(m[1]))
	}
	if !reflect.DeepEqual(front, reactions) {
		t.Errorf("front = %q, serveur = %q", front, reactions)
	}
}
