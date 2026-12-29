"use client"

import { useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import BrandLogo from "@/components/BrandLogo"
import AuthThemeToggle from "@/components/AuthThemeToggle"

type Summary = {
  user?: { email?: string }
  subscription?: {
    plan_type?: string
    status?: string
    cards_remaining?: number
    total_cards_printed?: number
    start_date?: string | null
    end_date?: string | null
  }
  message?: string
}

const numberFormat = new Intl.NumberFormat("ar")
const dateLabel = (value?: string | null) => value ? new Date(value).toLocaleDateString("ar") : "غير محدد"
const statusLabel: Record<string, string> = { active: "نشط", trialing: "تجريبي", pending: "قيد الانتظار", expired: "منتهي", cancelled: "ملغي", canceled: "ملغي", suspended: "موقوف" }

export default function BillingPage() {
  const router = useRouter()
  const [data, setData] = useState<Summary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  useEffect(() => {
    const controller = new AbortController()
    const load = async () => {
      try {
        const response = await fetch("/api/account/summary", { cache: "no-store", credentials: "same-origin", signal: controller.signal })
        const result = await response.json().catch(() => null)
        if (response.status === 401) { router.replace("/login?redirect=%2Fdashboard%2Fbilling"); return }
        if (!response.ok || result?.success !== true || !result.subscription) throw new Error(result?.message || "تعذر تحميل بيانات الاشتراك.")
        setData(result)
      } catch (cause) {
        if (cause instanceof Error && cause.name === "AbortError") return
        setError(cause instanceof Error ? cause.message : "حدث خطأ أثناء تحميل الاشتراك.")
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [router])

  const sub = data?.subscription
  return (
    <main className="vault-shell" dir="rtl">
      <div className="vault-container">
        <header className="vault-header">
          <div className="vault-brand"><BrandLogo compact /><div><span className="vault-eyebrow">JASSAS NET CARD</span><h1>الاشتراك والرصيد</h1><p>حالة خطتك ورصيد الكروت من قاعدة البيانات</p></div></div>
          <div className="vault-header-actions"><AuthThemeToggle /><button type="button" className="vault-back" onClick={() => router.push("/dashboard")}>← لوحة التحكم</button></div>
        </header>
        <section className="vault-panel" aria-labelledby="billing-heading">
          <div className="vault-panel-heading"><div><span className="vault-kicker">ملخص الاشتراك</span><h2 id="billing-heading">بيانات خطتك الحالية</h2></div></div>
          {loading ? <div className="vault-state" role="status">جارٍ تحميل الاشتراك...</div> : error ? <p className="vault-error" role="alert">{error}</p> : sub ? (
            <div className="vault-card-list">
              <article className="vault-card-item"><div className="vault-card-number"><span>نوع الخطة</span><strong>{sub.plan_type || "غير محدد"}</strong></div><div className="vault-card-details"><div><span>حالة الاشتراك</span><strong>{statusLabel[(sub.status || "").toLowerCase()] || sub.status || "غير محدد"}</strong></div><div><span>الرصيد المتبقي</span><strong>{numberFormat.format(Number(sub.cards_remaining) || 0)} كرت</strong></div><div><span>إجمالي المطبوع</span><strong>{numberFormat.format(Number(sub.total_cards_printed) || 0)} كرت</strong></div><div><span>بداية الاشتراك</span><strong>{dateLabel(sub.start_date)}</strong></div><div><span>نهاية الاشتراك</span><strong>{dateLabel(sub.end_date)}</strong></div></div></article>
            </div>
          ) : <div className="vault-state">لا توجد بيانات اشتراك متاحة لهذا الحساب.</div>}
          <p className="vault-footer">هذه الصفحة تعرض البيانات المسجلة فقط؛ لا تنفذ دفعاً أو تجديداً تلقائياً.</p>
          <button type="button" className="vault-refresh" onClick={() => router.push("/dashboard/print-cards")}>الانتقال إلى إنشاء الكروت</button>
        </section>
      </div>
    </main>
  )
}
