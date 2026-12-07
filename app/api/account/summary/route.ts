import { NextResponse } from 'next/server'
import { createClient as createUserClient } from '@/lib/supabase/server'
import { getSupabaseServer } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const userClient = await createUserClient()
    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { success: false, message: 'يرجى تسجيل الدخول أولًا.' },
        {
          status: 401,
          headers: { 'Cache-Control': 'private, no-store' },
        }
      )
    }

    const supabaseServer = getSupabaseServer()

    const [subscriptionResult, profileResult] = await Promise.all([
      supabaseServer
        .from('subscriptions')
        .select('plan_type,status,cards_remaining,total_cards_printed,start_date,end_date,created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1),
      supabaseServer
        .from('users')
        .select('full_name,phone,role')
        .eq('id', user.id)
        .maybeSingle(),
    ])

    const subscriptions = subscriptionResult.data
    const subscriptionError = subscriptionResult.error
    const profileError = profileResult.error

    if (profileError) {
      console.error('Account summary profile query failed:', profileError.code)
      return NextResponse.json(
        { success: false, message: 'تعذر تحميل بيانات الملف الشخصي.' },
        { status: 500, headers: { 'Cache-Control': 'private, no-store' } }
      )
    }

    if (subscriptionError) {
      console.error(
        'Account summary subscription query failed:',
        subscriptionError.code
      )

      return NextResponse.json(
        { success: false, message: 'تعذر تحميل بيانات الاشتراك.' },
        {
          status: 500,
          headers: { 'Cache-Control': 'private, no-store' },
        }
      )
    }

    const subscription = subscriptions?.[0]

    if (!subscription) {
      return NextResponse.json(
        { success: false, message: 'لا يوجد اشتراك مرتبط بهذا الحساب.' },
        {
          status: 404,
          headers: { 'Cache-Control': 'private, no-store' },
        }
      )
    }

    return NextResponse.json(
      {
        success: true,
        user: {
          id: user.id,
          email: user.email ?? '',
          fullName:
            profileResult.data?.full_name ||
            user.user_metadata?.full_name ||
            user.email?.split('@')[0] ||
            'المستخدم',
          phone: profileResult.data?.phone || '',
          role: profileResult.data?.role || 'customer',
        },
        subscription,
      },
      {
        headers: { 'Cache-Control': 'private, no-store' },
      }
    )
  } catch {
    return NextResponse.json(
      { success: false, message: 'حدث خطأ داخلي أثناء تحميل الحساب.' },
      {
        status: 500,
        headers: { 'Cache-Control': 'private, no-store' },
      }
    )
  }
}
