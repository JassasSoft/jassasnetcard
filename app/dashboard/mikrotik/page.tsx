"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import BrandLogo from "@/components/BrandLogo"
import AuthThemeToggle from "@/components/AuthThemeToggle"

type Device = {
  id: string
  device_name: string | null
  ip_address: string | null
  username: string | null
  port: number | null
  status: string | null
  last_connected: string | null
  created_at: string | null
}

function RouterIcon({ size = 22 }: { size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="8" width="20" height="8" rx="2"/><path d="M6 12h.01M10 12h.01M14 12h.01M7 16v3m10-3v3M9 19h6"/></svg>
}

function formatDate(value: string | null) {
  if (!value) return "لم يتصل بعد"
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "غير متاح" : date.toLocaleString("ar")
}

export default function MikrotikPage() {
  const router = useRouter()
  const [devices, setDevices] = useState<Device[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState("")

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true)
    else setLoading(true)
    setError("")
    try {
      const response = await fetch("/api/mikrotik", { cache: "no-store", credentials: "same-origin" })
      const result = await response.json().catch(() => null)
      if (response.status === 401) {
        router.replace("/login")
        return
      }
      if (!response.ok || result?.success !== true) throw new Error(result?.message || "تعذر تحميل الأجهزة.")
      setDevices(Array.isArray(result.devices) ? result.devices : [])
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "حدث خطأ غير متوقع.")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [router])

  useEffect(() => { void load() }, [load])

  return (
    <main className="mikrotik-shell" dir="rtl">
      <header className="mikrotik-topbar">
        <div className="mikrotik-brand"><BrandLogo compact /><div><strong>أجهزة MikroTik</strong><small>NETWORK MANAGEMENT</small></div></div>
        <div className="mikrotik-actions"><AuthThemeToggle /><button type="button" onClick={() => router.push("/dashboard")}>الرئيسية ←</button></div>
      </header>

      <div className="mikrotik-container">
        <section className="mikrotik-heading">
          <div><span className="mikrotik-eyebrow">ROUTER INVENTORY</span><h1>إدارة أجهزة الشبكة</h1><p>الأجهزة المعروضة هنا هي الأجهزة المحفوظة فعلياً على حسابك.</p></div>
          <button type="button" className="mikrotik-refresh" onClick={() => void load(true)} disabled={loading || refreshing}>{refreshing ? "جارٍ التحديث..." : "تحديث القائمة"}</button>
        </section>

        <section className="mikrotik-safety-note">
          <span className="mikrotik-safety-icon"><RouterIcon size={22}/></span>
          <div><strong>حماية اتصال الراوتر مفعّلة</strong><p>عرض بيانات الأجهزة متاح. تنفيذ أوامر RouterOS والربط المباشر ما زال متوقفاً إلى أن يكتمل التفويض الآمن واختبار الاتصال.</p></div>
          <span className="mikrotik-paused">الأوامر متوقفة</span>
        </section>

        {error && <section className="mikrotik-error" role="alert"><p>{error}</p><button type="button" onClick={() => void load()}>إعادة المحاولة</button></section>}

        {loading ? (
          <section className="mikrotik-state" role="status"><span className="mikrotik-spinner"/><p>جارٍ تحميل الأجهزة...</p></section>
        ) : devices.length === 0 ? (
          <section className="mikrotik-empty">
            <span className="mikrotik-empty-icon"><RouterIcon size={30}/></span>
            <h2>لا توجد أجهزة مرتبطة حالياً</h2>
            <p>لم يتم العثور على أجهزة MikroTik محفوظة في حسابك. لن نعرض أجهزة افتراضية أو بيانات اتصال تجريبية.</p>
            <span className="mikrotik-empty-foot">ستظهر الأجهزة هنا بعد إتاحة مسار الربط الآمن.</span>
          </section>
        ) : (
          <section className="mikrotik-device-list" aria-label="الأجهزة المحفوظة">
            {devices.map((device) => (
              <article className="mikrotik-device-card" key={device.id}>
                <span className="mikrotik-device-icon"><RouterIcon size={24}/></span>
                <div className="mikrotik-device-main"><strong>{device.device_name || "راوتر بدون اسم"}</strong><span>{device.ip_address || "عنوان IP غير مسجل"} · المنفذ {device.port ?? 8728}</span><small>آخر اتصال: {formatDate(device.last_connected)}</small></div>
                <span className={"mikrotik-device-status " + (device.status === "active" ? "is-active" : "is-inactive")}>{device.status === "active" ? "نشط" : "غير متصل"}</span>
              </article>
            ))}
          </section>
        )}
      </div>
    </main>
  )
}
