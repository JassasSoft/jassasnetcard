import { NextResponse } from 'next/server'
import { createClient as createUserClient } from '@/lib/supabase/server'
import { getSupabaseServer } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

function jsonResponse(body: Record<string, unknown>, status = 200) {
  return NextResponse.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store' },
  })
}

export async function GET() {
  try {
    const userClient = await createUserClient()
    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser()

    if (authError || !user) {
      return jsonResponse({ success: false, message: 'يرجى تسجيل الدخول أولاً.' }, 401)
    }

    const allowedAdminIds = (process.env.ADMIN_USER_IDS || '')
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean)

    if (!allowedAdminIds.includes(user.id)) {
      return jsonResponse({ success: false, message: 'غير مصرح بالوصول.' }, 404)
    }

    const db = getSupabaseServer()
    const count = async (table: string, status?: string) => {
      let query = db.from(table).select('id', { count: 'exact', head: true })
      if (status) query = query.eq('status', status)
      const result = await query
      return { value: result.count ?? 0, error: result.error }
    }

    const results = await Promise.all([
      count('users'),
      count('subscriptions'),
      count('subscriptions', 'active'),
      count('mikrotik_devices'),
      count('mikrotik_devices', 'active'),
      count('transactions'),
      count('transactions', 'pending'),
      count('printed_cards'),
      count('printed_card_batches'),
    ])

    const failed = results.find((result) => result.error)
    if (failed?.error) {
      console.error('Admin summary query failed:', failed.error.code)
      return jsonResponse(
        { success: false, message: 'تعذر تحميل مؤشرات النظام من قاعدة البيانات.' },
        500
      )
    }

    const [
      users,
      subscriptions,
      activeSubscriptions,
      devices,
      activeDevices,
      transactions,
      pendingTransactions,
      printedCards,
      batches,
    ] = results

    return jsonResponse({
      success: true,
      generatedAt: new Date().toISOString(),
      counts: {
        users: users.value,
        subscriptions: subscriptions.value,
        activeSubscriptions: activeSubscriptions.value,
        devices: devices.value,
        activeDevices: activeDevices.value,
        transactions: transactions.value,
        pendingTransactions: pendingTransactions.value,
        printedCards: printedCards.value,
        batches: batches.value,
      },
      integrations: {
        mikrotik: 'paused',
        database: 'connected',
      },
    })
  } catch (error) {
    console.error('Unexpected admin summary error:', error)
    return jsonResponse(
      { success: false, message: 'حدث خطأ داخلي أثناء تحميل لوحة الإدارة.' },
      500
    )
  }
}
