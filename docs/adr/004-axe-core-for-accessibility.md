# 004. Accessibility rules come from axe-core

**Status:** accepted

## Context
The original had its own patterns for labels, alt texts and zoom, and got four of them wrong on correct HTML. axe-core has had these rules for years, with tests.

## Decision
axe-core runs unchanged, with its WCAG 2.0 and 2.1 rules for levels A and AA. What it calls "incomplete" means that a person has to look, so it becomes "not checked". Its zoom rule gets a line of its own in the report, because owners understand it at once.

## Consequences
A second dependency (MPL-2.0, used as it is). axe-core also objects to a zoom limit of 150%, because text has to be able to reach 200%. By its own count, automatic rules find a bit more than half of all accessibility problems. "No mistakes found" is not "accessible".
