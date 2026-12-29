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

## Running it

On the server, `compose.yaml` and `nginx.conf` sit next to the `webapp/` and `server/`
folders, not inside `server/`. Two things are needed that are not in this repository:

- `team-password.txt`: the starting password for people who have not chosen their own
- `data/users.json`: `[{"id","name","email"}]`, one entry per person

Compose expects an existing Docker network named `proxy`, with an HTTPS proxy in front.
HTTPS is required, because the login cookie is only sent over a secure connection.

## Who sees what

- Team plans: only people in `users.json`, after signing in
- A session: people who joined with its invite code. They see that session's plans and nothing of the team's
- A view-only link: anyone who has it sees that one plan, without names

Sessions are in `data/rooms.json` and view-only links in `data/views.json`.

## Testing

- `node tests/plans.test.mjs`, `node tests/steps.test.mjs` and `node tests/sessions.test.mjs` check the server
- `node tests/dev.mjs` runs the whole site at http://localhost:8438 with made-up people

## Making a new version

1. Update `VERSION` and `CHANGELOG.md`
2. Commit, then `git tag -a v1.0.1 -m "1.0.1"`
3. `git push --follow-tags`

## Credits

Map details, map pictures and icons came from [COH3 Stats](https://coh3stats.com).
Company of Heroes 3 and its artwork belong to Relic Entertainment. This is an
unofficial fan project. Permission to use these in a public version is not settled yet.
