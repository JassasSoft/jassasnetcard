"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import BrandLogo from "@/components/BrandLogo"
import AuthThemeToggle from "@/components/AuthThemeToggle"
import { createClient } from "@/lib/supabase/client"

type AdminCounts = {
  users: number
  subscriptions: number
  activeSubscriptions: number
  devices: number
  activeDevices: number
  transactions: number
  pendingTransactions: number
  printedCards: number
  batches: number
}

type AdminSummary = {
  generatedAt: string
  counts: AdminCounts
  integrations: {
    mikrotik: "paused" | "connected"
    database: "connected" | "unavailable"
  }
}

function AdminIcon({ name, size = 22 }: { name: string; size?: number }) {
  const paths: Record<string, string[]> = {
    users: ["M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2", "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z", "M22 21v-2a4 4 0 0 0-3-3.87", "M16 3.13a4 4 0 0 1 0 7.75"],
    cards: ["M3 7.5A2.5 2.5 0 0 1 5.5 5H20v14H5.5A2.5 2.5 0 0 1 3 16.5Z", "M3 9h17", "M7 14h4"],
    router: ["M4 15h16a2 2 0 0 0 2-2v-2a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v2a2 2 0 0 0 2 2Z", "M7 19h10", "M12 15v4", "M7 11h.01", "M11 11h.01"],
    wallet: ["M4 6.5A2.5 2.5 0 0 1 6.5 4H20v16H6.5A2.5 2.5 0 0 1 4 17.5Z", "M4 8h16", "M16 13h.01"],
    activity: ["M3 12h4l3-8 4 16 3-8h4"],
    refresh: ["M20 7v5h-5", "M4 17v-5h5", "M5.6 9A7 7 0 0 1 18 6l2 6", "M4 12l2 6a7 7 0 0 0 12.4-3"],
    shield: ["M12 22s8-4 8-11V5l-8-3-8 3v6c0 7 8 11 8 11Z", "m9 12 2 2 4-4"],
    arrow: ["M5 12h14", "m12 5 7 7-7 7"],
    logout: ["M10 17l5-5-5-5", "M15 12H3", "M12 3h6a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3h-6"],
    database: ["M4 5c0-1.1 3.6-2 8-2s8 .9 8 2-3.6 2-8 2-8-.9-8-2Z", "M4 5v14c0 1.1 3.6 2 8 2s8-.9 8-2V5", "M4 12c0 1.1 3.6 2 8 2s8-.9 8-2"],
  }

  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {(paths[name] || paths.activity).map((path, index) => <path key={index} d={path} />)}
    </svg>
  )
}

function formatNumber(value: number) {
  return new Intl.NumberFormat("ar").format(Number.isFinite(value) ? value : 0)
}

