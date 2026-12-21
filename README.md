<p align="center">
  <picture>
    <source media="(prefers-color-scheme: light)" srcset="assets/brand/pantograph-logo-on-light.svg">
    <img src="assets/brand/pantograph-logo.svg" alt="Pantograph" width="320">
  </picture>
</p>

<p align="center"><b>From screenshot to clean code, in your framework.</b><br>Pantograph turns a screenshot or mockup into readable HTML with Tailwind, and gives it to you as React, Vue or Svelte too, with a live preview and changes on request. It uses your own AI key, and you host it.</p>

<p align="center">
  <a href="https://amancollective.github.io/pantograph/app/"><b>Try the demo</b></a> ·
  <a href="#install-it">Install it</a> ·
  <a href="#what-the-code-looks-like">What the code looks like</a> ·
  <a href="#your-ai-key">Your AI key</a>
</p>

![Pantograph with a screenshot of a pricing card on the left and, on the right, the React component it wrote for it, with tabs for the preview, the code and the HTML, and a box underneath to ask for changes.](docs/example.png)

## What it does

You've got a design and a blank file, and the next hour is boxes, padding and font sizes you've written a hundred times. Pantograph writes the first draft so you can start from a working layout.

1. **Drop in a screenshot.** Paste it, drag it in or choose a file: a mockup, a design export, or a screen you want to rebuild. Add a note if there's something the picture doesn't show.
2. **Get the code.** Your AI model writes HTML with Tailwind classes. Pantograph cleans it, lays it out neatly, and turns it into the framework you chose.
3. **See it and change it.** A live preview at phone, tablet and full width. Ask for a change in plain words ("stack the cards on phones"), or edit the HTML yourself. Each change is a new version, and you can go back.

