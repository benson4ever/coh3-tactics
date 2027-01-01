# Changelog

Versions follow [Semantic Versioning](https://semver.org): MAJOR.MINOR.PATCH.

- PATCH (1.0.1): a fix or small adjustment, nothing new
- MINOR (1.1.0): a new feature, everything existing still works
- MAJOR (2.0.0): a big change, such as the public version

## [2.7.0] - 2027-01-01

- Start position A or B no longer turns the map. Blue and red change places, and the map keeps its standard view
- Turn the map yourself: in steps of 45° with the buttons or Q and E, or freely with the slider, Alt and drag, or two fingers on a phone. It is your own view, remembered per map, and changes nothing in the plan
- Words, numbers and symbols stay upright, and pictures show the map the way you turned it

## [2.6.0] - 2027-01-01

- Choose start position A or B instead of a colour. You are always blue, at the bottom or on the left, and the enemy is red
- On maps where red used to be at the bottom, the bottom start is now blue. Drawings are unchanged

## [2.5.0] - 2027-01-01

- The public version gets everything from 2.2.0 to 2.4.0: choosing your side, MG and AT cones, mines, and copy and paste
- Public version: a side chosen before anything is drawn is remembered in the browser

## [2.4.0] - 2027-01-01

- Choose your side: the map turns so your base is at the bottom, for everyone in the plan or session
- Drawings keep their place on the map, and words, numbers and symbols stay upright. Saved plans look as before until someone picks a side

## [2.3.0] - 2026-12-31

- MG and AT are a small name with the 45 degree cone they cover: dotted for MG, a full line for AT. Drag to aim
- Mines are a small red circle with a yellow mine
- MG Bunker removed

## [2.2.0] - 2026-12-31

- A plan can be saved before anything is drawn, so everyone can be in it from the start
- Someone looking at an empty map is taken to the plan the other person starts there
- Copy and paste drawings with Ctrl+C and Ctrl+V, also between steps, plans and maps
- Icons for MG, AT, Mines and MG Bunker

## [2.1.0] - 2026-12-30

- The public version counts visitors per day and country, without storing addresses. Only the owner can see the totals
- The privacy page explains the count

## [2.0.0] - 2026-12-30

- The public version: opens straight on the map, without a login. The same code runs both, set with `PUBLIC=1`
- Plans are kept in the visitor's own browser
- Anyone can start a session. Friends only pick a name
- View-only links from the browser, with a preview in Discord. Deleted after 90 days without a visit
- About and privacy page, and limits against abuse
- Each session has its own file on the server

## [1.3.1] - 2026-12-29

- Starting a session shows the invite link at once
- Clearer wording: Leave session, and Save to my plans
- Old sessions can be ended from the Session list

## [1.3.0] - 2026-12-29

- Sessions: draw, point and ping together with up to 6 people. Friends join with an invite link or code, without an account
- A session is kept apart from the team plans. It is deleted 24 hours after the last person leaves
- The host can remove people, lock drawing, change the code and end the session
- View-only links: show one plan, including later changes, to people without a login. Can be turned off
- A link clicked in Discord now finds you signed in
- Removed Flip from 1.1.0

## [1.2.0] - 2026-12-29

- Step-by-step plans: split a plan into up to 12 named steps and go through them with the arrow keys
- Drawings belong to one step, or show in every step. Marked drawings can be moved between steps
- Earlier steps show faded, which can be turned off
- Steps are kept in links, files, pictures, flipped copies and older versions
- You can see which step the others are looking at
- Removed the unit symbols from 1.1.0

## [1.1.0] - 2026-12-29

- Text labels: click the map and type. Double-click a text to change it
- Ten unit symbols, drawn for this app
- Flip: a copy of the plan for the other starting side, turned or mirrored to fit each map
- Save file and Open file: keep a plan on your own computer
- The width slider also sets the size of text and symbols
- Automatic tests and a local copy of the site, in `tests/`

## [1.0.0] - 2026-12-29

First numbered version: the app as it runs today.

- 65 maps with points and map details
- Circle, line, arrow and freehand tools, colours, line styles, undo and redo
- Marking, moving and restyling several drawings at once
- Shared plans with stars, renaming, older versions and live editing
- Each person can only change or delete their own drawings
- Live pointers, pings, and which map each person is looking at
- Personal logins, with a login page in front of everything
- Save as PNG, copy image, copy link
- Shortcut list for Mac and Windows
