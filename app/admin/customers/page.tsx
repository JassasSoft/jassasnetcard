"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import BrandLogo from "@/components/BrandLogo"
import AuthThemeToggle from "@/components/AuthThemeToggle"

type Account = {
  id: string
  email: string | null
  full_name: string | null
  phone: string | null
  role: string | null
  created_at: string | null
}

type DirectoryData = {
  generatedAt: string
  users: Account[]
  counts: { total: number; customers: number; agents: number; otherRoles: number }
}

const numberFormat = new Intl.NumberFormat("ar")

function roleLabel(role: string | null) {
  if (role === "agent") return "وكيل"
  if (role === "admin") return "مشرف"
  return "عميل"
}

function formatDate(value: string | null) {
  if (!value) return "غير محدد"
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? "غير محدد" : date.toLocaleDateString("ar")
}

export default function AdminCustomersPage() {
  const router = useRouter()
  const [data, setData] = useState<DirectoryData | null>(null)
  const [search, setSearch] = useState("")
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [error, setError] = useState("")

  const load = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true)
    else setLoading(true)
    setError("")
    try {
      const response = await fetch("/api/admin/users", { cache: "no-store", credentials: "same-origin" })
      const result = await response.json().catch(() => null)
      if (response.status === 401) { router.replace("/login"); return }
      if (response.status === 404) { router.replace("/dashboard"); return }
      if (!response.ok || result?.success !== true) throw new Error(result?.message || "تعذر تحميل الحسابات.")
      setData(result as DirectoryData)
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "حدث خطأ غير متوقع.")
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }, [router])

  useEffect(() => { void load() }, [load])

  const filtered = useMemo(() => {
    const users = data?.users ?? []
    const term = search.trim().toLowerCase()
    if (!term) return users
    return users.filter((user) => [user.full_name, user.email, user.phone, user.role].some((value) => (value || "").toLowerCase().includes(term)))
  }, [data, search])

  return (
    <main className="admin-directory-shell" dir="rtl">
      <header className="admin-directory-topbar">
        <div className="admin-directory-brand"><BrandLogo compact /><div><strong>حسابات العملاء والوكلاء</strong><small>JASSAS SOFT PRO · ADMIN</small></div></div>
        <div className="admin-directory-actions"><AuthThemeToggle /><button type="button" onClick={() => router.push("/admin")}>مركز الإدارة ←</button></div>
      </header>
      <div className="admin-directory-container">
        <section className="admin-directory-heading">
          <div><span>ACCOUNT DIRECTORY</span><h1>دليل الحسابات</h1><p>قائمة مباشرة من جدول المستخدمين، مع تمييز دور العميل أو الوكيل المسجل.</p></div>
          <button type="button" onClick={() => void load(true)} disabled={loading || refreshing}>{refreshing ? "جارٍ التحديث..." : "تحديث القائمة"}</button>
        </section>

        {data && <section className="admin-directory-stats">
          <article><span>الحسابات المعروضة</span><strong>{numberFormat.format(data.counts.total)}</strong></article>
          <article><span>عملاء ضمن المعروض</span><strong>{numberFormat.format(data.counts.customers)}</strong></article>
          <article><span>وكلاء ضمن المعروض</span><strong>{numberFormat.format(data.counts.agents)}</strong></article>
          <article><span>أدوار أخرى</span><strong>{numberFormat.format(data.counts.otherRoles)}</strong></article>
        </section>}

        <section className="admin-directory-panel">
          <div className="admin-directory-panel-heading"><div><span>REGISTERED USERS</span><h2>الحسابات المسجلة</h2></div><span>{numberFormat.format(filtered.length)} نتيجة</span></div>
          <label className="admin-directory-search"><span>بحث</span><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="الاسم أو البريد أو رقم الهاتف أو الدور" /></label>
          {error && <div className="admin-directory-error" role="alert"><p>{error}</p><button type="button" onClick={() => void load()}>إعادة المحاولة</button></div>}
          {loading && !data ? <div className="admin-directory-empty">جارٍ تحميل الحسابات...</div> : filtered.length === 0 ? (
            <div className="admin-directory-empty">{data?.users.length ? "لا توجد نتائج مطابقة للبحث." : "لا توجد حسابات مسجلة في البيانات الحالية."}</div>
          ) : (
            <div className="admin-directory-list">
              {filtered.map((account) => <article className="admin-directory-row" key={account.id}>
                <span className="admin-directory-avatar">{(account.full_name || account.email || "?").trim().slice(0,1).toUpperCase()}</span>
                <div className="admin-directory-person"><strong>{account.full_name || "اسم غير مسجل"}</strong><small>{account.email || "بريد غير مسجل"}</small><small>{account.phone || "هاتف غير مسجل"}</small></div>
                <div className="admin-directory-meta"><span className={"admin-directory-role role-" + (account.role || "customer")}>{roleLabel(account.role)}</span><small>تاريخ التسجيل: {formatDate(account.created_at)}</small></div>
              </article>)}
            </div>
          )}
        </section>
        <p className="admin-directory-note">تعرض هذه القائمة أحدث 250 حساباً كحد أقصى من البيانات الحقيقية. إنشاء الوكلاء وتغيير الأدوار يحتاجان سياسة صلاحيات وتدقيق عمليات قبل تفعيلهما.</p>
      </div>
    </main>
  )
}
