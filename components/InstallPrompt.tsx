"use client"

import { useEffect, useState } from "react"

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>
}

export default function InstallPrompt() {
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null)
  const [isInstalling, setIsInstalling] = useState(false)
  const [isVisible, setIsVisible] = useState(false)

  useEffect(() => {
    const handleBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as BeforeInstallPromptEvent)
      setIsVisible(true)
    }

    const handleInstalled = () => {
      setInstallEvent(null)
      setIsVisible(false)
    }

    window.addEventListener("beforeinstallprompt", handleBeforeInstall)
    window.addEventListener("appinstalled", handleInstalled)

    return () => {
      window.removeEventListener("beforeinstallprompt", handleBeforeInstall)
      window.removeEventListener("appinstalled", handleInstalled)
    }
  }, [])

  const handleInstall = async () => {
    if (!installEvent || isInstalling) return

    setIsInstalling(true)
    try {
      await installEvent.prompt()
      const choice = await installEvent.userChoice
      if (choice.outcome === "accepted") setIsVisible(false)
      setInstallEvent(null)
    } catch (error) {
      console.warn("PWA installation prompt could not be completed:", error)
    } finally {
      setIsInstalling(false)
    }
  }

  if (!isVisible || !installEvent) return null

  return (
    <aside className="jassas-install-prompt" dir="rtl" aria-label="تثبيت تطبيق جساس نت كرت">
      <div className="jassas-install-copy">
        <span className="jassas-install-icon" aria-hidden="true">▣</span>
        <div>
          <strong>ثبّت جساس نت كرت على جهازك</strong>
          <span>افتح التطبيق بسرعة من الشاشة الرئيسية</span>
        </div>
      </div>
      <div className="jassas-install-actions">
        <button type="button" className="jassas-install-button" onClick={handleInstall} disabled={isInstalling}>
          {isInstalling ? "جارٍ التثبيت…" : "تثبيت التطبيق"}
        </button>
        <button type="button" className="jassas-install-dismiss" onClick={() => setIsVisible(false)} aria-label="إغلاق تذكير التثبيت">
          <span aria-hidden="true">×</span>
        </button>
      </div>
    </aside>
  )
}
