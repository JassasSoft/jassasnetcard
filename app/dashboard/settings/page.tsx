"use client"

import { useCallback, useEffect, useState, type FormEvent } from "react"
import { useRouter } from "next/navigation"
import BrandLogo from "@/components/BrandLogo"
import AuthThemeToggle from "@/components/AuthThemeToggle"

type Profile = { id:string; email:string; full_name:string|null; phone:string|null; role:string|null; created_at:string|null }

export default function AccountSettingsPage() {
  const router=useRouter()
  const [profile,setProfile]=useState<Profile|null>(null)
  const [fullName,setFullName]=useState("")
  const [phone,setPhone]=useState("")
  const [loading,setLoading]=useState(true)
  const [saving,setSaving]=useState(false)
  const [error,setError]=useState("")
  const [success,setSuccess]=useState("")

  const load=useCallback(async()=>{
    setLoading(true);setError("")
    try {
      const response=await fetch("/api/account/profile",{cache:"no-store",credentials:"same-origin"})
      const result=await response.json().catch(()=>null)
      if(response.status===401){router.replace("/login");return}
      if(!response.ok||result?.success!==true||!result.profile)throw new Error(result?.message||"تعذر تحميل الملف الشخصي.")
      const next=result.profile as Profile
      setProfile(next);setFullName(next.full_name||"");setPhone(next.phone||"")
    }catch(e){setError(e instanceof Error?e.message:"حدث خطأ غير متوقع.")}
    finally{setLoading(false)}
  },[router])

  useEffect(()=>{void load()},[load])

  const save=async(event:FormEvent<HTMLFormElement>)=>{
    event.preventDefault();setError("");setSuccess("")
    const name=fullName.trim();const mobile=phone.trim()
    if(name.length<2||name.length>80){setError("الاسم يجب أن يكون بين حرفين و80 حرفاً.");return}
    if(mobile.length>30||(mobile&&!/^[0-9+()\s-]{6,30}$/.test(mobile))){setError("رقم الهاتف غير صالح.");return}
    setSaving(true)
    try{
      const response=await fetch("/api/account/profile",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({full_name:name,phone:mobile}),cache:"no-store",credentials:"same-origin"})
      const result=await response.json().catch(()=>null)
      if(response.status===401){router.replace("/login");return}
      if(!response.ok||result?.success!==true||!result.profile)throw new Error(result?.message||"تعذر حفظ البيانات.")
      setProfile(result.profile);setFullName(result.profile.full_name||"");setPhone(result.profile.phone||"");setSuccess("تم حفظ بيانات الحساب بنجاح.")
      router.refresh()
    }catch(e){setError(e instanceof Error?e.message:"حدث خطأ أثناء الحفظ.")}
    finally{setSaving(false)}
  }

  return (
    <main className="settings-shell" dir="rtl">
      <header className="settings-topbar">
        <div className="settings-brand"><BrandLogo compact/><div><strong>إعدادات الحساب</strong><small>ACCOUNT SETTINGS</small></div></div>
        <div className="settings-actions"><AuthThemeToggle/><button type="button" onClick={()=>router.push("/dashboard")}>الرئيسية ←</button></div>
      </header>
      <div className="settings-container">
        <section className="settings-heading"><span>PROFILE & PREFERENCES</span><h1>ملفك الشخصي</h1><p>حدّث بيانات التواصل والاسم المرتبط بحسابك.</p></section>
        {loading?<section className="settings-state" role="status">جارٍ تحميل بيانات الحساب...</section>:(
          <form className="settings-card" onSubmit={save}>
            <div className="settings-card-heading"><span className="settings-avatar">{(fullName||profile?.email||"?").slice(0,1).toUpperCase()}</span><div><strong>بيانات الحساب</strong><small>المعرف: {profile?.id.slice(0,8)}…</small></div></div>
            <label className="settings-field"><span>الاسم الكامل</span><input value={fullName} onChange={e=>setFullName(e.target.value)} maxLength={80} autoComplete="name" required/></label>
            <label className="settings-field"><span>رقم الهاتف</span><input value={phone} onChange={e=>setPhone(e.target.value)} maxLength={30} inputMode="tel" autoComplete="tel" placeholder="أدخل رقم الهاتف"/></label>
            <label className="settings-field"><span>البريد الإلكتروني</span><input value={profile?.email||""} readOnly disabled/><small>تغيير البريد الإلكتروني غير متاح من هذه الصفحة.</small></label>
            <div className="settings-field"><span>نوع الحساب</span><div className="settings-readonly">{profile?.role==="agent"?"وكيل":profile?.role==="admin"?"مشرف":"عميل"}</div></div>
            {error&&<p className="settings-message is-error" role="alert">{error}</p>}
            {success&&<p className="settings-message is-success" role="status">{success}</p>}
            <div className="settings-form-actions"><button type="button" onClick={()=>router.push("/dashboard")} disabled={saving}>إلغاء</button><button type="submit" disabled={saving}>{saving?"جارٍ الحفظ...":"حفظ التغييرات"}</button></div>
          </form>
        )}
      </div>
    </main>
  )
}
