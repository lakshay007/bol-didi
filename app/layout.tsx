import type { Metadata, Viewport } from "next";
// One type family drawn for every Indian script, so each language looks like the same app.
import "@fontsource-variable/anek-latin/wdth.css";
import "@fontsource-variable/anek-devanagari/wdth.css";
import "@fontsource-variable/anek-bangla/wdth.css";
import "@fontsource-variable/anek-gurmukhi/wdth.css";
import "@fontsource-variable/anek-gujarati/wdth.css";
import "@fontsource-variable/anek-tamil/wdth.css";
import "@fontsource-variable/anek-telugu/wdth.css";
import "@fontsource-variable/anek-kannada/wdth.css";
import "@fontsource-variable/anek-malayalam/wdth.css";
import "./globals.css";
import { THEME_BOOT } from "@/lib/theme";

export const metadata: Metadata = {
  title: "Bol Didi",
  description: "A voice register for ASHA health workers: speak the home visit in your own language, hear it read back, and it is filed into every register.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Draw under the notch and the gesture bar; the page pads itself with the safe-area insets.
  viewportFit: "cover",
  // The phone's status bar takes the header's indigo, a shade deeper at night.
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1f2766" },
    { media: "(prefers-color-scheme: dark)", color: "#141a4a" },
  ],
  colorScheme: "light dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // data-theme is set by THEME_BOOT before React loads, so the server's HTML and the page differ there on purpose.
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
