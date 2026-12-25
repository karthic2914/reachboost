# ReachBoost

Grow the audience of content you have already published: find places, post approved messages, and measure what works.

## Run it

- **Codespaces:** `npm run reachboost:start`. Publishing stays off until `npm run reachboost:publish`.
- **Production:** `npm run build`, then `npm start`. That updates the database and runs the web app and both workers together.

## Deploy on Railway

1. In the project that holds the database, add a service from this GitHub repository.
2. In its settings, set the root directory to `/reachboost-app` and the branch to `develop`.
3. Add the variables below, then generate a domain under Networking.
4. Set the health check path to `/api/health`.

| Variable | Value |
| --- | --- |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` |
| `REACHBOOST_ADMIN_TOKEN`, `REACHBOOST_WORKSPACE_PASSWORD`, `LINKEDIN_TOKEN_ENCRYPTION_KEY`, `YOUTUBE_API_KEY` | Same as in `.env.local` |
| `LINKEDIN_CLIENT_ID`, `LINKEDIN_CLIENT_SECRET`, `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` | Same as in `.env.local` |
| `LINKEDIN_REDIRECT_URI` | `https://<domain>/api/auth/linkedin/callback` |
| `YOUTUBE_REDIRECT_URI` | `https://<domain>/api/auth/youtube/callback` |
| `REACHBOOST_PUBLISHING` | Leave out at first. `on` sends approved posts and video edits |

Tracked links use the Railway domain automatically. Set `REACHBOOST_PUBLIC_URL` only for a custom domain. Keep the encryption key the same, or every account has to be connected again. The setup checklist under Settings shows what is working.

## Audience acquisition

ReachBoost posts approved messages on several channels, gives every post its own link, and compares the places by clicks in the first 48 hours.

Setup:

1. Run `npm run db:migrate`.
2. Set `REACHBOOST_PUBLIC_URL` to the permanent HTTPS address of your deployment. Tracked links and automatic plans stay off without it. Codespaces addresses are refused because they stop working when the Codespace sleeps.
3. Connect Bluesky, Mastodon or LinkedIn under Settings.
4. Keep both workers running: `scripts/boost-worker.mjs` plans, `scripts/promotion-worker.mjs` publishes.

Rules the engine follows:

- Only exact messages you approved, on accounts you ticked, for at most 7 days.
- At most one automatic post a day per campaign, one every 48 hours per place, and three per place.
- Each place is tried once, then the one with most clicks per post is favoured.
- A place is dropped after two posts without clicks, or when it gets less than a quarter of the clicks per post of a place with at least 10 clicks.
- A post with an unclear outcome is never repeated until you confirm whether it is live.
- Community posts are always made by you. ReachBoost only creates and measures the link.

## YouTube channel access

Traffic sources, watch time and title tests need the channel owner's permission.

1. In Google Cloud, enable **YouTube Data API v3** and **YouTube Analytics API**.
2. Create an OAuth client of type **Web application**. Its redirect address is `<your address>/api/auth/youtube/callback`.
3. Set `YOUTUBE_CLIENT_ID`, `YOUTUBE_CLIENT_SECRET` and `YOUTUBE_REDIRECT_URI` in `.env.local`, then restart.
4. Connect the channel under Settings.

Title tests are applied by the promotion worker (`npm run reachboost:publish`). Titles run one after another for equal periods. A new title is kept only when it clearly beats the original on views, with at least 30 views to compare; otherwise the original is restored. A promotion published during the test makes the result inconclusive.

**Follow my channel** in Smart Boost adds the 10 latest public videos and every new one, checked once an hour. It only measures them; posting and edits still need approval.
