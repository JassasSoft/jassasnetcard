import { NextResponse } from 'next/server'
import { MikrotikAPI } from '@fibercom/routeros-api'
import { isIP } from 'node:net'
import { lookup } from 'node:dns/promises'
import { createClient as createUserClient } from '@/lib/supabase/server'
import { getSupabaseServer } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type RouterRow = Record<string, string>
type RouterClient = {
  connected: boolean
  connect(): Promise<unknown>
  close(): Promise<unknown>
  write(...commands: string[] | [string[]]): Promise<unknown>
}

function reply(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

function isPublicIp(address: string) {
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
    throw new Error('عنوان الراوتر المسجل غير صالح.')
  }
  if (host === 'localhost' || host.endsWith('.local')) {
    throw new Error('عنوان الراوتر محلي؛ يلزم نفق VPN أو وكيل ربط محلي.')
  }
  const family = isIP(host)
  const records = family
    ? [{ address: host, family }]
    : await lookup(host, { all: true, verbatim: true }).catch(() => [])
  if (!records.length || records.some(record => !isPublicIp(record.address))) {
    throw new Error('العنوان غير متاح للربط السحابي الآمن. استخدم عنواناً عاماً أو نفق VPN.')
  }
  return { host, address: records[0].address }
}

function rows(value: unknown): RouterRow[] {
  if (Array.isArray(value)) return value.filter(item => item && typeof item === 'object') as RouterRow[]
  return value && typeof value === 'object' ? [value as RouterRow] : []
}

