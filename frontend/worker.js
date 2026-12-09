export default {
  async fetch(request, env) {
    const incoming = new URL(request.url);
    if (incoming.pathname.startsWith("/api/")) {
      const origin = (env.API_ORIGIN || "").replace(/\/$/, "");
      if (!origin) {
        return new Response(
          JSON.stringify({
            success: false,
            error: {
              code: "PROXY_NOT_CONFIGURED",
              message: "Thiếu biến môi trường API_ORIGIN trên Cloudflare.",
            },
          }),
          { status: 500, headers: { "Content-Type": "application/json" } },
        );
      }

      const target = new URL(incoming.pathname + incoming.search, origin);
      const headers = new Headers(request.headers);
      headers.delete("host");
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

    return env.ASSETS.fetch(request);
  },
};
