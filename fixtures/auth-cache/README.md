# Synthetic auth/cache fixture

Study `handleProfile` → `lookupSession` → cache hit or backing-database lookup → cache fill.

Useful checks:

- What happens before any cache access when no token is provided?
- On a cache hit, is the database queried?
- Why does a missing database result not refill the cache?
- Is a TTL configured by the shown code? (No; the adapter implementation is not supplied.)
- Does the source prove that the cache is Redis? (No; only an interface is supplied.)

This fixture intentionally distinguishes observed code from infrastructure assumptions.
It is not production authentication code: token storage, logging, cache-key security,
expiry, revocation, authorization and failure handling are deliberately out of scope.
Do not copy its token-derived cache keys into a production system without review.
