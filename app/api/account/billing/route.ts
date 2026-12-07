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

    if (authError || !user) {
      return respond({ success: false, message: 'يرجى تسجيل الدخول أولاً.' }, 401)
    }

    const db = getSupabaseServer()
    const [subscriptionResult, transactionResult] = await Promise.all([
      db.from('subscriptions')
        .select('id,plan_type,status,cards_remaining,total_cards_printed,start_date,end_date,created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
      db.from('transactions')
        .select('id,amount,cards_purchased,payment_method,status,created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(30),
    ])

    if (subscriptionResult.error || transactionResult.error) {
      console.error('Account billing query failed:', {
        subscription: subscriptionResult.error?.code,
        transactions: transactionResult.error?.code,
      })
      return respond({ success: false, message: 'تعذر تحميل بيانات الاشتراك والمعاملات.' }, 500)
    }

    return respond({
      success: true,
      generatedAt: new Date().toISOString(),
      subscription: subscriptionResult.data,
      transactions: transactionResult.data ?? [],
    })
  } catch (error) {
    console.error('Unexpected account billing error:', error)
    return respond({ success: false, message: 'حدث خطأ داخلي أثناء تحميل بيانات الحساب.' }, 500)
  }
}
