# Email code sign-in (replaces magic link)

The "Email code" tab sends a 6-digit one-time code via Supabase Auth
(`signInWithOtp`) and verifies it in-app (`verifyOtp`, type `email`).
Resend has a 60s cooldown. A first-time email still creates the account,
same as the old magic-link tab.

## Required Supabase template change

Supabase sends the same email for magic link and OTP; the code only
appears if the template renders it. In the Supabase dashboard for the
`biyani` project (ref `sjlgnwfhqobxfrpcxpnq`):

Authentication -> Email Templates -> **Magic Link**:

- Subject: `Your Biyani sign-in code`
- Body must include the token, e.g.:

```html
<h2>Your Biyani sign-in code</h2>
<p>Enter this code in Biyani to sign in:</p>
<p style="font-size:28px;font-weight:bold;letter-spacing:6px">{{ .Token }}</p>
<p>The code expires soon and can only be used once. If you did not ask
for it, ignore this email.</p>
```

Until this template is saved, the email still contains only the old
sign-in link (which keeps working as a fallback), and sellers will not
see a code to type. Verify after saving: request a code for a test
inbox and confirm the email shows a 6-digit code (never share the code).

Also confirm under Authentication -> Providers -> Email that the OTP
length is 6 and expiry is short (default 1 hour; 10 minutes is tighter
if the plan allows changing it).
