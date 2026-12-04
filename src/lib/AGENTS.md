# AI administration rules
- Reuse the existing account-scoped layout surface and dnd-kit for administration cards; keep cascade reordering local so it cannot change page order.
- Store custom provider headers only with personal provider credentials, and validate/merge them through the shared provider-headers helper on every request path; public provider rows must never contain secrets.
- Key formats are advisory only, never a save gate; use Gemini x-goog-api-key authentication for both legacy and auth keys to avoid putting credentials in URLs.