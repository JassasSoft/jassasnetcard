import { NextResponse } from 'next/server'
import { createClient as createUserClient } from '@/lib/supabase/server'
import { getSupabaseServer } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const userClient = await createUserClient()
    const { data: { user }, error: authError } = await userClient.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { success: false, message: 'يرجى تسجيل الدخول أولاً.' },
        { status: 401, headers: { 'Cache-Control': 'private, no-store' } }
      )
    }

    // Service-role access is constrained to the authenticated owner and excludes credentials.
    const supabase = getSupabaseServer()
    const { data, error } = await supabase
      .from('mikrotik_devices')
      .select('id,device_name,ip_address,port,status,last_connected,created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })
      .limit(50)

    if (error) {
      console.error('MikroTik device list query failed:', error.code)
      return NextResponse.json(
        { success: false, message: 'تعذر تحميل قائمة الأجهزة.' },
        { status: 500, headers: { 'Cache-Control': 'private, no-store' } }
      )
    }

    return NextResponse.json(
      { success: true, devices: data ?? [] },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  } catch {
    return NextResponse.json(
      { success: false, message: 'حدث خطأ داخلي أثناء تحميل الأجهزة.' },
      { status: 500, headers: { 'Cache-Control': 'private, no-store' } }
    )
  }
}

export async function POST() {
  return NextResponse.json(
    {
      success: false,
      message: 'أوامر MikroTik متوقفة مؤقتاً حتى اكتمال التحقق من الهوية والصلاحيات وحماية بيانات الاتصال.',
    },
    { status: 503, headers: { 'Cache-Control': 'private, no-store' } }
  )
}
