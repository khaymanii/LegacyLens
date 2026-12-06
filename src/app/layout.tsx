import type { Metadata, Viewport } from "next";

import "./globals.css";

export const metadata: Metadata = {
  title: "LegacyLens — See your codebase differently",
  description:
    "Explore any public GitHub repository as an interactive 3D dependency graph. Open source, local-first, and powered by deterministic code analysis.",
  applicationName: "LegacyLens",
  openGraph: {
    title: "LegacyLens",
    description:
      "Explore any public GitHub repository as an interactive 3D dependency graph.",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#07090d",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="dark">
      <body>{children}</body>
    </html>
  );
}
