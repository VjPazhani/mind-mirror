# mind-mirror

**[Try Mind Mirror](https://mind-mirror-lovat.vercel.app/)** — open the diary menu, choose **Try an example**, then tap **Reflect on sample day**.

Mind Mirror is a mobile-first Progressive Web App (PWA). It groups the day’s thoughts and suggests up to three things to do tomorrow. On supported mobile browsers you can add it to your home screen.

I built it because I’d end the day replaying a frustrating meeting while forgetting the follow-up I’d promised or the shot I’d finally hit cleanly at cricket. I wanted one place to put all three thoughts and sort them out later.

## How it works

On **Today**, write a note in your own words and tap **Save thought**. At the end of the day, tap **Reflect on today** to review what you wrote. On mobile, the bottom navigation opens **Today**, **Reflection**, and **Past days**.

**Reflection** starts with **Good moments** and **What felt heavy**. **For tomorrow** follows with up to three suggestions and their source quotes. You can approve or dismiss each suggestion. A vent on its own stays in the reflection without becoming a task.

To correct a thought’s category, open the menu beside it in **Reflection**, select a category and tap **Save category**. The correction stays in the saved reflection and preserves your action decisions. In a post-submission check on the public app in Edge at 375px, a note moved to **Good moments** and stayed there after **Refresh reflection** and a full page reload. [PR #30](https://github.com/VjPazhani/mind-mirror/pull/30)

**Today’s actions** shows your approved suggestions starting the next day in Asia/Kolkata. Open **Original thought** for context. **Done** retires the task, and **Postpone** brings it back tomorrow. Unfinished tasks stay on the list until you finish them. The dashboard belongs to your personal diary and needs a connection.

**Past days** lets you choose an earlier date and read that day’s saved thoughts and reflection. Expand a suggestion to see its original note and saved approval or dismissal. You can delete saved thoughts from their menus. Return to **Today** to continue writing.

## Mobile redesign (post-submission)

Verified on the live app in Edge at 375px. The writing box was the first interactive element in Today’s main content. In the sample reflection, **Good moments** and **What felt heavy** appeared above **For tomorrow**. Both screens fit without horizontal scrolling. [PR #36](https://github.com/VjPazhani/mind-mirror/pull/36)

| Today | Sample reflection |
| --- | --- |
| ![Live Today screen at 375px with the writing box first](docs/screenshots/pr36-today-375.png) | ![Live Reflection screen at 375px with Good moments above For tomorrow](docs/screenshots/pr36-reflection-375.png) |

## Appearance

Open the theme menu beside **Mind Mirror**. **Automatic** follows the device clock, switching to Morning at 5 AM, Evening at 4 PM and Night at 7 PM. Choose any scene, including Winter, to keep it all day. Theme and animation preferences stay in this browser.

Turn off **Animations** to pause the scenery and example text. The app also respects the device’s reduced-motion setting. Examples disappear when you focus the writing area and are never saved.

## Try the sample day

1. Open the diary menu and tap **Try an example** to open ten notes in a separate demo diary.
2. Tap **Reflect on sample day**. If a reflection is already saved, open **Reflection** on mobile or look beside the notes on desktop.
3. Expand a suggestion to see its source. Tap **Approve** on one and **Dismiss** on another. Tap **Refresh reflection** to see both decisions preserved.
4. Look under **What felt heavy** for the complaint about three meetings and under **Good moments** for the cricket shot.
5. Open the diary menu and tap **Return to my diary** to go back to your own notes.

## Revisit a past day

1. Open **Past days** from your personal diary.
2. Choose a date before today to read its saved thoughts and reflection.
3. Expand an action to see its source quote and whether you approved or dismissed it.
4. Tap **Today** on mobile or **Back to today** on desktop to resume your diary.

| Sample thought | Suggested action for tomorrow |
| --- | --- |
| ugh forgot to reply to Mo about the revised numbers. I’ll send them when I open my laptop tomorrow | Send Mo the revised numbers when I open my laptop. |
| knee was weird after cricket. gonna skip tomorrow’s run and take a walk instead | Replace the planned run with a walk. |
| that article on database indexes finally clicked. gonna try the example tomorrow over lunch | Try the example from the article on database indexes over lunch. |

## Current limits

- Guests can write, try the sample day and reflect without an account. After a personal reflection, open the diary menu and choose **Keep this diary across devices** to link your Google account. On another device, choose **Continue with Google** and use the same account. Signing out restores that device’s separate guest diary or starts a fresh guest diary.
- If you already have a private diary key, choose **I have an old diary key**, enter it and select **Link diary with Google**. If you’re still signed in to a key-based diary, choose **Link this diary to Google**. Migration keeps the same diary, reflections and decisions, then retires the old key.
- Diary days use Asia/Kolkata time. English phrase rules can miss indirect commitments. Approving a suggestion saves your decision without scheduling a reminder.
- Open your personal diary online once to enable offline capture. After an offline refresh, the writing box, selected theme, and scenery stay available. **Save thought** shows **Saved on this device**, then **Synced** when the open diary reconnects. Clearing site data removes pending notes. Open the full diary online for earlier entries and reflections.

## Run locally

Use Node.js 24 and a MongoDB database. Add the connection settings to `.env.local` in the project root.

```dotenv
MONGODB_URI=mongodb://127.0.0.1:27017
MONGODB_DB=mind_mirror
```

For Atlas, copy the Node.js driver connection string into `MONGODB_URI` in `.env.local`. Replace the password placeholder with the URL-encoded database user password. Allow your current IP in Atlas and grant the user read and write access to `mind_mirror`. Keep credentials out of Git.

```sh
npm ci --engine-strict
npm run check:db
npm run dev
```

`check:db` pings MongoDB and checks read access without displaying diary entries or changing data. An existing shell variable overrides the corresponding value in `.env.local`. To verify writes, save a sample thought in your personal diary and reload.

Open [localhost:3000](http://localhost:3000).

For Google sign-in, create a Web application OAuth client and set `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, and `SIGN_IN_ORIGIN` as server variables. Register `http://localhost:3000/account/confirm` for local use and `https://mind-mirror-lovat.vercel.app/account/confirm` for production. Set the Vercel production origin to `https://mind-mirror-lovat.vercel.app`. Google’s consent configuration controls who can sign in while the client is in testing. Guest diaries work without these variables. [Google OAuth setup](https://developers.google.com/identity/openid-connect/openid-connect)

## CI and deployment

[GitHub Actions](.github/workflows/ci.yml) runs a clean install, lint, typecheck, unit tests and a production build on each pull request using Node.js 24. These checks run without database credentials.

Use [Vercel’s GitHub integration](https://vercel.com/docs/git/vercel-for-github) to deploy the repository root with [vercel.json](vercel.json). Set the production branch to `main` and keep automatic deployments enabled. Each feature branch gets a preview URL on the PR. Fork previews require approval before they can use preview credentials.

| Vercel environment | Server-side settings |
| --- | --- |
| Preview | Set `MONGODB_URI` to a user restricted to a test database and set `MONGODB_DB` to that database, e.g. `mind_mirror_preview`. |
| Production | Set `MONGODB_URI` and `MONGODB_DB` for the same database used by the nightly workflow. |

Keep both variables private. Allow the deployment to connect through Atlas and redeploy after changing variables. GitHub Actions secrets and local environment files are separate from Vercel settings.

Before merging, check **checks** on the latest commit and open the Vercel preview. Load the sample, reflect, approve one suggestion and refresh to verify it persisted. Merging into `main` triggers a production deployment. Confirm the deployment shows the merge commit, then repeat the sample check on the production URL.

## Nightly digests

The [nightly workflow](.github/workflows/nightly-digests.yml) is scheduled for 00:15 Asia/Kolkata. It processes personal diaries with at least one thought from the previous day and skips sample diaries.

1. Set the repository Actions secret `MONGODB_URI` to a complete connection string. GitHub runners cannot read your local `.env.local`.
2. If your database name differs from `mind_mirror`, set the Actions variable `MONGODB_DB` to the same name the app uses.
3. Run **Actions → Nightly digests → Run workflow** on `main`. Check the target date and processed workspace count in **Generate previous-day digests**. A count of zero is valid when no personal diary had entries that day.
