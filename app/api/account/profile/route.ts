import { NextResponse } from 'next/server'
import { createClient as createUserClient } from '@/lib/supabase/server'
import { getSupabaseServer } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

function respond(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'private, no-store' } })
}

async function authenticatedUser() {
  const auth = await createUserClient()
  const { data: { user }, error } = await auth.auth.getUser()
  return error || !user ? null : user
}

export async function GET() {
  try {
    const user = await authenticatedUser()
    if (!user) return respond({ success: false, message: 'يرجى تسجيل الدخول أولاً.' }, 401)
    const db = getSupabaseServer()
    const { data, error } = await db.from('users')
      .select('id,email,full_name,phone,role,created_at')
      .eq('id', user.id)
      .maybeSingle()
    if (error) {
      console.error('Account profile query failed:', error.code)
      return respond({ success: false, message: 'تعذر تحميل الملف الشخصي.' }, 500)
    }
    if (!data) return respond({ success: false, message: 'ملف الحساب غير موجود.' }, 404)
    return respond({ success: true, profile: data })
  } catch (error) {
    console.error('Unexpected profile read error:', error)
    return respond({ success: false, message: 'حدث خطأ أثناء تحميل الملف الشخصي.' }, 500)
  }
}

export async function PATCH(request: Request) {
  try {
    const user = await authenticatedUser()
    if (!user) return respond({ success: false, message: 'يرجى تسجيل الدخول أولاً.' }, 401)

    const raw = await request.text()
    if (!raw || raw.length > 5000) return respond({ success: false, message: 'حجم الطلب غير صالح.' }, 413)

    let body: Record<string, unknown>
    try {
      const parsed: unknown = JSON.parse(raw)
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid')
      body = parsed as Record<string, unknown>
    } catch {
      return respond({ success: false, message: 'صيغة البيانات غير صالحة.' }, 400)
    }

    const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : ''
    const phone = typeof body.phone === 'string' ? body.phone.trim() : ''

    if (fullName.length < 2 || fullName.length > 80) {
      return respond({ success: false, message: 'الاسم يجب أن يكون بين حرفين و80 حرفاً.' }, 400)
    }
    if (phone.length > 30 || (phone && !/^[0-9+()\s-]{6,30}$/.test(phone))) {
      return respond({ success: false, message: 'رقم الهاتف غير صالح.' }, 400)
    }

    const db = getSupabaseServer()
    const { data, error } = await db.from('users')
      .update({ full_name: fullName, phone: phone || null })
      .eq('id', user.id)
      .select('id,email,full_name,phone,role,created_at')
      .maybeSingle()

    if (error) {
      console.error('Account profile update failed:', error.code)
      return respond({ success: false, message: 'تعذر حفظ بيانات الملف الشخصي.' }, 500)
    }
    if (!data) return respond({ success: false, message: 'ملف الحساب غير موجود.' }, 404)
    return respond({ success: true, profile: data, message: 'تم حفظ بيانات الحساب.' })
  } catch (error) {
    console.error('Unexpected profile update error:', error)
    return respond({ success: false, message: 'حدث خطأ أثناء حفظ الملف الشخصي.' }, 500)
  }
}
