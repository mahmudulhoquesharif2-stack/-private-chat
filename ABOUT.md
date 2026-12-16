# Sharif Private Chat

A private, one-on-one messaging web application where users log in with email/password and chat privately. Each user can select another user from an inbox and exchange messages in real time. Admins have additional oversight capabilities.

---

## 📖 For General People & Friends

### What is this?
**Sharif Private Chat** is a simple, private messaging app. You sign up with your email and a password, then chat one-on-one with another person. Your messages are stored privately and you'll get notifications even when the app is closed.

### How to use it

1. **Open the app** in your browser or on your phone.
2. **Sign up** if you're new, or **log in** if you already have an account.
   - You'll need to provide your name, email, and a password (at least 8 characters).
3. After logging in, you'll see an **inbox** listing other users.
4. Click on a user to open a **chat window** with that person.
5. Type your message and press **Send**.
6. You'll receive **notifications** on your device even when the browser is closed (if you enable notifications).

### Key features
- **Private chat**: One-on-one only; messages aren't shared publicly.
- **Real-time messages**: New messages appear instantly.
- **Notifications**: Get alerts on your phone/computer when new messages arrive.
- **Admin oversight**: The app admin (Sharif) can read all messages for support.

### Security & privacy
- Your password is stored securely by Supabase Auth.
- Messages are stored in a private database.
- You can log out anytime, which also clears push subscriptions so the next user on the device won't receive old messages.

---

## ⚙️ For Engineers (worldwide)

### Tech Stack
| Layer | Technology |
|---|---|
| **Frontend** | React 19, Vite, Tailwind CSS v4 |
| **Backend & Auth** | Supabase (PostgreSQL, Auth, Realtime, Storage) |
| **Server/Deployment** | Cloudflare Workers (wrangler.jsonc) |
| **Push Notifications** | Web Push API, VAPID keys |
| **Icons & PWA** | manifest.json, service worker (sw.js) |
| **Fonts** | Baloo Da 2, Hind Siliguri (Google Fonts) |

### Project Structure
```
src/
  App.jsx           # Login/Signup page, app routing
  Chat.jsx          # One-on-one chat UI, realtime messages
  Inbox.jsx         # List of users, select chat partner
  NotifyBanner.jsx  # Push permission UI, subscription management
  supabaseClient.js # Supabase client initialization
  push.js           # Push enable/get state/cleanup
public/
  manifest.json     # PWA manifest
  sw.js             # Service worker for push notifications
  vite.config.js    # Vite + React + Tailwind plugins
```

### Running locally

1. **Clone** the repo and `cd` into the directory.
2. Install dependencies:
   ```bash
   npm install
   ```
3. Create a `.env.local` file with:
   ```
   VITE_SUPABASE_URL=<your-supabase-project-url>
   VITE_SUPABASE_PUBLISHABLE_KEY=<your-supabase-anon-key>
   VITE_VAPID_PUBLIC_KEY=<your-vapid-public-key-for-push>
   ```
4. Start the development server:
   ```bash
   npm run dev
   ```
   The app will be available at `http://localhost:5173`.

5. **Login flow**:
   - Open the app, see the help banner if first-time.
   - Sign up with name, email, password (>= 8 chars).
   - After signup, confirm email if required, then log in.
   - You'll be routed to the Inbox if you're not an admin, or Inbox if admin.

### Database Schema (inferred from Supabase)

**Table: `profiles`**
- `id` (UUID, primary key) — matches Auth user ID
- `email` (text)
- `name` (text, optional)
- `created_at` (timestamp)

