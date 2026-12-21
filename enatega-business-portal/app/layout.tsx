import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Portal de negocios",
  description: "Gestión de negocio para Enatega",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es">
      <body>{children}</body>
    </html>
  );
}
