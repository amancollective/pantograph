# Contributing to Pantograph

Thanks for helping. Pantograph writes code people will build on. Changes that make that code more readable, more accessible or closer to what a careful developer would write are the easiest to accept.

## Before you start

- **Bugs:** open an issue with the "Something's broken" form. Say what you did, what you expected and what you saw.
- **Ideas:** open an issue with the "Idea" form before writing code, so we can agree on the shape first.
- **Small fixes** (typos, docs, a clear bug) can go straight to a pull request.

## Working on the code

You need [Node.js](https://nodejs.org) 22 or newer. There's nothing to install from npm: Pantograph uses only what comes with Node.

```bash
npm run dev     # the app at http://localhost:8080
npm test        # run the tests (they use a pretend AI service)
npm run build   # after changing src/, copy it into the browser's copy
```

How it fits together:

| Path | What it does |
| --- | --- |
| `server.mjs` | The HTTP routes: the app, its API and image uploads. |
| `src/ai.js` | Asks your AI model to turn a screenshot into HTML with Tailwind, and to make changes. |
| `src/html.js` | Reads the HTML the model writes, removes anything unsafe, and lays it out neatly. |
| `src/convert.js` | Turns that HTML into React (JSX), Vue and Svelte components. |
| `src/store.js` | Conversions, their versions and settings, kept in the data folder. |
| `site/app/` | The app. Also the demo. |
| `site/preview.html` | The sandboxed page that shows the live preview. |
| `test/` | Tests using Node's built-in test runner and a pretend AI service. |

## Guidelines

- **Readable code.** The output should look like a careful developer wrote it: real elements, flex and grid, no absolute positioning, alt text.
- **Safe output.** No scripts or event handlers ever reach the code or the preview.
- **No dependencies.** The server uses only Node; the pages use only the browser.
- **Plain language.** Messages and docs are read by people who aren't developers. Say what to do, not what went wrong inside.
- Add or update tests with your change, and run `npm test` before opening a pull request.

## Pull requests

Keep each one to a single change, describe what someone would see before and after, and add a screenshot for anything visual.

By contributing, you agree that your contribution is licensed under the [MIT licence](LICENSE).

## Be kind

Assume good intent, keep feedback about the work, and help newcomers. Harassment of any kind isn't welcome here.
