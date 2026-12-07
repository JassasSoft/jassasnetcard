import { NextResponse } from 'next/server'
import { createClient as createUserClient } from '@/lib/supabase/server'
import { getSupabaseServer } from '@/lib/supabase-server'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const auth = await createUserClient()
    const { data: { user }, error: authError } = await auth.auth.getUser()

    if (authError || !user) {
      return NextResponse.json(
        { success: false, message: 'يرجى تسجيل الدخول أولاً.' },
        { status: 401, headers: { 'Cache-Control': 'private, no-store' } }
      )
    }

    const db = getSupabaseServer()
    const { data, error } = await db
      .from('mikrotik_devices')
      .select('id,device_name,ip_address,username,port,status,last_connected,created_at')
      .eq('user_id', user.id)
      .order('created_at', { ascending: false })

    if (error) {
      console.error('MikroTik device list query failed:', error.code)
      return NextResponse.json(
        { success: false, message: 'تعذر تحميل أجهزة MikroTik المرتبطة بحسابك.' },
        { status: 500, headers: { 'Cache-Control': 'private, no-store' } }
      )
    }

    return NextResponse.json(
      { success: true, devices: data ?? [], commandsEnabled: false },
      { headers: { 'Cache-Control': 'private, no-store' } }
    )
  } catch (error) {
    console.error('Unexpected MikroTik device list error:', error)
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
      message: 'أوامر MikroTik متوقفة مؤقتًا حتى اكتمال التحقق من الهوية والصلاحيات.',
    },
    { status: 503, headers: { 'Cache-Control': 'private, no-store' } }
  )
}
