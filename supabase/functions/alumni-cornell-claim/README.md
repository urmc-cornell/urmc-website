# Cornell alumni claims

Configure `RESEND_API_KEY`, `ALUMNI_CLAIM_FROM` (a verified Resend sender), and `ALUMNI_PORTAL_URL` (the portal origin, or `http://localhost:3000` for local testing). Supabase supplies the project URL and API keys to the Edge Function. Keep the Resend key and service role key in the function environment.

Apply the alumni account-linking migration after the alumni profile tables and PR 1 auth migration. Deploy `alumni-cornell-claim` to the Supabase project used by the portal. The handler verifies the caller through Supabase Auth before requesting a claim or sending mail.

To verify delivery, choose **I’m an alum**, sign in with a personal Google account, and request a claim for an existing Cornell NetID you control. Open the link while signed into the initiating account. Then sign in with the matching Cornell Google account and confirm that both accounts resolve to the same profile.
