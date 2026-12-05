/*
 * Cipher 26 — puzzle engine (no DOM code in here).
 *
 * A deck is 26 cards A..Z (values 1..26). Each card gets one of 5 colours and
 * one of 5 suits; every colour group and suit group has between 2 and 9 cards.
 *
 * A puzzle is a deck plus a list of rules. Exactly one set of four cards
 * (written in ascending order, so card 1 < card 2 < card 3 < card 4)
 * satisfies every rule.
 *
 * How puzzles are generated:
 *   1. Deal a random deck and secretly pick a random 4-card answer.
 *   2. Build a pool of candidate rules that the answer satisfies.
 *   3. Keep adding rules until only one of the 14,950 possible codes survives.
 *   4. Drop any rule that turns out to be unnecessary, so every rule matters.
 */
(function (root) {
  'use strict';

  const COLORS = [
    { name: 'Red', hex: '#ef4444', ink: '#ffffff' },
    { name: 'Blue', hex: '#3b82f6', ink: '#ffffff' },
    { name: 'Green', hex: '#16a34a', ink: '#ffffff' },
    { name: 'Yellow', hex: '#facc15', ink: '#1a1a1a' },
    { name: 'Purple', hex: '#a855f7', ink: '#ffffff' },
  ];

  const SUITS = [
    { name: 'Spades', symbol: '♠' },
    { name: 'Hearts', symbol: '♥' },
    { name: 'Diamonds', symbol: '♦' },
    { name: 'Clubs', symbol: '♣' },
    { name: 'Stars', symbol: '★' },
  ];

  const VOWELS = new Set(['A', 'E', 'I', 'O', 'U']);
  const PRIMES = new Set([2, 3, 5, 7, 11, 13, 17, 19, 23]);
  const ORD = ['1st', '2nd', '3rd', '4th'];

  const MIN_RULES = 3;
  const MAX_RULES = 6;

  // ---------- Randomness (seedable so a puzzle can be replayed) ----------

  function makeRng(seed) {
    if (seed == null || Number.isNaN(seed)) return Math.random;
    let a = seed >>> 0;
    return function () {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  const randInt = (rng, lo, hi) => lo + Math.floor(rng() * (hi - lo + 1));
  const pick = (rng, arr) => arr[Math.floor(rng() * arr.length)];
  function shuffle(rng, arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // ---------- Deck ----------

  // Split 26 cards into 5 groups, each 2..9. Uneven weights give some variety
  // (e.g. 9/7/4/4/2 as well as 6/5/5/5/5).
  function groupSizes(rng) {
    const sizes = [2, 2, 2, 2, 2];
    const weights = sizes.map(() => 0.2 + rng());
    let left = 26 - 10;
    while (left > 0) {
      const total = weights.reduce((s, w, i) => s + (sizes[i] < 9 ? w : 0), 0);
      let r = rng() * total;
      let i = 0;
      for (; i < 5; i++) {
        if (sizes[i] >= 9) continue;
        r -= weights[i];
        if (r <= 0) break;
      }
      if (i === 5) i = sizes.findIndex((s) => s < 9);
      sizes[i]++;
      left--;
    }
    return sizes;
  }

  function makeDeck(rng) {
    const colorBag = shuffle(rng, groupSizes(rng).flatMap((n, i) => Array(n).fill(i)));
    const suitBag = shuffle(rng, groupSizes(rng).flatMap((n, i) => Array(n).fill(i)));
    return Array.from({ length: 26 }, (_, i) => ({
      letter: String.fromCharCode(65 + i),
      value: i + 1,
      color: colorBag[i],
      suit: suitBag[i],
    }));
  }

  // All 14,950 ways to choose 4 of 26 cards, as ascending index lists.
  const COMBOS = [];
  for (let a = 0; a < 26; a++)
    for (let b = a + 1; b < 26; b++)
      for (let c = b + 1; c < 26; c++)
        for (let d = c + 1; d < 26; d++) COMBOS.push([a, b, c, d]);

  // ---------- Helpers used by rules ----------

  const sumOf = (cs) => cs[0].value + cs[1].value + cs[2].value + cs[3].value;
  const distinctOf = (cs, key) => new Set(cs.map((c) => c[key])).size;
  const countOf = (cs, f) => cs.reduce((n, c) => n + (f(c) ? 1 : 0), 0);
  const isVowel = (c) => VOWELS.has(c.letter);
  const isPrime = (c) => PRIMES.has(c.value);
  const isOdd = (c) => c.value % 2 === 1;
  const consecutivePairs = (cs) => countOf([0, 1, 2], (i) => cs[i + 1].value - cs[i].value === 1);

  function countBy(deck, key, n) {
    const counts = Array(n).fill(0);
    deck.forEach((c) => counts[c[key]]++);
    return counts;
  }
  // Index of the single largest (dir=1) or smallest (dir=-1) count, or -1 on a tie.
  function uniqueExtreme(counts, dir) {
    const target = dir > 0 ? Math.max(...counts) : Math.min(...counts);
    const hits = counts.filter((c) => c === target).length;
    return hits === 1 ? counts.indexOf(target) : -1;
  }

  const colorTag = (i) =>
    `<span class="chip" style="--chip:${COLORS[i].hex};--chip-ink:${COLORS[i].ink}">${COLORS[i].name}</span>`;
  const suitTag = (i) => `<span class="suit-tag">${SUITS[i].symbol} ${SUITS[i].name}</span>`;
  const letterVal = (v) => `<b>${String.fromCharCode(64 + v)}</b> (${v})`;
  const nCards = (n) => `<b>${n}</b> card${n === 1 ? '' : 's'}`;
  const relWord = (sign) => (sign > 0 ? '<b>greater than</b>' : sign < 0 ? '<b>less than</b>' : '<b>equal to</b>');

  // ---------- Candidate rules (all true for the target answer t) ----------

  function buildCandidates(deck, t, rng) {
    const out = [];
    // `family` groups rules about the same thing, so we never show two of them.
    const add = (family, html, test) => out.push({ family, html, test });

    const colorCounts = countBy(deck, 'color', COLORS.length);
    const suitCounts = countBy(deck, 'suit', SUITS.length);
    const mostColor = uniqueExtreme(colorCounts, 1);
    const leastColor = uniqueExtreme(colorCounts, -1);
    const mostSuit = uniqueExtreme(suitCounts, 1);
    const leastSuit = uniqueExtreme(suitCounts, -1);

    // --- Sum of the code ---
    const S = sumOf(t);
    add('sum', `The four cards add up to exactly <b>${S}</b>`, (cs) => sumOf(cs) === S);
    const hi = S + randInt(rng, 0, 6);
    add('sum', `The four cards add up to <b>${hi}</b> or less`, (cs) => sumOf(cs) <= hi);
    const lo = S - randInt(rng, 0, 6);
    add('sum', `The four cards add up to <b>${lo}</b> or more`, (cs) => sumOf(cs) >= lo);
    const rLo = S - randInt(rng, 1, 5);
    const rHi = S + randInt(rng, 1, 5);
    add('sum', `The four cards add up to between <b>${rLo}</b> and <b>${rHi}</b>`, (cs) => {
      const s = sumOf(cs);
      return s >= rLo && s <= rHi;
    });
    const sOdd = S % 2;
    add('sumparity', `The sum of all four cards is <b>${sOdd ? 'odd' : 'even'}</b>`, (cs) => sumOf(cs) % 2 === sOdd);
    for (const m of [3, 4, 5, 7]) {
      if (S % m === 0) add('summult', `The sum of all four cards is a multiple of <b>${m}</b>`, (cs) => sumOf(cs) % m === 0);
    }

    // --- Variety of colours and suits ---
    const kc = distinctOf(t, 'color');
    add(
      'ncolors',
      kc === 4 ? 'All four cards are <b>different colours</b>'
        : kc === 1 ? 'All four cards are the <b>same colour</b>'
        : `Exactly <b>${kc}</b> different colours are used`,
      (cs) => distinctOf(cs, 'color') === kc
    );
    const ks = distinctOf(t, 'suit');
    add(
      'nsuits',
      ks === 4 ? 'All four cards are <b>different suits</b>'
        : ks === 1 ? 'All four cards are the <b>same suit</b>'
        : `Exactly <b>${ks}</b> different suits are used`,
      (cs) => distinctOf(cs, 'suit') === ks
    );

    // --- Counts inside the code ---
    const nOdd = countOf(t, isOdd);
    add(
      'nodd',
      nOdd === 0 ? 'All four cards are <b>even</b>'
        : nOdd === 4 ? 'All four cards are <b>odd</b>'
        : `Exactly ${nCards(nOdd)} ${nOdd === 1 ? 'is' : 'are'} odd`,
      (cs) => countOf(cs, isOdd) === nOdd
    );
    const nVow = countOf(t, isVowel);
    add(
      'nvowel',
      nVow === 0 ? 'The code contains <b>no vowels</b>' : `The code contains exactly <b>${nVow}</b> vowel${nVow === 1 ? '' : 's'}`,
      (cs) => countOf(cs, isVowel) === nVow
    );
    const nPrime = countOf(t, isPrime);
    add(
      'nprime',
      nPrime === 0 ? 'None of the cards is a <b>prime number</b>' : `Exactly ${nCards(nPrime)} ${nPrime === 1 ? 'is a' : 'are'} <b>prime number${nPrime === 1 ? '' : 's'}</b>`,
      (cs) => countOf(cs, isPrime) === nPrime
    );
    const nCon = consecutivePairs(t);
    add(
      'consec',
      nCon === 0 ? 'No two cards are <b>consecutive letters</b> (like D, E)'
        : `Exactly <b>${nCon}</b> pair${nCon === 1 ? '' : 's'} of <b>consecutive letters</b> (like D, E)`,
      (cs) => consecutivePairs(cs) === nCon
    );
    COLORS.forEach((_, c) => {
      const n = countOf(t, (x) => x.color === c);
      add(
        `ncolor${c}`,
        n === 0 ? `No ${colorTag(c)} cards are used` : `Exactly ${nCards(n)} ${n === 1 ? 'is' : 'are'} ${colorTag(c)}`,
        (cs) => countOf(cs, (x) => x.color === c) === n
      );
    });
    SUITS.forEach((_, s) => {
      const n = countOf(t, (x) => x.suit === s);
      add(
        `nsuit${s}`,
        n === 0 ? `No ${suitTag(s)} are used` : `Exactly ${nCards(n)} ${n === 1 ? 'is' : 'are'} ${suitTag(s)}`,
        (cs) => countOf(cs, (x) => x.suit === s) === n
      );
    });

    // --- Rules about one position ---
    for (let i = 0; i < 4; i++) {
      const card = t[i];
      const who = `The <b>${ORD[i]}</b> card`;

      const c = card.color;
      if (c === mostColor) add(`c${i}`, `${who}'s colour is the <b>most common colour</b> on the board`, (cs) => cs[i].color === c);
      else if (c === leastColor) add(`c${i}`, `${who}'s colour is the <b>least common colour</b> on the board`, (cs) => cs[i].color === c);
      else add(`c${i}`, `${who} is ${colorTag(c)}`, (cs) => cs[i].color === c);

      const s = card.suit;
      if (s === mostSuit) add(`s${i}`, `${who}'s suit is the <b>most common suit</b> on the board`, (cs) => cs[i].suit === s);
      else if (s === leastSuit) add(`s${i}`, `${who}'s suit is the <b>least common suit</b> on the board`, (cs) => cs[i].suit === s);
      else add(`s${i}`, `${who} is ${suitTag(s)}`, (cs) => cs[i].suit === s);

      const odd = isOdd(card);
      add(`p${i}`, `${who} is <b>${odd ? 'odd' : 'even'}</b>`, (cs) => isOdd(cs[i]) === odd);

      const vow = isVowel(card);
      add(`v${i}`, `${who} is a <b>${vow ? 'vowel' : 'consonant'}</b>`, (cs) => isVowel(cs[i]) === vow);

      const prime = isPrime(card);
      add(`pr${i}`, `${who} <b>is${prime ? '' : ' not'}</b> a prime number`, (cs) => isPrime(cs[i]) === prime);

      if (rng() < 0.5) {
        const x = Math.max(1, card.value - randInt(rng, 0, 4));
        add(`b${i}`, `${who} is ${letterVal(x)} or later`, (cs) => cs[i].value >= x);
      } else {
        const x = Math.min(26, card.value + randInt(rng, 0, 4));
        add(`b${i}`, `${who} is ${letterVal(x)} or earlier`, (cs) => cs[i].value <= x);
      }
    }

    // --- Rules comparing two positions ---
    for (let i = 0; i < 4; i++) {
      for (let j = i + 1; j < 4; j++) {
        const sameC = t[i].color === t[j].color;
        add(
          `cc${i}${j}`,
          `The <b>${ORD[i]}</b> and <b>${ORD[j]}</b> cards are ${sameC ? 'the <b>same colour</b>' : '<b>different colours</b>'}`,
          (cs) => (cs[i].color === cs[j].color) === sameC
        );
        const sameS = t[i].suit === t[j].suit;
        add(
          `ss${i}${j}`,
          `The <b>${ORD[i]}</b> and <b>${ORD[j]}</b> cards are ${sameS ? 'the <b>same suit</b>' : '<b>different suits</b>'}`,
          (cs) => (cs[i].suit === cs[j].suit) === sameS
        );
      }
    }
    for (const [i, j] of [[0, 1], [1, 2], [2, 3], [0, 3]]) {
      const d = t[j].value - t[i].value;
      const lead = `The <b>${ORD[j]}</b> card is`;
      const tail = `letter${d === 1 ? '' : 's'} after the <b>${ORD[i]}</b>`;
      const r = rng();
      if (r < 0.5) {
        add(`g${i}${j}`, `${lead} exactly <b>${d}</b> ${tail}`, (cs) => cs[j].value - cs[i].value === d);
      } else if (r < 0.75) {
        const x = d + randInt(rng, 0, 3);
        add(`g${i}${j}`, `${lead} at most <b>${x}</b> letter${x === 1 ? '' : 's'} after the <b>${ORD[i]}</b>`,(cs) => cs[j].value - cs[i].value <= x);
      } else {
        const x = Math.max(1, d - randInt(rng, 0, 3));
        add(`g${i}${j}`, `${lead} at least <b>${x}</b> letter${x === 1 ? '' : 's'} after the <b>${ORD[i]}</b>`, (cs) => cs[j].value - cs[i].value >= x);
      }
    }
    const outer = Math.sign(t[0].value + t[3].value - t[1].value - t[2].value);
    add(
      'outer',
      `<b>1st + 4th</b> is ${relWord(outer)} <b>2nd + 3rd</b>`,
      (cs) => Math.sign(cs[0].value + cs[3].value - cs[1].value - cs[2].value) === outer
    );
    const front = Math.sign(t[0].value + t[1].value - t[2].value);
    add('front', `<b>1st + 2nd</b> is ${relWord(front)} the <b>3rd</b>`, (cs) => Math.sign(cs[0].value + cs[1].value - cs[2].value) === front);

    return out;
  }

  // ---------- Puzzle generation ----------

  function countSolutions(all, rules, stopAfter = 2) {
    let n = 0;
    for (const cs of all) {
      if (rules.every((r) => r.test(cs)) && ++n >= stopAfter) break;
    }
    return n;
  }

  function generatePuzzle(seed) {
    const rng = makeRng(seed);
    for (let attempt = 0; attempt < 500; attempt++) {
      const deck = makeDeck(rng);
      const all = COMBOS.map((ix) => ix.map((i) => deck[i]));
      const target = pick(rng, all);
      const candidates = shuffle(rng, buildCandidates(deck, target, rng));

      let remaining = all;
      const chosen = [];
      const usedFamilies = new Set();
      while (remaining.length > 1 && chosen.length < 8) {
        const options = [];
        for (const rule of candidates) {
          if (usedFamilies.has(rule.family)) continue;
          const kept = remaining.filter(rule.test);
          if (kept.length < remaining.length) options.push({ rule, kept, ratio: kept.length / remaining.length });
        }
        if (!options.length) break;

        let pool;
        if (remaining.length > 60) {
          // Early on, prefer medium-strength rules so no single rule gives the game away.
          pool = options.filter((o) => o.ratio >= 0.1 && o.ratio <= 0.6);
          if (!pool.length) pool = options;
        } else {
          // Near the end, pick among the rules that narrow things down the most.
          const best = Math.min(...options.map((o) => o.kept.length));
          pool = options.filter((o) => o.kept.length === best);
        }
        const choice = pick(rng, pool);
        chosen.push(choice.rule);
        usedFamilies.add(choice.rule.family);
        remaining = choice.kept;
      }
      if (remaining.length !== 1) continue;

      // Remove any rule the puzzle doesn't actually need.
      let rules = chosen;
      for (const rule of shuffle(rng, chosen)) {
        const without = rules.filter((r) => r !== rule);
        if (countSolutions(all, without) === 1) rules = without;
      }
      if (rules.length < MIN_RULES || rules.length > MAX_RULES) continue;

      return {
        deck,
        rules: shuffle(rng, rules).map(({ html, test }) => ({ html, test })),
        answer: target.map((c) => c.letter).join(''),
      };
    }
    throw new Error('Could not generate a puzzle');
  }

  // Checks the shape of a typed code. Returns { code } or { error }.
  function validateCode(raw) {
    const code = String(raw || '').toUpperCase().replace(/\s+/g, '');
    if (!/^[A-Z]{4}$/.test(code)) return { error: 'Enter exactly four letters (A–Z).' };
    if (new Set(code).size !== 4) return { error: 'Each card can only be used once.' };
    for (let i = 1; i < 4; i++) {
      if (code[i] < code[i - 1]) return { error: 'Cards must be entered in alphabetical order.' };
    }
    return { code };
  }

  const api = { COLORS, SUITS, COMBOS, makeRng, generatePuzzle, validateCode, countSolutions };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Cipher = api;
})(typeof window !== 'undefined' ? window : globalThis);
