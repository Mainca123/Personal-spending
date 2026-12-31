import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { apiClient, ApiError } from "../lib/api";
import { env } from "../lib/env";
import { client, refreshResources, usePeriod } from "../lib/data";
import { dateKey, expenseLocked } from "../lib/format";
import { notify } from "../components/ui";
import {
  clearQrGroupTarget,
  readQrGroupTarget,
} from "../features/groups/GroupAssignToggle";
import type { Transaction } from "../lib/types";
export const pendingKey = (user: string) => "pendingTxId:" + user;
interface Pending {
  id: string;
  auto: boolean;
}
export function rememberPending(user: string, pending: Pending) {
  localStorage.setItem(pendingKey(user), JSON.stringify(pending));
}
export function checkPending() {
  window.dispatchEvent(new Event("check-payment"));
}
export function useReturnFromBank(user: string) {
  const navigate = useNavigate();
  const [transaction, setTransaction] = useState<Transaction | null>(null);
  const [error, setError] = useState("");
  const key = pendingKey(user);
  function finish(tx: Transaction) {
    const raw = localStorage.getItem(key);
    if (raw && JSON.parse(raw).id === tx.id) localStorage.removeItem(key);
    setTransaction(null);
    setError("");
    const groupTarget =
      tx.status === "confirmed" ? readQrGroupTarget(tx.id) : null;
    if (groupTarget) {
      const expenseDate = dateKey(new Date(tx.transactionDate));
      void apiClient
        .post(`/transactions/${tx.id}/move-to-group`, {
          groupId: groupTarget.groupId,
          transferAmount: Math.round(tx.amount),
          expenseDate,
          period: groupTarget.period,
          content: (
            groupTarget.content ||
            tx.description ||
            "Chuyển khoản nhóm"
          ).slice(0, 200),
          splitMemberIds: groupTarget.splitMemberIds,
          idempotencyKey: `qr-${tx.id}`,
        })
        .then(() => {
          clearQrGroupTarget(tx.id);
          void refreshResources();
          void client.invalidateQueries({ queryKey: ["groups"] });
          void client.invalidateQueries({
            queryKey: ["group", groupTarget.groupId],
          });
          notify(
            `Đã chuyển khoản QR thẳng vào nhóm “${groupTarget.groupName || "nhóm"}”.`,
          );
        })
        .catch(() => {
          notify(
            "Khoản QR đã ghi vào sổ cá nhân nhưng chưa chuyển được sang nhóm. Mở khoản chi → bấm Tách sang nhóm để thử lại.",
          );
        });
    } else if (tx.status === "cancelled") {
      clearQrGroupTarget(tx.id);
    }
    if (window.location.pathname === "/qr") {
      if (tx.status === "confirmed") {
        usePeriod.setState({
          month: dateKey(new Date(tx.transactionDate)).slice(0, 7),
        });
      }
      navigate("/expenses", { replace: true });
    }
  }
  useEffect(() => {
    let active = true,
      running = false;
    async function check() {
      if (running || document.hidden) return;
      running = true;
      try {
        const raw = localStorage.getItem(key);
        if (!raw) {
          setTransaction(null);
          setError("");
          return;
        }
        const pending: Pending = JSON.parse(raw);
        const current = () => active && localStorage.getItem(key) === raw;
        const limit = pending.auto ? env.pollAttempts : 1;
        setError("");
        for (let i = 0; i < limit && current() && !document.hidden; i++) {
          const tx = await apiClient.get<Transaction>(
            "/transactions/" + encodeURIComponent(pending.id),
          );
          if (!current()) return;
          if (tx.status === "pending" && expenseLocked(tx.transactionDate)) {
            localStorage.removeItem(key);
            setTransaction(null);
            notify("Giao dịch đang chờ thuộc tháng đã khóa.");
            return;
          }
          if (tx.status !== "pending") {
            finish(tx);
            void refreshResources();
            notify(
              tx.status === "cancelled"
                ? "Giao dịch đã hủy."
                : "Đã ghi nhận khoản chi.",
            );
            return;
          }
          if (i + 1 === limit) {
            setTransaction(tx);
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, env.pollInterval));
        }
      } catch (e) {
        if (active) {
          if (e instanceof ApiError && e.status === 404) {
            localStorage.removeItem(key);
            setTransaction(null);
          }
          setError(
            e instanceof Error ? e.message : "Chưa kiểm tra được giao dịch.",
          );
        }
      } finally {
        running = false;
      }
    }
    void check();
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    window.addEventListener("check-payment", check);
    window.addEventListener("storage", check);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
      window.removeEventListener("check-payment", check);
      window.removeEventListener("storage", check);
    };
  }, [key]);
  return { transaction, finish, error, dismiss: () => setTransaction(null) };
}
