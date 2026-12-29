import Link from "next/link"
import { redirect } from "next/navigation"
import BrandLogo from "@/components/BrandLogo"
import { createClient as createUserClient } from "@/lib/supabase/server"
import { getSupabaseServer } from "@/lib/supabase-server"

export const dynamic = "force-dynamic"

type MetricResult = { count: number | null; error: unknown }

async function countRows(table: string): Promise<MetricResult> {
  const supabase = getSupabaseServer()
  const result = await supabase.from(table).select("id", { count: "exact", head: true })
  return { count: result.count, error: result.error }
}

function metricLabel(value: number | null) {
  return value === null ? "—" : new Intl.NumberFormat("ar").format(value)
}

export default async function AdminPage() {
  const userClient = await createUserClient()
  const { data: { user }, error: authError } = await userClient.auth.getUser()

  if (authError || !user) redirect("/login?redirect=%2Fadmin")

  const supabase = getSupabaseServer()
  const { data: profile, error: profileError } = await supabase
    .from("users")
    .select("role,full_name")
    .eq("id", user.id)
    .maybeSingle()

  if (profileError || profile?.role !== "admin") redirect("/dashboard")

  const [users, subscriptions, devices, cards, batches, transactions] = await Promise.all([
    countRows("users"),
    countRows("subscriptions"),
    countRows("mikrotik_devices"),
    countRows("printed_cards"),
    countRows("printed_card_batches"),
    countRows("transactions"),
  ])
  const metrics = [users, subscriptions, devices, cards, batches, transactions]
  const metricsFailed = metrics.some((item) => item.error)

  const cardsList = [
    { label: "المستخدمون", value: users.count, icon: "◉", tone: "blue" },
    { label: "الاشتراكات", value: subscriptions.count, icon: "◇", tone: "gold" },
    { label: "أجهزة MikroTik", value: devices.count, icon: "⌁", tone: "cyan" },
    { label: "الكروت المحفوظة", value: cards.count, icon: "▤", tone: "violet" },
    { label: "دفعات الكروت", value: batches.count, icon: "▦", tone: "gold" },
    { label: "المعاملات", value: transactions.count, icon: "↗", tone: "blue" },
  ]

  return (
    <main className="admin-pro-shell" dir="rtl">
      <div className="admin-pro-container">
        <header className="admin-pro-header">
          <BrandLogo compact />
          <Link href="/dashboard" className="admin-pro-back">لوحة التحكم ←</Link>
        </header>
        <section className="admin-pro-hero">
          <span>JASSAS SOFT PRO · ADMIN</span>
          <h1>لوحة الإدارة</h1>
          <p>مؤشرات مباشرة من قاعدة البيانات، مع التحقق من صلاحية المدير على الخادم.</p>
          <small>مرحباً {profile.full_name || user.email}</small>
        </section>
        {metricsFailed ? (
          <div className="admin-pro-alert" role="alert">تعذر تحميل بعض مؤشرات الإدارة. أعد المحاولة لاحقاً؛ لم نستبدل البيانات بأرقام تجريبية.</div>
        ) : null}
        <section className="admin-pro-metrics" aria-label="مؤشرات النظام">
          {cardsList.map((item) => (
            <article className={`admin-pro-metric tone-${item.tone}`} key={item.label}>
              <span aria-hidden="true">{item.icon}</span>
              <small>{item.label}</small>
              <strong>{metricLabel(item.value)}</strong>
            </article>
          ))}
        </section>
        <section className="admin-pro-security">
          <span aria-hidden="true">◈</span>
          <div>
            <strong>بوابة العمليات الحساسة</strong>
            <p>أوامر MikroTik وإدارة الصلاحيات لا تظهر هنا حتى اكتمال فحص التفويض على كل واجهة API وسياسات قاعدة البيانات.</p>
          </div>
          <Link href="/mikrotik">حالة MikroTik</Link>
        </section>
        <footer className="admin-pro-footer">
          <Link href="/privacy">الخصوصية</Link>
          <Link href="/terms">الشروط</Link>
          <Link href="/help">المساعدة</Link>
          <Link href="/about">حول جساس</Link>
          <Link href="/apps">تطبيقاتنا</Link>
        </footer>
      </div>
    </main>
  )
}
