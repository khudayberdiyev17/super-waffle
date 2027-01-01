# Home page widgets

Every account arranges its own home page (`/portal`) in the web dashboard: administrators, role-limited staff,
the accountant, teachers, pupils and parents. The phone app keeps its own fixed home screen.

## Use

"Sozlash" turns on edit mode.

- Drag a card onto another card: the two swap places.
- Drag a widget from the list on the right onto a card (it goes in before that card) or onto the dashed area (it goes last).
- Point at a card: the X in its corner takes it off, the arrows move it by one place.
- Clicking a widget in the list adds it at the end. The buttons are the way in for touch screens and the keyboard.
- "Asl holi" brings back the default set; "Saqlash" stores it; "Bekor qilish" drops the changes. Esc stops a drag.

## How it works

- `User.homeWidgets` holds the ordered widget ids; null means the default set of the role.
- `GET /api/home` and `POST /api/home {widgets: string[] | null}` read and write only the signed-in account's own list.
  The server checks the shape (100 ids at most, no repeats), not the meaning.
- `apps/web/src/HomeBoard.tsx` is the board. `useHome(path)` shares one request between widgets that read the same address.
- Catalogues: `Home.tsx` (administrators, accountant), `school/TeacherWorkspace.tsx`, `school/Cabinet.tsx` (pupils, parents).
  Every page of the account's own menu is also a button widget (`linkWidgets`).
- Sizes: `s` four in a row, `m` half the width, `l` the full width.

## Adding a widget

Add an entry with a new id to the role's catalogue. For administrators set `need` to the permissions of the API route
it reads (`apps/api/src/permissions.ts`): a widget the account may not see is neither offered nor shown, and the route
refuses the data anyway. Do not rename an id: saved layouts would lose that card.
