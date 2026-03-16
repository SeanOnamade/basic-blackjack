import random
from flask import Flask, session, jsonify, request, render_template
from blackjack import Card, Deck, Hand, UserPlayer, Dealer, Suit, specials, WIN_MULTIPLIER, BALANCE

app = Flask(__name__)
app.secret_key = "bj-secret-key-change-in-prod"


# ---------------------------------------------------------------------------
# Helpers to serialize/deserialize game state via Flask session
# ---------------------------------------------------------------------------

def _card_from_dict(d):
    return Card(d["suit"].capitalize(), d["value"], d["special"])


def _build_deck_from_list(card_list):
    """Reconstruct a Deck whose internal list matches the serialized order."""
    deck = object.__new__(Deck)
    deck._cards = [_card_from_dict(c) for c in card_list]
    return deck


def _build_hand_from_list(card_list):
    hand = Hand()
    for c in card_list:
        hand.addCard(_card_from_dict(c))
    return hand


def _state_to_session(deck, player, dealer, bet, phase, result=None):
    session["deck"] = [c.to_dict() for c in deck._cards]
    session["player_cards"] = player.getHand().to_dict()
    session["dealer_cards"] = dealer.getHand().to_dict()
    session["player_score"] = player.getHand().getScore()
    session["dealer_score"] = dealer.getHand().getScore()
    session["balance"] = player.getBalance()
    session["bet"] = bet
    session["phase"] = phase
    session["result"] = result
    session["dealer_target"] = dealer._targetScore

    if result is not None:
        history = session.get("history", [])
        net = {
            "win":  bet,
            "lose": -bet,
            "bust": -bet,
            "draw": 0,
        }.get(result, 0)
        history.append({
            "result": result,
            "bet": bet,
            "net": net,
            "player_score": player.getHand().getScore(),
            "dealer_score": dealer.getHand().getScore(),
            "balance": player.getBalance(),
        })
        session["history"] = history


def _state_response(reveal_dealer=False):
    phase = session.get("phase", "betting")
    dealer_cards = session.get("dealer_cards", [])
    if not reveal_dealer and phase == "player_turn" and len(dealer_cards) > 1:
        dealer_cards = [dealer_cards[0], {"hidden": True}]
    return jsonify({
        "player_cards": session.get("player_cards", []),
        "dealer_cards": dealer_cards,
        "player_score": session.get("player_score", 0),
        "dealer_score": session.get("dealer_score") if reveal_dealer else None,
        "balance": session.get("balance", BALANCE),
        "bet": session.get("bet", 0),
        "phase": phase,
        "result": session.get("result"),
        "history": session.get("history", []),
    })


# ---------------------------------------------------------------------------
# Routes
# ---------------------------------------------------------------------------

@app.route("/")
def index():
    # Always reset to a fresh game on page load
    session.clear()
    session["balance"] = BALANCE
    session["phase"] = "betting"
    session["bet"] = 0
    session["player_cards"] = []
    session["dealer_cards"] = []
    session["player_score"] = 0
    session["dealer_score"] = 0
    session["result"] = None
    session["history"] = []
    return render_template("index.html", balance=BALANCE)


@app.route("/api/state", methods=["GET"])
def get_state():
    """Return current session state — used by JS on page load."""
    phase = session.get("phase", "betting")
    reveal = phase == "round_over"
    return _state_response(reveal_dealer=reveal)


@app.route("/api/new-game", methods=["POST"])
def new_game():
    """Reset balance and start fresh (called when player goes broke or wants to restart)."""
    session.clear()
    session["balance"] = BALANCE
    session["phase"] = "betting"
    session["bet"] = 0
    session["player_cards"] = []
    session["dealer_cards"] = []
    session["player_score"] = 0
    session["dealer_score"] = 0
    session["result"] = None
    session["history"] = []
    return _state_response()


@app.route("/api/bet", methods=["POST"])
def bet():
    """Accept a bet and deal initial cards."""
    data = request.get_json(force=True)
    amount = int(data.get("amount", 0))
    balance = session.get("balance", BALANCE)

    if amount <= 0:
        return jsonify({"error": "Bet must be positive."}), 400
    if amount > balance:
        return jsonify({"error": "Insufficient funds."}), 400

    balance -= amount

    deck = Deck()
    deck.shuffle()

    player = UserPlayer(balance, Hand())
    dealer = Dealer(Hand())

    for _ in range(2):
        player.addCard(deck.draw())
        dealer.addCard(deck.draw())

    _state_to_session(deck, player, dealer, amount, "player_turn")
    return _state_response(reveal_dealer=False)


@app.route("/api/hit", methods=["POST"])
def hit():
    if session.get("phase") != "player_turn":
        return jsonify({"error": "Not in player turn phase."}), 400

    deck = _build_deck_from_list(session["deck"])
    player = UserPlayer(session["balance"], _build_hand_from_list(session["player_cards"]))
    dealer = Dealer(_build_hand_from_list(session["dealer_cards"]))
    dealer._targetScore = session.get("dealer_target", 17)
    bet = session["bet"]

    drawn = deck.draw()
    player.addCard(drawn)

    if player.getHand().getScore() > 21:
        _state_to_session(deck, player, dealer, bet, "round_over", result="bust")
        return _state_response(reveal_dealer=True)

    _state_to_session(deck, player, dealer, bet, "player_turn")
    return _state_response(reveal_dealer=False)


@app.route("/api/stand", methods=["POST"])
def stand():
    if session.get("phase") != "player_turn":
        return jsonify({"error": "Not in player turn phase."}), 400

    deck = _build_deck_from_list(session["deck"])
    player = UserPlayer(session["balance"], _build_hand_from_list(session["player_cards"]))
    dealer = Dealer(_build_hand_from_list(session["dealer_cards"]))
    dealer._targetScore = session.get("dealer_target", 17)
    bet = session["bet"]

    while dealer.makeMove():
        dealer.addCard(deck.draw())

    p_score = player.getHand().getScore()
    d_score = dealer.getHand().getScore()

    if d_score > 21:
        result = "win"
        player.receiveWinnings(bet * WIN_MULTIPLIER)
    elif p_score > d_score:
        result = "win"
        player.receiveWinnings(bet * WIN_MULTIPLIER)
    elif d_score > p_score:
        result = "lose"
    else:
        result = "draw"
        player.receiveWinnings(bet)  # refund

    _state_to_session(deck, player, dealer, bet, "round_over", result=result)
    return _state_response(reveal_dealer=True)


if __name__ == "__main__":
    app.run(debug=True)
