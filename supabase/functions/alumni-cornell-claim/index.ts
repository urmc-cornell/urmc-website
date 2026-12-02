const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function reply(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status, headers: cors });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (req.method !== "POST") return reply(405, { error: "Use POST." });

  const authorization = req.headers.get("Authorization");
  if (!authorization?.startsWith("Bearer ")) return reply(401, { error: "Sign in first." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const mailKey = Deno.env.get("RESEND_API_KEY");
  const from = Deno.env.get("ALUMNI_CLAIM_FROM");
  const portalUrl = Deno.env.get("ALUMNI_PORTAL_URL");
  if (!supabaseUrl || !anonKey || !serviceKey || !mailKey || !from || !portalUrl) {
    return reply(503, { error: "Claim email is unavailable." });
  }

  try {
    const portal = new URL(portalUrl);
    if (portal.protocol !== "https:" && !(portal.protocol === "http:" && portal.hostname === "localhost")) {
      return reply(503, { error: "Claim email is unavailable." });
    }

    const auth = await fetch(new URL("/auth/v1/user", supabaseUrl), {
      headers: { Authorization: authorization, apikey: anonKey },
    });
    if (!auth.ok) return reply(401, { error: "Sign in first." });
    const { id: userId } = await auth.json();

    const body = await req.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!/^[a-z]{2,3}[0-9]+@cornell[.]edu$/.test(email)) {
      return reply(400, { error: "Enter your Cornell NetID email address." });
    }

    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    const claim = await fetch(new URL("/rest/v1/rpc/begin_alumni_cornell_claim", supabaseUrl), {
      method: "POST",
      headers: { Authorization: `Bearer ${serviceKey}`, apikey: serviceKey, "Content-Type": "application/json" },
      body: JSON.stringify({ p_user_id: userId, p_email: email, p_token: token }),
    });
    if (!claim.ok) return reply(503, { error: "Claim email is unavailable." });

    if (await claim.json() === true) {
      const link = new URL("/alumni/claim", portal);
      link.hash = new URLSearchParams({ token }).toString();
      const mail = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${mailKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from,
          to: [email],
          subject: "Link your Cornell record to your URMC Alumni Portal",
          text: `Open this link within 30 minutes while signed in to the Alumni Portal with the Google account that requested it:\n\n${link.href}\n\nIf you did not request this link, you can ignore this email.`,
        }),
      });
      if (!mail.ok) {
        console.error("Alumni claim mail delivery failed", mail.status);
      }
    }

    // Keep the public response the same for missing records, rate limits and mail failures.
    return reply(200, { ok: true });
  } catch {
    return reply(503, { error: "Claim email is unavailable." });
  }
});
