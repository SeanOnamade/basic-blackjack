/* global state */
let phase = "betting";

const RANK_LABELS = {
  "Ace": "A", "Two": "2", "Three": "3", "Four": "4", "Five": "5",
  "Six": "6", "Seven": "7", "Eight": "8", "Nine": "9", "Ten": "10",
  "Jack": "J", "Queen": "Q", "King": "K",
};

const FACE_RANKS = new Set(["Jack", "Queen", "King", "Ace"]);

/* ---- DOM refs --------------------------------------------------------- */
const balanceEl      = document.getElementById("balance");
const playerCardsEl  = document.getElementById("player-cards");
const dealerCardsEl  = document.getElementById("dealer-cards");
const playerScoreEl  = document.getElementById("player-score");
const dealerScoreEl  = document.getElementById("dealer-score");
const resultBanner   = document.getElementById("result-banner");
const betForm        = document.getElementById("bet-form");
const actionBtns     = document.getElementById("action-btns");
const nextRoundBtns  = document.getElementById("next-round-btns");
const brokeOverlay   = document.getElementById("broke-overlay");
const betSlider      = document.getElementById("bet-slider");
const betDisplay     = document.getElementById("bet-display");
const sliderMaxLabel = document.getElementById("slider-max-label");
const historyDrawer  = document.getElementById("history-drawer");
const historyBackdrop = document.getElementById("history-backdrop");
const historyList    = document.getElementById("history-list");
const historyStats   = document.getElementById("history-stats");

/* ---- Card rendering --------------------------------------------------- */
function buildCard(cardData, isFlipReveal = false) {
  const el = document.createElement("div");
  el.classList.add("card");

  if (cardData.hidden) {
    el.classList.add("hidden-card");
    el.dataset.hidden = "true";
    return el;
  }

  const suit    = cardData.suit;       // "hearts" etc.
  const special = cardData.special;    // "Ace", "King" etc.
  const sym     = cardData.symbol;     // "♥" etc.
  const rank    = RANK_LABELS[special] || special;

  el.dataset.suit = suit;
  el.dataset.rank = rank;
  if (FACE_RANKS.has(special)) el.classList.add("face-card");
  if (isFlipReveal) el.classList.add("flip-reveal");

  el.innerHTML = `
    <div class="card-corner top-left">
      <span class="rank">${rank}</span>
      <span class="suit-sym">${sym}</span>
    </div>
    <div class="card-center">${FACE_RANKS.has(special) ? rank : sym}</div>
    <div class="card-corner bot-right">
      <span class="rank">${rank}</span>
      <span class="suit-sym">${sym}</span>
    </div>`;

  return el;
}

function renderCards(container, cards, { forceRedraw = false, flipHidden = false } = {}) {
  const existing = container.querySelectorAll(".card");
  const existingCount = existing.length;
  const newCount = cards.length;

  // Check if all current cards are placeholders (betting screen decorations)
  const allPlaceholders = existingCount > 0 &&
    Array.from(existing).every(el => el.classList.contains("placeholder"));

  // Full re-render: at round_over, on new deal (replacing placeholders), or count shrinks
  if (forceRedraw || allPlaceholders || existingCount > newCount) {
    container.innerHTML = "";
    cards.forEach((c, i) => {
      const wasHidden = existing[i] && existing[i].dataset.hidden === "true";
      const isFlip = flipHidden && wasHidden && !c.hidden;
      container.appendChild(buildCard(c, isFlip));
    });
    return;
  }

  // During player_turn: only append newly drawn cards
  for (let i = existingCount; i < newCount; i++) {
    container.appendChild(buildCard(cards[i], false));
  }
}

function updateSlider(balance) {
  betSlider.max = balance;
  betDisplay.max = balance;
  sliderMaxLabel.textContent = `$${balance}`;
  // Clamp current value to new max
  const clamped = Math.min(parseInt(betSlider.value) || 1, balance);
  betSlider.value = clamped;
  betDisplay.value = clamped;
}


