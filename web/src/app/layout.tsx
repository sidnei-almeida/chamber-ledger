import type { Metadata } from "next";
import { Schibsted_Grotesk, Sofia_Sans_Extra_Condensed } from "next/font/google";
import "./globals.css";

const body = Schibsted_Grotesk({ variable: "--font-body", subsets: ["latin", "latin-ext"] });

const title = Sofia_Sans_Extra_Condensed({ variable: "--font-title", subsets: ["latin", "latin-ext"] });

const name = "Chamber Ledger: a cota parlamentar em números";
const description = "Quanto os deputados federais gastam da cota parlamentar, com o quê, e o que esperar dos próximos meses.";

export const metadata: Metadata = {
  metadataBase: new URL("https://chamber-ledger.vercel.app"),
  title: name,
  description,
  // The preview of a shared link. Its picture is opengraph-image.jpg, in this folder.
  openGraph: { title: name, description, url: "/", siteName: "Chamber Ledger", locale: "pt_BR", type: "website" },
  twitter: { card: "summary_large_image" },
  // The page is already dark; this keeps the Dark Reader extension from recolouring it.
  other: { "darkreader-lock": "true" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${body.variable} ${title.variable}`}>
      <body className="font-sans">{children}</body>
    </html>
  );
}
