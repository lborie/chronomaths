package main

import (
	"encoding/json"
	"fmt"
	"log"
)

// ============================================================
// COURSE DE FUSÉES — jeu de calcul mental à 2 joueurs
// ============================================================

func init() {
	gameKinds["race"] = raceGame{}
}

const winScore = 20
const penaltyPoints = 3

type raceGame struct{}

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

// raceState est l'état par joueur.
type raceState struct {
	Score    int
	Question Question
}

type Question struct {
	A int `json:"a"`
	B int `json:"b"`
	// Answer n'est jamais sérialisé : la question part au client dans les
	// events "start" et "scoreUpdate", avant qu'il ne réponde. Un joueur
	// lisant son propre flux SSE gagnerait à coup sûr. Le serveur garde la
	// réponse pour valider (voir Action) et ne la révèle qu'après coup, via
	// ScoreUpdateMsg.CorrectAnswer.
	Answer int `json:"-"`
}

type StartMsg struct {
	You      string `json:"you"`
	Opponent string `json:"opponent"`
	// OpponentLevel est l'identifiant du niveau de l'adversaire. Le client en
	// tire le nom affiché depuis levels.json : rien de ce qu'envoie l'autre
	// joueuse n'est affiché tel quel.
	OpponentLevel string   `json:"opponentLevel"`
	Question      Question `json:"question"`
}

type ScoreUpdateMsg struct {
	YourScore     int      `json:"yourScore"`
	OpponentScore int      `json:"opponentScore"`
	Correct       bool     `json:"correct"`
	CorrectAnswer int      `json:"correctAnswer"`
	Question      Question `json:"question"`
}

type OpponentScoreMsg struct {
	OpponentScore int `json:"opponentScore"`
}

type WinMsg struct {
	Winner string `json:"winner"`
}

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

func (raceGame) Action(r *Room, p *Player, raw json.RawMessage) {
	var d struct {
		Answer int `json:"answer"`
	}
	if err := json.Unmarshal(raw, &d); err != nil {
		log.Printf("[RACE] action illisible de %s: %v", p.Name, err)
		return
	}

	me := p.State.(*raceState)
	opponent := r.Opponent(p)
	them := opponent.State.(*raceState)

	correct := d.Answer == me.Question.Answer
	correctAnswer := me.Question.Answer

	if correct {
		me.Score++
	} else {
		me.Score -= penaltyPoints
		if me.Score < 0 {
			me.Score = 0
		}
	}

	next := nextQuestion(r.Variant, p.Level, me.Question)
	me.Question = next

	sendEvent(p, "scoreUpdate", ScoreUpdateMsg{
		YourScore:     me.Score,
		OpponentScore: them.Score,
		Correct:       correct,
		CorrectAnswer: correctAnswer,
		Question:      next,
	})
	sendEvent(opponent, "opponentScore", OpponentScoreMsg{OpponentScore: me.Score})

	if me.Score >= winScore {
		r.started = false
		broadcast(r, "win", WinMsg{Winner: p.Name})
	}
}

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
