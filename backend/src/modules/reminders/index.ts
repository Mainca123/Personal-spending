import type { FastifyInstance } from "fastify";
import { randomInt, createHmac } from "node:crypto";
import { z } from "zod";
import { pool } from "../../config/db.js";
import { env } from "../../config/env.js";
import { ApiError, ok, uid, required } from "../../utils/api.js";
import { aiAvailable } from "../advice/ai.js";

export const mailAvailable = () => Boolean(env.MAIL_FROM && env.RESEND_API_KEY);
function requireMail() {
  if (!mailAvailable())
    throw new ApiError(
      503,
      "MAIL_DISABLED",
      "Máy chủ chưa cấu hình gửi email.",
    );
}
export async function deliver(
  to: string,
  subject: string,
  text: string,
  key: string,
) {
  requireMail();
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(12000),
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + env.RESEND_API_KEY,
        "Idempotency-Key": key,
      },
      body: JSON.stringify({ from: env.MAIL_FROM, to: [to], subject, text }),
    });
    if (!res.ok || !(await res.json()).id) throw Error();
  } catch {
    throw new ApiError(
      502,
      "MAIL_FAILED",
      "Chưa gửi được email. Hãy kiểm tra địa chỉ gửi và thử lại.",
    );
  }
}
const hash = (id: string, code: string) =>
  createHmac("sha256", env.JWT_ACCESS_SECRET)
    .update("mail:" + id + ":" + code)
    .digest("hex");
async function settings(user: string) {
  const { rows } = await pool.query(
    `SELECT coalesce(enabled,false) enabled, coalesce(to_char(send_time,'HH24:MI'),'20:00') "time",
 coalesce(frequency,'weekly') frequency, coalesce(verified_address=u.email,false) verified
 FROM users u LEFT JOIN reminder_settings r ON r.user_id=u.id WHERE u.id=$1`,
    [user],
  );
  return {
    ...required(rows[0]),
    timezone: env.APP_TIMEZONE,
    mailAvailable: mailAvailable(),
    aiAvailable: aiAvailable(),
  };
}
export function reminderRoutes(app: FastifyInstance) {
  app.get("/reminders", async (req) => ok(await settings(uid(req))));
  app.post("/reminders/code", async (req) => {
    z.strictObject({}).parse(req.body ?? {});
    requireMail();
    const user = uid(req),
      code = String(randomInt(100000, 1000000));
    const { rows } = await pool.query(
      `INSERT INTO reminder_settings(user_id,requested_at,code_hash) VALUES ($1,now(),$2)
 ON CONFLICT (user_id) DO UPDATE SET requested_at=now(), code_hash=excluded.code_hash, attempts=0
 WHERE reminder_settings.requested_at IS NULL OR reminder_settings.requested_at<now()-interval '2 minutes'
 RETURNING (SELECT email FROM users WHERE id=$1) email,requested_at`,
      [user, hash(user, code)],
    );
    if (!rows.length)
      throw new ApiError(
        429,
        "CODE_LIMIT",
        "Vui lòng đợi 2 phút trước khi yêu cầu mã mới.",
      );
    await deliver(
      rows[0].email,
      "Xác nhận địa chỉ email cho lịch nhắc Gọn",
      "Mã xác nhận của bạn là " +
        code +
        ". Mã có hiệu lực trong 10 phút. Nếu bạn không yêu cầu, hãy bỏ qua thư này.",
      "verify-" + user + "-" + rows[0].requested_at.getTime(),
    );
    return ok({ sent: true });
  });
  app.patch("/reminders", async (req) => {
    const user = uid(req);
    const q = z
      .strictObject({
        enabled: z.boolean(),
        time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
        frequency: z.enum(["off", "daily", "weekly", "monthly"]),
        code: z
          .string()
          .regex(/^\d{6}$/)
          .optional(),
      })
      .parse(req.body);
    if (q.enabled) {
      requireMail();
      if (!(await settings(user)).verified) {
        const result = await pool.query(
          `UPDATE reminder_settings SET attempts=attempts+1,verified_address=CASE WHEN code_hash=$2 THEN (SELECT email FROM users WHERE id=$1) ELSE verified_address END,
 code_hash=CASE WHEN code_hash=$2 THEN NULL ELSE code_hash END
 WHERE user_id=$1 AND requested_at>now()-interval '10 minutes' AND attempts<5 AND code_hash IS NOT NULL RETURNING verified_address=(SELECT email FROM users WHERE id=$1) verified`,
          [user, hash(user, q.code ?? "")],
        );
        if (!result.rows[0]?.verified)
          throw new ApiError(
            400,
            "CODE_INVALID",
            "Mã xác nhận sai hoặc hết hạn.",
          );
      }
    }
    await pool.query(
      `INSERT INTO reminder_settings(user_id,enabled,send_time,frequency) VALUES ($1,$2,$3,$4)
 ON CONFLICT (user_id) DO UPDATE SET enabled=excluded.enabled,send_time=excluded.send_time,frequency=excluded.frequency,changed_at=now(),next_attempt=NULL,delivery_key=NULL,delivery_body=NULL`,
      [user, q.enabled, q.time, q.frequency],
    );
    return ok(await settings(user));
  });
}
