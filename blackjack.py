from enum import Enum
import random
from abc import ABC, abstractmethod

WIN_MULTIPLIER = 2
BALANCE = 1000

specials = {
    1: "Ace",
    2: "Two",
    3: "Three",
    4: "Four",
    5: "Five",
    6: "Six",
    7: "Seven",
    8: "Eight",
    9: "Nine",
    10: "Ten",
    11: "Jack",
    12: "Queen",
    13: "King",
}

suit_symbols = {
    "Clubs": "♣",
    "Diamonds": "♦",
    "Hearts": "♥",
    "Spades": "♠",
}


class Suit(Enum):
    Clubs, Diamonds, Hearts, Spades = "clubs", "diamonds", "hearts", "spades"


class Card:
    def __init__(self, suit, value, special):
        self._suit = suit
        self._value = value
        self._special = special

    def getSuit(self):
        return self._suit

    def getValue(self):
        return self._value

    def getSpecial(self):
        return self._special

    def to_dict(self):
        return {
            "suit": self._suit.lower(),
            "value": self._value,
            "special": self._special,
            "symbol": suit_symbols.get(self._suit, ""),
        }


class Deck:
    def __init__(self):
        self._cards = []
        for suit in Suit:
            for value in range(1, 14):
                self._cards.append(Card(suit.name, min(value, 10), specials[value]))

    def draw(self):
        return self._cards.pop()

    def shuffle(self):
        random.shuffle(self._cards)

    def to_list(self):
        return [c.to_dict() for c in self._cards]


class Hand:
    def __init__(self):
        self._cards = []
        self._score = 0
        self._aces = 0

    def addCard(self, card):
        self._cards.append(card)
        if card.getValue() == 1:
            self._aces += 1
            self._score += 11
        else:
            self._score += card.getValue()
        # Convert aces from 11 to 1 while busted
        while self._score > 21 and self._aces > 0:
            self._score -= 10
            self._aces -= 1

    def getScore(self):
        return self._score

    def getCards(self):
        return self._cards

    def to_dict(self):
        return [c.to_dict() for c in self._cards]


class Player(ABC):
    def __init__(self, hand):
        self._hand = hand

    def getHand(self):
        return self._hand

    def clearHand(self):
        self._hand = Hand()

    def addCard(self, card):
        self._hand.addCard(card)

    @abstractmethod
    def makeMove(self):
        pass


class UserPlayer(Player):
    def __init__(self, balance, hand):
        super().__init__(hand)
        self._balance = balance

    def getBalance(self):
        return self._balance

    def placeBet(self, amount):
        if amount > self._balance:
            raise ValueError("Insufficient funds.")
        self._balance -= amount
        return amount

    def makeMove(self, action):
        """action: 'hit' or 'stand'"""
        if self.getHand().getScore() > 21:
            return False
        return action == "hit"

    def receiveWinnings(self, amount):
        self._balance += amount


class Dealer(Player):
    def __init__(self, hand):
        super().__init__(hand)
        self._targetScore = random.randint(15, 20)

    def updateTargetScore(self, score):
        self._targetScore = score

    def makeMove(self):
        return self.getHand().getScore() < self._targetScore


class GameState:
    """Serializable snapshot of the current game state."""

    def __init__(self):
        self.balance = BALANCE
        self.bet = 0
        self.phase = "betting"  # betting | player_turn | round_over
        self.result = None
        self.player_cards = []
        self.dealer_cards = []
        self.player_score = 0
        self.dealer_score = None
        # Internal deck as list of dicts for serialization
        self._deck_data = []

    def to_dict(self, reveal_dealer=False):
        dealer_cards = self.dealer_cards
        if not reveal_dealer and self.phase == "player_turn" and len(dealer_cards) > 1:
            dealer_cards = [dealer_cards[0], {"hidden": True}]
        return {
            "player_cards": self.player_cards,
            "dealer_cards": dealer_cards,
            "player_score": self.player_score,
            "dealer_score": self.dealer_score if reveal_dealer else None,
            "balance": self.balance,
            "bet": self.bet,
            "phase": self.phase,
            "result": self.result,
        }
