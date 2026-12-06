# Rocket Projects

Small timed puzzle games with shared online leaderboards.

Live at https://hamdaniozair-ctrl.github.io/rocket-projects/

| Game | What it is |
| --- | --- |
| [Cipher 26](cipher-26/) | 26 cards and a set of rules. Exactly one group of four cards fits every rule: type its letters in alphabetical order as fast as you can. |
| [Loop 20](loop-20/) | Draw one closed fence loop along the grid lines so every number shows how many of its square's sides are fences. Easy 5×5, Medium 8×8, Hard 12×12. |

In both games a wrong answer adds 10 seconds, and the fastest times go on a top 10 with three-letter initials.

## Files

| Path | What it does |
| --- | --- |
| `index.html` | Home page linking to each game |
| `config.js` | Supabase settings for the online leaderboards, shared by every game |
| `cipher-26/` | Cipher 26: `game.js` deals cards and makes rules with one answer, `app.js` runs the page |
| `loop-20/` | Loop 20: `loop.js` makes and checks puzzles, `worker.js` builds them in the background, `app.js` runs the page |
| `*/supabase-setup.sql` | Creates each game's leaderboard table and its access rules |

## Run it locally

```bash
python3 -m http.server 8026
```

Then open http://localhost:8026. Add `?seed=5` to a game's address to replay the same puzzles.

## Leaderboards

With `config.js` empty, scores are kept in each player's own browser. To share them, create a free Supabase project, run each game's `supabase-setup.sql` in its SQL Editor, and paste the project URL and publishable key into `config.js`. The publishable key is meant to be public; the database rules only let visitors read scores and add new ones.

## Updating Loop 20

`loop-20/index.html` and `loop-20/app.js` load the scripts with `?v=2`. Raise that number whenever you change those files, so returning players get the new version instead of an old copy their browser saved.
