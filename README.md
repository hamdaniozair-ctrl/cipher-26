# Cipher 26

A code-breaking card puzzle played against the clock.

26 cards (A–Z, worth 1–26) are dealt with random colours and suits. A set of rules is shown, and exactly one group of four cards satisfies every rule. Type the four letters in alphabetical order as fast as you can. Each wrong guess adds 10 seconds.

## Files

| File | What it does |
| --- | --- |
| `index.html` | Page layout |
| `style.css` | Look and feel |
| `game.js` | Deals cards and generates rules with exactly one solution |
| `app.js` | Timer, code entry, cross-outs and the leaderboard |
| `config.js` | Supabase settings for the online leaderboard |
| `supabase-setup.sql` | Creates the leaderboard table and its access rules |

## Run it locally

```bash
python3 -m http.server 8026
```

Then open http://localhost:8026. Add `?seed=5` to the address to replay the same puzzles.

## Leaderboard

With `config.js` empty, scores are kept in each player's own browser. To share one leaderboard, create a free Supabase project, run `supabase-setup.sql` in its SQL Editor, and paste the project URL and publishable key into `config.js`.
