import PortalShell from "@/components/PortalShell";
import { CurrencyProvider } from "@/lib/currency";

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return (
    <CurrencyProvider>
      <PortalShell>{children}</PortalShell>
    </CurrencyProvider>
  );
}