**Table: `messages`**
- `id` (bigint, auto-increment)
- `user_id` (UUID) — the recipient (selected chat partner's profile ID)
- `sender_id` (UUID) — the authenticated user's ID
- `content` (text)
- `created_at` (timestamp)
- `read_at` (timestamp, nullable) — set when the recipient reads the message

**Row-level security**: The app uses Supabase Realtime with filters (`user_id=eq.{conversationId}`) so each user only sees messages destined for/from their selected conversation partner.

### Key RPC Functions (defined in Supabase)

| Function | Description |
|---|---|
| `is_admin` | Takes a `user_id`, returns boolean indicating if the user is the admin. Used to route admin vs user flow. |
| `save_push_subscription` | Saves a push subscription (endpoint, p256dh, auth) to the `profiles` table or a dedicated table. Called from `push.js`. |
| `remove_push_subscription` | Removes a push subscription by endpoint, called on `signOutClean`. |

### Authentication Flow
1. User signs up or logs in via `supabase.auth.signUp` / `signInWithPassword`.
2. On successful login, the session is stored and `is_admin` RPC is called to check admin status.
3. Non-admin users go to the Inbox → select a user → Chat.
4. Admin users go directly to the Inbox (with full message visibility).

### Real-time Messaging
- The Chat component subscribes to `postgres_changes` on the `messages` table filtered by `user_id`.
- New INSERT events add the message to local state.
- When a message is sent, it's inserted via `supabase.from('messages').insert(...)`.
- Messages are sorted by `created_at` and displayed in bubbles (blue for own messages, slate for others).
- A "Seen" marker appears when the recipient has read the message (by updating `read_at`).

### Push Notifications
1. The app requests `Notification.permission` from the user.
2. A Service Worker (`sw.js`) is registered at `/sw.js`.
3. The user's push subscription (endpoint + keys) is sent to the server via `supabase.rpc('save_push_subscription', ...)`.
4. When a new message is inserted, the server (or a cron/job) can trigger a push via the Supabase edge function or external service — but the current setup stores subscriptions and relies on an external sender to push notifications.
5. The `NotifyBanner` component checks push state on mount and shows a UI to enable/disable notifications.
6. On iOS, if push isn't supported natively, the user is directed to "Add to Home Screen" for PWA-like behavior.

### Admin System
- The `is_admin` RPC checks the database to determine if a user is the app admin.
- Admins see the full Inbox with all users and can read all message content.
- Non-admins only see their selected conversation and their own messages.

### Deployment (Cloudflare Workers)
- The `wrangler.jsonc` configures the app for Cloudflare Workers deployment.
- Build: `npm run build` creates a `dist/` folder.
- The `assets.directory` is `./dist` and `not_found_handling` is `single-page-application`, so Workers serves the SPA entry point for any route.
- Deploy with: `npx wrangler deploy`

### Styling & Design
- Tailwind CSS v4 is used for all styling.
- Custom fonts: `Baloo Da 2` (headings) and `Hind Siliguri` ( Bengali support / help banner).
- Color theme: `slate-900` (dark bg), `blue-600` (primary actions), with white text.
- The help banner on first login uses Bengali text (`নতুন হলে আগে অ্যাকাউন্ট খুলুন...`) — the app appears to target Bengali-speaking users.

### Environment Variables (`.env.local`)
| Variable | Description |
|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Supabase anonymous/public key |
| `VITE_VAPID_PUBLIC_KEY` | VAPID public key for Web Push (must be base64-encoded, no `mailto:` prefix) |

### Known quirks & design decisions
- The app uses `localStorage.getItem('seenHelp')` to hide the help banner after the first visit.
- The `signOutClean` function in `push.js` unsubscribes from push notifications **before** signing out of Supabase, so the next person using the device doesn't inherit the previous user's push subscriptions.
- Message content has a 4000-character max length (set in `Chat.jsx` input `maxLength`).
- The admin can read all messages; there's no end-to-end encryption in the current implementation.
- Bengali language support is included in the UI (font `Hind Siliguri`), and the help text is in Bengali.

### Development & contributing
1. Fork the repo and create a new branch.
2. Run `npm run dev` to locally develop.
3. Run `npm run lint` (Oxlint) to check code quality.
4. When adding features:
   - Keep the auth/admin routing consistent.
   - If adding new RPC functions, update `supabaseClient.js` and types as needed.
   - If adding push notification triggers, ensure the server side also handles push sending.
   - Update `.env.local` if new env vars are needed — never commit real keys.
5. Submit a pull request; the admin will review and merge.

### Links & References
- Supabase Docs: https://supabase.com/docs
- Vite React Plugin: https://github.com/vitejs/vite-plugin-react
- Tailwind CSS: https://tailwindcss.com
- Web Push Protocol: https://web-push-book.gauntface.com
- Cloudflare Workers: https://developers.cloudflare.com/workers

---

## 🤖 For AI Models

System summary:
- **App type**: React SPA (Vite) with Supabase backend (Auth, Realtime DB, RPC).
- **Primary flow**: Auth → Inbox (list users) → Chat (one-on-one messages) → Push notifications optional.
- **Admin routing**: `is_admin` RPC decides UI branch (Inbox vs Chat with `isAdmin=true`).
- **Database**: PostgreSQL via Supabase; tables `profiles` and `messages`; RLS policies filtered by `user_id`.
- **Realtime**: Supabase Realtime channels with `postgres_changes` filters for live message updates.
- **Push**: Web Push with VAPID; subscriptions stored via `save_push_subscription` RPC; service worker `sw.js` handles display.
- **Deployment**: Cloudflare Workers (`wrangler.jsonc`); SPA single-page fallback.
- **Styling**: Tailwind CSS v4; custom fonts `Baloo Da 2` + `Hind Siliguri`.
- **iOS workaround**: Help banner suggests "Add to Home Screen" for push notifications.
- **Security**: No E2EE currently; admin can read all messages; push unsubscribed on sign-out.
- **i18n**: Bengali UI strings alongside English; font `Hind Siliguri` supports Bengali characters.