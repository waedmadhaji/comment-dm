# Comment DM

Self-hosted comment-to-DM automation for your own Instagram account: a small alternative to ManyChat.

- Reply by DM when a comment or message contains a word or emoji
- Optional public reply under the comment
- One private reply per comment, logged
- Supabase (Postgres + Edge Function) and a single HTML file; no build step, no terminal needed

**Status: early.** Comment replies with a button work on a real account. Auto-replies to incoming DMs are only tested against a fake Instagram API.

<img src="docs/images/replies.png" alt="The control page" width="420">

## Try it
Open `web/index.html` and click **Try the demo**. Nothing is sent.

## Set up
Follow the **[step-by-step guide](docs/SETUP.md)**. It is all done in the browser, with screenshots.

Each person runs their own copy, with their own Supabase project and Meta app. There is no shared server.

## Limits
- Instagram allows one private reply per comment, within 7 days.
- Replies to DMs must go out within 24 hours of the person's message.
- A system user token never expires. Treat it like a password.
- Meta may require Advanced Access (App Review) before people without a role on your app can be messaged.
- Test with a second account that has no role on your app.

## Develop
`node --experimental-strip-types test/function.test.mjs`