export default function AdminPage() {
  const router = useRouter()
  const [summary, setSummary] = useState<AdminSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [refreshing, setRefreshing] = useState(false)
  const [loggingOut, setLoggingOut] = useState(false)

  const loadSummary = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true)
    else setLoading(true)
    setError("")

    try {
      const response = await fetch("/api/admin/summary", {
        method: "GET",
        cache: "no-store",
        credentials: "same-origin",
      })
      const result = await response.json().catch(() => null)

      if (response.status === 401) {
        router.replace("/login")
        return
      }
      if (response.status === 404) {
        router.replace("/dashboard")
        return
      }
      if (!response.ok || result?.success !== true || !result.counts) {
        setError(result?.message || "تعذر تحميل بيانات الإدارة من قاعدة البيانات.")
        return
      }

      setSummary(result as AdminSummary)
    } catch {
      setError("تعذر الاتصال بالخادم. تحقق من الإنترنت ثم أعد المحاولة.")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [router])

  useEffect(() => {
    void loadSummary()
  }, [loadSummary])

  const handleLogout = async () => {
    if (loggingOut) return
    setLoggingOut(true)
    try {
      const supabase = createClient()
      await supabase.auth.signOut()
    } finally {
      router.replace("/login")
      router.refresh()
    }
  }

  const counts = summary?.counts

  return (
    <main className="admin-shell" dir="rtl">
      <header className="admin-topbar">
        <div className="admin-brand"><BrandLogo compact /></div>
        <div className="admin-top-actions">
          <AuthThemeToggle />
          <button type="button" className="admin-quiet-button" onClick={() => router.push("/admin/customers")}>
            <AdminIcon name="users" size={17} />
            <span>العملاء والوكلاء</span>
          </button>
          <button type="button" className="admin-quiet-button" onClick={() => router.push("/admin/finance")}>
            <AdminIcon name="wallet" size={17} />
            <span>الاشتراكات والمعاملات</span>
          </button>
          <button type="button" className="admin-quiet-button" onClick={() => router.push("/dashboard")}>
            <AdminIcon name="arrow" size={17} />
            <span>لوحة العميل</span>
          </button>
          <button type="button" className="admin-quiet-button" onClick={handleLogout} disabled={loggingOut}>
            <AdminIcon name="logout" size={17} />
            <span>{loggingOut ? "جارٍ الخروج..." : "خروج"}</span>
          </button>
        </div>
      </header>

      <div className="admin-container">
        <section className="admin-heading">
          <div>
            <span className="admin-eyebrow"><AdminIcon name="shield" size={15} /> مساحة محمية للمشرف</span>
            <h1>مركز إدارة جساس</h1>
            <p>مؤشرات تشغيلية مباشرة من قاعدة البيانات، دون أرقام تقديرية أو بيانات تجريبية.</p>
          </div>
          <button type="button" className="admin-refresh-button" onClick={() => void loadSummary(true)} disabled={loading || refreshing}>
            <AdminIcon name="refresh" size={17} />
            {refreshing ? "جارٍ التحديث..." : "تحديث البيانات"}
          </button>
        </section>

        {error && (
          <section className="admin-feedback admin-feedback-error" role="alert">
            <strong>تعذر تحميل المؤشرات</strong>
            <p>{error}</p>
            <button type="button" onClick={() => void loadSummary()}>إعادة المحاولة</button>
          </section>
        )}

        {loading && !summary ? (
          <section className="admin-loading" aria-live="polite">
            <span className="admin-spinner" />
            <p>جارٍ جلب المؤشرات من قاعدة البيانات...</p>
          </section>
        ) : summary && counts ? (
          <>
            <section className="admin-metric-grid" aria-label="مؤشرات النظام">
              <article className="admin-metric-card">
                <span className="admin-metric-icon"><AdminIcon name="users" /></span>
                <span className="admin-metric-label">حسابات العملاء</span>
                <strong>{formatNumber(counts.users)}</strong>
                <small>إجمالي الحسابات المسجلة</small>
              </article>
              <article className="admin-metric-card">
                <span className="admin-metric-icon"><AdminIcon name="cards" /></span>
                <span className="admin-metric-label">الاشتراكات</span>
                <strong>{formatNumber(counts.subscriptions)}</strong>
                <small>{formatNumber(counts.activeSubscriptions)} اشتراك نشط</small>
              </article>
              <article className="admin-metric-card">
                <span className="admin-metric-icon"><AdminIcon name="router" /></span>
                <span className="admin-metric-label">أجهزة MikroTik</span>
                <strong>{formatNumber(counts.devices)}</strong>
                <small>{formatNumber(counts.activeDevices)} جهاز بحالة نشطة</small>
              </article>
              <article className="admin-metric-card">
                <span className="admin-metric-icon"><AdminIcon name="wallet" /></span>
                <span className="admin-metric-label">عمليات الدفع</span>
                <strong>{formatNumber(counts.transactions)}</strong>
                <small>{formatNumber(counts.pendingTransactions)} عملية قيد المراجعة</small>
              </article>
            </section>

            <section className="admin-content-grid">
              <article className="admin-panel">
                <div className="admin-panel-heading">
                  <div><span>النشاط المحفوظ</span><h2>الكروت والدفعات</h2></div>
                  <AdminIcon name="activity" size={21} />
                </div>
                <div className="admin-detail-row"><span>الكروت المحفوظة</span><strong>{formatNumber(counts.printedCards)}</strong></div>
                <div className="admin-detail-row"><span>دفعات الطباعة</span><strong>{formatNumber(counts.batches)}</strong></div>
                <div className="admin-detail-row"><span>الاشتراكات النشطة</span><strong>{formatNumber(counts.activeSubscriptions)}</strong></div>
                <div className="admin-detail-row"><span>عمليات الدفع المعلقة</span><strong>{formatNumber(counts.pendingTransactions)}</strong></div>
              </article>

              <article className="admin-panel">
                <div className="admin-panel-heading">
                  <div><span>حالة الاتصال</span><h2>الخدمات المرتبطة</h2></div>
                  <AdminIcon name="database" size={21} />
                </div>
                <div className="admin-service-row">
                  <span className="admin-service-icon"><AdminIcon name="database" size={19} /></span>
                  <div><strong>Supabase Database</strong><small>مصدر مؤشرات النظام</small></div>
                  <span className={summary.integrations.database === "connected" ? "admin-status is-ready" : "admin-status is-warning"}>
                    {summary.integrations.database === "connected" ? "متاح" : "غير متاح"}
                  </span>
                </div>
                <div className="admin-service-row">
                  <span className="admin-service-icon"><AdminIcon name="router" size={19} /></span>
                  <div><strong>MikroTik API</strong><small>تنفيذ الأوامر معطل لحين استكمال التفويض الآمن</small></div>
                  <span className="admin-status is-warning">متوقف بأمان</span>
                </div>
              </article>
            </section>

            <p className="admin-updated-at">
              آخر قراءة: {new Date(summary.generatedAt).toLocaleString("ar")}
            </p>
          </>
        ) : null}
      </div>
    </main>
  )
}
