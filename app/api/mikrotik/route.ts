import { NextResponse } from 'next/server'
import { MikrotikAPI } from '@fibercom/routeros-api'
import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { createClient as createUserClient } from '@/lib/supabase/server'
import { getSupabaseServer } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

const MIKROTIK_API_SSL_PORT = 8729
const CONNECTION_TIMEOUT_SECONDS = 10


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
  type RouterClient = { connected: boolean; connect(): Promise<unknown>; getSystemIdentity(): Promise<string | Record<string, unknown>>; close(): Promise<unknown> }
  let routerClient: RouterClient | undefined
  try {
    const user = await getAuthenticatedUser()
    if (!user) return jsonResponse({ success: false, message: 'يرجى تسجيل الدخول أولاً.' }, 401)

    const body = await request.json().catch(() => null) as Record<string, unknown> | null

    if (body?.action === 'reconnect') {
      const deviceId = typeof body.deviceId === 'string' ? body.deviceId : ''
      if (!deviceId || deviceId.length > 64) {
        return jsonResponse({ success: false, message: 'معرّف الجهاز غير صحيح.' }, 400)
      }

      const supabase = getSupabaseServer()
      const { data: device, error: deviceError } = await supabase
        .from('mikrotik_devices')
        .select('id,device_name,ip_address,username,port,password_secret_id')
        .eq('id', deviceId)
        .eq('user_id', user.id)
        .maybeSingle()

      if (deviceError || !device) {
        return jsonResponse({ success: false, message: 'الجهاز غير موجود ضمن أجهزتك.' }, 404)
      }
      if (!device.password_secret_id) {
        return jsonResponse({ success: false, message: 'لا توجد كلمة مرور محفوظة لهذا الجهاز. أدخل بياناته من نموذج الربط.' }, 409)
      }

      const { data: savedPassword, error: secretError } = await supabase.rpc('read_mikrotik_device_secret', {
        p_user_id: user.id,
        p_device_id: device.id,
      })
      if (secretError || typeof savedPassword !== 'string' || !savedPassword) {
        console.error('MikroTik encrypted credential retrieval failed:', secretError?.code)
        return jsonResponse({ success: false, message: 'تعذر استرجاع كلمة المرور المشفرة. أعد إدخال بيانات الجهاز.' }, 500)
      }

      const resolved = await resolvePublicHost(String(device.ip_address || ''))
      const client = new MikrotikAPI({
        host: resolved.address,
        user: String(device.username || ''),
        password: savedPassword,
        port: MIKROTIK_API_SSL_PORT,
        timeout: CONNECTION_TIMEOUT_SECONDS,
        keepalive: false,
        tls: {
          ...(isIP(resolved.host) ? {} : { servername: resolved.host }),
          rejectUnauthorized: true,
        },
      } as any) as unknown as RouterClient
      routerClient = client
      await client.connect()
      const identityResult = await client.getSystemIdentity()
      const identityRecord = identityResult && typeof identityResult === 'object' ? identityResult : {}
      const identity = String(identityRecord.name ?? identityRecord.identity ?? identityResult ?? device.device_name ?? resolved.host).trim().slice(0, 100)

      const now = new Date().toISOString()
      const { error: updateError } = await supabase
        .from('mikrotik_devices')
        .update({ device_name: identity, status: 'connected', last_connected: now, port: MIKROTIK_API_SSL_PORT })
        .eq('id', device.id)
        .eq('user_id', user.id)
      if (updateError) {
        console.error('MikroTik reconnect status update failed:', updateError.code)
        return jsonResponse({ success: false, message: 'تم الاتصال، لكن تعذر تحديث سجل الجهاز.' }, 500)
      }

      return jsonResponse({
        success: true,
        message: 'تمت إعادة الاتصال باستخدام كلمة المرور المحفوظة بأمان.',
        device: { id: device.id, device_name: identity, ip_address: device.ip_address, username: device.username, port: MIKROTIK_API_SSL_PORT, status: 'connected', last_connected: now, password_saved: true },
      })
    }

    const hostInput = typeof body?.host === 'string' ? body.host : ''
    const username = typeof body?.username === 'string' ? body.username.trim() : ''
    const password = typeof body?.password === 'string' ? body.password : ''
    const rememberPassword = body?.rememberPassword !== false

    if (!hostInput || !username || !password || username.length > 128 || password.length > 256) {
      return jsonResponse({ success: false, message: 'أكمل عنوان الراوتر واسم المستخدم وكلمة المرور بصورة صحيحة.' }, 400)
    }

    const resolved = await resolvePublicHost(hostInput)
    const client = new MikrotikAPI({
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
    } as any) as unknown as RouterClient
    routerClient = client

    await client.connect()
    // Read-only command: no configuration, reboot, reset, or user changes.
    const identityResult = await client.getSystemIdentity()
    const identityRecord = identityResult && typeof identityResult === 'object' ? identityResult : {}
    const identity = String(
      identityRecord.name ??
      identityRecord.identity ??
      identityResult ??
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
    if (routerClient?.connected) {
      try { await routerClient.close() } catch { /* connection cleanup */ }
    }
  }
}
