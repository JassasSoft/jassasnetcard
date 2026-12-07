"use client"

import { useCallback, useEffect, useMemo, useState } from "react"
import { useRouter } from "next/navigation"
import BrandLogo from "@/components/BrandLogo"
import AuthThemeToggle from "@/components/AuthThemeToggle"

type SubscriptionRow = { id:string; user_id:string; customerEmail:string; customerName:string; plan_type:string|null; status:string|null; cards_remaining:number|null; total_cards_printed:number|null; start_date:string|null; end_date:string|null; created_at:string|null }
type TransactionRow = { id:string; user_id:string; customerEmail:string; customerName:string; amount:number|null; cards_purchased:number|null; payment_method:string|null; status:string|null; created_at:string|null }
type FinanceData = { generatedAt:string; subscriptions:SubscriptionRow[]; transactions:TransactionRow[] }

const nf = new Intl.NumberFormat("ar")
const money = new Intl.NumberFormat("ar", { maximumFractionDigits:0 })

function dateLabel(value:string|null) { if(!value)return "غير محدد"; const d=new Date(value); return Number.isNaN(d.getTime())?"غير محدد":d.toLocaleDateString("ar") }
function status(value:string|null) {
  const key=(value||"").toLowerCase()
  if(key==="active"||key==="paid"||key==="completed"||key==="success")return {label:key==="active"?"نشط":"مكتمل",tone:"success"}
  if(key==="pending")return {label:"قيد المراجعة",tone:"warning"}
  if(key==="expired"||key==="failed"||key==="cancelled"||key==="canceled")return {label:key==="expired"?"منتهي":"غير مكتمل",tone:"danger"}
  return {label:value||"غير محدد",tone:"neutral"}
}

