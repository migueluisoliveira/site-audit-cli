# 001. Three answers

**Status:** accepted

## Context
A page can fail to load, be replaced by a security page, or still be waiting for its data. The original then answered 0 and "false", the same as for a page that really has no phone number. Such an answer can end up in an email to the owner.

## Decision
Every check answers ok, problem or not checked. If the page wasn't read, everything is "not checked", with the reason. If it was read only in part, what was seen still counts, but nothing may be called missing, and nothing may be called clean either.

## Consequences
The tool says "not checked" more often than other checkers say "fine". Exit code 2 exists for that. A certificate the browser refuses is the one problem reported without reading the page, because the visitor sees that warning too.