export async function POST(request: Request) {
  let router: RouterClient | undefined
  let createdByThisRequest = false
  let creationAttempted = false
  let routerUserId: string | undefined
  let database: ReturnType<typeof getSupabaseServer> | undefined
  let userId = ''
  let deviceId = ''
  let cardCode = ''
  let idempotencyKey = ''

  try {
    const auth = await createUserClient()
    const { data: { user }, error: authError } = await auth.auth.getUser()
    if (authError || !user) return reply({ success: false, message: 'يرجى تسجيل الدخول أولاً.' }, 401)
    userId = user.id

    const body = await request.json().catch(() => null) as Record<string, unknown> | null
    deviceId = typeof body?.deviceId === 'string' ? body.deviceId : ''
    cardCode = typeof body?.cardCode === 'string' ? body.cardCode : ''
    idempotencyKey = typeof body?.idempotencyKey === 'string' ? body.idempotencyKey : ''

    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(deviceId)) {
      return reply({ success: false, message: 'معرّف جهاز MikroTik غير صالح.' }, 400)
    }
    if (!/^[0-9]{8}$/.test(cardCode)) {
      return reply({ success: false, message: 'رقم كرت الاختبار يجب أن يتكون من 8 أرقام.' }, 400)
    }
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(idempotencyKey)) {
      return reply({ success: false, message: 'مفتاح العملية غير صالح. أعد المحاولة.' }, 400)
    }

    database = getSupabaseServer()
    const { data: device, error: deviceError } = await database
      .from('mikrotik_devices')
      .select('id,device_name,ip_address,username,password_secret_id')
      .eq('id', deviceId)
      .eq('user_id', userId)
      .maybeSingle()

    if (deviceError || !device) return reply({ success: false, message: 'الجهاز غير موجود ضمن أجهزتك.' }, 404)
    if (!device.password_secret_id) return reply({ success: false, message: 'كلمة مرور الراوتر غير محفوظة في الخزنة المشفرة.' }, 409)

    const { data: password, error: secretError } = await database.rpc('read_mikrotik_device_secret', {
      p_user_id: userId,
      p_device_id: device.id,
    })
    if (secretError || typeof password !== 'string' || !password) {
      return reply({ success: false, message: 'تعذر استرجاع بيانات الدخول المشفرة.' }, 500)
    }

    const resolved = await resolveHost(String(device.ip_address || ''))
    router = new MikrotikAPI({
      host: resolved.address,
      user: String(device.username || ''),
      password,
      port: 8729,
      timeout: 15,
      keepalive: false,
      tls: {
        ...(isIP(resolved.host) ? {} : { servername: resolved.host }),
        rejectUnauthorized: true,
      },
    } as never) as unknown as RouterClient

    await router.connect()

    // Verify an existing HotSpot service and the actual default profile before creating anything.
    const hotspotServers = rows(await router.write('/ip/hotspot/print'))
    const activeHotspotServers = hotspotServers.filter(server => String(server.disabled || 'false').toLowerCase() !== 'true')
    if (activeHotspotServers.length === 0) {
      return reply({ success: false, message: 'لم يتم العثور على HotSpot Server مفعّل في الراوتر. لم نغيّر أي إعداد.' }, 409)
    }

    const profiles = rows(await router.write('/ip/hotspot/user/profile/print'))
    const defaultProfile = profiles.find(profile => String(profile.name || '').toLowerCase() === 'default')
    if (!defaultProfile?.name) {
      return reply({ success: false, message: 'لم نعثر على بروفايل HotSpot باسم default. لم ننشئ بروفايل أو نغيّر إعدادات الراوتر.' }, 409)
    }

    const marker = `JASSAS-NET-CARD-TEST:${idempotencyKey}`
    const existingUsers = rows(await router.write(['/ip/hotspot/user/print', `?name=${cardCode}`]))
    let existingUser = existingUsers.find(item => item.name === cardCode)

    if (existingUser && existingUser.comment !== marker) {
      return reply({ success: false, message: 'رقم الكرت موجود مسبقاً في الراوتر. اضغط المحاولة مرة أخرى لتوليد رقم جديد.' }, 409)
    }

    if (!existingUser) {
      creationAttempted = true
      await router.write(
        '/ip/hotspot/user/add',
        `=name=${cardCode}`,
        `=password=${cardCode}`,
        `=profile=${defaultProfile.name}`,
        '=limit-uptime=1h',
        `=comment=${marker}`
      )
      createdByThisRequest = true
      const verifiedUsers = rows(await router.write(['/ip/hotspot/user/print', `?name=${cardCode}`]))
      existingUser = verifiedUsers.find(item => item.name === cardCode)
    }

    if (!existingUser?.['.id'] || existingUser['limit-uptime'] !== '1h' || existingUser.profile !== defaultProfile.name || existingUser.comment !== marker) {
      if (createdByThisRequest && existingUser?.['.id']) {
        routerUserId = existingUser['.id']
      }
      throw new Error('تعذر التحقق من بيانات كرت الاختبار بعد إنشائه في الراوتر.')
    }
    routerUserId = existingUser['.id']

    const snapshot = {
      version: 1,
      template: { name: 'Jassas MikroTik Test Card', category: 'test', shape: 'rectangle' },
      usernames: [cardCode],
      settings: { duration: '1 hour', profile: defaultProfile.name, mode: 'mikrotik-test' },
    }

    const { data: saved, error: saveError } = await database.rpc('create_printed_cards_batch', {
      p_user_id: userId,
      p_cards: [{ card_code: cardCode, card_value: 'تجريبي', duration: '1 hour' }],
      p_idempotency_key: idempotencyKey,
      p_device_id: device.id,
      p_print_snapshot: snapshot,
    })

    if (saveError) {
      console.error('MikroTik test card database save failed:', saveError.code)
      throw new Error('تم إنشاء المستخدم في الراوتر لكن تعذر حفظ سجل الكرت في المنصة.')
    }

    const result = saved as { success?: boolean; saved_count?: number; batch_id?: string; cards_remaining?: number; replayed?: boolean } | null
    if (!result?.success || result.saved_count !== 1 || typeof result.batch_id !== 'string') {
      throw new Error('لم نستطع تأكيد حفظ كرت الاختبار في سجل المنصة.')
    }

    await database.from('mikrotik_devices')
      .update({ status: 'connected', last_connected: new Date().toISOString() })
      .eq('id', device.id)
      .eq('user_id', userId)

    return reply({
      success: true,
      message: result.replayed
        ? 'تم استرجاع نتيجة كرت الاختبار السابق دون إنشاء كرت مكرر.'
        : 'تم إنشاء كرت HotSpot حقيقي والتحقق منه في الراوتر وحفظه في سجل المنصة.',
      card: {
        code: cardCode,
        username: cardCode,
        password: cardCode,
        profile: defaultProfile.name,
        limitUptime: '1h',
        batchId: result.batch_id,
        cardsRemaining: result.cards_remaining ?? null,
      },
      safety: 'لم يتم عمل Reset أو فرمتة أو تعديل أي إعداد للشبكة؛ أُضيف مستخدم HotSpot واحد فقط.',
    })
  } catch (error) {
    let cleanupFailed = false
    if (creationAttempted && router?.connected) {
      try {
        const candidates = routerUserId
          ? [{ '.id': routerUserId, comment: `JASSAS-NET-CARD-TEST:${idempotencyKey}` }]
          : rows(await router.write(['/ip/hotspot/user/print', `?name=${cardCode}`]))
        const created = candidates.find(item =>
          item['.id'] && item.comment === `JASSAS-NET-CARD-TEST:${idempotencyKey}`
        )
        if (created?.['.id']) {
          await router.write('/ip/hotspot/user/remove', `=.id=${created['.id']}`)
        }
      } catch {
        cleanupFailed = true
        console.error('MikroTik test user compensation failed')
      }
    }
    const message = error instanceof Error ? error.message : ''
    const safe = cleanupFailed
      ? 'تعذر إكمال العملية وتعذر التراجع عن مستخدم الاختبار تلقائياً. افحص مستخدم HotSpot الذي يحمل تعليق JASSAS-NET-CARD-TEST قبل إعادة المحاولة.'
      : message.startsWith('عنوان الراوتر') ||
        message.startsWith('العنوان غير') ||
        message.startsWith('لم يتم العثور') ||
        message.startsWith('لم نعثر') ||
        message.startsWith('رقم الكرت موجود') ||
        message.startsWith('تم إنشاء المستخدم') ||
        message.startsWith('لم نستطع') ||
        message.startsWith('تعذر التحقق')
        ? message
        : 'تعذر إنشاء كرت الاختبار. تحقق من صلاحيات write لحساب MikroTik ومن اتصال API-SSL.'
    return reply({ success: false, message: safe }, 422)
  } finally {
    if (router?.connected) {
      try { await router.close() } catch { /* connection cleanup */ }
    }
  }
}
