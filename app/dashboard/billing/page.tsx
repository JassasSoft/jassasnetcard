"use client"

import { useCallback, useEffect, useState } from "react"
import { useRouter } from "next/navigation"
import BrandLogo from "@/components/BrandLogo"
import AuthThemeToggle from "@/components/AuthThemeToggle"

type Subscription = {
  id: string
  plan_type: string | null
  status: string | null
  cards_remaining: number | null
  total_cards_printed: number | null
  start_date: string | null
  end_date: string | null
  created_at: string | null
}

type Transaction = {
  id: string
  amount: number | null
  cards_purchased: number | null
  payment_method: string | null
  status: string | null
  created_at: string | null
}

type BillingData = {
  generatedAt: string
  subscription: Subscription | null
  transactions: Transaction[]
}

const numberFormat = new Intl.NumberFormat("ar")
const moneyFormat = new Intl.NumberFormat("ar", { maximumFractionDigits: 0 })

function BillingIcon({ name, size = 20 }: { name: "wallet" | "cards" | "calendar" | "receipt" | "refresh" | "arrow" | "clock"; size?: number }) {
  const paths: Record<string, string[]> = {
    wallet: ["M4 6.5A2.5 2.5 0 0 1 6.5 4H20v16H6.5A2.5 2.5 0 0 1 4 17.5Z", "M4 8h16", "M16 13h.01"],
    cards: ["M3 7.5A2.5 2.5 0 0 1 5.5 5H20v14H5.5A2.5 2.5 0 0 1 3 16.5Z", "M3 9h17", "M7 14h4"],
    calendar: ["M8 2v4", "M16 2v4", "M3 9h18", "M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2Z"],
    receipt: ["M5 3h14v18l-3-2-4 2-4-2-3 2Z", "M8 8h8", "M8 12h8", "M8 16h5"],
    refresh: ["M20 7v5h-5", "M4 17v-5h5", "M5.6 9A7 7 0 0 1 18 6l2 6", "M4 12l2 6a7 7 0 0 0 12.4-3"],
    arrow: ["M5 12h14", "m12 5 7 7-7 7"],
    clock: ["M12 8v4l3 2", "M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0Z"],
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{(paths[name] || paths.receipt).map((d, i) => <path key={i} d={d} />)}</svg>
}

function formatDate(value: string | null) {
  if (!value) return "غير محدد"
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "غير محدد" : date.toLocaleDateString("ar", { year: "numeric", month: "short", day: "numeric" })
}

function statusLabel(status: string | null) {
  switch ((status || "").toLowerCase()) {
    case "active": return { label: "نشط", tone: "success" }
    case "pending": return { label: "قيد المراجعة", tone: "warning" }
    case "paid":
    case "completed":
    case "success": return { label: "مكتمل", tone: "success" }
    case "failed":
    case "cancelled":
    case "expired": return { label: status === "expired" ? "منتهي" : "غير مكتمل", tone: "danger" }
    default: return { label: status || "غير محدد", tone: "neutral" }
  }
}

function planLabel(value: string | null) {
  if (!value) return "غير محدد"
  const key = value.toLowerCase()
  if (key === "trial") return "تجريبي"
  if (key === "basic") return "أساسي"
  if (key === "premium") return "احترافي"
  if (key === "yearly") return "سنوي"
  return value
}

function paymentLabel(value: string | null) {
  if (!value) return "غير محدد"
  const key = value.toLowerCase()
  if (key.includes("bank")) return "تحويل بنكي"
  if (key.includes("cash")) return "نقدي"
  if (key.includes("manual")) return "دفع يدوي"
  return value
}

export default function BillingPage() {
  const router = useRouter()
  const [data, setData] = useState<BillingData | null>(null)
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState("")

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true)
    else setLoading(true)
    setError("")
    try {
      const response = await fetch("/api/account/billing", { cache: "no-store", credentials: "same-origin" })
      const result = await response.json().catch(() => null)
      if (response.status === 401) {
        router.replace("/login")
        return
      }
      if (!response.ok || result?.success !== true) {
        throw new Error(result?.message || "تعذر تحميل بيانات الاشتراك.")
      }
      setData({
        generatedAt: result.generatedAt,
        subscription: result.subscription ?? null,
        transactions: Array.isArray(result.transactions) ? result.transactions : [],
      })
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "حدث خطأ غير متوقع.")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [router])

  useEffect(() => { void load() }, [load])

  const subscription = data?.subscription ?? null
  const subscriptionStatus = statusLabel(subscription?.status ?? null)

  return (
    <main className="billing-shell" dir="rtl">
      <header className="billing-topbar">
        <div className="billing-brand"><BrandLogo compact /><div><strong>الاشتراك والرصيد</strong><small>JASSAS NET CARD</small></div></div>
        <div className="billing-actions">
          <AuthThemeToggle />
          <button type="button" className="billing-back" onClick={() => router.push("/dashboard")}><BillingIcon name="arrow" size={17} /><span>الرئيسية</span></button>
        </div>
      </header>

      <div className="billing-container">
        <section className="billing-heading">
          <div><span className="billing-eyebrow">ACCOUNT & BILLING</span><h1>اشتراكك ورصيد الكروت</h1><p>بيانات مباشرة من حسابك وسجل عمليات الدفع المحفوظة.</p></div>
          <button type="button" className="billing-refresh" onClick={() => void load(true)} disabled={loading || refreshing}><BillingIcon name="refresh" size={17} />{refreshing ? "جارٍ التحديث..." : "تحديث"}</button>
        </section>

        {error && <section className="billing-error" role="alert"><strong>تعذر تحميل البيانات</strong><p>{error}</p><button type="button" onClick={() => void load()}>إعادة المحاولة</button></section>}

        {loading && !data ? (
          <section className="billing-loading" role="status"><span className="billing-spinner" /><p>جارٍ تحميل بيانات حسابك...</p></section>
        ) : data ? (
          <>
            {subscription ? (
              <section className="billing-subscription-card">
                <div className="billing-subscription-top">
                  <div><span className="billing-subscription-kicker">CURRENT PLAN</span><h2>{planLabel(subscription.plan_type)}</h2></div>
                  <span className={"billing-status tone-" + subscriptionStatus.tone}>{subscriptionStatus.label}</span>
                </div>
                <div className="billing-balance-value"><strong>{numberFormat.format(subscription.cards_remaining ?? 0)}</strong><span>كرت متاح للطباعة</span></div>
                <div className="billing-progress-track"><span style={{ width: Math.min(100, Math.max(0, Number(subscription.cards_remaining ?? 0) / Math.max(1, Number(subscription.cards_remaining ?? 0) + Number(subscription.total_cards_printed ?? 0)) * 100)) + "%" }} /></div>
                <div className="billing-subscription-stats">
                  <div><span>إجمالي الكروت المطبوعة</span><strong>{numberFormat.format(subscription.total_cards_printed ?? 0)}</strong></div>
                  <div><span>بداية الاشتراك</span><strong>{formatDate(subscription.start_date)}</strong></div>
                  <div><span>نهاية الاشتراك</span><strong>{formatDate(subscription.end_date)}</strong></div>
                </div>
              </section>
            ) : (
              <section className="billing-empty-plan"><BillingIcon name="wallet" size={28} /><h2>لا يوجد اشتراك محفوظ</h2><p>لم يتم العثور على اشتراك مرتبط بحسابك في قاعدة البيانات.</p></section>
            )}

            <section className="billing-transactions">
              <div className="billing-section-heading"><div><span>PAYMENT HISTORY</span><h2>سجل المعاملات</h2></div><span>آخر {numberFormat.format(data.transactions.length)} عملية</span></div>
              {data.transactions.length === 0 ? (
                <div className="billing-empty-transactions"><span className="billing-empty-icon"><BillingIcon name="receipt" size={24} /></span><strong>لا توجد معاملات مسجلة</strong><p>ستظهر هنا عمليات الدفع التي يتم تسجيلها على حسابك.</p></div>
              ) : (
                <div className="billing-transaction-list">
                  {data.transactions.map((transaction) => {
                    const status = statusLabel(transaction.status)
                    return (
                      <article className="billing-transaction" key={transaction.id}>
                        <span className="billing-transaction-icon"><BillingIcon name="receipt" size={20} /></span>
                        <div className="billing-transaction-main"><strong>{moneyFormat.format(transaction.amount ?? 0)} SDG</strong><small>{paymentLabel(transaction.payment_method)} · {formatDate(transaction.created_at)}</small><small>{numberFormat.format(transaction.cards_purchased ?? 0)} كرت</small></div>
                        <span className={"billing-status tone-" + status.tone}>{status.label}</span>
                      </article>
                    )
                  })}
                </div>
              )}
            </section>
            {data.generatedAt && <p className="billing-updated">آخر تحديث: {new Date(data.generatedAt).toLocaleString("ar")}</p>}
          </>
        ) : null}
      </div>
    </main>
  )
}
