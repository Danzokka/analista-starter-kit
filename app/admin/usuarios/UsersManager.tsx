"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import {
  changeAccessAction,
  changeUserRole,
  changeUserTrack,
} from "@/app/admin/actions";
import type { AreaMeta } from "@/lib/types";
import ConfirmModal from "@/components/ConfirmModal";


type UserView = {
  id: string;
  email: string;
  name: string;
  role: string;
  status: string;
  linked: boolean;
  createdAt: string;
  onboardingTrack: string;
};

const ROLE_LABEL: Record<string, string> = {
  admin: "Admin",
  editor: "Editor",
  leitor: "Leitor",
};

export default function UsersManager({
  users,
  currentUserId,
  areas,
}: {
  users: UserView[];
  currentUserId: string;
  areas: AreaMeta[];
}) {
  const [trackFilter, setTrackFilter] = useState<string>("all");
  const [pendingSuspension, setPendingSuspension] = useState<UserView | null>(null);
  const [, startTransition] = useTransition();

  const filteredUsers = users.filter((u) => {
    if (trackFilter === "all") return true;
    return u.onboardingTrack === trackFilter;
  });

  const areaName = (slug: string) =>
    areas.find((a) => a.slug === slug)?.name ?? slug;

  return (
    <>
      <div className="admin-intro">
        <Link href="/admin" className="header-link">
          ← Capítulos
        </Link>
        <h1>Usuários</h1>
        <p>
          O primeiro acesso pelo Microsoft 365 cria um leitor. Gerencie perfis e áreas aqui.
        </p>
      </div>

      {/* Filtros de área */}
      <div className="admin-nav-tabs" style={{ marginBottom: "20px", width: "fit-content" }}>
        <button
          type="button"
          className={`admin-nav-tab${trackFilter === "all" ? " active" : ""}`}
          onClick={() => setTrackFilter("all")}
        >
          Todos ({users.length})
        </button>
        {areas.map((a) => (
          <button
            key={a.slug}
            type="button"
            className={`admin-nav-tab${trackFilter === a.slug ? " active" : ""}`}
            onClick={() => setTrackFilter(a.slug)}
          >
            {a.name} (
            {users.filter((u) => u.onboardingTrack === a.slug).length})
          </button>
        ))}
      </div>

      {/* Lista */}
      <div className="trail-admin-list">
        {filteredUsers.length === 0 ? (
          <p className="admin-trail-empty" style={{ padding: "20px 8px" }}>Nenhum usuário nesta área.</p>
        ) : (
          filteredUsers.map((u) => {
            const isSelf = u.id === currentUserId;
            return (
              <div className="trail-admin-row" key={u.id}>
                <div className="trail-admin-main">
                  <div className="admin-row-body">
                    <span className="admin-row-title">
                      {u.name || u.email}
                      {isSelf && <span className="user-you"> (você)</span>}
                    </span>
                    <span className="admin-row-desc">{u.email}</span>
                  </div>

                  {isSelf ? (
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <span className={`user-role-badge role-${u.role}`}>
                        {ROLE_LABEL[u.role] ?? u.role}
                      </span>
                      <span className="track-badge">
                        {areaName(u.onboardingTrack)}
                      </span>
                    </div>
                  ) : (
                    <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                      <form action={changeUserRole} className="role-select-form">
                        <input type="hidden" name="id" value={u.id} />
                        <select
                          name="role"
                          defaultValue={u.role}
                          className={`role-select role-${u.role}`}
                          title="Mudar papel"
                          onChange={(e) => e.currentTarget.form?.requestSubmit()}
                        >
                          <option value="admin">Admin</option>
                          <option value="editor">Editor</option>
                          <option value="leitor">Leitor</option>
                        </select>
                      </form>
                      <form action={changeUserTrack} className="role-select-form">
                        <input type="hidden" name="id" value={u.id} />
                        <select
                          name="onboardingTrack"
                          defaultValue={u.onboardingTrack}
                          className="track-select"
                          title="Mudar área"
                          onChange={(e) => e.currentTarget.form?.requestSubmit()}
                        >
                          {areas.map((a) => (
                            <option key={a.slug} value={a.slug}>
                              {a.name}
                            </option>
                          ))}
                        </select>
                      </form>
                    </div>
                  )}
                  <span
                    className={`user-status ${
                      u.linked && u.status === "active" ? "is-active" : "is-invited"
                    }`}
                  >
                    {u.linked && u.status === "active" ? "Ativo" : u.status === "disabled" ? "Suspenso" : "Vínculo pendente"}
                  </span>

                  <div className="trail-admin-actions">
                    <button
                      type="button"
                      className="trail-btn trail-btn-danger"
                      disabled={isSelf || u.status === "invited"}
                      onClick={() => setPendingSuspension(u)}
                      title={
                        isSelf
                          ? "Você não pode suspender o próprio acesso"
                          : u.status === "disabled" ? "Reativar acesso" : "Suspender acesso"
                      }
                    >
                      {u.status === "disabled" ? "Reativar" : "Suspender"}
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <ConfirmModal
        open={pendingSuspension !== null}
        title={pendingSuspension?.status === "disabled" ? "Reativar acesso" : "Suspender acesso"}
        message={
          <>
            {pendingSuspension?.status === "disabled" ? "Reativar" : "Suspender"} o acesso de <strong>{pendingSuspension?.email}</strong>? O progresso será preservado.
          </>
        }
        confirmLabel={pendingSuspension?.status === "disabled" ? "Reativar" : "Suspender"}
        danger
        onConfirm={() => {
          const u = pendingSuspension;
          if (!u) return;
          startTransition(async () => {
            const fd = new FormData();
            fd.set("id", u.id);
            fd.set("access", u.status === "disabled" ? "active" : "disabled");
            await changeAccessAction(fd);
          });
        }}
        onClose={() => setPendingSuspension(null)}
      />
    </>
  );
}
