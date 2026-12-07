import { NextResponse } from 'next/server'
import { createClient as createUserClient } from '@/lib/supabase/server'
import { getSupabaseServer } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

function respond(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

async function getAuthorizedAdmin() {
  const auth = await createUserClient()
  const { data: { user }, error } = await auth.auth.getUser()
  if (error || !user) return { user: null, status: 401 }
  const allowedIds = (process.env.ADMIN_USER_IDS || '').split(',').map((id) => id.trim()).filter(Boolean)
  if (!allowedIds.includes(user.id)) return { user: null, status: 404 }
  return { user, status: 200 }
}

export async function GET() {
  try {
    const access = await getAuthorizedAdmin()
    if (!access.user) return respond({ success: false, message: access.status === 401 ? 'يرجى تسجيل الدخول أولاً.' : 'غير مصرح بالوصول.' }, access.status)

    const db = getSupabaseServer()
    const { data, error } = await db
      .from('users')
      .select('id,email,full_name,phone,role,created_at')
      .order('created_at', { ascending: false })
      .limit(250)

    if (error) {
      console.error('Admin customer directory query failed:', error.code)
      return respond({ success: false, message: 'تعذر تحميل حسابات العملاء.' }, 500)
    }

    const users = data ?? []
    return respond({
      success: true,
      generatedAt: new Date().toISOString(),
      users,
      counts: {
        total: users.length,
        customers: users.filter((item) => (item.role || 'customer') === 'customer').length,
        agents: users.filter((item) => item.role === 'agent').length,
        otherRoles: users.filter((item) => !['customer', 'agent'].includes(item.role || 'customer')).length,
      },
    })
  } catch (error) {
    console.error('Unexpected admin customer directory error:', error)
    return respond({ success: false, message: 'حدث خطأ داخلي أثناء تحميل الحسابات.' }, 500)
  }
}
