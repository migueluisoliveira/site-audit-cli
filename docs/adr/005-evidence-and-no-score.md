# 005. Evidence with every problem, and no score

**Status:** accepted

## Context
A single number is easy to show and hides which part wasn't checked. A claim without what it was seen on can't be verified by the person who has to act on it.

## Decision
A problem comes with the element, the address or the request it was seen on. If something is missing, there's nothing to show, and then the page must have been read to the end (ADR 001). There's no total score. Of a tracker's address, only host and path are kept, because the rest can hold identifiers.

## Consequences
Two sites can't be ranked with it. Evidence is text from somebody else's page, so control characters are taken out before it reaches the terminal.
