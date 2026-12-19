# The web app is static files reading JSON written by each pass

There is no web server with access to the store. At the end of each pass, the collector writes the screener and Subnet view data as JSON that matches a schema. A Vite, React and TypeScript app, built to static files, reads that JSON. A static file server delivers both. Node runs only at build time. This gives the page the full modern React toolkit, keeps visitor requests away from SQLite and from Grokbot's work, and makes the later public switch a matter of hosting the same files somewhere else.

## Considered Options

- Next.js with a Node server reading the store, as in Atlas: rejected, because it adds a long-running service and a request path into the data.
- HTML rendered by a Python service: rejected, because it gives up the frontend toolkit the visual bar needs.
- A read-only API: deferred until a feature needs ad hoc queries.
