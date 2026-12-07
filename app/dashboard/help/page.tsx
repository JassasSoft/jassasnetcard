"use client"

import { useRouter } from "next/navigation"
import Link from "next/link"
import BrandLogo from "@/components/BrandLogo"
import AuthThemeToggle from "@/components/AuthThemeToggle"

const helpItems = [
  { title:"كيف أبدأ تصميم الكروت؟", body:"افتح استوديو الكروت، ثم اختر الكروت العادية بالأبيض والأسود أو الكروت الملونة. اختر المبسط أو الفاخر، وطبّق قالباً من مكتبة جساس، ثم عدّل النصوص والخطوط والشكل قبل تجهيز الطباعة." },
  { title:"ما الفرق بين الكروت العادية والملونة؟", body:"الكروت العادية تستخدم الأبيض والأسود فقط، بما في ذلك النصوص والإطارات والزخارف والتأثيرات الأحادية. الكروت الملونة لها أنظمة ألوان وخلفيات وتدرجات وتأثيرات مستقلة." },
  { title:"هل يُخصم الرصيد عند معاينة التصميم؟", body:"لا. حفظ دفعة الكروت هو العملية التي تنشئ السجلات وتخصم الرصيد وفق قواعد الخادم. لا تعتمد على المعاينة أو عينة PDF باعتبارها دفعة محفوظة." },
  { title:"كيف أعيد طباعة دفعة سابقة؟", body:"افتح سجل دفعات الطباعة داخل الاستوديو، واسترجع الدفعة المطلوبة. إعادة الطباعة تستخدم نسخة التصميم المحفوظة ولا ترسل عملية خصم جديدة." },
  { title:"أين أجد الكروت التي تم حفظها؟", body:"افتح خزنة الكروت للبحث في الأرقام المحفوظة، وعرض بيانات الكرت ونسخ الرقم عند الحاجة." },
  { title:"أين أراجع الاشتراك والرصيد؟", body:"صفحة الاشتراك والرصيد تعرض الخطة الحالية وعدد الكروت المتبقية وسجل المعاملات المسجلة على حسابك." },
  { title:"لماذا أوامر MikroTik متوقفة؟", body:"تم إيقاف تنفيذ الأوامر مؤقتاً حتى اكتمال التحقق من الهوية والصلاحيات وحماية بيانات اتصال الراوتر. يمكنك حالياً عرض الأجهزة المحفوظة وحالتها فقط." },
  { title:"كيف أغيّر بيانات الحساب؟", body:"افتح إعدادات الحساب لتحديث الاسم ورقم الهاتف. البريد الإلكتروني ودور الحساب للعرض فقط في هذه الصفحة." },
]

export default function HelpPage() {
  const router=useRouter()
  return (
    <main className="help-shell" dir="rtl">
      <header className="help-topbar"><div className="help-brand"><BrandLogo compact/><div><strong>مركز المساعدة</strong><small>JASSAS NET CARD · HELP</small></div></div><div className="help-actions"><AuthThemeToggle/><button type="button" onClick={()=>router.push("/dashboard")}>الرئيسية ←</button></div></header>
      <div className="help-container">
        <section className="help-hero"><span>JASSAS SOFT PRO</span><h1>كل ما تحتاجه لاستخدام جساس نت كرت</h1><p>إرشادات تشغيلية واضحة مبنية على الوظائف الموجودة فعلياً في التطبيق.</p></section>
        <section className="help-quick-links" aria-label="روابط سريعة">
          <Link href="/dashboard/print-cards"><strong>استوديو الكروت</strong><small>التصميم والطباعة</small></Link>
          <Link href="/dashboard/card-vault"><strong>خزنة الكروت</strong><small>البحث والنسخ</small></Link>
          <Link href="/dashboard/billing"><strong>الاشتراك والرصيد</strong><small>الخطة والمعاملات</small></Link>
          <Link href="/dashboard/settings"><strong>إعدادات الحساب</strong><small>الاسم والهاتف</small></Link>
        </section>
        <section className="help-faq">
          <div className="help-section-heading"><span>SUPPORT KNOWLEDGE BASE</span><h2>الأسئلة الشائعة</h2></div>
          {helpItems.map((item,index)=><details className="help-item" key={item.title} open={index===0}><summary><span>{item.title}</span><b>＋</b></summary><p>{item.body}</p></details>)}
        </section>
        <section className="help-about"><span>ABOUT JASSAS</span><h2>جساس نت كرت</h2><p>منصة لإدارة كروت الإنترنت وعمليات الطباعة وحسابات المستخدمين، مع حفظ دفعات الطباعة ونسخ التصميم لدعم إعادة الطباعة بأمان.</p><div><strong>JASSAS SOFT PRO</strong><small>إدارة كروت الإنترنت باحتراف وأمان</small></div></section>
      </div>
    </main>
  )
}
