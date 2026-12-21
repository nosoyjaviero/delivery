import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import AppFooter from "./index";

vi.mock("next/navigation", () => ({ usePathname: () => "/discovery" }));
vi.mock("next-intl", () => ({ useTranslations: () => (key: string) => key }));
vi.mock("@/lib/context/multivendor-appearance", () => ({
  useMultiVendorAppearance: () => ({
    name: "Mi marca", logo: "", footerSections: [
      { title: "Ayuda", links: [{ label: "Contacto", url: "/contacto" }] },
    ],
  }),
}));
vi.mock("@/lib/ui/useable-components/Footer/AppLinks", () => ({
  default: () => <div>Logo personalizado</div>,
}));
vi.mock("@/lib/ui/useable-components/Footer/FooterLinks", () => ({
  default: ({ section }: { section: { title: string; links: { label: string }[] } }) =>
    <div>{section.title}: {section.links.map((link) => link.label).join(", ")}</div>,
}));

afterEach(cleanup);

it("renders the configured footer and platform name instead of inherited links", () => {
  render(<AppFooter />);
  expect(screen.getByText("Ayuda: Contacto")).toBeInTheDocument();
  expect(screen.getByText(/Mi marca/)).toBeInTheDocument();
  expect(screen.queryByText("Footer.partnerWithEnatega")).not.toBeInTheDocument();
});
