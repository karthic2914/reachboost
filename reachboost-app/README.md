This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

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
