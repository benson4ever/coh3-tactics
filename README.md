# COH3 Tactics

Draw and share tactics on Company of Heroes 3 maps, together and live.

Current version: see [VERSION](VERSION). What changed: see [CHANGELOG.md](CHANGELOG.md).

## What is where

| Path | What it is |
| --- | --- |
| `webapp/` | The page itself: plain HTML, CSS and JavaScript, no build step |
| `webapp/maps.js`, `webapp/maps/` | Map details and map pictures |
| `server/server.mjs` | Logins, shared plans and live updates. Node, no dependencies |
| `server/standard-plans.json` | Plans everyone starts with |
| `server/nginx.conf` | Serves the page and keeps it behind the login |
| `server/compose.yaml` | Runs both parts in Docker |
| `server/*.public.*` | The same two files for the public version |

## Running it

On the server, `compose.yaml` and `nginx.conf` sit next to the `webapp/` and `server/`
folders, not inside `server/`. Two things are needed that are not in this repository:

- `team-password.txt`: the starting password for people who have not chosen their own
- `data/users.json`: `[{"id","name","email"}]`, one entry per person

Compose expects an existing Docker network named `proxy`, with an HTTPS proxy in front.
HTTPS is required, because the login cookie is only sent over a secure connection.

## The public version

The same code with `PUBLIC=1`: no login, no team, and plans kept in the visitor's browser.
Uses `compose.public.yaml` and `nginx.public.conf`, saved as `compose.yaml` and `nginx.conf`.
Three things differ in what is uploaded:

- `<html lang="en">` in `index.html` becomes `<html lang="en" class="public">`
- `login.html`, `login-bg.jpg` and `server/standard-plans.json` stay out. The last holds private plans
- No `team-password.txt` or `users.json` is needed

## Who sees what

- Team plans: only people in `users.json`, after signing in
- A session: people who joined with its invite code. They see that session's plans and nothing of the team's
- A view-only link: anyone who has it sees that one plan, without names

Sessions are in `data/rooms/` and view-only links in `data/views.json`. Plans shared from the
public version are in `data/shares/`.

## Testing

- `node tests/plans.test.mjs`, `node tests/steps.test.mjs`, `node tests/sessions.test.mjs` and `node tests/public.test.mjs` check the server
- `node tests/dev.mjs` runs the whole site at http://localhost:8438 with made-up people
- `node tests/dev.mjs public` runs the public version at http://localhost:8448

## Making a new version

1. Update `VERSION` and `CHANGELOG.md`
2. Commit, then `git tag -a v1.0.1 -m "1.0.1"`
3. `git push --follow-tags`

## Credits

Map details, map pictures and icons came from [COH3 Stats](https://coh3stats.com).
Company of Heroes 3 and its artwork belong to Relic Entertainment. This is an
unofficial fan project. COH3 Stats is fine with the
public version. Relic has not been asked yet.
