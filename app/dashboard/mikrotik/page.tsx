'use client'

import { useEffect, useState, type FormEvent } from 'react'
import { useRouter } from 'next/navigation'
import BrandLogo from '@/components/BrandLogo'
import AuthThemeToggle from '@/components/AuthThemeToggle'

type Diagnostics = { system: Record<string, unknown>; counts: Record<string, number | null>; unavailable: string[] }

type Device = {
  id: string
  device_name: string | null
  ip_address: string | null
  username: string | null
  port: number | null
  status: string | null
  last_connected: string | null
  created_at: string | null
  password_saved?: boolean
}

const dateLabel = (value: string | null) => value
  ? new Date(value).toLocaleString('ar')
  : 'لم يسجل اتصال سابق'

export default function DashboardMikroTikPage() {
  const router = useRouter()
  const [devices, setDevices] = useState<Device[]>([])
  const [loading, setLoading] = useState(true)
  const [connecting, setConnecting] = useState(false)
  const [reconnectingId, setReconnectingId] = useState<string | null>(null)
  const [diagnosingId, setDiagnosingId] = useState<string | null>(null)
  const [diagnostics, setDiagnostics] = useState<Record<string, Diagnostics>>({})
  const [creatingTestCardId, setCreatingTestCardId] = useState<string | null>(null)
  const [testCards, setTestCards] = useState<Record<string, { code: string; batchId: string; profile: string }>>({})
  const [error, setError] = useState('')
  const [connectMessage, setConnectMessage] = useState('')
  const [host, setHost] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [rememberPassword, setRememberPassword] = useState(true)
  const [showPassword, setShowPassword] = useState(false)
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

  const reconnectDevice = async (device: Device) => {
    if (reconnectingId || connecting) return
    setReconnectingId(device.id)
    setError('')
    setConnectMessage('')
    try {
      const response = await fetch('/api/mikrotik', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reconnect', deviceId: device.id }),
      })
      const result = await response.json().catch(() => null)
      if (response.status === 401) {
        router.replace('/login?redirect=%2Fdashboard%2Fmikrotik')
        return
      }
      if (!response.ok || result?.success !== true || !result.device) {
        throw new Error(result?.message || 'تعذرت إعادة الاتصال بالجهاز.')
      }
      setDevices(current => current.map(item => item.id === device.id ? result.device as Device : item))
      setConnectMessage(result.message || 'تمت إعادة الاتصال.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'حدث خطأ أثناء إعادة الاتصال.')
    } finally {
      setReconnectingId(null)
    }
  }

  const inspectDevice = async (device: Device) => {
    if (diagnosingId || connecting || reconnectingId) return
    setDiagnosingId(device.id)
    setError('')
    try {
      const response = await fetch('/api/mikrotik/diagnostics', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: device.id }),
      })
      const result = await response.json().catch(() => null)
      if (response.status === 401) {
        router.replace('/login?redirect=%2Fdashboard%2Fmikrotik')
        return
      }
      if (!response.ok || result?.success !== true || !result.diagnostics) {
        throw new Error(result?.message || 'تعذر فحص الجهاز.')
      }
      setDiagnostics(current => ({ ...current, [device.id]: result.diagnostics as Diagnostics }))
      setConnectMessage(result.message || 'اكتمل الفحص الآمن.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'حدث خطأ أثناء فحص الجهاز.')
    } finally {
      setDiagnosingId(null)
    }
  }

  const createTestCard = async (device: Device) => {
    if (creatingTestCardId || connecting || reconnectingId || diagnosingId) return
    setCreatingTestCardId(device.id)
    setError('')
    setConnectMessage('')
    try {
      const random = new Uint32Array(1)
      window.crypto.getRandomValues(random)
      const cardCode = String(10000000 + (random[0] % 90000000))
      const idempotencyKey = window.crypto.randomUUID()
      const response = await fetch('/api/mikrotik/test-card', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ deviceId: device.id, cardCode, idempotencyKey }),
      })
      const result = await response.json().catch(() => null)
      if (response.status === 401) {
        router.replace('/login?redirect=%2Fdashboard%2Fmikrotik')
        return
      }
      if (!response.ok || result?.success !== true || !result.card) {
        throw new Error(result?.message || 'تعذر إنشاء كرت الاختبار.')
      }
      setTestCards(current => ({
        ...current,
        [device.id]: {
          code: String(result.card.code),
          batchId: String(result.card.batchId),
          profile: String(result.card.profile),
        },
      }))
      setConnectMessage(result.message || 'تم إنشاء كرت الاختبار والتحقق منه.')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'حدث خطأ أثناء إنشاء كرت الاختبار.')
    } finally {
      setCreatingTestCardId(null)
    }
  }

  const connectDevice = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (connecting) return
    setConnecting(true)
    setError('')
    setConnectMessage('')
    try {
      const response = await fetch('/api/mikrotik', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ host, username, password, rememberPassword }),
      })
      const result = await response.json().catch(() => null)
      if (response.status === 401) {
        router.replace('/login?redirect=%2Fdashboard%2Fmikrotik')
        return
      }
      if (!response.ok || result?.success !== true || !result.device) {
        throw new Error(result?.message || 'تعذر ربط جهاز MikroTik.')
      }
      setDevices(current => [result.device as Device, ...current.filter(device => device.id !== result.device.id)])
      setConnectMessage(result.message || 'تم ربط الجهاز بنجاح.')
      setPassword('')
      setHost('')
      setUsername('')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'حدث خطأ غير متوقع أثناء الربط.')
    } finally {
      setConnecting(false)
    }
  }

  return (
    <main className="vault-shell" dir="rtl">
      <div className="vault-container">
        <header className="vault-header">
          <div className="vault-brand">
            <BrandLogo compact />
            <div>
              <span className="vault-eyebrow">JASSAS NET CARD · NETWORK</span>
              <h1>ربط جهاز MikroTik</h1>
              <p>اتصال آمن وقراءة هوية الراوتر دون تغيير إعداداته</p>
            </div>
          </div>
          <div className="vault-header-actions">
            <AuthThemeToggle />
            <button type="button" className="vault-back" onClick={() => router.push('/dashboard')}>← لوحة التحكم</button>
          </div>
        </header>

        <section className="vault-panel mikrotik-connect-panel" aria-labelledby="mikrotik-connect-heading">
          <div className="vault-panel-heading">
            <div>
              <span className="vault-kicker">ربط جديد</span>
              <h2 id="mikrotik-connect-heading">بيانات جهازك</h2>
            </div>
            <span className="mikrotik-port-badge">API-SSL · 8729 ثابت</span>
          </div>

          <form className="mikrotik-connect-form" onSubmit={connectDevice}>
            <label>
              <span>عنوان IP العام أو اسم المضيف</span>
              <input value={host} onChange={event => setHost(event.target.value)} placeholder="مثال: router.example.com" autoComplete="url" autoCapitalize="none" spellCheck={false} dir="ltr" required maxLength={253} />
            </label>
            <label>
              <span>اسم مستخدم MikroTik</span>
              <input value={username} onChange={event => setUsername(event.target.value)} placeholder="RouterOS username" autoComplete="username" autoCapitalize="none" dir="ltr" required maxLength={128} />
            </label>
            <label>
              <span>كلمة مرور الراوتر</span>
              <div className="mikrotik-password-field">
                <input value={password} onChange={event => setPassword(event.target.value)} type={showPassword ? 'text' : 'password'} placeholder="أدخل كلمة مرور الراوتر" autoComplete="current-password" dir="ltr" required maxLength={256} />
                <button type="button" onClick={() => setShowPassword(value => !value)} aria-label={showPassword ? 'إخفاء كلمة المرور' : 'إظهار كلمة المرور'}>{showPassword ? 'إخفاء' : 'إظهار'}</button>
              </div>
            </label>
            <label className="mikrotik-remember-option">
              <input type="checkbox" checked={rememberPassword} onChange={event => setRememberPassword(event.target.checked)} />
              <span>حفظ كلمة المرور مشفرة في خزنة Supabase حتى لا أحتاج لإدخالها كل مرة.</span>
            </label>

            <div className="mikrotik-security-note">
              <strong>اتصال آمن دون برمجة أو فرمتة</strong>
              <p>نقرأ هوية الجهاز فقط عبر API-SSL. لا ننفذ أوامر إعداد أو حذف أو إعادة تشغيل. يجب أن تكون خدمة API-SSL مفعّلة بشهادة موثوقة على الراوتر.</p>
              <p>الربط السحابي يحتاج عنواناً عاماً يمكن الوصول إليه من الإنترنت. عناوين الشبكة الداخلية مثل 192.168.x.x تحتاج نفق VPN أو وكيل ربط محلي؛ لن نحاول الوصول إلى الشبكة الداخلية من خادم المنصة.</p>
            </div>

            {error && <p className="vault-error" role="alert">{error}</p>}
            {connectMessage && <p className="mikrotik-success" role="status">{connectMessage}</p>}
            <button className="mikrotik-connect-button" type="submit" disabled={connecting || !host.trim() || !username.trim() || !password}>
              {connecting ? 'جارٍ اختبار الاتصال وجلب الهوية...' : 'اختبار الاتصال وربط الجهاز'}
            </button>
          </form>
        </section>

        <section className="vault-panel" aria-labelledby="mikrotik-list-heading">
          <div className="vault-panel-heading">
            <div>
              <span className="vault-kicker">إدارة الشبكة</span>
              <h2 id="mikrotik-list-heading">الأجهزة المرتبطة بحسابك</h2>
            </div>
            <button type="button" className="vault-refresh" onClick={() => setRefresh(value => value + 1)} disabled={loading}>
              {loading ? 'جارٍ التحديث...' : 'تحديث'}
            </button>
          </div>

          {loading ? (
            <div className="vault-state" role="status">جارٍ تحميل الأجهزة...</div>
          ) : devices.length === 0 ? (
            <div className="vault-state vault-empty">
              <span aria-hidden="true">⌁</span>
              <strong>لا توجد أجهزة مرتبطة</strong>
              <p>أدخل بيانات الراوتر أعلاه لبدء اختبار الاتصال وجلب هوية الجهاز.</p>
            </div>
          ) : (
            <div className="vault-card-list">
              {devices.map(device => (
                <article className="vault-card-item" key={device.id}>
                  <div className="vault-card-number">
                    <span>هوية الجهاز</span>
                    <strong>{device.device_name || 'MikroTik'}</strong>
                  </div>
                  <div className="vault-card-details">
                    <div><span>العنوان</span><strong dir="ltr">{device.ip_address || 'غير محدد'}</strong></div>
                    <div><span>اسم المستخدم</span><strong dir="ltr">{device.username || 'غير محدد'}</strong></div>
                    <div><span>المنفذ الثابت</span><strong>{device.port ?? 8729}</strong></div>
                    <div><span>كلمة المرور</span><strong>{device.password_saved ? 'محفوظة مشفرة' : 'غير محفوظة'}</strong></div>
                    <div><span>آخر اتصال ناجح</span><strong>{dateLabel(device.last_connected)}</strong></div>
                  </div>
                  <button
                    type="button"
                    className="mikrotik-connect-button"
                    onClick={() => void reconnectDevice(device)}
                    disabled={!device.password_saved || Boolean(reconnectingId) || connecting || Boolean(diagnosingId)}
                  >
                    {reconnectingId === device.id ? 'جارٍ إعادة الاتصال...' : device.password_saved ? 'إعادة الاتصال بكلمة المرور المحفوظة' : 'أدخل كلمة المرور لإعادة الربط'}
                  </button>
                  <button type="button" className="vault-refresh" onClick={() => void inspectDevice(device)} disabled={!device.password_saved || Boolean(diagnosingId) || Boolean(reconnectingId) || connecting}>
                    {diagnosingId === device.id ? 'جارٍ الفحص الآمن...' : 'فحص الجهاز دون تغيير الإعدادات'}
                  </button>
                  {diagnostics[device.id] && (
                    <div className="mikrotik-diagnostics" role="status">
                      <strong>نتيجة الفحص الآمن</strong>
                      <p>RouterOS: {String(diagnostics[device.id].system.version ?? 'غير متاح')} · الموديل: {String(diagnostics[device.id].system['board-name'] ?? 'غير متاح')}</p>
                      <p>مدة التشغيل: {String(diagnostics[device.id].system.uptime ?? 'غير متاح')}</p>
                      <p>واجهات: {diagnostics[device.id].counts.interfaces ?? '—'} · عناوين: {diagnostics[device.id].counts.addresses ?? '—'} · Bridge: {diagnostics[device.id].counts.bridges ?? '—'} · DHCP: {diagnostics[device.id].counts.dhcpServers ?? '—'}</p>
                      <small>قراءة فقط؛ لم يتم تغيير أي إعداد في الراوتر.</small>
                    </div>
                  )}
                  <button
                    type="button"
                    className="mikrotik-connect-button"
                    onClick={() => void createTestCard(device)}
                    disabled={!device.password_saved || Boolean(creatingTestCardId) || Boolean(reconnectingId) || Boolean(diagnosingId) || connecting}
                  >
                    {creatingTestCardId === device.id ? 'جارٍ إنشاء كرت ساعة والتحقق منه...' : 'إنشاء كرت اختبار حقيقي · ساعة واحدة'}
                  </button>
                  {testCards[device.id] && (
                    <div className="mikrotik-diagnostics" role="status">
                      <strong>كرت الاختبار الذي تم التحقق منه</strong>
                      <p>رقم الكرت: <b dir="ltr">{testCards[device.id].code}</b></p>
                      <p>اسم المستخدم: <b dir="ltr">{testCards[device.id].code}</b> · كلمة المرور: <b dir="ltr">{testCards[device.id].code}</b></p>
                      <p>المدة: ساعة استخدام تراكمية · البروفايل: <b dir="ltr">{testCards[device.id].profile}</b></p>
                      <small>تم حفظ الكرت في سجل المنصة. رقم الدفعة: {testCards[device.id].batchId}</small>
                    </div>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
        <footer className="vault-footer">لا يتم عرض كلمات المرور في الواجهة أو سجلات التطبيق.</footer>
      </div>
    </main>
  )
}
