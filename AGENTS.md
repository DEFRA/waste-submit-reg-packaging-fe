# waste-submit-reg-packaging-fe

- **Layouts** — read `src/server/common/templates/layouts/AGENTS.md` when adding or changing a page, choosing between a transactional form step and a hub/service page, or deciding whether to override a layout block.
- **Session** — don't keep journey state in the session when it can be passed as query parameters. A page's address names what it is about with the fewest identifiers that will do (for example `?submission=`), and the page asks the backend for the rest. The session is for who the user is (sign-in, and their organisations and roles from the accounts API, which must never come from the browser), one-off messages after a redirect, and things an address can't carry. A page must still work after the session has ended and the user has signed in again.
- **Lint / Prettier** — before finishing edits, run `npm run lint` and `npm run format` so changes pass ESLint, Stylelint, and Prettier.
