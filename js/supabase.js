// The Supabase client for the web app: one factory, lazily loaded.
//
// The fleet's pattern (the same one the other PathoMnemonic apps
// use): supabase-js as an ES module from the CDN, createClient with
// the project's anon key, the app's own schema selected, and a
// per app auth storage key. The anon key is a public client key by
// design; row level security is the boundary. The service role key
// never appears in client code.
//
// Loading is lazy and shared: the first caller starts the import,
// every caller awaits the same promise. Pages that never sign a
// reader in still get the client, because Pro state and preference
// sync ride on the session it restores.
(function (global) {
  "use strict";

  var cfg = global.AppConfig;
  var clientPromise = null;

  function client() {
    if (!clientPromise) {
      clientPromise = import(
        "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm"
      ).then(function (mod) {
        return mod.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_ANON_KEY, {
          db: { schema: "slow_news" },
          auth: {
            storageKey: "essentialist-auth",
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        });
      });
    }
    return clientPromise;
  }

  global.EssentialistSupabase = { client: client };
})(typeof window !== "undefined" ? window : globalThis);
