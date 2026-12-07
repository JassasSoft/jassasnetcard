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

export async function GET() {
  try {
    const auth = await createUserClient()
    const { data: { user }, error: authError } = await auth.auth.getUser()
    if (authError || !user) return respond({ success: false, message: 'يرجى تسجيل الدخول أولاً.' }, 401)

    const allowedIds = (process.env.ADMIN_USER_IDS || '').split(',').map((id) => id.trim()).filter(Boolean)
    if (!allowedIds.includes(user.id)) return respond({ success: false, message: 'غير مصرح بالوصول.' }, 404)

    const db = getSupabaseServer()
    const [subscriptionsResult, transactionsResult] = await Promise.all([
      db.from('subscriptions')
        .select('id,user_id,plan_type,status,cards_remaining,total_cards_printed,start_date,end_date,created_at')
        .order('created_at', { ascending: false })
        .limit(200),
      db.from('transactions')
        .select('id,user_id,amount,cards_purchased,payment_method,status,created_at')
        .order('created_at', { ascending: false })
        .limit(200),
    ])

    if (subscriptionsResult.error || transactionsResult.error) {
      console.error('Admin finance records query failed:', {
        subscriptions: subscriptionsResult.error?.code,
        transactions: transactionsResult.error?.code,
      })
      return respond({ success: false, message: 'تعذر تحميل السجلات المالية.' }, 500)
    }

    const subscriptions = subscriptionsResult.data ?? []
    const transactions = transactionsResult.data ?? []
    const userIds = Array.from(new Set([
      ...subscriptions.map((item) => item.user_id),
      ...transactions.map((item) => item.user_id),
    ].filter((id): id is string => typeof id === 'string' && id.length > 0)))

    const usersResult = userIds.length
      ? await db.from('users').select('id,email,full_name').in('id', userIds)
      : { data: [], error: null }

    if (usersResult.error) {
      console.error('Admin finance user lookup failed:', usersResult.error.code)
      return respond({ success: false, message: 'تعذر ربط السجلات بحساباتها.' }, 500)
    }

    const users = new Map((usersResult.data ?? []).map((item) => [item.id, { email: item.email, fullName: item.full_name }]))
    const subscriptionRows = subscriptions.map((item) => ({
      ...item,
      customerEmail: users.get(item.user_id)?.email ?? 'حساب غير معروف',
      customerName: users.get(item.user_id)?.fullName ?? '',
    }))
    const transactionRows = transactions.map((item) => ({
      ...item,
      customerEmail: users.get(item.user_id)?.email ?? 'حساب غير معروف',
      customerName: users.get(item.user_id)?.fullName ?? '',
    }))

    return respond({
      success: true,
      generatedAt: new Date().toISOString(),
      subscriptions: subscriptionRows,
      transactions: transactionRows,
    })
  } catch (error) {
    console.error('Unexpected admin finance error:', error)
    return respond({ success: false, message: 'حدث خطأ داخلي أثناء تحميل السجلات المالية.' }, 500)
  }
}
