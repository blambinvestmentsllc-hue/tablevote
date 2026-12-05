# TableVote

A shared, mobile-first restaurant decision. One person creates a room, picks a radius from a ZIP code or optional device location, then shares the invite. Everyone votes on the same deck. Once the selected number of people has joined and finished, the most yes votes wins; equal scores go to the closer restaurant and then the first in the deck. Zero yes votes shows no match. No accounts, ratings, paid map API, public results, or live tracking.

## Run it

Node 24+; no dependencies to install.

```sh
npm test
npm start
# http://localhost:3000
```

Use **Try a solo demo** to see the voting interface. To test real group voting on one machine, create a room with **My own list**, then open its invite in a separate browser profile or private window and join. Each browser profile stores one seat per room. Choose the complete party size, host included. MVP rooms are fixed-size: to adjust the count, start a new room. Votes are final; a lost browser session has no recovery in the MVP.

## Put it online

Deploy as one Node 24 service or build the Docker image. Mount a persistent writable disk and set `DB_PATH` there (Docker default `/data/tablevote.sqlite`). Use HTTPS, which browsers require for GPS except localhost. Pass `PORT` for your host and `CONTACT_URL` with a project contact page. Keep one service instance per SQLite file. `GET /health` is a health check. Do not publish the SQLite volume. Keep the service private or behind invite-only access during pilot; public readiness would require rate limits at the reverse proxy and a service agreement for restaurant data. A static-only GitHub Pages deployment cannot run the room server.

```sh
docker build -t tablevote .
docker run --rm -p 3000:3000 -v tablevote-data:/data tablevote
```

## Restaurant and privacy details

- U.S. ZIP area representative points are from the [2025 Census Gazetteer](https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.2025.html); these are not street addresses or all USPS delivery ZIPs. Source transform is documented in `DATA.md`.
- Live discovery reads named restaurant entries from [OpenStreetMap](https://www.openstreetmap.org/copyright) via [Overpass](https://wiki.openstreetmap.org/wiki/Overpass_API). Coverage, tags and up-to-date status are not guaranteed. No geocoding API or driving-minute promises. The default uses Private.coffee’s community Overpass instance. For a more reliable pilot, set a server-only `GEOAPIFY_KEY` for the [Geoapify Places API](https://apidocs.geoapify.com/docs/places/), or configure `OVERPASS_URL` for a managed or self-hosted endpoint. Check the chosen provider’s current attribution and usage terms before public traffic. Rate-limited, coalesced searches and a one-hour cache reduce upstream requests. The app explains directory outages and lets the host supply real names instead.
- Live discovery uses only a coarse bucket at the upstream and in cache; precise GPS coordinates remain in request memory long enough to calculate actual straight-line distance. Invitees never see the host's location or ZIP. Room data (restaurant entries, first names/nicknames, hashed seat tokens and votes) is local to the server; expired rooms are inaccessible after seven days and cleaned at the next maintenance sweep.
- Invite URLs are unlisted random links, not identity checks. Anybody holding the invite can fill an open seat. Names and completion status are shared only with members; the result is aggregate only, never individual ballots. Do not add sensitive information to room names or nicknames.
- The homepage art is illustrative, not a photograph of any listed restaurant.
