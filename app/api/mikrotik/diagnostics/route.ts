import { NextResponse } from 'next/server'
import { MikrotikAPI } from '@fibercom/routeros-api'
import { isIP } from 'node:net'
import { lookup } from 'node:dns/promises'
import { createClient as createUserClient } from '@/lib/supabase/server'
import { getSupabaseServer } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type ReadOnlyRouter = {
  connected: boolean
  connect(): Promise<unknown>
  close(): Promise<unknown>
  getSystemResources(): Promise<unknown>
  getInterfaces(): Promise<unknown>
  getIPAddresses(): Promise<unknown>
  getBridges(): Promise<unknown>
  getRoutes(): Promise<unknown>
  getDhcpServersWithGateways(): Promise<unknown>
  getWirelessInterfaces(): Promise<unknown>
  getWirelessRegistrations(): Promise<unknown>
}

function reply(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

function publicAddress(address: string) {
  const family = isIP(address)
  if (family === 4) {
    const [a, b, c] = address.split('.').map(Number)
    return !(
      a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
      (a === 203 && b === 0 && c === 113)
    )
  }
  return family === 6 && /^[23]/.test(address.toLowerCase()) &&
    !address.toLowerCase().startsWith('2001:db8:')
}

async function resolveHost(input: string) {
  const host = input.trim().replace(/^\[|\]$/g, '').toLowerCase()
  if (!host || host.length > 253 || /[\s/@?#]/.test(host) || host.includes('://')) {
    throw new Error('عنوان الجهاز المسجل غير صالح.')
  }
  const family = isIP(host)
  const records = family
    ? [{ address: host, family }]
    : await lookup(host, { all: true, verbatim: true }).catch(() => [])
  if (!records.length || records.some(record => !publicAddress(record.address))) {
    throw new Error('تعذر الوصول الآمن إلى العنوان العام المسجل. استخدم اتصال VPN أو وكيل ربط محلي.')
  }
  return { host, address: records[0].address }
}

function safeCount(value: unknown) {
  return Array.isArray(value) ? value.length : null
}

export async function POST(request: Request) {
  let client: ReadOnlyRouter | undefined
  try {
    const auth = await createUserClient()
    const { data: { user }, error: authError } = await auth.auth.getUser()
    if (authError || !user) return reply({ success: false, message: 'يرجى تسجيل الدخول أولاً.' }, 401)

    const body = await request.json().catch(() => null) as { deviceId?: unknown } | null
    const deviceId = typeof body?.deviceId === 'string' ? body.deviceId : ''
    if (!deviceId || deviceId.length > 64) return reply({ success: false, message: 'معرّف الجهاز غير صحيح.' }, 400)

    const db = getSupabaseServer()
    const { data: device, error } = await db
      .from('mikrotik_devices')
      .select('id,device_name,ip_address,username,password_secret_id')
      .eq('id', deviceId)
      .eq('user_id', user.id)
      .maybeSingle()

    if (error || !device) return reply({ success: false, message: 'الجهاز غير موجود ضمن أجهزتك.' }, 404)
    if (!device.password_secret_id) return reply({ success: false, message: 'كلمة مرور الجهاز غير محفوظة في الخزنة.' }, 409)

    const { data: password, error: secretError } = await db.rpc('read_mikrotik_device_secret', {
      p_user_id: user.id,
      p_device_id: device.id,
    })
    if (secretError || typeof password !== 'string' || !password) {
      return reply({ success: false, message: 'تعذر استرجاع بيانات الدخول المشفرة.' }, 500)
    }

    const resolved = await resolveHost(String(device.ip_address || ''))
    client = new MikrotikAPI({
      host: resolved.address,
      user: String(device.username || ''),
      password,
      port: 8729,
      timeout: 12,
      keepalive: false,
      tls: {
        ...(isIP(resolved.host) ? {} : { servername: resolved.host }),
        rejectUnauthorized: true,
      },
    } as never) as unknown as ReadOnlyRouter

    await client.connect()

    // All calls below are read-only. No RouterOS configuration command is issued.
    const checks = await Promise.allSettled([
      client.getSystemResources(),
      client.getInterfaces(),
      client.getIPAddresses(),
      client.getBridges(),
      client.getRoutes(),
      client.getDhcpServersWithGateways(),
      client.getWirelessInterfaces(),
      client.getWirelessRegistrations(),
    ])

    const labels = ['system', 'interfaces', 'addresses', 'bridges', 'routes', 'dhcp', 'wireless', 'wirelessClients']
    const data: Record<string, unknown> = {}
    const unavailable: string[] = []
    checks.forEach((result, index) => {
      if (result.status === 'fulfilled') data[labels[index]] = result.value
      else unavailable.push(labels[index])
    })

    if (checks[0].status === 'rejected') {
      return reply({ success: false, message: 'تم الاتصال لكن تعذر قراءة معلومات النظام. تحقق من صلاحيات القراءة في حساب MikroTik.' }, 422)
    }

    const now = new Date().toISOString()
    await db.from('mikrotik_devices')
      .update({ status: 'connected', last_connected: now })
      .eq('id', device.id)
      .eq('user_id', user.id)

    return reply({
      success: true,
      message: 'اكتمل الفحص الآمن. لم يتم تغيير أي إعداد في الراوتر.',
      checkedAt: now,
      device: { id: device.id, name: device.device_name, address: device.ip_address },
      diagnostics: {
        system: data.system,
        counts: {
          interfaces: safeCount(data.interfaces),
          addresses: safeCount(data.addresses),
          bridges: safeCount(data.bridges),
          routes: safeCount(data.routes),
          dhcpServers: safeCount(data.dhcp),
          wirelessInterfaces: safeCount(data.wireless),
          wirelessClients: safeCount(data.wirelessClients),
        },
        unavailable,
      },
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : ''
    const safeMessage = message.startsWith('عنوان الجهاز') || message.startsWith('تعذر الوصول')
      ? message
      : 'تعذر إكمال الفحص. تحقق من اتصال API-SSL وشهادة TLS وصلاحية القراءة لحساب MikroTik.'
    return reply({ success: false, message: safeMessage }, 422)
  } finally {
    if (client?.connected) {
      try { await client.close() } catch { /* cleanup */ }
    }
  }
}
