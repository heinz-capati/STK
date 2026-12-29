# STK

Minimalist mobile-first (`max-w-[430px]`) PWA with responsive desktop split-view (`>=1024px`) built with React, Vite, TypeScript, Tailwind CSS v4, and Supabase.

## Setup

1. Install dependencies:
   ```bash
   npm install
   ```

2. Configure environment variables by copying `.env.example` to `.env.local`:
   ```bash
   VITE_SUPABASE_URL=https://your-project.supabase.co
   VITE_SUPABASE_ANON_KEY=your-anon-key
   # Optional single-user email lock
   VITE_ALLOWED_EMAIL=you@example.com
   # Optional ecosystem switcher target link for VLT
   VITE_VLT_URL=https://your-vlt-app.example.com
   ```

3. Apply the database schema by running [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor. This creates:
   - `stk_anchors`
   - `stk_anchor_logs`
   - `stk_slate_items`
   - `stk_shift_logs`
   - `stk_focus_sessions`

   All tables enforce strict per-user Row Level Security (`auth.uid() = user_id`).

## Scripts

- `npm run dev` — start Vite dev server
- `npm run build` — build production bundle into `dist/`
- `npm run typecheck` — run strict TypeScript typechecking
- `npm run test` — run unit tests via Vitest

If Supabase env vars are not present, the login screen offers a **Local Sandbox** mode persisted in `localStorage` for immediate preview.

## Command Notepad Shorthand

Type in the bottom `+ type task...` bar and press `Enter`:
- Tags: `#biz`, `#study`, `#read`
- Duration: `[30m]`, `[1h]`, `[1.5h]`
- Schedule (routes to `ANCHORS` instead of `SLATE`): `@mwf`, `@tth`, `@wk`, `@daily`, `@am`, `@pm`, `@9am`, `@3:30pm`, `@15:00`
