import Link from 'next/link'
import InfoPageShell from '@/components/InfoPageShell'

export default function AppsPage() {
  return (
    <InfoPageShell
      eyebrow="JASSAS SOFT PRO · PRODUCTS"
      title="تطبيقاتنا"
      description="منتجات JASSAS SOFT PRO الرقمية المعروفة والمتاحة ضمن هذا المشروع."
      sections={[
        {
          title: 'Jassas Net Card',
          paragraphs: [
            'منصة عربية لإدارة كروت الإنترنت لشبكات MikroTik، مع استوديو لتصميم الكروت ومعاينتها وتجهيز ملفات الطباعة وخزنة لحفظ الدفعات.',
            'تتوفر واجهة الويب الحالية عبر حساب المستخدم، وتختلف الأدوات المتاحة بحسب حالة تفعيل كل خدمة.'
          ],
          bullets: [
            'تصميم الكروت العادية بالأبيض والأسود والملونة.',
            'معاينة المستطيل والمربع وإعداد الطباعة وPDF.',
            'خزنة الكروت وسجل دفعات الطباعة.',
            'متابعة الحساب والاشتراك والرصيد.'
          ]
        },
        {
          title: 'المنتجات الأخرى',
          paragraphs: [
            'لا توجد في هذا الإصدار منتجات أخرى موثقة ومفعّلة يمكن عرضها كتطبيقات متاحة. سنضيف أي تطبيق آخر عند اعتماده ونشر صفحة رسمية له.'
          ]
        }
      ]}
      relatedLinks={[
        { href: '/login', label: 'فتح جساس نت كرت' },
        { href: '/about', label: 'عن الشركة والتطبيق' },
        { href: '/help', label: 'مركز المساعدة' }
      ]}
    />
  )
}