function renderPlaceholders() {
  dealerCardsEl.innerHTML = "";
  playerCardsEl.innerHTML = "";
  for (let i = 0; i < 2; i++) {
    const d = document.createElement("div");
    d.classList.add("card", "hidden-card", "placeholder");
    dealerCardsEl.appendChild(d);
    const p = document.createElement("div");
    p.classList.add("card", "hidden-card", "placeholder");
    playerCardsEl.appendChild(p);
  }
}

/* ---- History ---------------------------------------------------------- */
const RESULT_ICON  = { win: "✓", lose: "✗", bust: "✗", draw: "—" };
const RESULT_LABEL = { win: "Win", lose: "Loss", bust: "Bust", draw: "Push" };

function renderHistory(history) {
  historyList.innerHTML = "";

  if (!history || history.length === 0) {
    historyList.innerHTML = `<li style="padding:20px;text-align:center;color:rgba(255,255,255,0.3);font-size:0.8rem;">No rounds yet</li>`;
    historyStats.innerHTML = "";
    return;
  }

  // Stats summary
  const wins   = history.filter(r => r.result === "win").length;
  const losses = history.filter(r => r.result === "lose" || r.result === "bust").length;
  const draws  = history.filter(r => r.result === "draw").length;
  const netAll = history.reduce((s, r) => s + r.net, 0);
  const netClass = netAll > 0 ? "pos" : netAll < 0 ? "neg" : "";

  historyStats.innerHTML = `
    <span class="stat-pill">${history.length} rounds</span>
    <span class="stat-pill">${wins}W / ${losses}L / ${draws}D</span>
    <span class="stat-pill ${netClass}">${netAll >= 0 ? "+" : ""}$${netAll}</span>`;

  // Rows — newest first
  [...history].reverse().forEach((r, i) => {
    const roundNum = history.length - i;
    const netClass = r.net > 0 ? "pos" : r.net < 0 ? "neg" : "neu";
    const netStr   = r.net > 0 ? `+$${r.net}` : r.net < 0 ? `-$${Math.abs(r.net)}` : "$0";
    const li = document.createElement("li");
    li.className = "history-row";
    li.innerHTML = `
      <span class="h-round">#${roundNum}</span>
      <span class="h-detail">
        ${RESULT_LABEL[r.result]}
        <small>You ${r.player_score} · Dealer ${r.dealer_score} · Bet $${r.bet}</small>
      </span>
      <span class="h-net ${netClass}">${netStr}</span>`;
    historyList.appendChild(li);
  });
}

let historyOpen = false;

function closeHistory() {
  if (!historyOpen) return;
  historyDrawer.classList.add("closing");
  historyDrawer.addEventListener("animationend", () => {
    historyDrawer.classList.add("hidden");
    historyDrawer.classList.remove("closing");
  }, { once: true });
  historyBackdrop.classList.add("hidden");
  historyOpen = false;
}

function toggleHistory() {
  if (historyOpen) {
    closeHistory();
  } else {
    historyDrawer.classList.remove("hidden");
    historyBackdrop.classList.remove("hidden");
    historyOpen = true;
  }
}

/* ---- UI state machine ------------------------------------------------- */
function applyState(data) {
  phase = data.phase;

  balanceEl.textContent = `$${data.balance}`;
  updateSlider(data.balance);
  const isRoundOver = data.phase === "round_over";
  renderCards(playerCardsEl, data.player_cards, { forceRedraw: isRoundOver });
  renderCards(dealerCardsEl, data.dealer_cards, { forceRedraw: isRoundOver, flipHidden: isRoundOver });

  // Player score always shown
  playerScoreEl.textContent = data.player_score;
  playerScoreEl.classList.add("visible");

  // Dealer score only at round over
  if (data.phase === "round_over" && data.dealer_score != null) {
    dealerScoreEl.textContent = data.dealer_score;
    dealerScoreEl.classList.add("visible");
  } else {
    dealerScoreEl.textContent = "";
    dealerScoreEl.classList.remove("visible");
  }

  // Result banner
  if (data.result) {
    const messages = {
      win:  "You Win! 🎉",
      lose: "Dealer Wins",
      bust: "Bust!",
      draw: "Push — It's a Draw",
    };
    resultBanner.textContent = messages[data.result] || "";
    resultBanner.className   = `result-banner ${data.result}`;
  } else {
    resultBanner.className = "result-banner hidden";
    resultBanner.textContent = "";
  }

  // Show/hide control panels
  betForm.classList.toggle("hidden",       phase !== "betting");
  actionBtns.classList.toggle("hidden",    phase !== "player_turn");
  nextRoundBtns.classList.toggle("hidden", phase !== "round_over");

  // Broke check
  if (data.phase === "round_over" && data.balance <= 0) {
    setTimeout(() => brokeOverlay.classList.remove("hidden"), 800);
  }

  // Update history panel if open
  if (data.history !== undefined) renderHistory(data.history);
}

