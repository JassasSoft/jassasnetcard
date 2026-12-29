"use client"

import { useEffect, useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import BrandLogo from "@/components/BrandLogo"
import AuthThemeToggle from "@/components/AuthThemeToggle"
import { createClient } from "@/lib/supabase/client"

export default function AccountSettingsPage() {
  const router = useRouter()
  const [email, setEmail] = useState("")
  const [fullName, setFullName] = useState("")
  const [phone, setPhone] = useState("")
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState("")
  const [error, setError] = useState("")

  useEffect(() => {
    let active = true
    const load = async () => {
      try {
        const supabase = createClient()
        const { data, error: authError } = await supabase.auth.getUser()
        if (!active) return
        if (authError || !data.user) {
          router.replace("/login?redirect=%2Fdashboard%2Fsettings")
          return
        }
        setEmail(data.user.email ?? "")
        setFullName(String(data.user.user_metadata?.full_name ?? ""))
        setPhone(String(data.user.user_metadata?.phone ?? ""))
      } catch {
        if (active) setError("تعذر تحميل بيانات الحساب. حاول مرة أخرى.")
      } finally {
        if (active) setLoading(false)
      }
    }
    void load()
    return () => { active = false }
  }, [router])

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (saving) return
    const name = fullName.trim()
    const mobile = phone.trim()
    if (name.length < 2 || name.length > 80) {
      setError("اكتب اسماً صحيحاً من حرفين إلى 80 حرفاً.")
      return
    }
    if (mobile.length > 32) {
      setError("رقم الهاتف أطول من الحد المسموح.")
      return
    }
    setSaving(true)
    setError("")
    setMessage("")
    try {
      const supabase = createClient()
      const { data: current, error: currentError } = await supabase.auth.getUser()
      if (currentError || !current.user) {
        router.replace("/login?redirect=%2Fdashboard%2Fsettings")
        return
      }
      const { error: updateError } = await supabase.auth.updateUser({
        data: { ...current.user.user_metadata, full_name: name, phone: mobile },
      })
      if (updateError) throw updateError
      setMessage("تم تحديث بيانات الحساب بنجاح.")
    } catch {
      setError("تعذر حفظ التغييرات. تحقق من الاتصال ثم حاول مرة أخرى.")
    } finally {
      setSaving(false)
    }
  }

  return (
    <main className="vault-shell" dir="rtl">
      <div className="vault-container">
        <header className="vault-header">
          <div className="vault-brand"><BrandLogo compact /><div><span className="vault-eyebrow">JASSAS NET CARD</span><h1>إعدادات الحساب</h1><p>إدارة بيانات ملفك الشخصي</p></div></div>
          <div className="vault-header-actions"><AuthThemeToggle /><button type="button" className="vault-back" onClick={() => router.push("/dashboard")}>← لوحة التحكم</button></div>
        </header>
        <section className="vault-panel" aria-labelledby="settings-heading">
          <div className="vault-panel-heading"><div><span className="vault-kicker">الملف الشخصي</span><h2 id="settings-heading">بيانات الحساب</h2></div></div>
          {loading ? <div className="vault-state" role="status">جارٍ تحميل بيانات الحساب...</div> : (
            <form className="vault-search" onSubmit={save}>
              <label htmlFor="settings-email">البريد الإلكتروني</label>
              <input id="settings-email" type="email" value={email} readOnly dir="ltr" />
              <label htmlFor="settings-name">الاسم الكامل</label>
              <input id="settings-name" type="text" value={fullName} onChange={event => setFullName(event.target.value)} maxLength={80} autoComplete="name" required />
              <label htmlFor="settings-phone">رقم الهاتف (اختياري)</label>
              <input id="settings-phone" type="tel" value={phone} onChange={event => setPhone(event.target.value)} maxLength={32} autoComplete="tel" dir="ltr" />
              {error && <p className="vault-error" role="alert">{error}</p>}
              {message && <p className="vault-success" role="status">{message}</p>}
              <button type="submit" disabled={saving}>{saving ? "جارٍ الحفظ..." : "حفظ التغييرات"}</button>
            </form>
          )}
        </section>
        <footer className="vault-footer">لا يمكن تغيير البريد الإلكتروني من هذه الصفحة حالياً.</footer>
      </div>
    </main>
  )
}
