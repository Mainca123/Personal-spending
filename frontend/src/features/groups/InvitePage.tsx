import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { CheckCircle2, Users } from "lucide-react";
import { Button, Card, Empty, ErrorText } from "../../components/ui";
import { apiClient } from "../../lib/api";
import "./groups.css";

interface InviteInfo {
  groupId: string;
  groupName: string;
  inviterName: string;
  memberCount: number;
  expiresAt: string;
  alreadyMember: boolean;
  alreadyRequested: boolean;
}

export default function InvitePage() {
  const { token = "" } = useParams();
  const [requested, setRequested] = useState(false);

  const info = useQuery({
    queryKey: ["invite", token],
    queryFn: () => apiClient.get<InviteInfo>(`/invites/${encodeURIComponent(token)}`),
    enabled: Boolean(token),
  });

  const join = useMutation({
    mutationFn: () =>
      apiClient.post<{ status: string; groupId: string }>(
        `/invites/${encodeURIComponent(token)}/request`,
        {},
      ),
    onSuccess: () => setRequested(true),
  });

  if (info.isLoading) return <Empty>Đang kiểm tra link mời…</Empty>;
  if (info.error)
    return (
      <Card>
        <ErrorText error={info.error} />
        <Link className="btn" to="/groups">
          Về danh sách nhóm
        </Link>
      </Card>
    );

  const data = info.data!;
  const waiting = requested || data.alreadyRequested;

  return (
    <Card className="invite-landing">
      <span className="pocket-symbol" data-tone="car">
        <Users size={24} />
      </span>
      <h2>{data.groupName}</h2>
      <p className="muted">
        {data.inviterName} mời bạn tham gia · {data.memberCount} thành viên
      </p>
      <ErrorText error={join.error} />
      {data.alreadyMember ? (
        <Link className="btn primary" to={`/groups/${data.groupId}`}>
          Vào nhóm ngay
        </Link>
      ) : waiting ? (
        <>
          <p className="notice safe" role="status">
            <CheckCircle2 size={16} /> Đã gửi yêu cầu tham gia · Chờ chủ nhóm duyệt.
          </p>
          <Link className="btn" to="/groups">
            Về danh sách nhóm
          </Link>
        </>
      ) : (
        <>
          <small className="muted">
            Chủ nhóm sẽ duyệt yêu cầu của bạn trước khi bạn vào nhóm.
          </small>
          <Button
            className="primary"
            disabled={join.isPending}
            onClick={() => join.mutate()}
          >
            {join.isPending ? "Đang gửi yêu cầu…" : "Xin tham gia nhóm"}
          </Button>
        </>
      )}
    </Card>
  );
}
