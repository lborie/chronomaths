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
		{"addition", "cm9"},      // niveau inconnu
		{"addition", "CP"},       // la casse compte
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
