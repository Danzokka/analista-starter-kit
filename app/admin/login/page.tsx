import { settings } from "@/lib/entra";
import AuthShell from "@/components/AuthShell";
import { CtMark } from "@/components/Logo";

export default async function LoginPage({ searchParams }: {
  searchParams: Promise<{ sso?: string }>;
}) {
  const error = (await searchParams).sso === "erro";
  const enabled = Boolean(settings());
  return (
    <AuthShell>
      <div className="landing-logo">
        <CtMark size={42} />
      </div>
      <h1 className="landing-title">Citiesoft Onboard</h1>
      <p className="landing-sub">
        {enabled ? "Use sua conta corporativa da Citiesoft." : "Acesso indisponível. Fale com o administrador da Citiesoft."}
      </p>
      {enabled && (
        <a className="landing-btn" style={{ display: "block", textAlign: "center", marginBottom: 18 }}
           href="/api/sso/microsoft">Entrar com Microsoft 365</a>
      )}
      {error && <p role="alert" className="landing-error">
        Não foi possível entrar com a Microsoft. Tente novamente ou peça ao administrador para verificar seu acesso.
      </p>}

    </AuthShell>
  );
}
