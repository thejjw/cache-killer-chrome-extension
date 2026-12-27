# Cache Killer permissions

- **HTTP and HTTPS host access** lets Cache Killer change request headers on sites you choose and display the active website's hostname in the popup. All sites mode requires broad web access. The domain editor is private to the extension.
- **declarativeNetRequest** lets Chrome apply the selected header rules without forwarding browsing traffic to a server.
- **storage** keeps preferences and the domain list in the local browser profile. If you opt in, Chrome Sync also stores these preferences and domains for use across devices. Sync status stays local.
- **alarms** wakes the background worker for optional periodic clearing. No alarm is needed while bypass is off.
- **browsingData** clears the HTTP cache on manual request or when periodic clearing is enabled. Cache Killer does not request deletion of cookies, history or site-managed Cache Storage.

See [clearing scope and limitations](../README.md#optional-http-cache-clearing).
