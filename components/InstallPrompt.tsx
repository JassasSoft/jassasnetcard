"use client"
import { useState, useEffect } from "react"

export default function InstallPrompt() {
  const [showInstall, setShowInstall] = useState(false)
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null)

  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault()
      setDeferredPrompt(event)
      setShowInstall(true)
    }
    window.addEventListener("beforeinstallprompt", handler)
    return () => window.removeEventListener("beforeinstallprompt", handler)
  }, [])

  const handleInstall = async () => {
    if (!deferredPrompt) return
    deferredPrompt.prompt()
    const { outcome } = await deferredPrompt.userChoice
    if (outcome === "accepted" || outcome === "dismissed") {
      setShowInstall(false)
    }
    setDeferredPrompt(null)
  }

  if (!showInstall) return null

  return (
    <aside
      role="region"
      aria-label="تثبيت جساس نت كرت"
      style={{
        position: "relative",
        width: "min(calc(100% - 32px), 680px)",
        margin: "18px auto calc(18px + env(safe-area-inset-bottom, 0px))",
        boxSizing: "border-box",
        background: "linear-gradient(120deg, #0e7490, #2563eb 58%, #7c3aed)",
        color: "#fff",
        padding: "12px 16px",
        border: "1px solid rgba(255,255,255,.24)",
        borderRadius: "16px",
        boxShadow: "0 8px 24px rgba(2,12,32,.22)",
        display: "flex",
        flexWrap: "wrap",
        gap: "12px",
        justifyContent: "space-between",
        alignItems: "center",
        fontFamily: "inherit",
        zIndex: 1,
      }}
    >
      <div style={{ minWidth: 0, flex: "1 1 190px" }}>
        <p style={{ margin: 0, fontWeight: 800, fontSize: 14 }}>📱 ثبّت التطبيق على جهازك</p>
        <p style={{ margin: "4px 0 0", fontSize: 12, opacity: .9 }}>وصول أسرع وأداء أفضل</p>
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <button type="button" onClick={() => void handleInstall()} style={{
          padding: "9px 18px", background: "#07152f", color: "#67e8f9",
          border: "1px solid rgba(255,255,255,.2)", borderRadius: 10,
          cursor: "pointer", fontWeight: 800, fontSize: 13,
        }}>تثبيت</button>
        <button type="button" aria-label="إغلاق إشعار التثبيت" onClick={() => setShowInstall(false)} style={{
          width: 38, height: 38, display: "grid", placeItems: "center",
          background: "rgba(7,21,47,.2)", color: "#fff", border: "1px solid rgba(255,255,255,.25)",
          borderRadius: 10, cursor: "pointer", fontSize: 20,
        }}>×</button>
      </div>
    </aside>
  )
}
