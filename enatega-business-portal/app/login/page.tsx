"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ApiError, portalApi, saveToken } from "@/lib/api";

type GoogleApi = {
  accounts: {
    id: {
      initialize(options: {
        client_id: string;
        callback: (response: { credential?: string }) => void;
      }): void;
      renderButton(
        parent: HTMLElement,
        options: {
          theme: "outline";
          size: "large";
          text: "continue_with";
          shape: "rectangular";
          width: number;
        },
      ): void;
    };
  };
};

declare global {
  interface Window {
    google?: GoogleApi;
  }
}

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleReady, setGoogleReady] = useState(false);
  const [googleScriptError, setGoogleScriptError] = useState(false);
  const googleButtonRef = useRef<HTMLDivElement>(null);
  const googleClientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;

  useEffect(() => {
    if (!googleClientId) return;

    let active = true;
    const script =
      document.querySelector<HTMLScriptElement>("#google-identity") ??
      document.createElement("script");
    const handleLoad = () => {
      if (active) setGoogleReady(Boolean(window.google));
    };
    const handleError = () => {
      if (active) setGoogleScriptError(true);
    };

    if (window.google) {
      setGoogleReady(true);
      return () => {
        active = false;
      };
    }

    script.addEventListener("load", handleLoad);
    script.addEventListener("error", handleError);
    if (!script.isConnected) {
      script.id = "google-identity";
      script.src = "https://accounts.google.com/gsi/client";
      script.async = true;
      document.head.appendChild(script);
    }

    return () => {
      active = false;
      script.removeEventListener("load", handleLoad);
      script.removeEventListener("error", handleError);
    };
  }, [googleClientId]);

  const completeLogin = useCallback(async (
    result: Awaited<ReturnType<typeof portalApi.login>>,
  ) => {
    saveToken(result.token);
    router.push("/dashboard");
  }, [router]);

  useEffect(() => {
    const google = window.google;
    const container = googleButtonRef.current;
    if (!googleClientId || !googleReady || !google || !container) return;

    google.accounts.id.initialize({
      client_id: googleClientId,
      callback: async ({ credential }) => {
        setError("");
        setBusy(true);
        try {
          if (!credential) throw new ApiError("Google no devolvió una credencial.", 0);
          await completeLogin(await portalApi.google(credential));
        } catch (caught) {
          setError(caught instanceof ApiError ? caught.message : "No se pudo iniciar sesión con Google.");
        } finally {
          setBusy(false);
        }
      },
    });
    container.replaceChildren();
    google.accounts.id.renderButton(container, {
      theme: "outline",
      size: "large",
      text: "continue_with",
      shape: "rectangular",
      width: Math.min(container.clientWidth || 320, 400),
    });
  }, [completeLogin, googleClientId, googleReady]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await completeLogin(await portalApi.login(identifier, password));
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "No se pudo iniciar sesión.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <h1>Iniciar sesión</h1>
        <p className="muted">Accede al portal de tu negocio.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <form className="form" onSubmit={submit}>
          <label>
            Correo electrónico o usuario
            <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
          </label>
          <label>
            Contraseña
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <button className="button" disabled={busy}>Entrar</button>
        </form>
        <div ref={googleButtonRef} style={{ display: "flex", justifyContent: "center", marginTop: 12 }} />
        {!googleClientId && (
          <p className="muted" role="status">
            Configura NEXT_PUBLIC_GOOGLE_CLIENT_ID en enatega-business-portal/.env.local y GOOGLE_CLIENT_ID en backend/.env.
          </p>
        )}
        {googleClientId && !googleReady && !googleScriptError && (
          <p className="muted" role="status">Cargando inicio de sesión de Google...</p>
        )}
        {googleScriptError && (
          <p className="error" role="alert">
            No se pudo cargar Google Identity Services. Revisa tu conexión a Internet.
          </p>
        )}
        <div className="auth-links">
          <span>¿Primera vez?</span>
          <Link href="/register">Registrar negocio</Link>
        </div>
      </section>
    </main>
  );
}
