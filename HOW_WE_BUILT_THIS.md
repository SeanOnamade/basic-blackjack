# From Terminal Game to Web App — How We Did It

A beginner-friendly explanation of every step taken to turn `blackjack.py` into a full web app.

---

## Where We Started

`blackjack.py` was a fully working blackjack game — but it only ran in the terminal.
It used `input()` to ask you questions and `print()` to show results.

```
Draw card? [y/n]
> y
Player drew King of Spades
Player's score: 21
```

The logic was already well structured into classes:

| Class | What it does |
|---|---|
| `Card` | Represents one playing card |
| `Deck` | A full 52-card deck, can shuffle and draw |
| `Hand` | A collection of cards with a running score |
| `UserPlayer` | The human — has a balance, can bet |
| `Dealer` | The CPU opponent — draws until a target score |
| `GameRound` | Runs a full round from bet to result |

The problem: a web browser can't call `input()`. It can't wait for the terminal to respond.
We needed to replace the back-and-forth conversation with something a browser understands — **HTTP requests**.

---

## The Core Idea: Split Into Two Halves

A web app has two halves that talk to each other:

```
BROWSER (frontend)          SERVER (backend)
HTML + CSS + JavaScript  ←→  Python + Flask
    shows the UI              runs the game logic
    handles clicks            stores the game state
    sends requests            sends back data
```

Every time the player does something (places a bet, hits, stands), the browser sends a small message to the server. The server updates the game and sends back the new state. The browser redraws the screen.

---

## Step 1 — Clean Up the Python Logic

The first thing we did was strip everything that assumed a terminal out of `blackjack.py`:

- Removed all `input()` calls — the server will receive the player's action as part of an HTTP request instead
- Removed all `print()` calls — the server will send data back as JSON instead
- Added a `to_dict()` method to `Card` so a card can be converted to a simple dictionary that can be sent over the internet:

```python
def to_dict(self):
    return {
        "suit": "hearts",
        "special": "Ace",
        "value": 1,
        "symbol": "♥"
    }
```

- Fixed a bug in `Hand` where Aces weren't being converted from 11 → 1 when you busted

After this step, `blackjack.py` is just a **pure logic library** — it has no idea whether it's being used in a terminal or a web app.

---

## Step 2 — Add Flask (the Web Server)

Flask is a small Python library that lets your Python code respond to web requests.

We created `app.py`. Its job is to:

1. **Receive** a request from the browser (e.g. "the player wants to hit")
2. **Load** the current game state from the session (memory stored in a cookie)
3. **Run** the appropriate game logic from `blackjack.py`
4. **Save** the new state back to the session
5. **Send** the new state back to the browser as JSON

We created four "endpoints" — URLs the browser can POST to:

| URL | What happens |
|---|---|
| `/api/bet` | Deducts the bet, shuffles the deck, deals 4 cards |
| `/api/hit` | Draws one card for the player |
| `/api/stand` | Runs the dealer's draw loop, determines the winner |
| `/api/new-game` | Resets everything back to the start |

Every one of them returns the same shaped JSON blob — a snapshot of the full game state:

```json
{
  "player_cards": [...],
  "dealer_cards": [...],
  "player_score": 17,
  "dealer_score": null,
  "balance": 850,
  "bet": 150,
  "phase": "player_turn",
  "result": null,
  "history": [...]
}
```

The dealer's second card is sent as `{"hidden": true}` during the player's turn so the frontend can draw it face-down.

---

## Step 3 — Build the HTML Page

We created `templates/index.html` — a single HTML page with all the areas the game needs:

- A header with the balance
- A dealer card area
- A player card area
- A bet form (slider + number input + Deal button)
- Hit / Stand buttons
- A result banner ("You Win!", "Bust!", etc.)
- A history drawer

At this point it's just empty boxes — no cards yet, no logic. That comes from JavaScript.

---

## Step 4 — Write the JavaScript

`static/game.js` is the glue between the HTML and the server. It does three things:

**1. Sends requests to the server**
```javascript
async function hit() {
    const data = await fetch("/api/hit", { method: "POST" });
    applyState(await data.json());
}
```

**2. Receives the state and updates the page**
```javascript
function applyState(data) {
    balanceEl.textContent = `$${data.balance}`;
    renderCards(playerCardsEl, data.player_cards);
    renderCards(dealerCardsEl, data.dealer_cards);
    // show/hide buttons based on phase...
}
```

**3. Builds card elements from data**
```javascript
function buildCard(cardData) {
    // creates a <div class="card"> with rank + suit symbol
}
```

No page reloads — the page stays the same, only the content changes.

---

## Step 5 — Style the Cards with CSS

Each card is just an HTML `<div>` with two data attributes:

```html
<div class="card" data-suit="hearts" data-rank="A">
```

CSS handles everything visual:
- Red color for hearts/diamonds, black for clubs/spades
- Rank and suit symbol in the top-left and bottom-right corners
- A large symbol in the center
- A blue diagonal-stripe pattern for face-down cards
- Animations for dealing and flipping

---

## The Full Picture

```
blackjack.py     Pure game logic. No UI, no input, no print.
     ↑
app.py           Flask server. Receives requests, runs logic, returns JSON.
     ↑
game.js          Sends requests on button clicks, updates the DOM with results.
     ↑
index.html       The structure of the page (card areas, buttons, etc.)
     ↑
style.css        Makes everything look like a casino table.
```

---

## Key Things a Beginner Should Take Away

1. **Separate your logic from your interface.** `blackjack.py` works without knowing anything about the web. That's intentional — it means you can reuse it anywhere.

2. **A web server is just a function.** Flask takes a URL + request, runs some code, and returns a response. That's it.

3. **JSON is how the two halves talk.** Python sends dictionaries. JavaScript receives objects. They're basically the same thing.

4. **The browser never has to reload.** JavaScript can update any part of the page in response to data without a full refresh. This is what makes modern web apps feel fast.

5. **State lives on the server.** The Flask session stores the deck, cards, balance, and history between requests. The browser only holds what it needs to display.