[Try the demo](https://amancollective.github.io/pantograph/app/). It runs in your browser with three example screens: switch frameworks, look at the code, edit the HTML and watch the preview. Nothing is sent to an AI in the demo.

**What it doesn't do.** Pantograph makes one screen or component at a time, as markup and styles. It doesn't write the behaviour (what happens when you press a button), connect to your data, or know your design system's components unless you say so in a note. The code is a first draft that you check and finish, and the AI model can get details wrong, such as an exact colour or font.

## What the code looks like

Pantograph asks the model for code a careful developer would write: real elements (`header`, `nav`, `button`, `label`), layouts with flex and grid instead of absolute positioning, responsive classes, alt text, and the text copied exactly. Then, on your server:

- **It's made safe.** Scripts, styles, frames, event handlers (`onclick` and the like) and `javascript:` links are taken out, and Pantograph tells you when it took something out. The preview runs in a sandbox that can't reach the app or send anything.
- **It's tidied.** Indented consistently, with tags closed properly.
- **It's converted.** The same layout, four ways:

| Framework | What you get |
| --- | --- |
| HTML and Tailwind | The markup, ready to paste. **Download as a page** gives a file that opens in a browser on its own. |
| React and Tailwind | A component (`PricingCard.jsx`) with `className`, `htmlFor`, style objects and self-closing tags. Form values become `defaultValue`, so the fields stay editable. |
| Vue and Tailwind | A single-file component (`PricingCard.vue`) with the markup in its template. |
| Svelte and Tailwind | A component (`PricingCard.svelte`), with braces in text escaped. |

The code uses Tailwind CSS classes, so your project needs [Tailwind](https://tailwindcss.com/docs/installation) (version 3 or 4). The conversion to React, Vue and Svelte is done by Pantograph itself, not the AI, so it's the same every time.

## Install it

**To run it on your own computer:** you need [Node.js](https://nodejs.org) 22 or newer. Pantograph has no other dependencies.

```bash
git clone https://github.com/amancollective/pantograph.git
cd pantograph
npm start
```

Open [http://localhost:8080](http://localhost:8080), add your API key in **Settings**, and drop in a screenshot. Without a password it only answers on that computer.

**On Render, for a team:** fork this repository, then in [Render](https://render.com) choose **New**, then **Blueprint**, and pick your fork. Add your key as `PANTOGRAPH_AI_KEY`, or later in the app. Screenshots are kept on a disk, which needs one of Render's paid plans. Sign in with the `PANTOGRAPH_PASSWORD` that Render made for you, under **Environment**.

**With Docker:**

```bash
docker build -t pantograph .
docker run -d -p 8080:8080 -v pantograph-data:/data \
  -e PANTOGRAPH_PASSWORD='choose-a-long-password' \
  -e PANTOGRAPH_AI_KEY='your-api-key' \
  pantograph
```

## Your AI key

Pantograph works with a key from [Anthropic](https://console.anthropic.com) (Claude) or [OpenAI](https://platform.openai.com). Add it in **Settings**, or set `PANTOGRAPH_AI_KEY` on the server.

- **What's sent.** The screenshot, your note or the change you asked for, and, for a change, the HTML being changed. Nothing else leaves your server, and the key never goes to the browser.
- **What it costs.** You pay the AI service for what you use. Each screenshot and each change is one request. A busy screen with lots of text costs more than a small card.
- **Which model.** `claude-opus-5-5` on Claude, or `gpt-4.1` on OpenAI, unless you name another model in **Settings**. A model that reads images well gives better code.

## The preview

The preview shows the HTML in a sandbox page with no access to the app, your screenshots or your key, and no way to send anything. To style it, it loads Tailwind's browser build from `cdn.jsdelivr.net`. You can turn that off in **Settings**; the preview then shows the structure without styles. **Download as a page** uses the same browser build, which is fine for trying something out; in a real project, use your Tailwind setup.

## Settings

| Setting | What it does |
| --- | --- |
| `PANTOGRAPH_PASSWORD` | Your password. Needed on any server. Without it, Pantograph only answers on the computer it runs on. |
| `PANTOGRAPH_AI_KEY` | Optional. Your Claude or OpenAI API key, instead of entering it in the app. |
| `PANTOGRAPH_AI_PROVIDER` | `anthropic` (the default) or `openai`. |
| `PANTOGRAPH_AI_MODEL` | Optional. A different model name. |
| `PANTOGRAPH_SECRET` | Optional. Signs your sign-in cookie. Set a long random value so sign-ins survive restarts. |
| `PANTOGRAPH_DATA_DIR` | Where everything is kept. Default `./data`. |
| `PANTOGRAPH_TRUST_PROXY` | Set to `1` behind a proxy such as Render's. |
| `PORT`, `HOST` | Where to listen. Default `127.0.0.1:8080`; use `HOST=0.0.0.0` on a server. |

Everything is kept in the data folder: `pantograph.json` (your screens and their versions, up to 30 each), `config.json` (settings and your key, readable only by the account running Pantograph) and `images/` (the screenshots). Back up that folder.

## Making changes

```bash
npm test        # cleaning and laying out HTML, the React, Vue and Svelte conversions, the server with a pretend AI service, and the browser copy
npm run build   # copy src/ into site/shared/engine.js after you change it; the app and the demo use that copy
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Want help?

Pantograph is made by **Aman Dudeja**. If you'd like it set up for your team, or help turning designs into a front end, get in touch at **[amandudeja.com](https://amandudeja.com)**.

## Licence

Pantograph is released under the [MIT licence](LICENSE). You can use it, change it and build on it, free, with no conditions beyond keeping the licence notice. The code it writes for you is yours. We chose MIT because a developer tool is most useful when anyone can fit it into their own workflow.

The fonts are under the SIL Open Font Licence (see [site/fonts](site/fonts/README.md)). The screens in the demo are made up. Tailwind CSS, React, Vue and Svelte belong to their owners, and Pantograph isn't connected with any of them. The Pantograph name and logo identify this project; see [docs/brand.md](docs/brand.md) for how to use them.

## Contributing

Bug reports, ideas and fixes are welcome, especially a screenshot where the code came out badly, with the framework you chose. Start with [CONTRIBUTING.md](CONTRIBUTING.md).
