/*
 * Online leaderboard settings, shared by every game on the site.
 *
 * Copy these two values from your Supabase project:
 *   Project Settings → API (or "Connect") → Project URL, and the publishable / anon key.
 *
 * The publishable key is designed to be public, so it's fine in a public website.
 * What visitors can actually do is limited by the database rules in
 * each game's supabase-setup.sql (read scores, add a score; nothing else).
 *
 * Leave them empty and the game keeps scores in the player's own browser instead.
 */
window.CIPHER_CONFIG = {
  supabaseUrl: 'https://tvhaqgbazkwqsjqcvoaz.supabase.co',
  supabaseKey: 'sb_publishable__YqJ73LVKQjmKMIDbtWo5A_TuA7_g0q',
};
