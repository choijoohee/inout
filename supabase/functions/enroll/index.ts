const headers = {
  "Content-Type": "application/json",
  "Access-Control-Allow-Origin": "https://inout-gps-poc.vercel.app",
  "Access-Control-Allow-Headers":
    "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};
const response = (message: string, status = 400) =>
  new Response(JSON.stringify({ message }), { status, headers });
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers });
  if (req.method !== "POST") return response("POST only", 405);
  try {
    const { id, password, name, code, terms, gps } = await req.json();
    if (
      typeof id !== "string" ||
      !/^[a-z0-9][a-z0-9._-]{3,31}$/.test(id) ||
      typeof password !== "string" ||
      password.length < 10 ||
      new TextEncoder().encode(password).length > 72 ||
      typeof name !== "string" ||
      !name.trim() ||
      name.length > 30 ||
      typeof code !== "string" ||
      !/^[a-f0-9]{32,40}$/.test(code) ||
      terms !== "2.0" ||
      typeof gps !== "boolean"
    )
      return response("아이디, 이름, 초대 코드와 비밀번호를 확인해 주세요.");
    const bytes = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(code),
    );
    const digest = Array.from(new Uint8Array(bytes), (b) =>
      b.toString(16).padStart(2, "0"),
    ).join("");
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const post = (path: string, body: unknown) =>
      fetch(Deno.env.get("SUPABASE_URL") + path, {
        method: "POST",
        headers: {
          apikey: key,
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    const valid = await post("/rest/v1/rpc/inout_check", { token: digest });
    if (!valid.ok) return response("가입 서비스를 확인해 주세요.", 503);
    if ((await valid.json()) !== true)
      return response("코드가 만료되었거나 올바르지 않습니다.", 403);
    const result = await post("/auth/v1/admin/users", {
      email: id + "@inout.invalid",
      password,
      email_confirm: true,
      app_metadata: {
        invite_digest: digest,
        display_name: name.trim(),
        terms,
        gps,
      },
    });
    if (!result.ok) {
      const { error_code } = await result.json();
      return response(
        "가입하지 못했습니다. 아이디 중복과 코드 유효 여부를 확인해 주세요. (" +
          (error_code || result.status) +
          ")",
        409,
      );
    }
    return response("가입 완료", 200);
  } catch {
    return response("가입 요청을 처리할 수 없습니다.");
  }
});
