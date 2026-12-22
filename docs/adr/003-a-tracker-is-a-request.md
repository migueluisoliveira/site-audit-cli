# 003. A tracker is a request, not a word

**Status:** accepted

## Context
The original looked for tracker ids and banner texts in the source. A photo called `IMG-20261104.jpg` contains `G-20261104`, which looks like a Google Analytics id. The words "accept all" in any sentence counted as a cookie banner. Together, that can accuse an owner of something that isn't true, or miss it when it is.

## Decision
Only requests count. The tool notes which known tracking hosts were contacted before anything was clicked or scrolled, for at least five seconds. It never clicks "accept". Whether there's a banner doesn't matter: if the tracker was contacted, the banner didn't stop it.

Google Tag Manager isn't on the list. It's a container, and consent tools are loaded through it too. What it loads is on the list.

## Consequences
The list has seven services, so an unknown tracker isn't seen. One that starts later than the watching time isn't either. The report says what was contacted, not whether that's legal.
