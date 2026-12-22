# JourStory

A small, pink, 18+ social platform by Julie Janssen. The independent edition uses GitHub Pages for the interface and a separate Supabase project in Frankfurt for authentication, PostgreSQL, private media and server-side request authorization. No OpenAI runtime is needed.

## Development

- Node.js 22+; `npm ci`, `npm test`, `npm run validate`.
- `npm run build` creates the deployable static site in `dist/`.
- The database schema is in `supabase/migrations/`.
- The Edge Function is in `supabase/functions/jourstory/`.

The public configuration contains only the Supabase URL and publishable key. Never add a secret key, database password or OAuth client secret to Git.
Registration is closed by default. Read [Independent release checklist](docs/INDEPENDENT-LAUNCH.md) before exposing registration. The code and policy templates do not establish compliance by themselves.
