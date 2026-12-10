# Chatter — a real-time MERN chat app (TypeScript + shadcn/ui)

MongoDB · Express · React · Node.js, written end-to-end in TypeScript. UI built with
**shadcn/ui** (Radix primitives + Tailwind CSS), real-time via **Socket.IO**.

## Features

- Sign up / sign in with JWT auth (bcrypt-hashed passwords, rate-limited auth routes)
- 1:1 chats and group chats (2+ other people)
- Real-time messages across all of a user's tabs and devices
- Typing indicators, online/last-seen presence
- Unread badges, read receipts (✓ sent, ✓✓ read by everyone), tab-title unread count
- Replies (quote + click to jump to the original) and emoji reactions with a full picker
- Edit and delete your own messages ("edited" label), in-chat search with jump-to-result
- Images and files: attach, drag-and-drop or paste; upload progress, inline previews, lightbox
- Group management: rename, add/remove members, leave, admin rights (passed on when the admin leaves), system notices
- Private accounts and chat requests (see below)
- Profiles: photo, bio, display name, optional email; avatars show in lists, chats and group messages
- Status line ("At work", "Busy"…) and a privacy switch to hide online / last seen
- Look & feel: accent colour, chat wallpaper (colour + pattern) and light/dark, saved per device
- Several admins per group (owner + up to 5 promoted admins), plus group photo, description and an admin-only "announcement" mode (only the admin can send)
- Block / unblock people, with a blocked list in Settings
- Pinned messages (up to 3 per chat) with a bar above the chat
- Forward a message (text or attachment) to up to 5 chats at once; copies are labelled "Forwarded"
- Starred messages: private bookmarks across all chats, with a list that jumps to the message
- @mentions in groups with a member picker; mentioned people get a highlighted name, an @ badge and a notification
- Pin up to 3 chats to the top of your list and archive chats you don't need (both are private to you)
- Desktop notifications and a message chime, plus per-chat mute (saved on the device)
- Account basics: change password, forgot/reset password by email, delete account (see below)
- Details panel with members, and shared Photos/Files for any chat
- Infinite scroll through message history (cursor pagination)
- Resyncs automatically after a dropped connection
- Search people, filter conversations, dark mode, mobile-friendly layout
- Deep links: `/c/<conversationId>` survives a refresh
- Voice messages (record in the composer, play with seek and 1x/1.5x/2x speed)
- Message search across all your chats (Ctrl/Cmd+K), jumps to the message
- Group invite links (`/join/<code>`) that admins can create, reset or turn off
- Report a user or a message; moderators review them at `/admin/reports`
- Installable app (PWA) and push notifications when the app is closed

## Quick start

Requirements: Node 20+, and MongoDB (local install, Atlas, or the Docker one below).

```bash
npm install
npm run db:up          # starts MongoDB in Docker (skip if you have your own)
npm run dev            # API on :5000, web app on http://localhost:5173
```

Configuration is optional in development (defaults point at `mongodb://127.0.0.1:27017/mern-chat`).
To use your own MongoDB URI (e.g. Atlas) or JWT secret, run `cp server/.env.example server/.env` and edit it.

To try it out, open the app in two different browsers (or one normal + one private window),
create two accounts, and start a chat.

## Production

```bash
npm run build          # compiles the server and builds the client
NODE_ENV=production JWT_SECRET=<long random string> MONGO_URI=<uri> npm start
```

In production the Express server also serves the built React app, so one process on one port is
all you need. `JWT_SECRET` is required when `NODE_ENV=production`.

If you host the client separately, set `VITE_SERVER_URL` (client) to the API origin and
`CLIENT_ORIGIN` (server) to the client origin.

### Deploy: Render (API) + Vercel (client) + MongoDB Atlas

Vercel is serverless and cannot hold Socket.IO connections, so the API runs on Render and only the static client goes on Vercel.

