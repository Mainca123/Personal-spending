const allowedRequestHeaders = [
  "accept",
  "accept-language",
  "authorization",
  "content-type",
  "cookie",
  "origin",
  "user-agent",
  "sec-fetch-site",
  "sec-fetch-mode",
  "sec-fetch-dest",
  "x-requested-with",
];

const apiResponseHeaders = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
};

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
          {
            status: 500,
            headers: { "Content-Type": "application/json", ...apiResponseHeaders },
          },
        );
      }

      const target = new URL(incoming.pathname + incoming.search, origin);
      const headers = new Headers();
      for (const name of allowedRequestHeaders) {
        const value = request.headers.get(name);
        if (value !== null) headers.set(name, value);
      }
      const clientIp = request.headers.get("CF-Connecting-IP");
      if (clientIp) headers.set("x-forwarded-for", clientIp);

      const init = {
        method: request.method,
        headers,
        redirect: "manual",
      };
      if (request.method !== "GET" && request.method !== "HEAD") {
        init.body = request.body;
      }

      const upstream = await fetch(target.toString(), init);
      const response = new Response(upstream.body, upstream);
      for (const [name, value] of Object.entries(apiResponseHeaders)) {
        response.headers.set(name, value);
      }
      return response;
    }

    return env.ASSETS.fetch(request);
  },
};
