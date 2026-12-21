"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ApiError, portalApi, saveToken } from "@/lib/api";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [mode, setMode] = useState<"SINGLE" | "MULTI">("SINGLE");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await portalApi.register(name, businessName, identifier, password, mode);
      saveToken(result.token);
      router.push("/dashboard");
    } catch (caught) {
      setError(caught instanceof ApiError ? caught.message : "No se pudo registrar el negocio.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-card">
        <h1>Registrar negocio</h1>
        <p className="muted">Crea el acceso inicial del portal.</p>
        {error && <p className="error" role="alert">{error}</p>}
        <form className="form" onSubmit={submit}>
          <label>
            Nombre de la persona
            <input value={name} onChange={(e) => setName(e.target.value)} required />
          </label>
          <label>
            Nombre del negocio
            <input value={businessName} onChange={(e) => setBusinessName(e.target.value)} required />
          </label>
          <label>
            Correo electrónico o usuario
            <input value={identifier} onChange={(e) => setIdentifier(e.target.value)} required />
          </label>
          <label>
            Contraseña
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          </label>
          <label>
            Tipo de operación
            <select value={mode} onChange={(e) => setMode(e.target.value as "SINGLE" | "MULTI")}>
              <option value="SINGLE">SINGLE — un establecimiento</option>
              <option value="MULTI">MULTI — varios establecimientos</option>
            </select>
          </label>
          <button className="button" disabled={busy}>Crear negocio</button>
        </form>
        <div className="auth-links">
          <span>¿Ya tienes cuenta?</span>
          <Link href="/login">Iniciar sesión</Link>
        </div>
      </section>
    </main>
  );
}
