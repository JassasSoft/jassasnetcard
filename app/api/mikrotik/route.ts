import { NextResponse } from 'next/server'
import { createRequire } from 'node:module'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { createClient as createUserClient } from '@/lib/supabase/server'
import { getSupabaseServer } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MIKROTIK_API_SSL_PORT = 8729
const CONNECTION_TIMEOUT_SECONDS = 10

type RouterMenu = {
  menu(path: string): { getOnly(): Promise<Record<string, unknown>> }
}
type RouterClient = {
  connect(): Promise<RouterMenu>
  close(): Promise<unknown> | unknown
}
type RouterClientOptions = {
  host: string
  user: string
  password: string
  port: number
  timeout: number
  keepalive: boolean
  tls: { servername?: string; rejectUnauthorized: true }
}
type RouterClientConstructor = new (options: RouterClientOptions) => RouterClient

const require = createRequire(process.cwd() + '/package.json')
const { RouterOSClient } = require('routeros-client') as { RouterOSClient: RouterClientConstructor }

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

function isPublicIp(address: string) {
  const version = isIP(address)
  if (version === 4) {
    const [a, b, c] = address.split('.').map(Number)
    if (![a, b, c].every(Number.isInteger)) return false
    return !(
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113)
    )
  }
  if (version === 6) {
    const normalized = address.toLowerCase()
    // Only global-unicast 2000::/3 is accepted. Reject mapped, local, link-local,
    // multicast, documentation and unspecified addresses.
    return /^[23]/.test(normalized) &&
      !normalized.startsWith('2001:db8:') &&
      !normalized.startsWith('::ffff:') &&
      !normalized.startsWith('2001:20:')
  }
  return false
}

async function resolvePublicHost(input: string) {
  const host = input.trim().replace(/^\[|\]$/g, '').toLowerCase()
  if (!host || host.length > 253 || /[\s/@?#]/.test(host) || host.includes('://')) {
    throw new Error('أدخل عنوان IP عام أو اسم مضيف صحيحاً دون رابط أو منفذ.')
  }
  if (host.endsWith('.local') || host === 'localhost') {
    throw new Error('عنوان الراوتر محلي. خادم جساس لا يستطيع الوصول إلى شبكة العميل الداخلية مباشرة؛ استخدم نفق VPN أو وكيل ربط محلي.')
  }

  const version = isIP(host)
  const records = version
    ? [{ address: host, family: version }]
    : await lookup(host, { all: true, verbatim: true }).catch(() => [])

  if (!records.length || records.some(record => !isPublicIp(record.address))) {
    throw new Error('العنوان غير قابل للربط السحابي الآمن. استخدم عنواناً عاماً يمكن الوصول إليه عبر الإنترنت أو نفق VPN.')
  }

  return { host, address: records[0].address }
}

async function getAuthenticatedUser() {
  const userClient = await createUserClient()
  const { data: { user }, error } = await userClient.auth.getUser()
  if (error || !user) return null
  return user
}

export async function GET() {
  try {
    const user = await getAuthenticatedUser()
    if (!user) return jsonResponse({ success: false, message: 'يرجى تسجيل الدخول أولاً.' }, 401)

    const supabase = getSupabaseServer()
    const { data, error } = await supabase
      .from('mikrotik_devices')
      .select('id,device_name,ip_address,username,port,status,last_connected,created_at,password_secret_id')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50)

    if (error) {
      console.error('MikroTik device list query failed:', error.code)
      return jsonResponse({ success: false, message: 'تعذر تحميل قائمة الأجهزة.' }, 500)
    }

    return jsonResponse({
      success: true,
      devices: (data ?? []).map(({ password_secret_id, ...device }) => ({
        ...device,
        password_saved: Boolean(password_secret_id),
      })),
    })
  } catch {
    return jsonResponse({ success: false, message: 'حدث خطأ داخلي أثناء تحميل الأجهزة.' }, 500)
  }
}

