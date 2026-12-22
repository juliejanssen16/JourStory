# JourStory

A small, pink, 18+ social platform by Julie Janssen. The independent edition keeps its code on GitHub and uses a free Netlify static build for the interface (domain migration from GitHub Pages) and a separate Supabase project in Frankfurt for authentication, PostgreSQL, private media and server-side request authorization. No OpenAI runtime is needed.

## Development

- Node.js 22+; `npm ci`, `npm test`, `npm run validate`.
- `npm run build` creates the deployable static site in `dist/`.
- The database schema is in `supabase/migrations/`.
- The Edge Function is in `supabase/functions/jourstory/`.

The public configuration contains only the Supabase URL and publishable key. Never add a secret key, database password or OAuth client secret to Git.
Registration is closed by default. Read [Independent release checklist](docs/INDEPENDENT-LAUNCH.md) before exposing registration. The code and policy templates do not establish compliance by themselves.

## Static deployment

Netlify Free receives only the contents of `dist/`; it does not host account credentials, member data, serverless functions, or AI. To publish a tested release, run `npm ci`, `npm test`, `npm run validate`, and upload the `dist/` folder or a ZIP containing its contents at the root via the existing Netlify project’s Drop area. `_headers` contains the production security policy. Do not start an AI agent run or purchase a plan. Group updates to conserve the free monthly credit allowance. Do not grant the optional GitHub app broad write access; the code stays in this repository. Domain DNS stays with Mijndomein. Verify HTTPS and live API before marking a deployment complete.
