/* Cipher 26 — page logic: board, timer, code entry and leaderboard. */
(() => {
  'use strict';

  const { COLORS, SUITS, generatePuzzle, validateCode } = window.Cipher;
  const PENALTY_MS = 10_000;
  const $ = (sel) => document.querySelector(sel);

  const els = {
    board: $('#board'),
    start: $('#start-screen'),
    startBtn: $('#start-btn'),
    round: $('#round'),
    timer: $('#timer'),
    rulesTitle: $('#rules-title'),
    rules: $('#rules'),
    form: $('#code-form'),
    code: $('#code'),
    msg: $('#msg'),
    giveUp: $('#giveup'),
    result: $('#result'),
    resultTitle: $('#result-title'),
    resultDetail: $('#result-detail'),
    initialsWrap: $('#initials-wrap'),
    initials: [...document.querySelectorAll('.initial')],
    save: $('#save-score'),
    next: $('#next-btn'),
    leaderboard: $('#leaderboard'),
  };

  const state = {
    round: 0,
    puzzle: null,
    running: false,
    startedAt: 0,
    penaltyMs: 0,
    finalMs: 0,
    wrong: 0,
    timerId: 0,
  };

  // Add ?seed=123 to the URL to replay the same sequence of puzzles.
  const seedParam = new URLSearchParams(location.search).get('seed');

  // ---------- Leaderboard ----------
  // Two interchangeable stores with the same methods:
  //   list()          → top scores, fastest first: [{ id, name, ms }]
  //   add(name, ms)   → saves a score and returns its id
  // The online one is used when config.js has Supabase settings.

  const LIMIT = 10;

  const LocalLeaderboard = {
    KEY: 'cipher26.leaderboard.v1',
    online: false,
    async list() {
      try {
        const data = JSON.parse(localStorage.getItem(this.KEY));
        return Array.isArray(data) ? data : [];
      } catch {
        return [];
      }
    },
    async add(name, ms) {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      const list = await this.list();
      list.push({ id, name, ms });
      list.sort((a, b) => a.ms - b.ms);
      try {
        localStorage.setItem(this.KEY, JSON.stringify(list.slice(0, LIMIT)));
      } catch {}
      return id;
    },
  };

  // Talks to Supabase's REST API with plain fetch(), so no extra library is needed.
  function makeOnlineLeaderboard({ supabaseUrl, supabaseKey }) {
    const endpoint = `${supabaseUrl.replace(/\/+$/, '')}/rest/v1/scores`;
    const headers = { apikey: supabaseKey, 'Content-Type': 'application/json' };
    // Older "anon" keys are JWTs and also go in the Authorization header.
    if (supabaseKey.startsWith('eyJ')) headers.Authorization = `Bearer ${supabaseKey}`;

    return {
      online: true,
      async list() {
        const res = await fetch(`${endpoint}?select=id,name,ms&order=ms.asc,created_at.asc&limit=${LIMIT}`, { headers });
        if (!res.ok) throw new Error(`Leaderboard read failed (${res.status})`);
        return res.json();
      },
      async add(name, ms) {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { ...headers, Prefer: 'return=representation' },
          body: JSON.stringify({ name, ms }),
        });
        if (!res.ok) throw new Error(`Leaderboard save failed (${res.status})`);
        const [row] = await res.json();
        return row.id;
      },
    };
  }

  const config = window.CIPHER_CONFIG || {};
  const Leaderboard = config.supabaseUrl && config.supabaseKey ? makeOnlineLeaderboard(config) : LocalLeaderboard;

  const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);

  function fmt(ms) {
    const tenths = Math.floor(ms / 100);
    const m = Math.floor(tenths / 600);
    const s = Math.floor(tenths / 10) % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths % 10}`;
  }

  async function renderLeaderboard(highlightId) {
    let list;
    try {
      list = await Leaderboard.list();
    } catch (err) {
      console.error(err);
      els.leaderboard.innerHTML = '<li class="empty">Couldn\'t load scores.<br>Check your connection.</li>';
      return;
    }
    if (!list.length) {
      els.leaderboard.innerHTML = '<li class="empty">No scores yet.<br>Be the first!</li>';
      return;
    }
    els.leaderboard.innerHTML = list
      .map(
        (e, i) =>
          `<li class="${e.id === highlightId ? 'new' : ''}"><span class="rank">${i + 1}.</span>` +
          `<span class="name">${esc(e.name)}</span><span class="time">${fmt(e.ms)}</span></li>`
      )
      .join('');
  }

  // ---------- Board ----------

  function renderFacedown() {
    els.board.innerHTML = Array.from({ length: 26 }, (_, i) => `<div class="card facedown" style="--i:${i}"></div>`).join('');
  }

  function renderBoard(deck) {
    els.board.innerHTML = deck
      .map((card, i) => {
        const col = COLORS[card.color];
        const suit = SUITS[card.suit];
        return (
          `<button type="button" class="card" data-i="${i}" aria-pressed="false" ` +
          `aria-label="${card.letter}, ${card.value}, ${col.name}, ${suit.name}" ` +
          `style="--i:${i};--bg-c:${col.hex};--ink:${col.ink}">` +
          `<span class="num">${card.value}</span><span class="letter">${card.letter}</span>` +
          `<span class="pip">${suit.symbol}</span></button>`
        );
      })
      .join('');
  }

  // Click a card to cross it out (a scratchpad for ruling cards out).
  els.board.addEventListener('click', (e) => {
    const card = e.target.closest('.card[data-i]');
    if (!card || !state.running) return;
    const crossed = card.classList.toggle('crossed');
    card.setAttribute('aria-pressed', String(crossed));
  });

  function revealAnswer() {
    const answer = new Set(state.puzzle.answer);
    els.board.querySelectorAll('.card[data-i]').forEach((el) => {
      const hit = answer.has(state.puzzle.deck[el.dataset.i].letter);
      el.classList.toggle('answer', hit);
      if (hit) el.classList.remove('crossed');
    });
  }

  // ---------- Timer ----------

  const elapsed = () => performance.now() - state.startedAt + state.penaltyMs;
  const tick = () => (els.timer.textContent = fmt(elapsed()));

  function retrigger(el, cls) {
    el.classList.remove(cls);
    void el.offsetWidth; // restart the CSS animation
    el.classList.add(cls);
  }

  // ---------- Round flow ----------

  function startRound() {
    const seed = seedParam != null ? Number(seedParam) + state.round : undefined;
    state.round++;
    state.puzzle = generatePuzzle(seed);

    renderBoard(state.puzzle.deck);
    els.rulesTitle.textContent = 'Rules';
    els.rules.classList.remove('how');
    els.rules.innerHTML = state.puzzle.rules.map((r) => `<li><span>${r.html}</span></li>`).join('');
    els.round.textContent = state.round;

    els.start.hidden = true;
    els.result.hidden = true;
    els.result.querySelector('.result-note')?.remove();
    els.form.hidden = false;
    els.code.value = '';
    setMsg('');

    state.penaltyMs = 0;
    state.wrong = 0;
    state.running = true;
    state.startedAt = performance.now();
    clearInterval(state.timerId);
    state.timerId = setInterval(tick, 100);
    tick();
    els.code.focus();
  }

  function setMsg(text, kind = '') {
    els.msg.textContent = text;
    els.msg.className = `msg ${kind}`;
  }

  function finish() {
    state.running = false;
    clearInterval(state.timerId);
    state.finalMs = elapsed();
    els.timer.textContent = fmt(state.finalMs);
    revealAnswer();
    els.form.hidden = true;
    els.result.hidden = false;
  }

  async function win() {
    finish();
    const { answer } = state.puzzle;
    els.result.className = 'result win';
    els.resultTitle.textContent = 'Code cracked!';
    const misses = state.wrong ? ` with ${state.wrong} wrong guess${state.wrong === 1 ? '' : 'es'}` : ' first try';
    els.resultDetail.innerHTML = `<b>${answer}</b> in <b>${fmt(state.finalMs)}</b>${misses}.`;

    let qualifies = true; // if scores can't be loaded, let the player try to save anyway
    try {
      const list = await Leaderboard.list();
      qualifies = list.length < LIMIT || state.finalMs < list[list.length - 1].ms;
    } catch (err) {
      console.error(err);
    }
    els.initialsWrap.hidden = !qualifies;
    if (qualifies) {
      const last = localStorage.getItem('cipher26.initials') || '';
      els.initials.forEach((inp, i) => (inp.value = last[i] || ''));
      updateSaveButton();
      els.initials[0].focus();
    } else {
      els.resultDetail.innerHTML += ' Not quite fast enough for the top 10.';
      els.next.focus();
    }
  }

  function giveUp() {
    if (!state.running) return;
    finish();
    els.result.className = 'result lose';
    els.resultTitle.textContent = 'Code revealed';
    els.resultDetail.innerHTML = `The answer was <b>${state.puzzle.answer}</b>.`;
    els.initialsWrap.hidden = true;
    els.next.focus();
  }

  els.code.addEventListener('input', () => {
    els.code.value = els.code.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
  });

  els.form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (!state.running) return;
    const { code, error } = validateCode(els.code.value);
    if (error) {
      setMsg(error, 'warn');
      return;
    }
    if (code === state.puzzle.answer) {
      win();
      return;
    }
    state.wrong++;
    state.penaltyMs += PENALTY_MS;
    tick();
    setMsg(`${code} isn't it. +10 seconds.`, 'bad');
    retrigger(els.form, 'shake');
    retrigger(els.timer, 'penalty');
    els.code.select();
  });

  // ---------- Arcade-style initials ----------

  const initialsValue = () => els.initials.map((i) => i.value).join('');
  const updateSaveButton = () => (els.save.disabled = !/^[A-Z]{3}$/.test(initialsValue()));

  els.initials.forEach((inp, idx) => {
    inp.addEventListener('focus', () => inp.select());
    inp.addEventListener('input', () => {
      const letters = inp.value.toUpperCase().replace(/[^A-Z]/g, '');
      // One letter replaces this box; several (e.g. pasted "OZH") spread across the boxes.
      const spread = letters.length > 2 ? letters.slice(0, 3 - idx) : letters.slice(-1);
      let last = idx;
      [...spread].forEach((ch, k) => {
        els.initials[idx + k].value = ch;
        last = idx + k;
      });
      if (!spread) inp.value = '';
      const nextBox = els.initials[Math.min(last + (spread ? 1 : 0), 2)];
      nextBox.focus();
      updateSaveButton();
    });
    inp.addEventListener('keydown', (e) => {
      const prev = els.initials[idx - 1];
      const next = els.initials[idx + 1];
      if (e.key === 'Backspace' && !inp.value && prev) {
        e.preventDefault();
        prev.value = '';
        prev.focus();
      } else if (e.key === 'ArrowLeft' && prev) {
        prev.focus();
      } else if (e.key === 'ArrowRight' && next) {
        next.focus();
      } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        // Spin through the alphabet like an old arcade cabinet.
        e.preventDefault();
        const code = inp.value ? inp.value.charCodeAt(0) - 65 : e.key === 'ArrowUp' ? 25 : 0;
        const step = e.key === 'ArrowUp' ? 1 : -1;
        inp.value = String.fromCharCode(65 + ((code + step + 26) % 26));
        inp.select();
      } else if (e.key === 'Enter') {
        e.preventDefault(); // stop the same Enter from also pressing "Next round"
        saveScore();
      }
      updateSaveButton();
    });
  });

  async function saveScore() {
    const name = initialsValue();
    if (!/^[A-Z]{3}$/.test(name) || els.save.dataset.busy) return;
    els.save.dataset.busy = '1';
    els.save.disabled = true;
    els.save.textContent = 'Saving…';
    try {
      const id = await Leaderboard.add(name, Math.round(state.finalMs));
      try {
        localStorage.setItem('cipher26.initials', name);
      } catch {}
      els.initialsWrap.hidden = true;
      await renderLeaderboard(id);
      els.next.focus();
    } catch (err) {
      console.error(err);
      setResultNote("Couldn't save your score. Try again in a moment.");
    } finally {
      delete els.save.dataset.busy;
      els.save.textContent = 'Save score';
      updateSaveButton();
    }
  }

  function setResultNote(text) {
    let note = els.result.querySelector('.result-note');
    if (!note) {
      note = document.createElement('p');
      note.className = 'msg bad result-note';
      els.initialsWrap.append(note);
    }
    note.textContent = text;
  }

  // ---------- Wire up ----------

  els.startBtn.addEventListener('click', startRound);
  els.next.addEventListener('click', startRound);
  els.giveUp.addEventListener('click', giveUp);
  els.save.addEventListener('click', saveScore);

  renderFacedown();
  renderLeaderboard();
  if (Leaderboard.online) setInterval(() => !state.running && renderLeaderboard(), 30_000); // pick up other players' scores
  els.startBtn.focus();
})();
