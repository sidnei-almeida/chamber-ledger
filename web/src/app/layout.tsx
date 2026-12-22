import type { Metadata } from "next";
import { Schibsted_Grotesk } from "next/font/google";
import "./globals.css";

const body = Schibsted_Grotesk({ variable: "--font-body", subsets: ["latin", "latin-ext"] });

export const metadata: Metadata = {
  title: "Chamber Ledger: a cota parlamentar em números",
  description: "Quanto os deputados federais gastam da cota parlamentar, com o quê, e o que esperar dos próximos meses.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={body.variable}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
