# Cursor pagination for owner REST lists

The owner REST API supports opt-in cursor pagination for conversations and leads. Pagination is opt-in to preserve existing clients: when both `limit` and `cursor` are omitted, the endpoint keeps returning its legacy array response.

## Conversations

Request the first page (the page size is bounded to 1–200):

```http
GET /api/v1/conversations?filter=all&limit=100
Authorization: Bearer <owner-token>
```

A paginated response has this shape:

```json
{
  "items": [
    { "id": "…", "last_message_at": "2026-12-17T10:00:00.000Z" }
  ],
  "next_cursor": "opaque-cursor-or-null"
}
```

For the next page, send the returned cursor unchanged and retain the same filter and search query:

```http
GET /api/v1/conversations?filter=all&limit=100&cursor=<URL-encoded-next_cursor>
Authorization: Bearer <owner-token>
```

The `q` search parameter is optional and limited to 200 characters. A cursor is bound to the authenticated project, filter, and search query; start again from page one when any of these values changes.

## Leads

Request the first page (the page size is bounded to 1–500):

```http
GET /api/v1/leads?limit=100
Authorization: Bearer <owner-token>
```

The response also uses `items` and `next_cursor`. Follow the same pattern for later pages:

```http
GET /api/v1/leads?limit=100&cursor=<URL-encoded-next_cursor>
Authorization: Bearer <owner-token>
```

## End of list and error handling

- A non-null `next_cursor` means another page may be requested.
- A `next_cursor` value of `null` means the current page is the final page. Do not issue another request.
- Treat cursors as opaque strings. Do not decode, edit, generate, or persist assumptions about their internal representation.
- Cursors are project-scoped. Do not reuse a cursor with another project or another resource.
- Invalid, malformed, oversized, or context-mismatched cursors return HTTP 400 with the API's standard error response (including `invalid_cursor` where applicable). Restart from the first page rather than retrying a damaged cursor.
- Results remain newest-first with deterministic tie-breaking, so clients can append each next page without changing the server-defined ordering.

## Backwards compatibility

Existing clients that omit pagination parameters continue to receive the legacy array response. Migrate clients by explicitly supplying `limit`, then switch to the paginated `items` / `next_cursor` response for that request. See [the OpenAPI contract](../specs/openapi.yaml) for the authoritative schemas and parameter limits.
