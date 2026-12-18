import { createHash, randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { db, type Tx } from "../../config/db.js";
import { ApiError, lockUser, today } from "../../utils/api.js";

const dailyLimit = 5;

interface AnalysisCache {
  read(tx: Tx): Promise<unknown>;
  write(tx: Tx, result: object): Promise<void>;
}

export function reportCache(
  user: string,
  subject: string,
  facts: object,
): AnalysisCache {
  const fingerprint = createHash("sha256")
    .update(JSON.stringify(facts))
    .digest("hex");
  return {
    async read(tx) {
      const saved = await tx.execute<{ result: unknown }>(sql`
        SELECT result FROM ai_reports WHERE user_id=${user}
        AND subject=${subject} AND fingerprint=${fingerprint}`);
      return saved.rows[0]?.result;
    },
    async write(tx, result) {
      await tx.execute(sql`
        INSERT INTO ai_reports(user_id, subject, fingerprint, result)
        VALUES (${user}, ${subject}, ${fingerprint}, ${JSON.stringify(result)}::jsonb)
        ON CONFLICT(user_id, subject) DO UPDATE SET
          fingerprint=excluded.fingerprint, result=excluded.result`);
    },
  };
}

// Serialize reservations across workers without holding a database connection
// during generation. Only an accepted result and its cache entry cost a turn.
export async function analyze<T extends object>(
  user: string,
  cache: AnalysisCache,
  generate: () => Promise<T>,
) {
  const token = randomUUID();
  const reservation = await db.transaction(async (tx) => {
    await lockUser(tx, user);
    const day = today();
    const usage = await tx.execute<{ used: number; busy: boolean }>(sql`
      SELECT CASE WHEN usage_day=${day} THEN used ELSE 0 END AS used,
        lease_until > now() AS busy FROM ai_usage WHERE user_id=${user}`);
    const used = usage.rows[0]?.used ?? 0;
    const cached = (await cache.read(tx)) as T | undefined;
    if (cached)
      return { ...cached, unchanged: true, remaining: dailyLimit - used };
    if (used >= dailyLimit)
      throw new ApiError(
        429,
        "AI_DAILY_LIMIT",
        "Bạn đã dùng hết 5 lượt phân tích AI hôm nay. Lượt mới có từ 0 giờ ngày mai (giờ Việt Nam).",
      );
    if (usage.rows[0]?.busy)
      throw new ApiError(
        409,
        "AI_BUSY",
        "AI đang phân tích. Hãy đợi kết quả trước khi thử lại.",
      );
    await tx.execute(sql`
      INSERT INTO ai_usage(user_id, usage_day, used, lease, lease_until)
      VALUES (${user}, ${day}, ${used}, ${token}, now() + interval '2 minutes')
      ON CONFLICT(user_id) DO UPDATE SET usage_day=excluded.usage_day,
        used=excluded.used, lease=excluded.lease, lease_until=excluded.lease_until`);
  });
  if (reservation) return reservation;
  try {
    const result = await generate();
    return await db.transaction(async (tx) => {
      await lockUser(tx, user);
      const charged = await tx.execute<{ used: number }>(sql`
        UPDATE ai_usage SET used=used+1, lease=NULL, lease_until=NULL
        WHERE user_id=${user} AND lease=${token} RETURNING used`);
      if (!charged.rows.length)
        throw new ApiError(
          409,
          "AI_EXPIRED",
          "Phiên phân tích đã hết hạn. Vui lòng thử lại.",
        );
      await cache.write(tx, result);
      return {
        ...result,
        unchanged: false,
        remaining: dailyLimit - charged.rows[0].used,
      };
    });
  } catch (error) {
    await db.execute(sql`UPDATE ai_usage SET lease=NULL, lease_until=NULL
      WHERE user_id=${user} AND lease=${token}`);
    throw error;
  }
}
