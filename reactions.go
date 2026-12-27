package main

import "slices"

// ============================================================
// RÉACTIONS EMOJI — communes aux jeux en ligne
// Un jeu les propose en routant l'action "react" vers relayReaction.
// ============================================================

// reactions est la liste fermée de ce qu'une joueuse peut envoyer à l'autre. Le
// front porte la même (REACTIONS dans app.js, TestReactionsMatchFront).
var reactions = []string{"😂", "😱", "😡", "👏", "🐟"}

// ReactionMsg n'est pas de l'état de jeu : il s'affiche puis disparaît, et le
// perdre est sans conséquence.
type ReactionMsg struct {
	Emoji string `json:"emoji"`
}

// relayReaction transmet une réaction à l'adversaire, dans toutes les phases. La
// liste est fermée : sans elle, une cliente modifiée afficherait n'importe quel
// texte en grand sur l'écran de l'autre.
//
// Les réactions partagent le canal des snapshots, et sendEvent abandonne sur
// canal plein. Elles n'en occupent donc jamais plus de la moitié : une rafale de
// 😂 vers une cliente qui ne lit plus ne prend pas la place d'un coup.
func relayReaction(r *Room, p *Player, emoji string) {
	opponent := r.Opponent(p)
	if !slices.Contains(reactions, emoji) || len(opponent.events) >= cap(opponent.events)/2 {
		return
	}
	sendEvent(opponent, "reaction", ReactionMsg{Emoji: emoji})
}
