# Edge function rules
- Edge functions using the app's AI check the session and `lovable_ai_enabled` per request via `_shared/auth.ts` + `aiAccess.ts` (only admins change it, enforced by a profiles trigger); caller text never enters system messages and provider URLs come from `ai_providers`, to prevent paid-AI abuse and SSRF.