1. **Database:** create a free MongoDB Atlas cluster, add a database user, and under *Network Access* allow `0.0.0.0/0`
   (Render's free tier has no fixed IP). Copy the connection string (`mongodb+srv://…`).
2. **API on Render:** push this repo to GitHub, then *New → Blueprint* and pick the repo (it reads `render.yaml`).
   Set `MONGO_URI` to the Atlas string and `CLOUDINARY_URL` to your Cloudinary environment variable. Leave
   `CLIENT_ORIGIN` for step 4. `JWT_SECRET` is generated for you.
   When it is live, `https://<name>.onrender.com/api/health` should return `{"ok":true,"db":true}`.
3. **Client on Vercel:** *Add New → Project*, import the repo, set **Root Directory** to `client`, and add the env var
   `VITE_SERVER_URL=https://<name>.onrender.com`. Deploy.
4. **Connect them:** in Render, set `CLIENT_ORIGIN` to the exact Vercel URL (`https://<project>.vercel.app`, no trailing
   slash; comma-separate several, e.g. a custom domain). Render redeploys; CORS and Socket.IO then accept the client.

Notes: the free Render service sleeps after ~15 min idle, so the first load can take about a minute. Without
`CLOUDINARY_URL`, uploads would land on Render's ephemeral disk and vanish on every deploy, so set it.
Vercel preview deployments have different URLs, so add them to `CLIENT_ORIGIN` if you want to test on them.

## Project layout

```server/src
  index.ts              Express app, middleware, static serving, startup/shutdown
  config.ts             Environment config
  models/               Mongoose models: User, Conversation, Message, Upload
  routes/               auth, users (search), uploads, conversations (+ messages, search, media, groups)
  socket/               Socket.IO auth, presence, typing; emit helpers used by the routes
  storage/              File storage drivers (Cloudinary / local disk) and the orphan sweep
  middleware/           JWT guard, error handler
client/src
  components/ui/        shadcn/ui primitives (button, dialog, avatar, tabs, ...)
  components/           Sidebar, ChatWindow, Composer, MessageBubble, NewChatDialog, ...
  store/                Zustand stores: auth, chat (conversations, threads, presence), theme
  lib/                  API client, socket wiring, helpers
  pages/                AuthPage, ChatPage (layout route that owns the socket lifecycle)
```

## How real-time works

Every REST write (send, delete, mark read, create group) persists to MongoDB and then emits a
Socket.IO event to each participant's personal room (`user:<id>`). The client's chat store
applies those events and de-duplicates against the REST response, so the sender sees their own
message instantly and other tabs stay in sync. Typing and presence travel over the socket only.

Presence is tracked in memory per server process. To scale to several server instances, add the
Socket.IO Redis adapter and move the presence map to Redis.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| POST | `/api/auth/register` · `/api/auth/login` | Create account / sign in → `{ token, user }` |
| GET | `/api/auth/me` | Current user |
| GET | `/api/users?q=` | Search people |
| GET | `/api/conversations` | My conversations with last message and unread count |
| POST | `/api/conversations` | `{ userId }` for a 1:1 chat, or `{ name, participantIds }` for a group |
| PATCH | `/api/users/me` | Update `{ displayName?, bio?, status?, email?, isPrivate?, hideLastSeen? }` (empty email removes it) |
| POST · DELETE | `/api/users/me/avatar` | Upload (multipart `file`, image, max 5 MB) / remove my profile photo |
| PATCH | `/api/users/me/password` | `{ currentPassword, newPassword }` → fresh token; other sessions are signed out |
| DELETE | `/api/users/me` | `{ password }` — delete my account |
| GET | `/api/users/blocked` | People I blocked |
| POST · DELETE | `/api/users/:id/block` | Block / unblock |
| POST | `/api/auth/forgot` | `{ identifier }` (username or email): emails a reset link; always answers the same |
| POST | `/api/auth/reset` | `{ token, password }` |
| POST · DELETE | `/api/conversations/:id/messages/:messageId/pin` | Pin / unpin (max 3 per chat) |
| POST | `/api/conversations/:id/messages/:messageId/forward` | `{ conversationIds }` (max 5) → `{ results: [{ conversationId, ok, error? }] }`; each target succeeds or fails alone |
| POST · DELETE | `/api/conversations/:id/messages/:messageId/star` | Star / unstar (private) |
| GET | `/api/stars` | My starred messages, newest star first (chats I left are hidden) |
| POST · DELETE | `/api/conversations/:id/chat-pin` | Pin / unpin this chat in my list (max 3) → `{ user }` |
| POST · DELETE | `/api/conversations/:id/archive` | Archive / unarchive this chat for me → `{ user }` |
| GET | `/api/conversations/:id` | One conversation |
| PATCH | `/api/conversations/:id` | Edit a group `{ name?, description?, onlyAdminsMessage? }` (admin) |
| POST · DELETE | `/api/conversations/:id/avatar` | Set (multipart `file`, image, max 5 MB) / remove the group photo (admin) |
| POST · DELETE | `/api/conversations/:id/admins/:userId` | Promote a member (any admin) / demote (owner, or an admin stepping down themselves) → conversation |
| POST | `/api/conversations/:id/members` | Add members `{ userIds }` (admin) |
| DELETE | `/api/conversations/:id/members/:userId` | Remove a member (admin) or leave (yourself) |
| GET | `/api/conversations/:id/messages?before=&after=&around=&limit=` | Paginated history / window around a message |
| GET | `/api/conversations/:id/search?q=` | Search messages in this chat |
| GET | `/api/conversations/:id/media?kind=image\|file` | Shared photos / files |
| POST | `/api/conversations/:id/messages` | Send `{ content, replyTo?, attachmentId? }` |
| PATCH | `/api/conversations/:id/messages/:messageId` | Edit my message `{ content }` |
| POST | `/api/conversations/:id/messages/:messageId/reactions` | Toggle a reaction `{ emoji }` |
| POST | `/api/conversations/:id/accept` | Accept a pending chat request (receiver only) |
| POST | `/api/conversations/:id/decline` | Decline a pending chat request (receiver only) |
| POST | `/api/conversations/:id/read` | Mark everything read |
| DELETE | `/api/conversations/:id/messages/:messageId` | Delete my message |
| POST | `/api/uploads` | Multipart upload (field `file`, max 10 MB) → `{ id, url, name, size, mime, kind }` |

Socket events — server → client: `message:new`, `message:updated`, `message:deleted`,
`messages:read`, `typing`, `presence:list`, `presence:update`, `conversation:new`,
`conversation:updated`, `conversation:removed`, `conversation:status`, `conversation:pins`, `user:updated`,
`block:update`, `stars:update`. Client → server: `typing`.

### Private accounts and chat requests

Turn on **Private account** under *Settings -> Privacy*. Then:

- The first time someone starts a chat with you, the conversation is a *request*: they can send **one** short text
  intro (200 characters, no files, no replies) and nothing else.
- You see it under **Requests** in the sidebar and choose **Accept** or **Decline**. Until you accept, you can't reply
  or react, and opening it doesn't send a "seen" receipt.
- Accepting makes it a normal chat. Declined requests move to a **Declined** section of the Requests tab, so you can still
  accept one later. The sender is only ever told it wasn't accepted (and told again if you accept).
- If you (private) message someone first, no request is needed.
- A private account can only be added to a group by someone you already chat with.

State lives on `Conversation.status` (`active` | `pending` | `declined`) and `Conversation.requester`; chats created
before this feature have no status and count as `active`.

### Profiles, blocking, pins, notifications and accounts

- **Profile** (*Settings -> Profile*): photo, display name, a 160-character bio and an optional email. Changes reach
  everyone's open chats live. Photos are stored like other uploads (Cloudinary or local disk) in an `avatars` folder.
- **Blocking**: a blocked person can't message you, add you to groups, or find you in search, and isn't told. You can't
  message them either until you unblock. A pending request from someone you block is declined.
- **Pins**: any member can pin up to 3 messages per chat from the message menu. A "pinned a message" notice is posted.
  Deleting a pinned message unpins it.
- **Notifications**: *Settings -> Alerts* turns on desktop notifications (asks the browser for permission) and a chime. A
  chat can be muted from its details panel. These are stored in the browser's `localStorage`, per device. They work
  while Chatter is open in a tab; there is no web push for a closed browser.
- **Passwords**: change it in *Settings -> Account*; all other devices are signed out (JWTs carry a `tokenVersion`).
  *Forgot password?* on the sign-in page emails a link (`APP_URL/reset-password?token=…`, valid 30 minutes, single use).
  Only accounts with an email can use it, so add one in *Settings -> Profile*.
- **Delete account**: asks for your password, signs you out everywhere, clears name/photo/bio/email, removes you from groups
  (passing on admin) and leaves your old messages under "Deleted user".

**Email setup.** Create a free [Resend](https://resend.com) API key and set `RESEND_API_KEY` (and `MAIL_FROM`, e.g.
`Chatter <noreply@yourdomain.com>`) on the server, plus `APP_URL` (your Vercel URL; defaults to the first
`CLIENT_ORIGIN`). Without `RESEND_API_KEY` the reset link is only written to the server log (`[mail:dev]`). Resend's
shared `onboarding@resend.dev` sender only delivers to your own account email until you verify a domain.

### Personalisation

- **Status line** (max 60 characters) shows in the contact details and when starting chats. **Hide online and last seen**
  (*Settings -> Privacy*) makes you look offline with no last-seen time to everyone else; you still see theirs.
- **Look** (*Settings -> Look*): six accent colours, five wallpaper colours and four patterns (dots, grid, lines, plain), with a
  live preview. Stored in the browser (`localStorage`) and applied through `data-accent` / `data-tone` / `data-pattern`
  attributes read by `index.css`, so it is per device and costs nothing on the server.
- **Groups**: admins can set a photo and a 200-character description and turn on *Only admins can send messages*.
  Members still read and react. Each change posts a small notice in the chat. When the admin leaves, the new admin keeps
  those settings.

### Forwarding, stars, mentions, pinned and archived chats

- **Forward** copies the text and, for attachments, shares the same stored file (the upload is reference-counted, so deleting
  the original or one copy never breaks the others). Blocked chats, requests that aren't accepted yet and admin-only groups
  refuse the copy and report why; other targets still go through.
- **Stars** are stored per user (`Star` collection) and synced between your tabs with `stars:update`. Deleting a message
  removes everyone's stars on it.
- **Mentions** are resolved on the server from `@username` text, only for members of that group, never yourself. The message
  stores the ids; the chat list returns `unreadMentions`. Editing a message re-resolves them.
- **Pinned / archived chats** live on the user (`pinnedChats`, `archivedChats`), so they follow you across devices. Archiving
  unpins and pinning unarchives. Archived chats stay out of the main list (search still finds them) and remain archived when
  new messages arrive.

### Group admins

`admin` on a conversation is the **owner** (the creator, or whoever inherited the group); `admins` lists the extra admins
(max 5). Owner and admins can edit the group, add members, remove regular members and send in admin-only mode. Any admin
can promote a member; only the owner can demote or remove another admin, and nobody can remove the owner. An admin can step
down on their own. When the owner leaves (or deletes their account) ownership passes to the longest-serving admin, otherwise
the longest-standing member, and a notice is posted. Existing groups keep working unchanged: they simply have no extra admins.

### Voice, search, invites, reports and push

| Endpoint | What it does |
| --- | --- |
| `POST /api/uploads/voice` | Voice note (`file` + `duration`), webm/ogg/m4a/mp3/wav, 5 MB, max 10 min. Then send it with `attachmentId`. |
| `GET /api/search?q=&conversation=` | Case-insensitive search of messages in chats you're in (2 to 100 chars, newest first, max 30). |
| `POST/DELETE /api/conversations/:id/invite` | Admins create/reset or switch off the invite link. The code is only sent to admins. |
| `GET /api/conversations/invite/:code` | Public face of the group (name, photo, member count) for the join page. |
| `POST /api/conversations/invite/:code/join` | Join through the link (max 50 members, posts a notice). |
| `POST /api/reports` | `{ userId, messageId?, reason, details? }`. A snapshot of the message is stored. |
| `GET/PATCH /api/reports` | Moderators only (usernames in `ADMIN_USERNAMES`): list by status, mark actioned/dismissed. |
| `GET /api/push/key`, `POST/DELETE /api/push/subscribe`, `PUT /api/push/muted` | Web push for this device. |

**Push setup.** Generate keys once with `npx web-push generate-vapid-keys`, then set `VAPID_PUBLIC_KEY`,
`VAPID_PRIVATE_KEY` (and optionally `VAPID_SUBJECT`, e.g. `mailto:you@example.com`) on the server. Without them the
Settings toggle says push isn't set up and everything else keeps working. Push needs HTTPS; on iPhone it only works
after "Add to Home Screen". Users who are connected, who muted a chat, or who haven't accepted a chat request get no push.
Set `ADMIN_USERNAMES=alice,bob` to give those accounts the "User reports" page.

### Uploads

Files go through the API (auth, 10 MB limit, content checks) and are then stored by one of two drivers:

- **Cloudinary** when `CLOUDINARY_URL` is set (`cloudinary://API_KEY:API_SECRET@CLOUD_NAME`, from the Cloudinary
  dashboard under *API Keys*). Images are stored as images and shown resized and auto-formatted on the fly; all other
  files are stored as raw assets and downloaded under their original name.
- **Local disk** (`UPLOAD_DIR`, default `server/uploads`) otherwise, which is handy for development.

Images are verified by magic bytes (PNG, JPEG, GIF, WebP); anything else is treated as an opaque file. Deleting a message
(or a conversation) deletes the file, and uploads that were never attached to a message are swept after 24 hours.
URLs are unguessable but not access-controlled, so treat them like unlisted links.

In Cloudinary, open *Settings -> Security* and enable **PDF and ZIP files delivery**, otherwise those two types return
401 on new accounts.
