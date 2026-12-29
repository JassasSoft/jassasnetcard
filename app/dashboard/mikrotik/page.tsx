'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import BrandLogo from '@/components/BrandLogo'
import AuthThemeToggle from '@/components/AuthThemeToggle'

type Device = {
  id: string
  device_name: string | null
  ip_address: string | null
  port: number | null
  status: string | null
  last_connected: string | null
  created_at: string | null
}

const dateLabel = (value: string | null) => value
  ? new Date(value).toLocaleString('ar')
  : 'لم يسجل اتصال سابق'

export default function DashboardMikroTikPage() {
  const router = useRouter()
  const [devices, setDevices] = useState<Device[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [refresh, setRefresh] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const load = async () => {
      setLoading(true)
      setError('')
      try {
        const response = await fetch('/api/mikrotik', {
          method: 'GET',
          cache: 'no-store',
          credentials: 'same-origin',
          signal: controller.signal,
        })
        const result = await response.json().catch(() => null)
        if (response.status === 401) {
          router.replace('/login?redirect=%2Fdashboard%2Fmikrotik')
          return
        }
        if (!response.ok || result?.success !== true) {
          throw new Error(result?.message || 'تعذر تحميل أجهزة MikroTik.')
        }
        setDevices(Array.isArray(result.devices) ? result.devices : [])
      } catch (cause) {
        if (cause instanceof Error && cause.name === 'AbortError') return
        setError(cause instanceof Error ? cause.message : 'حدث خطأ غير متوقع.')
      } finally {
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    void load()
    return () => controller.abort()
  }, [refresh, router])

  return (
    <main className="vault-shell" dir="rtl">
      <div className="vault-container">
        <header className="vault-header">
          <div className="vault-brand">
            <BrandLogo compact />
            <div>
              <span className="vault-eyebrow">JASSAS NET CARD · NETWORK</span>
              <h1>أجهزة MikroTik</h1>
              <p>الأجهزة المسجلة في حسابك وحالة بياناتها المحفوظة</p>
            </div>
          </div>
          <div className="vault-header-actions">
            <AuthThemeToggle />
            <button type="button" className="vault-back" onClick={() => router.push('/dashboard')}>← لوحة التحكم</button>
          </div>
        </header>

        <section className="vault-panel" aria-labelledby="mikrotik-list-heading">
          <div className="vault-panel-heading">
            <div>
              <span className="vault-kicker">إدارة الشبكة</span>
              <h2 id="mikrotik-list-heading">الأجهزة المسجلة</h2>
            </div>
            <button type="button" className="vault-refresh" onClick={() => setRefresh(value => value + 1)} disabled={loading}>
              {loading ? 'جارٍ التحديث...' : 'تحديث'}
            </button>
          </div>

          <div className="vault-state" role="note">
            <strong>حالة الربط المباشر: غير مفعّل حالياً</strong>
            <p>هذه القائمة تعرض السجلات المحفوظة فقط. لا نجري اتصالاً بالراوتر ولا نعرض حالة اتصال حية حتى تكتمل حماية بيانات الاعتماد واختبارات التفويض.</p>
          </div>

          {error && <p className="vault-error" role="alert">{error}</p>}
          {loading ? (
            <div className="vault-state" role="status">جارٍ تحميل الأجهزة...</div>
          ) : devices.length === 0 ? (
            <div className="vault-state vault-empty">
              <span aria-hidden="true">⌁</span>
              <strong>لا توجد أجهزة مسجلة</strong>
              <p>عند تفعيل إضافة الأجهزة بصورة آمنة ستظهر سجلات أجهزتك هنا.</p>
            </div>
          ) : (
            <div className="vault-card-list">
              {devices.map(device => (
                <article className="vault-card-item" key={device.id}>
                  <div className="vault-card-number">
                    <span>اسم الجهاز</span>
                    <strong>{device.device_name || 'راوتر MikroTik'}</strong>
                  </div>
                  <div className="vault-card-details">
                    <div><span>عنوان IP</span><strong dir="ltr">{device.ip_address || 'غير محدد'}</strong></div>
                    <div><span>المنفذ</span><strong>{device.port ?? 'غير محدد'}</strong></div>
                    <div><span>الحالة المحفوظة</span><strong>{device.status || 'غير محددة'}</strong></div>
                    <div><span>آخر اتصال مسجل</span><strong>{dateLabel(device.last_connected)}</strong></div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
        <footer className="vault-footer">بيانات الاتصال السرية لا تُعرض في هذه الصفحة.</footer>
      </div>
    </main>
  )
}