export async function POST(request: Request) {
  let router: RouterClient | null = null
  try {
    const user = await getAuthenticatedUser()
    if (!user) return jsonResponse({ success: false, message: 'يرجى تسجيل الدخول أولاً.' }, 401)

    const body = await request.json().catch(() => null) as Record<string, unknown> | null
    const hostInput = typeof body?.host === 'string' ? body.host : ''
    const username = typeof body?.username === 'string' ? body.username.trim() : ''
    const password = typeof body?.password === 'string' ? body.password : ''
    const rememberPassword = body?.rememberPassword !== false

    if (!hostInput || !username || !password || username.length > 128 || password.length > 256) {
      return jsonResponse({ success: false, message: 'أكمل عنوان الراوتر واسم المستخدم وكلمة المرور بصورة صحيحة.' }, 400)
    }

    const resolved = await resolvePublicHost(hostInput)
    router = new RouterOSClient({
      host: resolved.address,
      user: username,
      password,
      port: MIKROTIK_API_SSL_PORT,
      timeout: CONNECTION_TIMEOUT_SECONDS,
      keepalive: false,
      tls: {
        ...(isIP(resolved.host) ? {} : { servername: resolved.host }),
        rejectUnauthorized: true,
      },
    })

    const menu = await router.connect()
    // Read-only command: no configuration, reboot, reset, or user changes.
    const identityResult = await menu.menu('/system identity').getOnly()
    const identity = String(
      identityResult?.name ??
      identityResult?.identity ??
      Object.values(identityResult ?? {})[0] ??
      resolved.host
    ).trim().slice(0, 100) || resolved.host

    const supabase = getSupabaseServer()
    const { data: existing, error: lookupError } = await supabase
      .from('mikrotik_devices')
      .select('id')
      .eq('user_id', user.id)
      .eq('ip_address', resolved.host)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()

    if (lookupError) {
      console.error('MikroTik existing device lookup failed:', lookupError.code)
      return jsonResponse({ success: false, message: 'تم الاتصال بالراوتر، لكن تعذر حفظ سجل الجهاز.' }, 500)
    }

    const now = new Date().toISOString()
    let deviceId = existing?.id as string | undefined
    let createdNewDevice = false

    if (deviceId) {
      const { error } = await supabase
        .from('mikrotik_devices')
        .update({
          device_name: identity,
          username,
          port: MIKROTIK_API_SSL_PORT,
          status: 'connected',
          last_connected: now,
        })
        .eq('id', deviceId)
        .eq('user_id', user.id)
      if (error) {
        console.error('MikroTik device update failed:', error.code)
        return jsonResponse({ success: false, message: 'تعذر تحديث سجل الجهاز.' }, 500)
      }
    } else {
      const { data, error } = await supabase
        .from('mikrotik_devices')
        .insert({
          user_id: user.id,
          device_name: identity,
          ip_address: resolved.host,
          username,
          port: MIKROTIK_API_SSL_PORT,
          status: 'connected',
          last_connected: now,
        })
        .select('id')
        .single()
      if (error || !data?.id) {
        console.error('MikroTik device insert failed:', error?.code)
        return jsonResponse({ success: false, message: 'تم الاتصال بالراوتر، لكن تعذر حفظ سجل الجهاز.' }, 500)
      }
      deviceId = data.id
      createdNewDevice = true
    }

    if (rememberPassword) {
      const { error } = await supabase.rpc('store_mikrotik_device_secret', {
        p_user_id: user.id,
        p_device_id: deviceId,
        p_secret: password,
      })
      if (error) {
        if (createdNewDevice) {
          await supabase.from('mikrotik_devices').delete().eq('id', deviceId).eq('user_id', user.id)
        }
        console.error('MikroTik encrypted credential storage failed:', error.code)
        return jsonResponse({ success: false, message: 'تم الاتصال، لكن تعذر حفظ كلمة المرور في الخزنة المشفرة. لم يتم تأكيد ربط الجهاز.' }, 500)
      }
    }

    return jsonResponse({
      success: true,
      message: 'تم الاتصال وجلب هوية جهاز MikroTik بنجاح.',
      device: {
        id: deviceId,
        device_name: identity,
        ip_address: resolved.host,
        username,
        port: MIKROTIK_API_SSL_PORT,
        status: 'connected',
        last_connected: now,
        password_saved: rememberPassword,
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    const safeMessage = message.startsWith('أدخل ') || message.startsWith('عنوان الراوتر') || message.startsWith('العنوان غير')
      ? message
      : 'تعذر الاتصال. تأكد من عنوان الراوتر، وصحة بيانات الدخول، وتفعيل API-SSL بشهادة موثوقة على المنفذ الثابت 8729.'
    return jsonResponse({ success: false, message: safeMessage }, 422)
  } finally {
    if (router) {
      try { await router.close() } catch { /* connection cleanup */ }
    }
  }
}
