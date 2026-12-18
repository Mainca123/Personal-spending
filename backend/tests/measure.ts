import { expect, vi } from "vitest";
import type { FastifyInstance } from "fastify";

// Only called by the integration fixture, inside its disposable PostgreSQL cluster.
export async function measure(app: FastifyInstance) {
  const { pool } = await import("../src/config/db.js");
  const { invalidate } = await import("../src/config/cache.js");
  const base = "/api/v1";
  const registration = await app.inject({
    method: "POST",
    url: base + "/auth/register",
    remoteAddress: "192.0.2.12",
    payload: {
      email: "measure@example.test",
      fullName: "Measure",
      password: "measure-local-1234",
    },
  });
  const {
    user: { id },
    accessToken,
  } = registration.json().data;
  const get = async (url: string) => {
    const response = await app.inject({
      method: "GET",
      url: base + url,
      headers: { authorization: "Bearer " + accessToken },
    });
    if (response.statusCode !== 200) throw Error(response.body);
    return response.rawPayload.length;
  };
  const started = performance.now();
  for (let offset = 0; offset < 60000; offset += 1000)
    await pool.query(
      `
    INSERT INTO transactions (user_id, category_id, amount, source, transaction_date, description)
    SELECT $1,c.id,1000+i,'manual',timestamptz '2026-12-31 18:00:00+07' - i * interval '7 minutes','Sample'
    FROM generate_series($2::int+1,$2::int+1000) i
    JOIN (SELECT id,row_number() OVER (ORDER BY id) AS n FROM categories WHERE user_id=$1) c ON c.n=i%8+1`,
      [id, offset],
    );
  console.log("insert-60k-ms", Math.round(performance.now() - started));
  await pool.query(
    `INSERT INTO budgets(user_id, month, category_id, amount_limit)
    SELECT $1,'2026-12',id,10000000 FROM categories WHERE user_id=$1`,
    [id],
  );
  await pool.query(
    `
    WITH roots AS (
      INSERT INTO goals (user_id, scope, title) SELECT $1,'long_term','Plan '||i FROM generate_series(1,120) i RETURNING id
    ), months AS (
      INSERT INTO goals (user_id, parent_id, scope, period_key, title)
      SELECT $1,id,'monthly','2026-0'||i,'Month '||i FROM roots CROSS JOIN generate_series(1,5) i RETURNING id
    )
    INSERT INTO goals (user_id,parent_id,scope,period_key,title)
    SELECT $1,id,'daily',to_char(date '2025-01-01' + (row_number() OVER () % 730)::int,'YYYY-MM-DD'),'Read'
    FROM months CROSS JOIN generate_series(1,10)`,
    [id],
  );
  await pool.query("ANALYZE transactions; ANALYZE goals; ANALYZE budgets");
  const trace = vi.spyOn(pool, "query");
  try {
    const recent = "/transactions?month=2026-12&direction=out&limit=5";
    const overview = "/stats/overview?month=2026-12";
    const optimized = process.env.PERF_BASELINE !== "1";
    const cases: [string, string, boolean?][] = [
      ["recent", recent + (optimized ? "&includeTotal=false" : "")],
      ["overview-cold", overview, true],
      ["overview-warm", overview],
      ["goals-all", "/goals"],
      ["goals-day", optimized ? "/goals?focus=2026-12-18" : "/goals"],
      ["goals-long", "/goals?scope=long_term"],
    ];
    for (const [name, path, cold] of cases) {
      const times: number[] = [];
      let bytes = 0;
      for (let i = 0; i < 13; i++) {
        if (cold) invalidate(id);
        trace.mockClear();
        const start = performance.now();
        bytes = await get(path);
        if (i >= 2) times.push(performance.now() - start);
      }
      times.sort((a, b) => a - b);
      console.log(name, {
        medianMs: +times[5].toFixed(2),
        queries: trace.mock.calls.length,
        bytes,
      });
      if (
        process.env.EXPLAIN_READS &&
        ["recent", "overview-cold", "goals-day"].includes(name)
      ) {
        for (const [query, params] of trace.mock.calls.slice() as unknown as [
          { text: string },
          unknown[],
        ][]) {
          if (!query.text || /INSERT/i.test(query.text)) continue;
          const plan = await pool.query(
            "EXPLAIN (ANALYZE, BUFFERS) " + query.text,
            params,
          );
          console.log(
            plan.rows
              .map((row) => row["QUERY PLAN"])
              .filter((line) =>
                /Scan |Sort |Execution Time|Rows Removed/.test(line),
              )
              .join("\n"),
          );
        }
      }
      expect(bytes).toBeGreaterThan(0);
    }
    if (optimized) {
      invalidate(id);
      trace.mockClear();
      const responses = await Promise.all(
        Array.from({ length: 16 }, () => get(overview)),
      );
      expect(new Set(responses).size).toBe(1);
      expect(trace.mock.calls).toHaveLength(3);
      console.log(
        "16 concurrent overview requests, SQL queries",
        trace.mock.calls.length,
      );
    }
  } finally {
    trace.mockRestore();
  }
}