/* ---- API calls -------------------------------------------------------- */
async function apiPost(endpoint, body = {}) {
  const res  = await fetch(endpoint, {
    method:  "POST",
    headers: { "Content-Type": "application/json" },
    body:    JSON.stringify(body),
  });
  return res.json();
}

async function placeBet() {
  const amount = parseInt(betDisplay.value, 10);
  if (!amount || amount <= 0) return;
  const balance = parseInt(betSlider.max, 10);
  if (amount > balance) { betDisplay.value = balance; return; }
  const data = await apiPost("/api/bet", { amount });
  if (data.error) { alert(data.error); return; }
  applyState(data);
}

async function hit() {
  const data = await apiPost("/api/hit");
  if (data.error) { alert(data.error); return; }
  applyState(data);
}

async function stand() {
  const data = await apiPost("/api/stand");
  if (data.error) { alert(data.error); return; }
  applyState(data);
}

async function nextRound() {
  phase = "betting";
  renderPlaceholders();
  playerScoreEl.textContent = "";
  playerScoreEl.classList.remove("visible");
  dealerScoreEl.textContent = "";
  dealerScoreEl.classList.remove("visible");
  resultBanner.className = "result-banner hidden";
  betForm.classList.remove("hidden");
  actionBtns.classList.add("hidden");
  nextRoundBtns.classList.add("hidden");
}

async function newGame() {
  const data = await apiPost("/api/new-game");
  brokeOverlay.classList.add("hidden");
  renderPlaceholders();
  playerScoreEl.textContent = "";
  playerScoreEl.classList.remove("visible");
  dealerScoreEl.textContent = "";
  dealerScoreEl.classList.remove("visible");
  resultBanner.className = "result-banner hidden";
  betForm.classList.remove("hidden");
  actionBtns.classList.add("hidden");
  nextRoundBtns.classList.add("hidden");
  balanceEl.textContent = `$${data.balance}`;
  updateSlider(data.balance);
  renderHistory([]);
  phase = "betting";
}

/* ---- Init ------------------------------------------------------------- */
(async () => {
  const data = await apiPost("/api/new-game");
  updateSlider(data.balance);
  renderPlaceholders();
  renderHistory([]);
})();

/* ---- Event listeners -------------------------------------------------- */
document.getElementById("deal-btn").addEventListener("click", placeBet);
document.getElementById("history-toggle-btn").addEventListener("click", toggleHistory);
document.getElementById("history-close-btn").addEventListener("click", closeHistory);
historyBackdrop.addEventListener("click", closeHistory);

betSlider.addEventListener("input", () => {
  betDisplay.value = betSlider.value;
});

betDisplay.addEventListener("input", () => {
  const val = parseInt(betDisplay.value, 10);
  const max = parseInt(betSlider.max, 10);
  if (!isNaN(val)) betSlider.value = Math.min(val, max);
});

betDisplay.addEventListener("keydown", e => {
  if (e.key === "Enter") placeBet();
});

document.getElementById("hit-btn").addEventListener("click", hit);
document.getElementById("stand-btn").addEventListener("click", stand);
document.getElementById("next-round-btn").addEventListener("click", nextRound);
document.getElementById("new-game-btn").addEventListener("click", newGame);
document.getElementById("restart-btn").addEventListener("click", newGame);
