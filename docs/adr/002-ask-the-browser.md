# 002. Ask the browser, don't search the text

**Status:** accepted

## Context
The original searched the page's source with patterns, up to a fixed length. It found a phone link inside a comment, missed one that came late in the file, and saw nothing on a page drawn by JavaScript.

## Decision
A real Chromium opens the page at phone size, and the checks read the finished page, including shadow roots and frames. Playwright discourages waiting for "network idle", so the tool waits by itself: until nothing was added to the page for a second and no script or data request is still open. After the trackers are written down, it scrolls to the end once, for parts that are only drawn then.

## Consequences
A check takes about ten seconds instead of one, and needs a browser. A site with a request that never ends is only "partly read".
