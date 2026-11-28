# Gupta trademark policy

_Last updated: October 6, 2026_

Gupta is open source. The [MIT License](LICENSE) lets anyone study, build,
change, share, and sell Sharva Gavalkar's code. This policy covers something
the license does not: the names and logos that tell people a browser comes
from us.

We want two things at once. People should be able to trust that anything
called Gupta was made by Sharva Gavalkar. And forking Gupta, packaging it,
and writing about it should stay easy. Most uses need no permission at all.

This policy does not limit uses the law already allows, such as truthfully
naming Gupta to refer to it. It also does not change the MIT License. Breaking
this policy affects only your use of our names and logos, never your rights
to the code.

## What this covers

- **Gupta**, used as the name of a web browser, software, or a related
  service. We don't claim the ordinary French word in other contexts.
- **Sharva Gavalkar** and **Bananify**.
- Product names built on Gupta, including **Gupta Patron** and
  **Gupta Blocker**.
- The Gupta logo (the Sunrise mark), the app icons, the Horizon Shield, and
  the other identity artwork listed in [ASSET-LICENSE.md](ASSET-LICENSE.md).

These are our trademarks whether or not they are registered. The policy also
covers names and logos close enough to be confused with them.

Names of other projects that ship with Gupta, such as Electron, Chromium,
EasyList, and 1Password, belong to their owners. See
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

## Uses that need no permission

- **Talking about Gupta.** News, reviews, tutorials, videos, comparisons,
  research, and social posts can use the name. They can also show the logo,
  unmodified, to refer to Gupta.
- **Saying your project is based on Gupta.** A fork can state this in its
  description, README, or About box, as long as its own name is the product
  name and appears more prominently. For example: "Foo is a browser based on
  Gupta. It is not made or endorsed by Sharva Gavalkar."
- **Saying something works with Gupta,** or offering services such as setup
  or support for Gupta, when that's true and doesn't suggest you're official.
- **Sharing official releases unchanged.** You may mirror or deploy the exact
  files we publish on [GitHub](https://github.com/bnfy/Gupta/releases) and
  [Gupta.day](https://Gupta.day) under the Gupta name, free of
  charge.
- **Building Gupta for yourself.** You can build and use it privately or
  inside your organization without renaming it, as long as you don't
  distribute that build publicly.
- **Community groups and events** about Gupta, if they are clearly unofficial.
  "Gupta users in Berlin" is fine; "Official Gupta Community" is not.

## Forks and modified builds

If you change Gupta and publish the result, give it your own name and icon.

- Don't use "Gupta", or a name that could be confused with it, in your
  product name, app ID, package name, domain, store listing title, or social
  handle. "Gupta Plus", "Gupta Lite", and "GuptaX" are examples of names we
  would object to.
- Replace every file reserved in [ASSET-LICENSE.md](ASSET-LICENSE.md). Don't
  make a new logo by altering ours.
- Don't say or suggest that your build is official, endorsed, certified, or
  supported by Sharva Gavalkar.
- You're free to sell your fork under your own name.

### Renaming checklist

These are the places in this repository where the Gupta identity lives. If
you skip them, your build can collide with an installed copy of Gupta or
look like it comes from us.

- **App name.** Change `name` and `productName` in `package.json`. The product
  name sets window titles, menus, installers, the Linux desktop entry, and
  the folder where the app stores its data. If you keep it, your build will
  share Gupta's profile on the same machine.
- **App identity.** Change `build.appId` (`me.bnfy.bowser`). That ID is the
  official app's identity on macOS and Windows.
- **Updates.** Change `build.publish`, which points at Gupta's official
  releases. Otherwise your users get offered our updates instead of yours, or
  updates that fail.
- **Windows browser registration.** Change the hard-coded `GuptaURL` ID in
  `build/installer.nsh` so your installer doesn't overwrite Gupta's
  default-browser entry.
- **Old-profile import.** Remove the one-time Bowser-to-Gupta profile copy in
  `src/main/main.js`. It would import an old Gupta profile on your build's
  first launch.
- **Artwork.** Replace the icons and marks listed in
  [ASSET-LICENSE.md](ASSET-LICENSE.md), including `build/app-icons/`,
  `build/windows-icons/`, `build/icon.png`, `src/renderer/pages/icon*`, and
  `src/renderer/shield-horizon.png`.
- **Visible text.** Rename "Gupta", "Gupta Patron", "Gupta Blocker", and
  "Sharva Gavalkar" wherever users see them: menus, Settings, the start page,
  the About box, dialogs, and the installer. You don't have to rename internal
  identifiers users never see, such as module names, IPC channels, or the
  internal `Gupta://` and `Gupta-chrome://` schemes.
- **Our hosted services.** Once you change `productName`, the sync service
  (`src/main/sync.js`), usage measurement (`src/main/telemetry.js`), and the
  tab-import relay (`src/main/tab-import-handoff.js`) stop contacting
  Bananify's servers on their own (`src/main/bananify-services.js`). Point
  them at your own services if you want those features. Gupta Patron
  activation (`src/main/patron.js`) is not switched off automatically; remove
  it or replace it.

### Bananify's hosted services

The MIT License covers code, not our servers. We run sync, usage
measurement, the tab-import relay, and Patron activation, and publish the
update feed, for official Gupta builds. A build under another name needs our
written permission to use them. Your users would otherwise reasonably assume
we operate, secure, and support a service for a browser we don't make.

## Community packages

Some people package Gupta for Linux stores and package managers, such as
Snap, Flatpak, the AUR, or a distribution's repository. A community package
may use the Gupta name only while all of the following are true:

1. **It's built from an unmodified tagged Gupta release.** Changes are limited
   to what the package format needs, such as file paths, launch scripts, and
   dependency wiring.
2. **It keeps Gupta's security and privacy intact.** The Chromium sandbox
   stays on, ad and tracker blocking work as shipped, update and signature
   checks are not bypassed, and nothing collects extra data. Launching with
   `--no-sandbox` breaks this rule.
3. **It says clearly that it's unofficial.** The listing names the packager as
   publisher, links to the official downloads, and says who to contact about
   packaging problems. For example: "Unofficial community package of Gupta,
   maintained by Alex. Not made or supported by Sharva Gavalkar."
4. **It's free of charge.**
5. **It keeps up with Gupta releases,** especially security fixes. If you stop
   maintaining it, mark it unmaintained or remove it.

We may withdraw this permission for a particular package if it stops meeting
these conditions or confuses users. We'll tell the packager in writing, and
the package must then be renamed or removed. If you'd like your package to
become official, contact us.

## Uses that need permission

Ask us before:

- using "Gupta" or "Bananify", or a similar name, in a company name, product
  name, domain, app or package name, or social handle;
- putting the name or logo on merchandise;
- suggesting a partnership, sponsorship, or certification, such as "Official
  Gupta partner" or "Gupta certified";
- changing the logo, or combining it with your own mark;
- any other use this policy doesn't cover.

## Sharva Gavalkar

You can refer to Sharva Gavalkar truthfully, for example to say who makes
Gupta. Don't use the name to endorse or identify your own product.

## Questions and reports

Email [support@Gupta.day](mailto:support@Gupta.day) with
"Trademark" in the subject line. That covers permission requests and
packaging questions. To report a misuse, include a link to it and a short
description.

## Changes to this policy

We may update this policy. The current version is always this file. Its
history in the repository shows what changed and when.
