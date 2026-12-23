# Love project for us

Goal tracker for two people: short term and long term goals, a dashboard, photo albums, and an evaluation log. Data is stored in Supabase, so both of you see the same thing on any device.

## Setup (once)

### 1. Create a Supabase project
1. Go to https://supabase.com and create a free project.
2. Go to **Authentication → Providers → Email** and turn off **Confirm email** (so you can sign in right away).

### 2. Create the database
1. In Supabase, open **SQL Editor → New query**.
2. Replace `abi@email.com` and `eko@email.com` in `schema.sql` with your real emails.
3. Paste the whole file and click **Run**.

### 3. Connect the site
1. In Supabase, go to **Project Settings → API**.
2. Copy **Project URL** and the **anon public** key into `config.js`.

### 4. Create the two accounts
Open the site and click **Create account** with each email and password. Then sign in.

## Deploy on GitHub Pages
1. Upload `index.html`, `style.css`, `script.js`, `config.js`, `schema.sql`, and `README.md` to the root of the repo.
2. Go to **Settings → Pages**, choose **Deploy from a branch**, select `main` and `/ (root)`, then save.
3. The site is live at `https://<username>.github.io/<repo>/`.

## Security note
The anon key is meant to be public. Access is protected by the row-level security rules in `schema.sql`, which only allow the two email addresses listed there.