export default function AdminFinancePage() {
  const router=useRouter()
  const [data,setData]=useState<FinanceData|null>(null)
  const [tab,setTab]=useState<"subscriptions"|"transactions">("subscriptions")
  const [search,setSearch]=useState("")
  const [loading,setLoading]=useState(true)
  const [refreshing,setRefreshing]=useState(false)
  const [error,setError]=useState("")

  const load=useCallback(async(quiet=false)=>{
    if(quiet)setRefreshing(true);else setLoading(true)
    setError("")
    try {
      const response=await fetch("/api/admin/finance",{cache:"no-store",credentials:"same-origin"})
      const result=await response.json().catch(()=>null)
      if(response.status===401){router.replace("/login");return}
      if(response.status===404){router.replace("/dashboard");return}
      if(!response.ok||result?.success!==true)throw new Error(result?.message||"تعذر تحميل السجلات المالية.")
      setData({generatedAt:result.generatedAt,subscriptions:Array.isArray(result.subscriptions)?result.subscriptions:[],transactions:Array.isArray(result.transactions)?result.transactions:[]})
    }catch(e){setError(e instanceof Error?e.message:"حدث خطأ غير متوقع.")}
    finally{setLoading(false);setRefreshing(false)}
  },[router])

  useEffect(()=>{void load()},[load])

  const subscriptions=useMemo(()=> (data?.subscriptions||[]).filter(x=>[x.customerEmail,x.customerName,x.plan_type,x.status].some(v=>(v||"").toLowerCase().includes(search.trim().toLowerCase()))),[data,search])
  const transactions=useMemo(()=> (data?.transactions||[]).filter(x=>[x.customerEmail,x.customerName,x.payment_method,x.status].some(v=>(v||"").toLowerCase().includes(search.trim().toLowerCase()))),[data,search])
  const pending=(data?.transactions||[]).filter(x=>(x.status||"").toLowerCase()==="pending").length
  const totalAmount=(data?.transactions||[]).reduce((sum,x)=>sum+Number(x.amount||0),0)

  return (
    <main className="admin-finance-shell" dir="rtl">
      <header className="admin-finance-topbar">
        <div className="admin-finance-brand"><BrandLogo compact/><div><strong>الاشتراكات والمعاملات</strong><small>JASSAS SOFT PRO · ADMIN</small></div></div>
        <div className="admin-finance-actions"><AuthThemeToggle/><button type="button" onClick={()=>router.push("/admin")}>مركز الإدارة ←</button></div>
      </header>
      <div className="admin-finance-container">
        <section className="admin-finance-heading">
          <div><span>SUBSCRIPTIONS & LEDGER</span><h1>الإدارة المالية</h1><p>سجلات الاشتراكات والمدفوعات الفعلية المحفوظة في قاعدة البيانات.</p></div>
          <button type="button" onClick={()=>void load(true)} disabled={loading||refreshing}>{refreshing?"جارٍ التحديث...":"تحديث السجلات"}</button>
        </section>
        {data&&<section className="admin-finance-stats">
          <article><span>الاشتراكات</span><strong>{nf.format(data.subscriptions.length)}</strong></article>
          <article><span>المعاملات</span><strong>{nf.format(data.transactions.length)}</strong></article>
          <article><span>المعاملات المعلقة</span><strong>{nf.format(pending)}</strong></article>
          <article><span>إجمالي آخر 200 معاملة</span><strong>{money.format(totalAmount)} <small>SDG</small></strong></article>
        </section>}
        <section className="admin-finance-panel">
          <div className="admin-finance-tabs" role="tablist" aria-label="السجلات المالية">
            <button type="button" role="tab" aria-selected={tab==="subscriptions"} className={tab==="subscriptions"?"is-active":""} onClick={()=>setTab("subscriptions")}>الاشتراكات ({nf.format(data?.subscriptions.length||0)})</button>
            <button type="button" role="tab" aria-selected={tab==="transactions"} className={tab==="transactions"?"is-active":""} onClick={()=>setTab("transactions")}>المعاملات ({nf.format(data?.transactions.length||0)})</button>
          </div>
          <label className="admin-finance-search"><span>بحث في السجلات</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="البريد أو الاسم أو الحالة أو نوع الدفع"/></label>
          {error&&<div className="admin-finance-error" role="alert"><p>{error}</p><button type="button" onClick={()=>void load()}>إعادة المحاولة</button></div>}
          {loading&&!data?<div className="admin-finance-empty">جارٍ تحميل السجلات...</div>:tab==="subscriptions"?(
            subscriptions.length===0?<div className="admin-finance-empty">لا توجد اشتراكات مطابقة في البيانات الحالية.</div>:
            <div className="admin-finance-list">{subscriptions.map(row=>{const st=status(row.status);return <article className="admin-finance-row" key={row.id}>
              <div className="admin-finance-row-main"><strong>{row.customerName||row.customerEmail}</strong><small>{row.customerEmail}</small><small>{row.plan_type||"خطة غير محددة"} · بداية {dateLabel(row.start_date)} · نهاية {dateLabel(row.end_date)}</small></div>
              <div className="admin-finance-row-meta"><span className={"admin-finance-status tone-"+st.tone}>{st.label}</span><strong>{nf.format(row.cards_remaining||0)} كرت متاح</strong><small>مطبوع {nf.format(row.total_cards_printed||0)}</small></div>
            </article>})}</div>
          ):(
            transactions.length===0?<div className="admin-finance-empty">لا توجد معاملات مطابقة في البيانات الحالية.</div>:
            <div className="admin-finance-list">{transactions.map(row=>{const st=status(row.status);return <article className="admin-finance-row" key={row.id}>
              <div className="admin-finance-row-main"><strong>{row.customerName||row.customerEmail}</strong><small>{row.customerEmail}</small><small>{row.payment_method||"طريقة دفع غير محددة"} · {dateLabel(row.created_at)}</small></div>
              <div className="admin-finance-row-meta"><span className={"admin-finance-status tone-"+st.tone}>{st.label}</span><strong>{money.format(row.amount||0)} SDG</strong><small>{nf.format(row.cards_purchased||0)} كرت</small></div>
            </article>})}</div>
          )}
        </section>
        <p className="admin-finance-note">تعرض هذه الشاشة أحدث 200 اشتراك و200 معاملة كحد أقصى. إجمالي المبالغ محسوب من المعاملات المعروضة فقط. اعتماد الدفعات أو تعديل الاشتراكات لن يُفعّل قبل إضافة مسار موافقات وتدقيق مالي آمن.</p>
      </div>
    </main>
  )
}
