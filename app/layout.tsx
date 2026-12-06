import type { Metadata, Viewport } from "next"
import "./globals.css"
import InstallPrompt from "@/components/InstallPrompt"

const brandColor = "#102a4c"

export const metadata: Metadata = {
  title: {
    default: "جساس نت كرت | JASSAS NET CARD",
    template: "%s | JASSAS NET CARD",
  },
  applicationName: "Jassas Net Card",
  description: "منصة جساس نت كرت لإدارة وتصميم وطباعة كروت الإنترنت وربط شبكات MikroTik باحتراف.",
  manifest: "/manifest.json",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "جساس نت كرت",
  },
  formatDetection: {
    telephone: false,
    email: false,
    address: false,
  },
  icons: {
    icon: "/icon-192.svg",
    apple: "/icon-192.svg",
  },
  other: {
    "mobile-web-app-capable": "yes",
  },
}

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
  themeColor: brandColor,
  colorScheme: "light",
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <link rel="manifest" href="/manifest.json" />
        <meta name="theme-color" content={brandColor} />
      </head>
      <body className="jassas-app-body">
        {children}
        <InstallPrompt />
        <script
          dangerouslySetInnerHTML={{
            __html: `
              if ("serviceWorker" in navigator) {
                let refreshing = false;

                navigator.serviceWorker.addEventListener("controllerchange", () => {
                  if (!refreshing) {
                    refreshing = true;
                    window.location.reload();
                  }
                });

                window.addEventListener("load", async () => {
                  try {
                    const registration = await navigator.serviceWorker.register("/sw.js", {
                      updateViaCache: "none",
                    });
                    await registration.update();
                  } catch (error) {
                    console.warn("Service worker update failed:", error);
                  }
                }, { once: true });
              }
            `,
          }}
        />
      </body>
    </html>
  )
}
