(() => {
  "use strict";

  const WIN_COMBOS = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6],
  ];

  const SVG_NS = "http://www.w3.org/2000/svg";

  const boardEl = document.getElementById("board");
  const cells = Array.from(document.querySelectorAll(".cell"));
  const winLineEl = document.getElementById("win-line");

  const statusBarEl = document.getElementById("status-bar");
  const statusTextEl = document.getElementById("status-text");

  const scoreXEl = document.getElementById("score-x");
  const scoreOEl = document.getElementById("score-o");
  const scoreDrawEl = document.getElementById("score-draw");
  const labelXEl = document.getElementById("label-x");
  const labelOEl = document.getElementById("label-o");
  const cardXEl = document.getElementById("card-x");
  const cardOEl = document.getElementById("card-o");
  const cardDrawEl = document.getElementById("card-draw");

  const modeButtons = Array.from(document.querySelectorAll("[data-mode]"));
  const aiOptionsEl = document.getElementById("ai-options");
  const difficultyButtons = Array.from(document.querySelectorAll("[data-difficulty]"));
  const symbolButtons = Array.from(document.querySelectorAll("[data-symbol]"));

  const restartBtn = document.getElementById("restart-btn");
  const resetScoreBtn = document.getElementById("reset-score-btn");
  const soundToggleBtn = document.getElementById("sound-toggle");

  const state = {
    board: Array(9).fill(null),
    mode: "pvp", // "pvp" | "ai"
    difficulty: "medium", // "easy" | "medium" | "hard"
    humanSymbol: "X", // "X" | "O"
    currentTurn: "X",
    isGameOver: false,
    winningCombo: null,
    winner: null,
    isAiThinking: false,
    aiTimeoutId: null,
    scores: { X: 0, O: 0, draw: 0 },
    soundEnabled: true,
  };

  let audioCtx = null;

  function getAiSymbol() {
    return state.humanSymbol === "X" ? "O" : "X";
  }

  function ensureAudioContext() {
    if (!state.soundEnabled) return null;
    try {
      if (!audioCtx) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return null;
        audioCtx = new AudioContextClass();
      }
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      return audioCtx;
    } catch {
      return null;
    }
  }

  function playTone(freq, duration, delay = 0, type = "sine", volume = 0.06) {
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      const now = ctx.currentTime + delay;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(volume, now + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + duration + 0.02);
    } catch {
      // Audio playback errors must never interrupt gameplay
    }
  }

  function playMoveSound(symbol) {
    if (symbol === "X") {
      playTone(540, 0.09, 0, "triangle", 0.065);
    } else {
      playTone(410, 0.1, 0, "sine", 0.07);
    }
  }

  function playWinSound() {
    playTone(523.25, 0.12, 0.0, "triangle", 0.06);
    playTone(659.25, 0.12, 0.09, "triangle", 0.06);
    playTone(783.99, 0.22, 0.18, "triangle", 0.07);
  }

  function playDrawSound() {
    playTone(360, 0.12, 0.0, "sine", 0.05);
    playTone(300, 0.18, 0.11, "sine", 0.05);
  }

  function createMarkSvg(symbol) {
    const svg = document.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 100 100");
    svg.setAttribute("class", "mark-svg");
    svg.setAttribute("aria-hidden", "true");

    if (symbol === "X") {
      const line1 = document.createElementNS(SVG_NS, "line");
      line1.setAttribute("x1", "20");
      line1.setAttribute("y1", "20");
      line1.setAttribute("x2", "80");
      line1.setAttribute("y2", "80");
      line1.setAttribute("class", "mark-x-line");

      const line2 = document.createElementNS(SVG_NS, "line");
      line2.setAttribute("x1", "80");
      line2.setAttribute("y1", "20");
      line2.setAttribute("x2", "20");
      line2.setAttribute("y2", "80");
      line2.setAttribute("class", "mark-x-line mark-x-line--second");

      svg.append(line1, line2);
    } else {
      const circle = document.createElementNS(SVG_NS, "circle");
      circle.setAttribute("cx", "50");
      circle.setAttribute("cy", "50");
      circle.setAttribute("r", "32");
      circle.setAttribute("class", "mark-o-circle");
      svg.append(circle);
    }

    return svg;
  }

  function checkResult(board) {
    for (const combo of WIN_COMBOS) {
      const [a, b, c] = combo;
      if (board[a] && board[a] === board[b] && board[a] === board[c]) {
        return { winner: board[a], combo };
      }
    }
    if (board.every((cell) => cell !== null)) {
      return { winner: "draw", combo: null };
    }
    return null;
  }

  function getAvailableMoves(board) {
    const moves = [];
    for (let i = 0; i < board.length; i += 1) {
      if (board[i] === null) moves.push(i);
    }
    return moves;
  }

  function findWinningMove(board, symbol) {
    for (const idx of getAvailableMoves(board)) {
      board[idx] = symbol;
      const result = checkResult(board);
      board[idx] = null;
      if (result && result.winner === symbol) {
        return idx;
      }
    }
    return null;
  }

  function pickRandom(items) {
    return items[Math.floor(Math.random() * items.length)];
  }

  function minimax(board, depth, isMaximizing, aiSymbol, humanSymbol) {
    const result = checkResult(board);
    if (result) {
      if (result.winner === aiSymbol) return 10 - depth;
      if (result.winner === humanSymbol) return depth - 10;
      return 0;
    }

    const available = getAvailableMoves(board);

    if (isMaximizing) {
      let best = -Infinity;
      for (const idx of available) {
        board[idx] = aiSymbol;
        const score = minimax(board, depth + 1, false, aiSymbol, humanSymbol);
        board[idx] = null;
        if (score > best) best = score;
      }
      return best;
    } else {
      let best = Infinity;
      for (const idx of available) {
        board[idx] = humanSymbol;
        const score = minimax(board, depth + 1, true, aiSymbol, humanSymbol);
        board[idx] = null;
        if (score < best) best = score;
      }
      return best;
    }
  }

  function chooseBestMove(board, aiSymbol, humanSymbol) {
    const available = getAvailableMoves(board);
    if (available.length === 9) {
      return pickRandom([0, 2, 4, 6, 8]);
    }

    let bestScore = -Infinity;
    let bestMoves = [];

    for (const idx of available) {
      board[idx] = aiSymbol;
      const score = minimax(board, 0, false, aiSymbol, humanSymbol);
      board[idx] = null;

      if (score > bestScore) {
        bestScore = score;
        bestMoves = [idx];
      } else if (score === bestScore) {
        bestMoves.push(idx);
      }
    }

    return pickRandom(bestMoves);
  }

  function chooseAiMove() {
    const boardCopy = [...state.board];
    const aiSymbol = getAiSymbol();
    const humanSymbol = state.humanSymbol;
    const available = getAvailableMoves(boardCopy);

    if (available.length === 0) return null;

    if (state.difficulty === "easy") {
      if (Math.random() < 0.25) {
        const winMove = findWinningMove(boardCopy, aiSymbol);
        if (winMove !== null) return winMove;
      }
      return pickRandom(available);
    }

    if (state.difficulty === "medium") {
      if (Math.random() < 0.85) {
        const winMove = findWinningMove(boardCopy, aiSymbol);
        if (winMove !== null) return winMove;
      }
      if (Math.random() < 0.72) {
        const blockMove = findWinningMove(boardCopy, humanSymbol);
        if (blockMove !== null) return blockMove;
      }
      if (boardCopy[4] === null && Math.random() < 0.65) {
        return 4;
      }
      return pickRandom(available);
    }

    return chooseBestMove(boardCopy, aiSymbol, humanSymbol);
  }

  function updateLabels() {
    if (state.mode === "ai") {
      if (state.humanSymbol === "X") {
        labelXEl.textContent = "Siz (X)";
        labelOEl.textContent = "Bot (O)";
      } else {
        labelXEl.textContent = "Bot (X)";
        labelOEl.textContent = "Siz (O)";
      }
    } else {
      labelXEl.textContent = "O'yinchi X";
      labelOEl.textContent = "O'yinchi O";
    }
  }

  function updateScoreboard() {
    scoreXEl.textContent = String(state.scores.X);
    scoreOEl.textContent = String(state.scores.O);
    scoreDrawEl.textContent = String(state.scores.draw);

    cardXEl.classList.remove("active");
    cardOEl.classList.remove("active");
    cardDrawEl.classList.remove("active");

    if (state.isGameOver) {
      if (state.winner === "X") cardXEl.classList.add("active");
      else if (state.winner === "O") cardOEl.classList.add("active");
      else cardDrawEl.classList.add("active");
    } else if (state.currentTurn === "X") {
      cardXEl.classList.add("active");
    } else {
      cardOEl.classList.add("active");
    }
  }

  function updateStatus() {
    if (state.isGameOver) {
      if (state.winner === "draw") {
        statusBarEl.dataset.state = "draw";
        statusTextEl.textContent = "Durang! Yana urinib ko'ring";
      } else if (state.mode === "ai") {
        statusBarEl.dataset.state = `win-${state.winner}`;
        statusTextEl.textContent =
          state.winner === state.humanSymbol
            ? `Tabriklaymiz! Siz (${state.winner}) g'alaba qozondingiz!`
            : `Bot (${state.winner}) g'alaba qozondi!`;
      } else {
        statusBarEl.dataset.state = `win-${state.winner}`;
        statusTextEl.textContent = `${state.winner} o'yinchi g'alaba qozondi!`;
      }
      return;
    }

    statusBarEl.dataset.state = state.currentTurn;

    if (state.mode === "ai") {
      if (state.currentTurn === getAiSymbol()) {
        statusTextEl.textContent = `Bot (${state.currentTurn}) o'ylamoqda...`;
      } else {
        statusTextEl.textContent = `Sizning navbatingiz (${state.currentTurn})`;
      }
    } else {
      statusTextEl.textContent = `Navbat: ${state.currentTurn}`;
    }
  }

  function updateBoardInteractivity() {
    const canHumanInteract =
      !state.isGameOver &&
      !state.isAiThinking &&
      (state.mode === "pvp" || state.currentTurn === state.humanSymbol);

    boardEl.dataset.interactive = canHumanInteract ? "true" : "false";
    boardEl.dataset.turn = state.currentTurn;
    boardEl.classList.toggle("game-over", state.isGameOver);
  }

  function drawWinLine(combo, winner, animate = true) {
    const boardRect = boardEl.getBoundingClientRect();
    const startRect = cells[combo[0]].getBoundingClientRect();
    const endRect = cells[combo[2]].getBoundingClientRect();

    let x1 = startRect.left - boardRect.left + startRect.width / 2;
    let y1 = startRect.top - boardRect.top + startRect.height / 2;
    let x2 = endRect.left - boardRect.left + endRect.width / 2;
    let y2 = endRect.top - boardRect.top + endRect.height / 2;

    const dx = x2 - x1;
    const dy = y2 - y1;
    const baseLen = Math.hypot(dx, dy);

    if (baseLen > 0) {
      const extend = startRect.width * 0.24;
      const ux = dx / baseLen;
      const uy = dy / baseLen;
      x1 -= ux * extend;
      y1 -= uy * extend;
      x2 += ux * extend;
      y2 += uy * extend;
    }

    const totalLen = Math.hypot(x2 - x1, y2 - y1);

    winLineEl.setAttribute("x1", x1.toFixed(2));
    winLineEl.setAttribute("y1", y1.toFixed(2));
    winLineEl.setAttribute("x2", x2.toFixed(2));
    winLineEl.setAttribute("y2", y2.toFixed(2));
    winLineEl.setAttribute("class", `win-line win-line--${winner}`);

    if (animate) {
      winLineEl.style.transition = "none";
      winLineEl.style.strokeDasharray = `${totalLen}`;
      winLineEl.style.strokeDashoffset = `${totalLen}`;
      void winLineEl.getBoundingClientRect();
      winLineEl.style.transition = "";
      winLineEl.classList.add("visible");
      winLineEl.style.strokeDashoffset = "0";
    } else {
      winLineEl.style.transition = "none";
      winLineEl.style.strokeDasharray = `${totalLen}`;
      winLineEl.style.strokeDashoffset = "0";
      winLineEl.classList.add("visible");
    }
  }

  function clearWinLine() {
    winLineEl.classList.remove("visible", "win-line--X", "win-line--O");
    winLineEl.style.strokeDasharray = "";
    winLineEl.style.strokeDashoffset = "";
  }

  function clearAiTimeout() {
    if (state.aiTimeoutId !== null) {
      window.clearTimeout(state.aiTimeoutId);
      state.aiTimeoutId = null;
    }
    state.isAiThinking = false;
  }

  function scheduleAiMove() {
    clearAiTimeout();
    state.isAiThinking = true;
    updateBoardInteractivity();
    updateStatus();

    const delay = 320 + Math.floor(Math.random() * 140);
    state.aiTimeoutId = window.setTimeout(() => {
      state.aiTimeoutId = null;
      state.isAiThinking = false;
      if (state.isGameOver || state.mode !== "ai" || state.currentTurn !== getAiSymbol()) {
        updateBoardInteractivity();
        return;
      }
      const move = chooseAiMove();
      if (move !== null) {
        applyMove(move, getAiSymbol());
      }
    }, delay);
  }

  function applyMove(index, symbol) {
    if (state.isGameOver || state.board[index] !== null) return;

    state.board[index] = symbol;
    const cellEl = cells[index];
    cellEl.classList.add("occupied");
    cellEl.setAttribute("aria-label", `${getCellLabel(index)}: ${symbol}`);
    cellEl.appendChild(createMarkSvg(symbol));

    playMoveSound(symbol);

    const result = checkResult(state.board);
    if (result) {
      state.isGameOver = true;
      state.winner = result.winner;
      state.winningCombo = result.combo;

      if (result.winner === "draw") {
        state.scores.draw += 1;
        playDrawSound();
      } else {
        state.scores[result.winner] += 1;
        result.combo.forEach((idx) => {
          cells[idx].classList.add(`win-cell--${result.winner}`);
        });
        drawWinLine(result.combo, result.winner, true);
        playWinSound();
      }

      updateScoreboard();
      updateStatus();
      updateBoardInteractivity();
      return;
    }

    state.currentTurn = symbol === "X" ? "O" : "X";
    updateScoreboard();
    updateStatus();
    updateBoardInteractivity();

    if (state.mode === "ai" && state.currentTurn === getAiSymbol()) {
      scheduleAiMove();
    }
  }

  function getCellLabel(index) {
    const row = Math.floor(index / 3) + 1;
    const col = (index % 3) + 1;
    return `${row}-qator, ${col}-ustun`;
  }

  function resetRound() {
    clearAiTimeout();
    state.board.fill(null);
    state.currentTurn = "X";
    state.isGameOver = false;
    state.winningCombo = null;
    state.winner = null;

    cells.forEach((cell, idx) => {
      cell.innerHTML = "";
      cell.classList.remove("occupied", "win-cell--X", "win-cell--O");
      cell.setAttribute("aria-label", getCellLabel(idx));
    });

    clearWinLine();
    updateLabels();
    updateScoreboard();
    updateStatus();
    updateBoardInteractivity();

    if (state.mode === "ai" && state.currentTurn === getAiSymbol()) {
      scheduleAiMove();
    }
  }

  function resetScoresAndRound() {
    state.scores.X = 0;
    state.scores.O = 0;
    state.scores.draw = 0;
    resetRound();
  }

  function handleCellClick(event) {
    const cellEl = event.currentTarget;
    const index = Number(cellEl.dataset.index);

    if (
      state.isGameOver ||
      state.isAiThinking ||
      state.board[index] !== null ||
      (state.mode === "ai" && state.currentTurn !== state.humanSymbol)
    ) {
      return;
    }

    applyMove(index, state.currentTurn);
  }

  function handleCellKeyDown(event) {
    const index = Number(event.currentTarget.dataset.index);
    const row = Math.floor(index / 3);
    const col = index % 3;
    let nextIndex = null;

    switch (event.key) {
      case "ArrowRight":
        nextIndex = row * 3 + ((col + 1) % 3);
        break;
      case "ArrowLeft":
        nextIndex = row * 3 + ((col + 2) % 3);
        break;
      case "ArrowDown":
        nextIndex = ((row + 1) % 3) * 3 + col;
        break;
      case "ArrowUp":
        nextIndex = ((row + 2) % 3) * 3 + col;
        break;
      default:
        return;
    }

    event.preventDefault();
    cells[nextIndex].focus();
  }

  function setMode(nextMode) {
    if (state.mode === nextMode) return;
    state.mode = nextMode;

    modeButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.mode === nextMode);
    });
    aiOptionsEl.classList.toggle("hidden", nextMode !== "ai");
    resetScoresAndRound();
  }

  function setDifficulty(nextDifficulty) {
    if (state.difficulty === nextDifficulty) return;
    state.difficulty = nextDifficulty;

    difficultyButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.difficulty === nextDifficulty);
    });
    resetRound();
  }

  function setHumanSymbol(nextSymbol) {
    if (state.humanSymbol === nextSymbol) return;
    state.humanSymbol = nextSymbol;

    symbolButtons.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.symbol === nextSymbol);
    });
    resetScoresAndRound();
  }

  function toggleSound() {
    state.soundEnabled = !state.soundEnabled;
    soundToggleBtn.setAttribute("aria-pressed", String(state.soundEnabled));
    if (state.soundEnabled) {
      playTone(580, 0.08, 0, "sine", 0.05);
    }
  }

  cells.forEach((cell) => {
    cell.addEventListener("click", handleCellClick);
    cell.addEventListener("keydown", handleCellKeyDown);
  });

  modeButtons.forEach((btn) => {
    btn.addEventListener("click", () => setMode(btn.dataset.mode));
  });

  difficultyButtons.forEach((btn) => {
    btn.addEventListener("click", () => setDifficulty(btn.dataset.difficulty));
  });

  symbolButtons.forEach((btn) => {
    btn.addEventListener("click", () => setHumanSymbol(btn.dataset.symbol));
  });

  restartBtn.addEventListener("click", resetRound);
  resetScoreBtn.addEventListener("click", resetScoresAndRound);
  soundToggleBtn.addEventListener("click", toggleSound);

  window.addEventListener("resize", () => {
    if (state.isGameOver && state.winningCombo && state.winner) {
      drawWinLine(state.winningCombo, state.winner, false);
    }
  });

  updateLabels();
  updateScoreboard();
  updateStatus();
  updateBoardInteractivity();
})();
