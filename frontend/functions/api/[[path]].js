// Cloudflare Pages Function: proxy mọi request /api/* sang Backend trên VPS
// Giúp trình duyệt (đặc biệt iOS Safari) chỉ giao tiếp với 1 domain duy nhất -> không lỗi CORS/Cookie.
// Cấu hình biến môi trường trên Cloudflare Pages: API_ORIGIN = https://api-gon.mainca-it.duckdns.org

export async function onRequest(context) {
  const { request, env } = context;
  const origin = (env.API_ORIGIN || "").replace(/\/$/, "");
  if (!origin) {
    return new Response(
      JSON.stringify({
        success: false,
        error: {
          code: "PROXY_NOT_CONFIGURED",
          message: "Thiếu biến môi trường API_ORIGIN trên Cloudflare Pages.",
        },
      }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }

  const incoming = new URL(request.url);
  const target = new URL(incoming.pathname + incoming.search, origin);

  const headers = new Headers(request.headers);
  headers.delete("host");
  // Gửi đúng origin của trang Pages để khớp với FRONTEND_URL trên Backend
  if (!headers.has("origin")) {
    headers.set("origin", incoming.origin);
  }

  const init = {
    method: request.method,
    headers,
    redirect: "manual",
  };
  if (request.method !== "GET" && request.method !== "HEAD") {
    init.body = request.body;
  }

  const upstream = await fetch(target.toString(), init);
  return new Response(upstream.body, {
    status: upstream.status,
    statusText: upstream.statusText,
    headers: upstream.headers,
  });
}
