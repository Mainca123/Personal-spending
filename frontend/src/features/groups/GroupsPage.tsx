import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { ChevronRight, Crown, Plus, Users } from "lucide-react";
import { Avatar } from "../../components/Avatar";
import {
  AdaptiveDialog,
  Button,
  Card,
  Empty,
  ErrorText,
  notify,
} from "../../components/ui";
import { ConfirmDialog } from "../../components/ui/ConfirmDialog";
import { apiClient, useAuth } from "../../lib/api";
import { client } from "../../lib/data";
import { money } from "../../lib/format";
import { balanceText, type GroupsOverview } from "./types";
import "./groups.css";

export default function GroupsPage() {
  const userId = useAuth((s) => s.session?.user.id);
  const navigate = useNavigate();
  const [creating, setCreating] = useState(false);
  const [decliningInvite, setDecliningInvite] = useState<
    GroupsOverview["pendingInvites"][number] | null
  >(null);

  const query = useQuery({
    queryKey: ["groups", userId],
    queryFn: () => apiClient.get<GroupsOverview>("/groups"),
    enabled: Boolean(userId),
  });

  const acceptInvite = useMutation({
    mutationFn: (inviteId: string) =>
      apiClient.post<{ groupId: string }>(`/invites/me/${inviteId}/accept`, {}),
    onSuccess: (res) => {
      void client.invalidateQueries({ queryKey: ["groups"] });
      notify("Đã tham gia nhóm.");
      navigate(`/groups/${res.groupId}`);
    },
  });

  const declineInvite = useMutation({
    mutationFn: (inviteId: string) =>
      apiClient.post(`/invites/me/${inviteId}/decline`, {}),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["groups"] });
      notify("Đã từ chối lời mời.");
    },
  });

  const data = query.data;
  const canCreate = !data || data.ownedCount < data.maxGroups;

  return (
    <div className="groups-page">
      <h1>Nhóm chi tiêu</h1>

      <ErrorText error={query.error || acceptInvite.error || declineInvite.error} />

      {data && data.pendingInvites.length > 0 && (
        <section className="pocket-group">
          <h2 className="hub-label">Lời mời đang chờ</h2>
          <div className="grid gap-2">
            {data.pendingInvites.map((inv) => (
              <Card key={inv.id} className="invite-banner-card">
                <div className="invite-banner-head">
                  <Avatar name={inv.inviterName} url={inv.inviterAvatar} size={38} />
                  <div className="pocket-copy">
                    <strong>{inv.groupName}</strong>
                    <small>{inv.inviterName} mời bạn tham gia</small>
                  </div>
                </div>
                <div className="chips">
                  <Button
                    disabled={acceptInvite.isPending || declineInvite.isPending}
                    onClick={() => setDecliningInvite(inv)}
                  >
                    Từ chối
                  </Button>
                  <Button
                    className="primary"
                    disabled={acceptInvite.isPending || declineInvite.isPending}
                    onClick={() => acceptInvite.mutate(inv.id)}
                  >
                    Chấp nhận
                  </Button>
                </div>
              </Card>
            ))}
          </div>
        </section>
      )}

      <section className="pocket-group">
        <div className="groups-section-head">
          <h2 className="hub-label">
            Nhóm của bạn
            {data ? ` (${data.groups.length})` : ""}
          </h2>
          {canCreate && (
            <button
              type="button"
              className="groups-create-btn"
              onClick={() => setCreating(true)}
            >
              <Plus size={14} aria-hidden="true" />
              Tạo nhóm
            </button>
          )}
        </div>
        {query.isLoading && <Empty>Đang tải danh sách nhóm…</Empty>}
        {data && !data.groups.length && (
          <Card>
            <Empty>Bạn chưa tham gia nhóm chi tiêu nào. Bấm “Tạo nhóm” để bắt đầu.</Empty>
          </Card>
        )}
        <div className="groups-grid">
          {data?.groups.map((g) => {
            const bal = balanceText(g.myBalance);
            return (
              <Link key={g.id} to={`/groups/${g.id}`} className="group-card">
                <div className="group-card-head">
                  <span className="pocket-symbol" data-tone="car">
                    <Users size={19} />
                  </span>
                  <div className="pocket-copy">
                    <strong>{g.name}</strong>
                    <small>
                      {g.memberCount} thành viên ·{" "}
                      {g.role === "owner" ? (
                        <span className="owner-inline">
                          <Crown size={11} aria-hidden="true" /> Trưởng nhóm
                        </span>
                      ) : (
                        "Thành viên"
                      )}
                    </small>
                  </div>
                  <ChevronRight size={17} className="muted" />
                </div>

                {g.description && <small className="group-desc">{g.description}</small>}

                <div className="group-card-foot">
                  <div className="avatar-stack" aria-label={`${g.memberCount} thành viên`}>
                    {g.members.slice(0, 4).map((m) => (
                      <Avatar key={m.id} name={m.fullName} url={m.avatarUrl} size={28} />
                    ))}
                    {g.memberCount > 4 && (
                      <span className="avatar-more">+{g.memberCount - 4}</span>
                    )}
                  </div>
                  <div className={"group-balance " + bal.cls}>
                    <small>{bal.label}</small>
                    <strong>
                      {g.myBalance === 0
                        ? "0đ"
                        : (g.myBalance > 0 ? "+" : "−") +
                          money(Math.abs(g.myBalance))}
                    </strong>
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      </section>

      {data && (
        <small className="muted">
          Đã tạo {data.ownedCount}/{data.maxGroups} nhóm · Tối đa 20 thành viên mỗi nhóm.
        </small>
      )}

      {creating && (
        <CreateGroupDialog
          close={() => setCreating(false)}
          created={(id) => {
            setCreating(false);
            void client.invalidateQueries({ queryKey: ["groups"] });
            navigate(`/groups/${id}`);
          }}
        />
      )}

      {decliningInvite && (
        <ConfirmDialog
          title="Từ chối lời mời"
          message={
            <p>
              Bạn chắc chắn muốn từ chối lời mời vào nhóm{" "}
              <strong>{decliningInvite.groupName}</strong> từ{" "}
              <strong>{decliningInvite.inviterName}</strong>?
            </p>
          }
          confirmLabel="Từ chối lời mời"
          danger
          pending={declineInvite.isPending}
          error={declineInvite.error}
          onClose={() => setDecliningInvite(null)}
          onConfirm={() =>
            declineInvite.mutate(decliningInvite.id, {
              onSuccess: () => setDecliningInvite(null),
            })
          }
        />
      )}
    </div>
  );
}

function CreateGroupDialog({
  close,
  created,
}: {
  close: () => void;
  created: (id: string) => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const save = useMutation({
    mutationFn: () =>
      apiClient.post<{ id: string }>("/groups", {
        name: name.trim(),
        description: description.trim(),
      }),
    onSuccess: (res) => {
      notify("Đã tạo nhóm mới.");
      created(res.id);
    },
  });
  return (
    <AdaptiveDialog
      title="Tạo nhóm chi tiêu"
      onClose={() => {
        if (!save.isPending) close();
      }}
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!name.trim()) return;
          save.mutate();
        }}
      >
        <fieldset disabled={save.isPending}>
          <label>
            Tên nhóm
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Phòng trọ 4 người, Du lịch Đà Lạt…"
              maxLength={120}
              required
              autoFocus
            />
          </label>
          <label>
            Mô tả ngắn (tùy chọn)
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Ghi chú mục đích nhóm"
              maxLength={300}
            />
          </label>
          <ErrorText error={save.error} />
          <Button type="submit" className="primary">
            {save.isPending ? "Đang tạo…" : "Tạo nhóm"}
          </Button>
        </fieldset>
      </form>
    </AdaptiveDialog>
  );
}
