# site-audit-cli

Opens a small business's website in a real browser, at phone size, and says what is wrong with it: contact, privacy, accessibility, search engines. Plain code, no model.

There are many site checkers. This one has a third answer: **ok, problem, or not checked**. A tool that says "you have no phone number" because it couldn't read the page is worse than no tool, above all when that sentence goes to the owner.

It started as one step of my own automation system, which reviews the websites of small businesses. When I went through it afterwards I found twelve mistakes. It took a photo called `IMG-20261104.jpg` for Google Analytics. This is a rewrite that closes them. **The bakery and its broken website are invented.**

## An example

```
$ site-audit https://bakery.example
https://bakery.example/

Contact
  PROBLEM      What looks like a phone number is written on the page, but it isn't a link to call
                 +351 000 000 000
  not checked  WhatsApp is named, but there's no link that opens a chat. A button may do it, and this tool doesn't click
  ok           No email address, but there's a form
  PROBLEM      No address and no map were found

Privacy
  ok           The page is encrypted
  PROBLEM      Known trackers were contacted before the visitor could choose anything
                 Google Analytics: www.google-analytics.com/analytics.js
  PROBLEM      No link to a privacy page was found
  PROBLEM      A form asks for personal data, with no privacy link in it or next to it
                 asks for: email

On a phone
  ok           The page is made for phones
  PROBLEM      The page is wider than a phone's screen (716 instead of 412)
                 <table></table>
  PROBLEM      Zoom is switched off, or stops below 200%
                 <meta name="viewport" content="width=device-width, user-scalable=0">

Accessibility
  PROBLEM      Images must have alternative text (image-alt)
                 <img src="/shelf.jpg" data-alt="Loaves">
  not checked  Elements must meet minimum color contrast ratio thresholds (color-contrast): a person has to look
                 <td>Cakes</td>

Search engines
  ok           The page has a title
  PROBLEM      The page has no description for search engines
  PROBLEM      The page asks search engines to leave it out
                 <meta name="robots" content="noindex">
  ok           There's no robots.txt, so nobody is shut out
  PROBLEM      No sitemap in robots.txt or at /sitemap.xml

11 problems, 2 not checked, 5 ok
```

The page is [examples/broken.html](examples/broken.html). It also says "accept all of them!" in a sentence about cakes and has a tax number. Neither fools the tool.

## How it works

```mermaid
flowchart LR
    A[open at phone size] --> B{read?}
    B -- no --> N[everything: not checked]
    B -- yes --> C[note the requests, touch nothing]
    C --> D[scroll once, read the page]
    D --> E[17 checks]
    P[privacy page, robots.txt, sitemap] --> E
    E --> F[ok / problem / not checked]
```

| What went wrong in the original | What happens here |
|---|---|
| A site drawn by JavaScript counted as read, and everything as missing | It waits until the page is finished, or says "not checked" ([ADR 001](docs/adr/001-three-answers.md)) |
| Only the first 400,000 characters were read | The browser reads the page ([ADR 002](docs/adr/002-ask-the-browser.md)) |
| A site that couldn't be opened had "no phone number" | Everything is "not checked", with the reason |
| A photo name counted as a tracker | Only a request counts ([ADR 003](docs/adr/003-a-tracker-is-a-request.md)) |
| "Accept all" in a sentence counted as a cookie banner | Same |
| A phone link in a comment counted | The browser doesn't show comments to the checks |
| The canonical tag decided whether a site has https | The address where the browser ended up does |
| Labels, alt texts, viewport and zoom were judged wrongly (four mistakes) | axe-core and the browser decide ([ADR 004](docs/adr/004-axe-core-for-accessibility.md)) |
| A robots.txt that shuts out every search engine wasn't reported | It is, for Google and Bing |

All twelve were shown by running the original's own code on invented pages. Whether a wrong answer ever reached an owner isn't known.

## Use

```
git clone https://github.com/migueluisoliveira/site-audit-cli && cd site-audit-cli
npm ci && npx playwright install chromium
node src/cli.ts https://your-site.example
```

- `--json` gives the same as data, with `"format": 1`.
- `--screenshot <file.png>` saves what a phone shows first.
- The exit code is 0 when nothing is wrong, 1 when there are problems, 2 when nothing is wrong but not everything could be checked, and 3 when the tool itself failed.
- Without `http://` or `https://` it starts with http, to see whether the site sends visitors on to https.

It reads the home page, the privacy page it links to, robots.txt and the sitemap. It fills in no forms and follows no other links. Node ≥ 22.18 runs the TypeScript directly, so there's no build step.

## Limits

- **"Problem" isn't "illegal".** The tool says that a tracker was contacted, not whether that was allowed.
- It knows seven tracking services. One that starts late, or only after a click, isn't seen.
- It doesn't get around bot protection. Such a site is "not checked".
- Phone numbers and addresses in the text are recognised by their form, mostly Portuguese, Spanish and international ones. That's why the evidence is shown.
- Privacy links are recognised in English, Portuguese, Spanish, German and French.
- axe-core doesn't look into frames here, and automatic rules find only part of all accessibility problems.
- Only the home page is judged. A phone number on the contact page doesn't count.
- Security pages are recognised by an error code, a Cloudflare header or a known sentence. An unknown one without an error code would be judged as if it were the site.

## Tests

```
npm test   # 117 tests, in a real Chromium
```

- **One or more for each of the twelve mistakes**, named after what went wrong.
- **A good page gives no findings.** Most other tests change one thing on it.
- **A page that hangs the browser** doesn't hang the tool.
- **No test reaches the internet.** The tests answer for the bakery and the tracking hosts themselves, and refuse everything else.
- **The example above** is compared with what the program prints.

To check that the tests guard real behaviour, I took 109 rules out, one at a time. In the first round 27 went unnoticed. Looking into them turned up two real mistakes: a robots.txt that couldn't be read counted as one without a sitemap, and an address that was plainly on the page counted as hidden. Two rules did nothing useful, and they're gone. The rest have tests now, and the last round caught all 107.

## Non-goals

Speed scores ([Lighthouse](https://developer.chrome.com/docs/lighthouse) does that), whole-site crawling, a total score, legal advice, and a model that writes a summary.

## How this was built

I built the original, and this repo is a clean-room rewrite of one part of it: no code, texts or data were copied. I used Claude Code as a pair programmer.

## License

MIT
