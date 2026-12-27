# Cache Killer

Request fresh content for all sites or just the domains you choose. Cache Killer runs locally in Chrome 120 or newer. It starts off and keeps your settings when updated.

[Chrome Web Store](https://chromewebstore.google.com/detail/jhpfoicanffigcjoogcgihhjikmcpopf) (the published version may differ). To run this checkout, open **chrome://extensions**, enable **Developer mode**, click **Load unpacked** and select the **extension** folder. Reload the extension after editing its files.

## Choose where to bypass cache

Open the toolbar popup. You can edit the list and choose a mode before turning on **Bypass cache**. Reload affected pages after changing settings.

| Mode | Badge | Requests affected |
| --- | --- | --- |
| All sites | ON(A) | All supported sites |
| Only listed domains | ON(I) | Matching hosts only; an empty list matches nothing |
| All except listed domains | ON(E) | Everything except matching hosts |

The popup describes the current page's host. Each request is checked separately: a script served by a different domain follows that domain's rules. Chrome restricts extensions on certain pages. An **!** badge means settings could not be applied; open the popup for details.

Cache Killer sets Cache-Control, Pragma and Expires and removes If-Modified-Since and If-None-Match on matching HTTP(S) GET and HEAD requests. It does not change write requests. Request headers cannot guarantee a network fetch, especially when a site's service worker supplies an offline response.

## Edit the domain list

Select **Edit domain list**. If the current website's hostname isn't already listed, it's filled in and selected. Press Enter to add it, or type another hostname or IP address and press Enter. Select **Save** to apply your changes.

The same list is used for both modes. The limit is 999 unique entries. Chrome can reject very long hostnames; Save identifies the offending entry and preserves your draft.

- `example.com` matches that exact host on any port, not its subdomains.
- `*.example.com` matches subdomains at any depth, not the root. Add both entries to cover both.
- `localhost`, `127.0.0.1` and `[::1]` work for development. Omit schemes, ports and paths.

**Import from file** reads a plain text list with one entry per line. Blank lines and lines starting with # are ignored. Review the counts and **Merge**, **Replace** or **Cancel**. Changes are drafts until saved. **Export to file** downloads the current draft as cache-killer-domains.txt.

## Sync settings across devices

Open **Sync settings** and select **Turn on sync** on each device. Chrome Sync must be enabled for changes to travel between browsers. Sync is off by default. It shares the domain list, bypass switch, selected mode and all advanced cache options. Enabling automatic clearing or resetting settings affects every participating device.

On a new installation, turning on sync restores available settings. If existing settings differ, choose **Use this device** to replace the synced copy or **Use synced copy** to replace this device's settings. Each save shares the whole configuration, not individual edits. Detected conflicts require a choice; simultaneous offline changes can still overwrite each other when Chrome reconnects.

Local settings keep working offline. If the compressed list exceeds Chrome's 100 KiB quota or sync data is incomplete, open **Sync settings** for details. Shorten oversized lists or retry after Chrome finishes syncing. **Turn off sync** keeps both the local settings and the copy in Chrome Sync.

## Optional HTTP cache clearing

Under **Advanced cache options**, clear manually (even when bypass is off) or schedule clearing every minute while enabled. Chrome may delay alarms, especially during sleep. The two time ranges control how far back to clear, not the frequency: 1-60 minutes for periodic clearing (default 5), 1-168 hours for manual clearing (default 24).

- **All sites** or an empty exclusion list: clears all sites within the time range.
- **Include list**: clears only standard HTTP and HTTPS origins. Nonstandard ports such as localhost:3000 are not cleared. An empty list skips clearing.
- **Wildcard includes**: skips the entire clear unless you explicitly enable clearing **all sites** for wildcard includes.
- **Nonempty exclusion list**: skips clearing because Chrome's origin filters cannot protect every port of an excluded host. Header rules still work.

Clearing does not delete cookies, history or site-managed Cache Storage. **Reset settings** removes the domain list and restores defaults after confirmation.

## Development

No build or runtime dependencies. Run `node --test tests/policy.test.mjs` with Node.js 22.12 or newer. For a browser check, load unpacked in a disposable profile, inspect request headers in DevTools, then switch modes and verify that excluded hosts and an empty include list are untouched.

[Permissions](miscellaneous/PERMISSIONS.md) · [Privacy](PRIVACY) · [License](LICENSE)

Author: [Jaewoo Jeon](https://github.com/thejjw). Portions Copyright (c) 2025 Jaewoo Jeon (@thejjw).

[GitHub Sponsors](https://github.com/sponsors/thejjw) · [Buy Me a Coffee](https://www.buymeacoffee.com/thejjw)
