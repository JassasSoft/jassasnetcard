"use client"
import { useState, useEffect, useRef, useMemo, type ReactNode } from 'react'
import { QRCodeSVG } from 'qrcode.react'
import QRCodeGenerator from 'qrcode'
import { createClient } from '@/lib/supabase/client'
import { useRouter } from 'next/navigation'
import BrandLogo from '@/components/BrandLogo'
import AuthThemeToggle from '@/components/AuthThemeToggle'

const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    }
    return entities[char]
  })

const compressCardBackground = async (file: File): Promise<string> => {
  if (!/^image\/(jpeg|png|webp)$/i.test(file.type)) throw new Error('اختر صورة JPG أو PNG أو WEBP.')
  if (file.size > 8 * 1024 * 1024) throw new Error('حجم الصورة الأصلية يجب ألا يتجاوز 8 ميجابايت.')
  const objectUrl = URL.createObjectURL(file)
  try {
    const image = new Image()
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve()
      image.onerror = () => reject(new Error('تعذر قراءة الصورة المحددة.'))
      image.src = objectUrl
    })
    let scale = Math.min(1, 1200 / image.naturalWidth, 760 / image.naturalHeight)
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d')
    if (!context) throw new Error('تعذر تجهيز الصورة للمعاينة.')
    for (let attempt = 0; attempt < 5; attempt++) {
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))
      context.clearRect(0, 0, canvas.width, canvas.height)
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', attempt < 2 ? 0.68 : 0.56))
      if (blob && blob.size <= 135 * 1024) {
        return await new Promise<string>((resolve, reject) => {
          const reader = new FileReader()
          reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('تعذر تجهيز ملف الصورة.'))
          reader.onerror = () => reject(new Error('تعذر قراءة الصورة المضغوطة.'))
          reader.readAsDataURL(blob)
        })
      }
      scale *= 0.78
    }
    throw new Error('الصورة كبيرة بعد الضغط. اختر صورة أبسط أو أصغر.')
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}

const getPrintSheetLayout = (settings: any, cardShape?: string) => {
  const sizes: Record<string, { width: number; height: number }> = {
    A4: { width: 210, height: 297 },
    A5: { width: 148, height: 210 },
    Letter: { width: 216, height: 279 },
  }
  const requestedSize = String(settings?.paperSize || 'A4')
  const selectedSize = sizes[requestedSize] || sizes.A4
  const landscape = settings?.paperOrientation === 'landscape'
  const pageWidthMm = landscape ? selectedSize.height : selectedSize.width
  const pageHeightMm = landscape ? selectedSize.width : selectedSize.height
  const marginMm = Math.min(20, Math.max(4, Number(settings?.paperMarginMm) || 10))
  const gapMm = Math.min(10, Math.max(1, Number(settings?.cardGapMm) || 3))
  const columns = Math.min(6, Math.max(1, Math.round(Number(settings?.colsCount) || 3)))
  const usableWidthMm = Math.max(20, pageWidthMm - marginMm * 2)
  const usableHeightMm = Math.max(20, pageHeightMm - marginMm * 2)
  const cardRatio = (cardShape || settings?.cardShape) === 'square' ? 1 : 1.78
  const widthLimitedCardMm = (usableWidthMm - gapMm * (columns - 1)) / columns
  const cardWidthMm = Math.min(widthLimitedCardMm, usableHeightMm * cardRatio)
  const cardHeightMm = cardWidthMm / cardRatio
  const rows = Math.max(1, Math.floor((usableHeightMm + gapMm) / (cardHeightMm + gapMm)))
  return {
    pageSize: sizes[requestedSize] ? requestedSize : 'A4',
    orientation: landscape ? 'landscape' : 'portrait',
    pageWidthMm, pageHeightMm, marginMm, gapMm, columns, rows,
    cardWidthMm, cardHeightMm, cardsPerPage: columns * rows,
  }
}

const createBatchIdempotencyKey = (): string => {
  if (typeof crypto === 'undefined' || !crypto.getRandomValues) {
    throw new Error('Secure random generator is unavailable')
  }

  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)

  // UUID v4
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80

  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('')

  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-')
}


const DEFAULT_TEXT_STYLES = {
  network: { show: true, fontSize: 20, color: '#ffffff', fontFamily: 'default', position: 'top', align: 'center', borderWidth: 0, borderColor: '#FFD700', borderStyle: 'solid', background: 'transparent' },
  username: { show: true, fontSize: 22, color: '#FFD700', fontFamily: 'default', position: 'center', align: 'center', borderWidth: 0, borderColor: '#FFD700', borderStyle: 'solid', background: 'transparent' },
  validity: { show: true, fontSize: 11, color: '#ffffff', fontFamily: 'default', position: 'bottom', align: 'center', borderWidth: 0, borderColor: '#FFD700', borderStyle: 'solid', background: 'transparent' },
  time: { show: true, fontSize: 11, color: '#ffffff', fontFamily: 'default', position: 'bottom', align: 'center', borderWidth: 0, borderColor: '#FFD700', borderStyle: 'solid', background: 'transparent' },
  data: { show: true, fontSize: 11, color: '#ffffff', fontFamily: 'default', position: 'bottom', align: 'center', borderWidth: 0, borderColor: '#FFD700', borderStyle: 'solid', background: 'transparent' },
  price: { show: true, fontSize: 11, color: '#ffffff', fontFamily: 'default', position: 'bottom', align: 'center', borderWidth: 0, borderColor: '#FFD700', borderStyle: 'solid', background: 'transparent' },
  distributor: { show: true, fontSize: 10, color: '#e0e0e0', fontFamily: 'default', position: 'bottom', align: 'center', borderWidth: 0, borderColor: '#FFD700', borderStyle: 'solid', background: 'transparent' },
  offer: { show: true, fontSize: 11, color: '#ffffff', fontFamily: 'default', position: 'bottom', align: 'center', borderWidth: 0, borderColor: '#FFD700', borderStyle: 'solid', background: 'transparent' },
  recharge: { show: true, fontSize: 10, color: '#ffffff', fontFamily: 'default', position: 'right', align: 'center', borderWidth: 0, borderColor: '#FFD700', borderStyle: 'solid', background: 'transparent' },
  customMessage: { show: false, fontSize: 12, color: '#FFD700', fontFamily: 'default', position: 'bottom', align: 'center', borderWidth: 1, borderColor: '#FFD700', borderStyle: 'solid', background: 'transparent' },
  warning: { show: true, fontSize: 10, color: '#e0e0e0', fontFamily: 'default', position: 'bottom', align: 'center', borderWidth: 0, borderColor: '#FFD700', borderStyle: 'solid', background: 'transparent' },
};

const CARD_DESIGN_TEMPLATES = [
  { id: 'plain-paper', name: 'ورق نقي', note: 'عادي مبسط · أبيض نقي وحبر أسود', category: 'plain-simple', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'plain', cardShape: 'rectangle', borderWidth: 1, borderColor: '#d1d5db', accent: '#111827', textColor: '#111827', fontFamily: 'naskh' },
  { id: 'plain-ink', name: 'حبر كلاسيكي', note: 'عادي مبسط · تباين أحادي للطباعة', category: 'plain-simple', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'plain', cardShape: 'rectangle', borderWidth: 1, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'system' },
  { id: 'plain-blueprint', name: 'شبكة هندسية', note: 'عادي مبسط · تقسيمات وخطوط سوداء', category: 'plain-simple', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'plain', cardShape: 'rectangle', borderWidth: 2, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'sans' },
  { id: 'plain-gold-frame', name: 'الإطار الملكي الأحادي', note: 'عادي فاخر · إطار وزخرفة بالأبيض والأسود', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'kufi' },
  { id: 'plain-noir', name: 'أسود ملكي', note: 'عادي فاخر · حبر أسود على ورق أبيض', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'shadow', cardShape: 'rectangle', borderWidth: 2, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'serif' },
  { id: 'plain-heritage', name: 'تراث عربي', note: 'عادي فاخر · زخارف عربية أحادية اللون', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#4b5563', accent: '#111827', textColor: '#111827', fontFamily: 'naskh' },
  { id: 'color-ocean', name: 'محيط هادئ', note: 'ملون مبسط · أزرق وتركواز', category: 'color-simple', cardStyle: 'three-color', colorScheme: 'blue-green', cardEffect: 'gradient', cardShape: 'rectangle', borderWidth: 1, borderColor: '#67e8f9', accent: '#67e8f9', textColor: '#ffffff', fontFamily: 'sans' },
  { id: 'color-sky', name: 'سماء صافية', note: 'ملون مبسط · أبيض وأزرق', category: 'color-simple', cardStyle: 'three-color', colorScheme: 'white-blue', cardEffect: 'gradient', cardShape: 'rectangle', borderWidth: 1, borderColor: '#60a5fa', accent: '#2563eb', textColor: '#172033', fontFamily: 'system' },
  { id: 'color-emerald', name: 'زمرد منعش', note: 'ملون مبسط · أخضر متوازن', category: 'color-simple', cardStyle: 'three-color', colorScheme: 'green-gold', cardEffect: 'gradient', cardShape: 'rectangle', borderWidth: 2, borderColor: '#a3e635', accent: '#d9f99d', textColor: '#ffffff', fontFamily: 'arabic' },
  { id: 'color-royal', name: 'الأزرق الملكي', note: 'ملون فاخر · أزرق عميق وذهب', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'blue-gold', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#f7d77a', accent: '#f7d77a', textColor: '#fffaf0', fontFamily: 'kufi' },
  { id: 'color-midnight', name: 'ليل وذهب', note: 'ملون فاخر · أسود وذهبي متوهج', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'black-gold', cardEffect: 'glow', cardShape: 'rectangle', borderWidth: 3, borderColor: '#facc15', accent: '#facc15', textColor: '#fff7d6', fontFamily: 'serif' },
  { id: 'color-amethyst', name: 'جمشت فضي', note: 'ملون فاخر · بنفسجي وفضي', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'purple-silver', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 2, borderColor: '#d8b4fe', accent: '#e9d5ff', textColor: '#ffffff', fontFamily: 'arabic' },
  { id: 'plain-ledger', name: 'سجل هندسي', note: 'عادي مبسط · شبكة معلومات دقيقة', category: 'plain-simple', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'plain', cardShape: 'rectangle', borderWidth: 2, borderColor: '#374151', accent: '#374151', textColor: '#111827', fontFamily: 'sans' },
  { id: 'plain-stamp', name: 'ختم أصيل', note: 'عادي مبسط · طابع مطبوع كلاسيكي', category: 'plain-simple', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'shadow', cardShape: 'rectangle', borderWidth: 2, borderColor: '#4b5563', accent: '#4b5563', textColor: '#111827', fontFamily: 'serif' },
  { id: 'plain-arch', name: 'قوس عربي', note: 'عادي فاخر · إطار معماري وزخرفة', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'kufi' },
  { id: 'plain-seal', name: 'الختم الفضي', note: 'عادي فاخر · توازن ومساحات راقية', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'shadow', cardShape: 'rectangle', borderWidth: 3, borderColor: '#6b7280', accent: '#374151', textColor: '#111827', fontFamily: 'naskh' },
  { id: 'color-lagoon', name: 'بحيرة استوائية', note: 'ملون مبسط · تركواز وأزرق بحري', category: 'color-simple', cardStyle: 'three-color', colorScheme: 'blue-green', cardEffect: 'gradient', cardShape: 'rectangle', borderWidth: 2, borderColor: '#5eead4', accent: '#5eead4', textColor: '#ffffff', fontFamily: 'sans' },
  { id: 'color-citrus', name: 'حمضيات', note: 'ملون مبسط · أخضر وذهبي مشرق', category: 'color-simple', cardStyle: 'three-color', colorScheme: 'green-gold', cardEffect: 'gradient', cardShape: 'rectangle', borderWidth: 2, borderColor: '#facc15', accent: '#facc15', textColor: '#ffffff', fontFamily: 'arabic' },
  { id: 'color-obsidian', name: 'سبج ملكي', note: 'ملون فاخر · فحمي ونحاس مصقول', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'black-gold', cardEffect: 'glow', cardShape: 'rectangle', borderWidth: 3, borderColor: '#d6ad55', accent: '#d6ad55', textColor: '#fff7e6', fontFamily: 'kufi' },
  { id: 'color-sapphire', name: 'ياقوت أزرق', note: 'ملون فاخر · أزرق ياقوتي وفضة', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'blue-gold', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#cbd5e1', accent: '#bfdbfe', textColor: '#ffffff', fontFamily: 'serif' },
  { id: 'color-firestorm', name: 'لهيب جساس', note: 'ملون فاخر · أحمر متوهج وتدرج ناري', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'firestorm', cardEffect: 'glow', cardShape: 'rectangle', borderWidth: 3, borderColor: '#ff6b35', accent: '#ffd166', textColor: '#fffaf0', fontFamily: 'kufi' },
  { id: 'color-neon-spectrum', name: 'طيف نيون', note: 'ملون فاخر · بنفسجي وأزرق بتوهج مضيء', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'neon-spectrum', cardEffect: 'glow', cardShape: 'rectangle', borderWidth: 2, borderColor: '#70fff0', accent: '#70fff0', textColor: '#ffffff', fontFamily: 'sans' },
  { id: 'color-aurora', name: 'الشفق القطبي', note: 'ملون فاخر · مزيج زمردي وبنفسجي', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'aurora', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#67e8f9', accent: '#a7f3d0', textColor: '#ffffff', fontFamily: 'arabic' },
  { id: 'color-royal-stripes', name: 'خطوط ملكية', note: 'ملون فاخر · شرائط هندسية أزرق وذهب', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'royal-stripes', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#f7d77a', accent: '#f7d77a', textColor: '#ffffff', fontFamily: 'kufi' },
  { id: 'color-cobalt-band', name: 'كوبالت جساس', note: 'ملون فاخر · شريط أزرق عميق وهوية ذهبية', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'blue-gold', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#f7d77a', accent: '#f7d77a', textColor: '#ffffff', fontFamily: 'kufi', textStyles: { network: { color: '#ffffff', background: '#071b3a' } } },
  { id: 'plain-double-engrave', name: 'النقش المزدوج', note: 'عادي فاخر · إطاران أسودان ونقش كلاسيكي', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 4, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'serif' },
  { id: 'plain-architect', name: 'هندسة جساس', note: 'عادي فاخر · تقسيم معماري وخطوط دقيقة', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'shadow', cardShape: 'rectangle', borderWidth: 2, borderColor: '#374151', accent: '#111827', textColor: '#111827', fontFamily: 'kufi' },
  { id: 'plain-black-band', name: 'الشريط الأسود', note: 'عادي فاخر · اسم الشبكة بحبر أبيض فوق شريط أسود', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'plain', cardShape: 'rectangle', borderWidth: 2, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'kufi', textStyles: { network: { color: '#ffffff', background: '#111827' } } },
  { id: 'plain-editorial', name: 'تحرير صحفي', note: 'عادي فاخر · عنوان قوي ومساحات بيضاء وخطوط فاصلة', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'shadow', cardShape: 'rectangle', borderWidth: 2, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'serif' },
  { id: 'plain-layout-right', name: 'التوازن الجانبي', note: 'عادي مبسط · البيانات يسار والرقم يمين واسم الشبكة أسفل', category: 'plain-simple', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'plain', cardShape: 'rectangle', borderWidth: 2, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'system' },
  { id: 'plain-layout-top', name: 'سجل علوي', note: 'عادي مبسط · رقم الكرت والبيانات في تقسيم علوي', category: 'plain-simple', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'shadow', cardShape: 'rectangle', borderWidth: 1, borderColor: '#6b7280', accent: '#111827', textColor: '#111827', fontFamily: 'mono' },
  { id: 'plain-layout-column', name: 'عمود المعلومات', note: 'عادي فاخر · رقم كبير يسار وبيانات مرتبة يمين', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'kufi' },
  { id: 'plain-layout-footer', name: 'توقيع سفلي', note: 'عادي فاخر · اسم الشبكة في شريط سفلي مستقل', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'shadow', cardShape: 'rectangle', borderWidth: 2, borderColor: '#374151', accent: '#111827', textColor: '#111827', fontFamily: 'serif' },
  { id: 'color-layout-right', name: 'تقسيم يمين ويسار', note: 'ملون مبسط · اسم الشبكة والرقم يمين وباقي التفاصيل يسار', category: 'color-simple', cardStyle: 'three-color', colorScheme: 'blue-green', cardEffect: 'gradient', cardShape: 'rectangle', borderWidth: 2, borderColor: '#67e8f9', accent: '#67e8f9', textColor: '#ffffff', fontFamily: 'sans' },
  { id: 'color-layout-bottom', name: 'هوية سفلية', note: 'ملون مبسط · اسم الشبكة في قاعدة ملونة والبيانات بالأعلى', category: 'color-simple', cardStyle: 'three-color', colorScheme: 'white-blue', cardEffect: 'gradient', cardShape: 'rectangle', borderWidth: 2, borderColor: '#2563eb', accent: '#2563eb', textColor: '#172033', fontFamily: 'system' },
  { id: 'color-layout-split', name: 'المحور الملكي', note: 'ملون فاخر · رقم الكرت في عمود مستقل وبيانات في العمود المقابل', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'blue-gold', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#f7d77a', accent: '#f7d77a', textColor: '#ffffff', fontFamily: 'kufi' },
  { id: 'color-layout-brand', name: 'توقيع الهوية', note: 'ملون فاخر · اسم الشبكة في شريط سفلي عريض', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'black-gold', cardEffect: 'glow', cardShape: 'rectangle', borderWidth: 3, borderColor: '#d6ad55', accent: '#d6ad55', textColor: '#fff7e6', fontFamily: 'serif' }
] as const


const CARD_TEMPLATE_DECORATION_CSS = `
[data-template-id] { isolation:isolate; }
[data-template-id]::before,[data-template-id]::after { content:""; position:absolute; pointer-events:none; z-index:0; }
[data-template-id^="plain-"]::before { inset:7px; border:1px solid rgba(17,24,39,.42); }
[data-template-id^="plain-"]::after { inset:0; opacity:.8; }
[data-template-id="plain-double-engrave"]::before { inset:7px; border:3px double #111827; box-shadow:inset 0 0 0 4px #fff, inset 0 0 0 5px #6b7280; }
[data-template-id="plain-double-engrave"]::after { background:linear-gradient(90deg,#111827 0 3px,transparent 3px calc(100% - 3px),#111827 calc(100% - 3px)),linear-gradient(#111827 0 3px,transparent 3px calc(100% - 3px),#111827 calc(100% - 3px)); inset:0; }
[data-template-id="plain-architect"]::before { inset:9px; border:1px solid #374151; background:linear-gradient(135deg,transparent 0 18px,#111827 18px 20px,transparent 20px),linear-gradient(315deg,transparent 0 18px,#111827 18px 20px,transparent 20px); }
[data-template-id="plain-architect"]::after { top:0; bottom:0; left:0; width:9px; background:repeating-linear-gradient(180deg,#111827 0 5px,#fff 5px 10px); }
[data-template-id="plain-heritage"]::before { inset:8px; border:2px dashed #4b5563; border-radius:13px; }
[data-template-id="plain-heritage"]::after { top:0; left:0; right:0; height:7px; background:repeating-linear-gradient(90deg,#111827 0 8px,#fff 8px 13px,#6b7280 13px 16px,#fff 16px 22px); }
[data-template-id="plain-arch"]::before { inset:8px; border:2px solid #111827; border-radius:38px 38px 8px 8px; }
[data-template-id="plain-arch"]::after { top:0; left:25%; right:25%; height:8px; border-bottom:2px solid #111827; border-radius:0 0 50% 50%; }
[data-template-id="plain-seal"]::before { inset:6px; border:1px solid #9ca3af; box-shadow:inset 0 0 0 3px #fff,inset 0 0 0 4px #6b7280; }
[data-template-id="plain-seal"]::after { top:0; right:0; width:30%; height:7px; background:linear-gradient(90deg,transparent,#9ca3af,transparent); }
[data-template-id="plain-editorial"]::before { top:8px; bottom:8px; left:9px; width:6px; background:#111827; box-shadow:5px 0 0 #d1d5db; }
[data-template-id="plain-editorial"]::after { top:8px; right:9px; width:24%; height:6px; background:repeating-linear-gradient(90deg,#111827 0 5px,#fff 5px 9px); }
[data-template-id="plain-stamp"]::before { inset:8px; border:2px dotted #4b5563; border-radius:5px; }
[data-template-id="plain-stamp"]::after { top:0; right:0; width:22px; height:22px; border-left:2px solid #111827; border-bottom:2px solid #111827; }
[data-template-id="plain-blueprint"]::before { inset:7px; border:1px solid #111827; background:linear-gradient(90deg,transparent 49.7%,rgba(17,24,39,.13) 50%,transparent 50.3%),linear-gradient(transparent 49.7%,rgba(17,24,39,.13) 50%,transparent 50.3%); }
[data-template-id="plain-ledger"]::before { inset:8px; border:1px solid #374151; background:repeating-linear-gradient(0deg,transparent 0 17px,rgba(17,24,39,.08) 17px 18px); }
[data-template-id="plain-black-band"] > div[style*="grid-area: header"] > div:first-child { background:#111827 !important; border:0 !important; border-radius:3px !important; padding:12px 16px !important; }
[data-template-id="plain-black-band"] > div[style*="grid-area: header"] > div:first-child > div { color:#fff !important; }
[data-template-id="plain-black-band"] > div[style*="grid-area: header"] > div:first-child h3 { color:#fff !important; }
[data-template-id="color-cobalt-band"]::before { inset:7px; border:2px solid #f7d77a; box-shadow:inset 0 0 0 4px rgba(255,255,255,.13); }
[data-template-id="color-cobalt-band"]::after { top:0; left:0; width:10px; bottom:0; background:linear-gradient(180deg,#f7d77a,#174ea6,#f7d77a); }
[data-template-id="color-ocean"]::before { inset:8px; border:1px solid rgba(103,232,249,.85); border-radius:16px; }
[data-template-id="color-ocean"]::after { top:0; left:0; width:36%; height:7px; background:linear-gradient(90deg,#67e8f9,transparent); }
[data-template-id="color-sky"]::before { inset:8px; border:2px solid rgba(255,255,255,.85); border-radius:4px; }
[data-template-id="color-sky"]::after { right:0; top:0; width:34%; height:7px; background:#2563eb; }
[data-template-id="color-emerald"]::before { inset:8px; border:2px solid #d9f99d; border-radius:18px 4px 18px 4px; }
[data-template-id="color-emerald"]::after { top:0; right:0; width:24%; height:100%; background:linear-gradient(90deg,transparent,rgba(217,249,157,.12)); }
[data-template-id="color-lagoon"]::before { inset:8px; border:2px solid #5eead4; border-radius:24px; }
[data-template-id="color-lagoon"]::after { bottom:0; left:0; right:0; height:7px; background:linear-gradient(90deg,#5eead4,#2563eb,#5eead4); }
[data-template-id="color-citrus"]::before { inset:8px; border:2px dashed #facc15; border-radius:8px; }
[data-template-id="color-citrus"]::after { top:0; right:0; width:8px; bottom:0; background:repeating-linear-gradient(180deg,#facc15 0 8px,#16a34a 8px 16px); }
[data-template-id="color-royal"]::before,[data-template-id="color-sapphire"]::before { inset:7px; border:2px solid rgba(247,215,122,.9); box-shadow:inset 0 0 0 3px rgba(255,255,255,.16); }
[data-template-id="color-royal"]::after { top:0; left:0; right:0; height:6px; background:linear-gradient(90deg,transparent,#f7d77a,transparent); }
[data-template-id="color-midnight"]::before,[data-template-id="color-obsidian"]::before { inset:8px; border:2px solid #d6ad55; box-shadow:inset 0 0 18px rgba(214,173,85,.2); }
[data-template-id="color-midnight"]::after { top:0; left:0; width:38%; height:100%; background:linear-gradient(115deg,rgba(250,204,21,.2),transparent 70%); }
[data-template-id="color-obsidian"]::after { bottom:0; left:0; right:0; height:8px; background:linear-gradient(90deg,#d6ad55,transparent,#d6ad55); }
[data-template-id="color-amethyst"]::before { inset:8px; border:2px solid #d8b4fe; border-radius:20px 4px 20px 4px; }
[data-template-id="color-amethyst"]::after { top:0; right:0; width:34%; height:100%; background:linear-gradient(180deg,rgba(216,180,254,.28),transparent); }
[data-template-id="color-firestorm"]::before { inset:7px; border:2px solid #ff6b35; box-shadow:inset 0 0 20px rgba(255,107,53,.25); }
[data-template-id="color-firestorm"]::after { top:0; left:0; right:0; height:10px; background:linear-gradient(90deg,#ff6b35,#ffd166,#ff2d2d); }
[data-template-id="color-neon-spectrum"]::before { inset:8px; border:2px solid #70fff0; box-shadow:inset 0 0 16px rgba(112,255,240,.4),0 0 12px rgba(112,255,240,.35); }
[data-template-id="color-neon-spectrum"]::after { top:0; right:0; bottom:0; width:7px; background:linear-gradient(180deg,#70fff0,#a78bfa,#70fff0); }
[data-template-id="color-aurora"]::before { inset:8px; border:2px solid #a7f3d0; border-radius:22px; }
[data-template-id="color-aurora"]::after { top:0; left:0; right:0; height:100%; background:linear-gradient(110deg,rgba(167,243,208,.16),transparent 45%,rgba(181,107,216,.2)); }
[data-template-id="color-royal-stripes"]::before { inset:7px; border:2px solid #f7d77a; }
[data-template-id="color-royal-stripes"]::after { top:0; right:0; bottom:0; width:12px; background:repeating-linear-gradient(180deg,#f7d77a 0 7px,#174ea6 7px 14px,#07152f 14px 21px); }

/* Distinct professional template systems: each ID owns a visible layout signature. */
[data-template-id="plain-paper"]::before{inset:5px;border:1px solid #9ca3af;border-radius:10px;box-shadow:inset 0 0 0 3px #fff,inset 0 0 0 4px #d1d5db}
[data-template-id="plain-paper"]::after{left:0;top:0;bottom:0;width:7px;background:linear-gradient(180deg,#111827 0 25%,#9ca3af 25% 50%,#fff 50% 75%,#111827 75%)}
[data-template-id="plain-ink"]::before{inset:6px;border:2px solid #111827;border-radius:2px;box-shadow:inset 0 0 0 3px #fff,inset 0 0 0 4px #111827}
[data-template-id="plain-ink"]::after{right:0;top:0;bottom:0;width:12px;background:repeating-linear-gradient(180deg,#111827 0 8px,#fff 8px 12px)}
[data-template-id="plain-gold-frame"]::before{inset:6px;border:4px double #111827;border-radius:14px;box-shadow:inset 0 0 0 3px #fff,inset 0 0 0 4px #6b7280}
[data-template-id="plain-gold-frame"]::after{inset:0;background:linear-gradient(135deg,transparent 0 16px,#111827 16px 18px,transparent 18px calc(100% - 18px),#111827 calc(100% - 18px) calc(100% - 16px),transparent calc(100% - 16px))}
[data-template-id="plain-noir"]::before{inset:0;border:8px solid #111827;border-right-width:18px;border-radius:0;box-shadow:inset 0 0 0 2px #fff}
[data-template-id="plain-noir"]::after{top:0;left:0;width:36%;height:8px;background:#111827}
[data-template-id="plain-black-band"] > div[style*="grid-area: header"] > div:first-child{background:#111827!important;border:0!important;border-radius:2px!important;padding:11px 14px!important;box-shadow:0 3px 0 #6b7280!important}
[data-template-id="plain-black-band"] > div[style*="grid-area: header"] > div:first-child :is(div,h3){color:#fff!important}
[data-template-id="plain-black-band"]::before{inset:6px;border:1px solid #111827}
[data-template-id="plain-black-band"]::after{left:0;top:0;bottom:0;width:8px;background:#111827}
[data-template-id="plain-editorial"]::before{inset:6px;border:1px solid #111827;border-left:7px solid #111827}
[data-template-id="plain-editorial"]::after{right:7px;top:7px;width:22%;height:5px;background:repeating-linear-gradient(90deg,#111827 0 5px,#fff 5px 8px)}
[data-template-id="plain-arch"]::before{inset:7px;border:2px solid #111827;border-radius:40px 40px 5px 5px}
[data-template-id="plain-arch"]::after{left:35%;right:35%;top:0;height:12px;border-bottom:2px solid #111827;border-radius:0 0 50% 50%}
[data-template-id="plain-heritage"]::before{inset:7px;border:3px double #111827;border-radius:12px}
[data-template-id="plain-heritage"]::after{inset:0;background:repeating-linear-gradient(45deg,transparent 0 11px,rgba(17,24,39,.16) 11px 12px,transparent 12px 22px);mask:linear-gradient(#000,transparent 28%,transparent 72%,#000)}
[data-template-id="plain-seal"]::before{inset:8px;border:1px solid #6b7280;border-radius:18px;box-shadow:inset 0 0 0 3px #fff,inset 0 0 0 4px #9ca3af}
[data-template-id="plain-seal"]::after{right:12px;top:12px;width:28px;height:28px;border:2px solid #111827;border-radius:50%;box-shadow:inset 0 0 0 4px #fff,inset 0 0 0 5px #9ca3af}
[data-template-id="plain-double-engrave"]::before{inset:6px;border:4px double #111827;border-radius:4px;box-shadow:inset 0 0 0 4px #fff,inset 0 0 0 5px #6b7280}
[data-template-id="plain-architect"]::before{inset:7px;border:1px solid #111827;background:linear-gradient(135deg,transparent 0 22px,#111827 22px 24px,transparent 24px),linear-gradient(315deg,transparent 0 22px,#111827 22px 24px,transparent 24px)}
[data-template-id="plain-architect"]::after{left:0;top:0;bottom:0;width:10px;background:repeating-linear-gradient(180deg,#111827 0 5px,#fff 5px 10px)}
[data-template-id="plain-blueprint"]::before{inset:6px;border:2px solid #111827;background:linear-gradient(90deg,transparent 49.5%,rgba(17,24,39,.17) 50%,transparent 50.5%),linear-gradient(transparent 49.5%,rgba(17,24,39,.17) 50%,transparent 50.5%)}
[data-template-id="plain-ledger"]::before{inset:7px;border:1px solid #374151;background:repeating-linear-gradient(0deg,transparent 0 13px,rgba(17,24,39,.15) 13px 14px)}
[data-template-id="plain-stamp"]::before{inset:8px;border:2px dotted #111827;border-radius:5px}
[data-template-id="plain-stamp"]::after{left:0;top:0;width:30px;height:8px;background:#111827;box-shadow:0 8px 0 #9ca3af}
[data-template-id^="color-"]::before{inset:6px;border:2px solid rgba(255,255,255,.72);pointer-events:none}
[data-template-id="color-ocean"]::before{border-radius:18px;border-color:#67e8f9;box-shadow:inset 0 0 0 3px rgba(4,47,70,.25)}
[data-template-id="color-ocean"]::after{left:0;top:0;bottom:0;width:9px;background:linear-gradient(180deg,#67e8f9,#0e7490,#164e63)}
[data-template-id="color-sky"]::before{inset:6px;border:2px solid #fff;border-radius:3px;box-shadow:inset 0 0 0 4px rgba(37,99,235,.5)}
[data-template-id="color-sky"]::after{right:0;top:0;width:34%;height:8px;background:#2563eb}
[data-template-id="color-emerald"]::before{border:3px double #d9f99d;border-radius:20px 4px 20px 4px}
[data-template-id="color-emerald"]::after{left:0;top:0;bottom:0;width:12px;background:linear-gradient(180deg,#d9f99d,#16a34a,#064e3b)}
[data-template-id="color-lagoon"]::before{border:2px solid #5eead4;border-radius:26px}
[data-template-id="color-lagoon"]::after{left:0;right:0;bottom:0;height:9px;background:linear-gradient(90deg,#5eead4,#2563eb,#5eead4)}
[data-template-id="color-citrus"]::before{border:2px dashed #fde047;border-radius:5px}
[data-template-id="color-citrus"]::after{right:0;top:0;bottom:0;width:12px;background:repeating-linear-gradient(180deg,#fde047 0 8px,#16a34a 8px 16px,#fff 16px 19px)}
[data-template-id="color-royal"]::before{inset:5px;border:3px double #f7d77a;box-shadow:inset 0 0 0 3px rgba(255,255,255,.15)}
[data-template-id="color-royal"]::after{left:0;right:0;top:0;height:7px;background:linear-gradient(90deg,transparent,#f7d77a,transparent)}
[data-template-id="color-midnight"]::before{inset:6px;border:2px solid #d6ad55;box-shadow:inset 0 0 20px rgba(214,173,85,.3)}
[data-template-id="color-midnight"]::after{left:0;top:0;bottom:0;width:10px;background:linear-gradient(180deg,#f7d77a,#8b6a28,#f7d77a)}
[data-template-id="color-amethyst"]::before{border:2px solid #e9d5ff;border-radius:22px 4px 22px 4px}
[data-template-id="color-amethyst"]::after{right:0;top:0;bottom:0;width:9px;background:linear-gradient(180deg,#e9d5ff,#9333ea,#4c1d95)}
[data-template-id="color-obsidian"]::before{inset:6px;border:3px double #d6ad55;box-shadow:inset 0 0 16px rgba(214,173,85,.2)}
[data-template-id="color-obsidian"]::after{left:0;right:0;bottom:0;height:8px;background:linear-gradient(90deg,#d6ad55,transparent,#d6ad55)}
[data-template-id="color-sapphire"]::before{border:2px solid #bfdbfe;box-shadow:inset 0 0 0 4px rgba(255,255,255,.12)}
[data-template-id="color-sapphire"]::after{left:0;top:0;bottom:0;width:8px;background:linear-gradient(180deg,#bfdbfe,#1d4ed8,#172554)}
[data-template-id="color-firestorm"]::before{border:2px solid #fed7aa;box-shadow:inset 0 0 22px rgba(255,107,53,.24)}
[data-template-id="color-firestorm"]::after{left:0;right:0;top:0;height:9px;background:linear-gradient(90deg,#7f1d1d,#ff6b35,#ffd166,#ff2d2d)}
[data-template-id="color-neon-spectrum"]::before{border:2px solid #70fff0;box-shadow:inset 0 0 16px rgba(112,255,240,.4),0 0 12px rgba(112,255,240,.35)}
[data-template-id="color-neon-spectrum"]::after{right:0;top:0;bottom:0;width:8px;background:linear-gradient(180deg,#70fff0,#a78bfa,#70fff0)}
[data-template-id="color-aurora"]::before{border:2px solid #a7f3d0;border-radius:22px}
[data-template-id="color-aurora"]::after{left:0;right:0;bottom:0;height:12px;background:linear-gradient(90deg,#a7f3d0,transparent,#b56bd8)}
[data-template-id="color-royal-stripes"]::before{border:2px solid #f7d77a}
[data-template-id="color-royal-stripes"]::after{right:0;top:0;bottom:0;width:14px;background:repeating-linear-gradient(180deg,#f7d77a 0 7px,#174ea6 7px 14px,#07152f 14px 21px)}
[data-template-id="color-cobalt-band"]::before{inset:6px;border:2px solid #f7d77a;box-shadow:inset 0 0 0 4px rgba(255,255,255,.14)}
[data-template-id="color-cobalt-band"]::after{left:0;top:0;bottom:0;width:12px;background:linear-gradient(180deg,#f7d77a,#174ea6,#07152f,#f7d77a)}

/* Distinct composition layouts: not just a recolor of the same card. */
[data-template-id="plain-layout-right"],[data-template-id="color-layout-right"]{grid-template-columns:minmax(0,1.12fr) minmax(0,.88fr)!important;grid-template-areas:"info username" "info username" "header header"!important;grid-template-rows:1fr 1fr auto!important;gap:5px!important}
[data-template-id="plain-layout-right"]>div[style*="grid-area: header"],[data-template-id="color-layout-right"]>div[style*="grid-area: header"]{grid-area: header!important;flex-direction:row-reverse!important}
[data-template-id="plain-layout-right"]>div[style*="grid-area: username"],[data-template-id="color-layout-right"]>div[style*="grid-area: username"]{grid-area: username!important;display:flex!important;flex-direction:column!important;justify-content:center!important;min-height:100%!important;border-radius:4px 16px 4px 16px!important}
[data-template-id="plain-layout-right"]>div[style*="grid-area: info"],[data-template-id="color-layout-right"]>div[style*="grid-area: info"]{grid-area: info!important;grid-template-columns:1fr!important;align-content:center!important}
[data-template-id="plain-layout-right"]>div[style*="grid-area: username"]>div:last-child,[data-template-id="color-layout-right"]>div[style*="grid-area: username"]>div:last-child{font-size:clamp(17px,5vw,25px)!important;letter-spacing:2px!important}
[data-template-id="plain-layout-top"]{grid-template-columns:1fr 1fr!important;grid-template-areas:"username info" "username info" "header header"!important;grid-template-rows:1fr 1fr auto!important}
[data-template-id="plain-layout-top"]>div[style*="grid-area: header"]{grid-area: header!important}
[data-template-id="plain-layout-top"]>div[style*="grid-area: username"]{grid-area: username!important;display:flex!important;flex-direction:column!important;justify-content:center!important;border:2px solid #111827!important;border-radius:2px!important}
[data-template-id="plain-layout-top"]>div[style*="grid-area: info"]{grid-area: info!important;grid-template-columns:1fr 1fr!important}
[data-template-id="plain-layout-column"]{grid-template-columns:minmax(0,.92fr) minmax(0,1.08fr)!important;grid-template-areas:"username info" "username info" "header header"!important;grid-template-rows:1fr 1fr auto!important;gap:7px!important}
[data-template-id="plain-layout-column"]>div[style*="grid-area: username"]{grid-area: username!important;display:flex!important;flex-direction:column!important;justify-content:center!important;border:3px double #111827!important;border-radius:0!important}
[data-template-id="plain-layout-column"]>div[style*="grid-area: username"]>div:last-child{font-size:clamp(18px,5vw,27px)!important;letter-spacing:1px!important}
[data-template-id="plain-layout-column"]>div[style*="grid-area: info"]{grid-area: info!important;grid-template-columns:1fr!important;align-content:center!important}
[data-template-id="plain-layout-column"]>div[style*="grid-area: header"]{grid-area: header!important}
[data-template-id="plain-layout-footer"],[data-template-id="color-layout-bottom"],[data-template-id="color-layout-brand"]{grid-template-columns:1fr 1fr!important;grid-template-areas:"username info" "username info" "header header"!important;grid-template-rows:1fr 1fr auto!important}
[data-template-id="plain-layout-footer"]>div[style*="grid-area: username"],[data-template-id="color-layout-bottom"]>div[style*="grid-area: username"],[data-template-id="color-layout-brand"]>div[style*="grid-area: username"]{grid-area: username!important;display:flex!important;flex-direction:column!important;justify-content:center!important}
[data-template-id="plain-layout-footer"]>div[style*="grid-area: info"],[data-template-id="color-layout-bottom"]>div[style*="grid-area: info"],[data-template-id="color-layout-brand"]>div[style*="grid-area: info"]{grid-area: info!important;grid-template-columns:1fr 1fr!important;align-content:center!important}
[data-template-id="plain-layout-footer"]>div[style*="grid-area: header"],[data-template-id="color-layout-bottom"]>div[style*="grid-area: header"],[data-template-id="color-layout-brand"]>div[style*="grid-area: header"]{grid-area: header!important;flex-direction:row!important}
[data-template-id="plain-layout-footer"]>div[style*="grid-area: header"]>div:first-child{background:#111827!important;border-radius:0!important;padding:7px!important}
[data-template-id="plain-layout-footer"]>div[style*="grid-area: header"]>div:first-child :is(div,h3){color:#fff!important}
[data-template-id="color-layout-bottom"]>div[style*="grid-area: header"]>div:first-child,[data-template-id="color-layout-brand"]>div[style*="grid-area: header"]>div:first-child{border-radius:4px 4px 15px 15px!important;padding:8px!important}
[data-template-id="color-layout-split"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"info username" "info username" "header header"!important;grid-template-rows:1fr 1fr auto!important;gap:6px!important}
[data-template-id="color-layout-split"]>div[style*="grid-area: username"]{grid-area: username!important;display:flex!important;flex-direction:column!important;justify-content:center!important;border-radius:16px 4px 16px 4px!important;background:rgba(3,17,42,.42)!important}
[data-template-id="color-layout-split"]>div[style*="grid-area: username"]>div:last-child{font-size:clamp(18px,5vw,27px)!important;letter-spacing:2px!important}
[data-template-id="color-layout-split"]>div[style*="grid-area: info"]{grid-area: info!important;grid-template-columns:1fr!important;align-content:center!important}
[data-template-id="color-layout-split"]>div[style*="grid-area: header"]{grid-area: header!important;flex-direction:row-reverse!important}
[data-template-id^="plain-layout-"]{font-family:"Noto Kufi Arabic",Tahoma,Arial,sans-serif!important;background:#fff!important;color:#111827!important}
[data-template-id^="color-layout-"]{font-family:"Noto Kufi Arabic",Tahoma,Arial,sans-serif!important}
[data-template-id^="plain-layout-"]>div[style*="grid-area: info"]>div{border-radius:2px!important;border:1px solid #9ca3af!important;background:#f8fafc!important}
[data-template-id^="color-layout-"]>div[style*="grid-area: info"]>div{border-radius:5px!important}
[data-template-id^="plain-layout-"]>div[style*="grid-area: info"]>div>div:first-child{font-weight:800!important;font-size:10px!important}
[data-template-id^="color-layout-"]>div[style*="grid-area: info"]>div>div:first-child{font-weight:800!important}
[data-template-id^="plain-layout-"]::before,[data-template-id^="color-layout-"]::before{content:"";position:absolute;inset:5px;border:2px solid currentColor;opacity:.65;pointer-events:none;z-index:0}
[data-template-id="plain-layout-right"]::after{content:"";position:absolute;right:0;top:0;bottom:0;width:6px;background:#111827;z-index:0}
[data-template-id="plain-layout-top"]::after{content:"";position:absolute;left:0;right:0;top:0;height:5px;background:repeating-linear-gradient(90deg,#111827 0 16px,#fff 16px 20px);z-index:0}
[data-template-id="plain-layout-column"]::after{content:"";position:absolute;left:0;top:0;bottom:0;width:8px;background:linear-gradient(180deg,#111827,#9ca3af,#111827);z-index:0}
[data-template-id="plain-layout-footer"]::after{content:"";position:absolute;left:0;right:0;bottom:0;height:6px;background:repeating-linear-gradient(90deg,#111827 0 12px,#fff 12px 16px);z-index:0}
[data-template-id="color-layout-right"]::after{content:"";position:absolute;right:0;top:0;bottom:0;width:8px;background:linear-gradient(180deg,#67e8f9,#1d4ed8,#67e8f9);z-index:0}
[data-template-id="color-layout-bottom"]::after{content:"";position:absolute;left:0;right:0;bottom:0;height:8px;background:linear-gradient(90deg,#f7d77a,#2563eb,#67e8f9);z-index:0}
[data-template-id="color-layout-split"]::after{content:"";position:absolute;left:50%;top:8px;bottom:8px;width:2px;background:linear-gradient(180deg,transparent,#f7d77a,transparent);z-index:0}
[data-template-id="color-layout-brand"]::after{content:"";position:absolute;left:0;right:0;bottom:0;height:8px;background:linear-gradient(90deg,#d6ad55,#0f172a,#d6ad55);z-index:0}

/* Layout repair v2: remove phantom footer row and use only real card regions. */
[data-template-id="plain-layout-right"],[data-template-id="color-layout-right"]{
 grid-template-columns:minmax(0,1.12fr) minmax(0,.88fr)!important;
 grid-template-areas:"info username" "header header"!important;
 grid-template-rows:minmax(0,1fr) auto!important;
 align-items:stretch!important;
}
[data-template-id="plain-layout-top"],[data-template-id="plain-layout-column"],[data-template-id="plain-layout-footer"],[data-template-id="color-layout-bottom"],[data-template-id="color-layout-brand"]{
 grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;
 grid-template-areas:"username info" "header header"!important;
 grid-template-rows:minmax(0,1fr) auto!important;
 align-items:stretch!important;
}
[data-template-id="color-layout-split"]{
 grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;
 grid-template-areas:"info username" "header header"!important;
 grid-template-rows:minmax(0,1fr) auto!important;
 align-items:stretch!important;
}
[data-template-id="plain-layout-right"]>div[style*="grid-area: username"],[data-template-id="color-layout-right"]>div[style*="grid-area: username"],
[data-template-id="plain-layout-top"]>div[style*="grid-area: username"],[data-template-id="plain-layout-column"]>div[style*="grid-area: username"],
[data-template-id="plain-layout-footer"]>div[style*="grid-area: username"],[data-template-id="color-layout-bottom"]>div[style*="grid-area: username"],
[data-template-id="color-layout-brand"]>div[style*="grid-area: username"],[data-template-id="color-layout-split"]>div[style*="grid-area: username"]{
 min-width:0!important;min-height:0!important;height:100%!important;align-self:stretch!important;box-sizing:border-box!important;
}
[data-template-id="plain-layout-right"]>div[style*="grid-area: info"],[data-template-id="color-layout-right"]>div[style*="grid-area: info"],
[data-template-id="plain-layout-top"]>div[style*="grid-area: info"],[data-template-id="plain-layout-column"]>div[style*="grid-area: info"],
[data-template-id="plain-layout-footer"]>div[style*="grid-area: info"],[data-template-id="color-layout-bottom"]>div[style*="grid-area: info"],
[data-template-id="color-layout-brand"]>div[style*="grid-area: info"],[data-template-id="color-layout-split"]>div[style*="grid-area: info"]{
 min-width:0!important;min-height:0!important;align-self:stretch!important;align-content:center!important;box-sizing:border-box!important;
}
[data-template-id="plain-layout-right"]>div[style*="grid-area: header"],[data-template-id="color-layout-right"]>div[style*="grid-area: header"],
[data-template-id="plain-layout-top"]>div[style*="grid-area: header"],[data-template-id="plain-layout-column"]>div[style*="grid-area: header"],
[data-template-id="plain-layout-footer"]>div[style*="grid-area: header"],[data-template-id="color-layout-bottom"]>div[style*="grid-area: header"],
[data-template-id="color-layout-brand"]>div[style*="grid-area: header"],[data-template-id="color-layout-split"]>div[style*="grid-area: header"]{
 min-width:0!important;align-self:stretch!important;margin:0!important;
}
[data-template-id^="plain-layout-"]{background:#fff!important;color:#111827!important}
[data-template-id^="plain-layout-"]>div[style*="grid-area: username"]{background:#fff!important;color:#111827!important;border-color:#111827!important}
[data-template-id^="plain-layout-"]>div[style*="grid-area: info"]>div{background:#fff!important;border-color:#9ca3af!important;color:#111827!important;box-shadow:none!important}
[data-template-id^="plain-layout-"]>div[style*="grid-area: header"]>div:first-child{background:#fff!important;color:#111827!important}
[data-template-id^="plain-layout-"]>div[style*="grid-area: header"]>div:first-child :is(div,h3){color:#111827!important}

/* JASSAS template engine: real content reflow, shared by live preview and PDF. */
[data-template-layout="classic"]{grid-template-columns:minmax(0,1fr) minmax(0,1.15fr)!important;grid-template-areas:"network network" "username info"!important;grid-template-rows:auto minmax(0,1fr)!important}
[data-template-layout="classic"]>div[style*="grid-area: header"]{display:contents!important}
[data-template-layout="classic"]>div[style*="grid-area: header"]>div:first-child{grid-area:network!important}
[data-template-layout="classic"]>div[style*="grid-area: header"]>div:nth-child(2){grid-area:qr!important}
[data-template-layout="split-banner"]{grid-template-columns:minmax(0,1fr) minmax(0,.82fr)!important;grid-template-areas:"network qr" "username info"!important;grid-template-rows:auto minmax(0,1fr)!important}
[data-template-layout="split-banner"]>div[style*="grid-area: header"]{display:contents!important}
[data-template-layout="split-banner"]>div[style*="grid-area: header"]>div:first-child{grid-area:network!important}
[data-template-layout="split-banner"]>div[style*="grid-area: header"]>div:nth-child(2){grid-area:qr!important}
[data-template-layout="right-number"]{grid-template-columns:minmax(0,1.12fr) minmax(0,.88fr)!important;grid-template-areas:"info username" "info qr" "network network"!important;grid-template-rows:minmax(0,1fr) minmax(0,.7fr) auto!important}
[data-template-layout="right-number"]>div[style*="grid-area: header"]{display:contents!important}
[data-template-layout="right-number"]>div[style*="grid-area: header"]>div:first-child{grid-area:network!important;flex-direction:row!important}
[data-template-layout="right-number"]>div[style*="grid-area: header"]>div:nth-child(2){grid-area:qr!important;justify-self:center!important;align-self:center!important}
[data-template-layout="network-footer"]{grid-template-columns:minmax(0,1.12fr) minmax(0,.88fr)!important;grid-template-areas:"info username" "info qr" "network network"!important;grid-template-rows:minmax(0,1fr) minmax(0,.65fr) auto!important}
[data-template-layout="network-footer"]>div[style*="grid-area: header"]{display:contents!important}
[data-template-layout="network-footer"]>div[style*="grid-area: header"]>div:first-child{grid-area:network!important;background:transparent!important;border:0!important;border-top:2px solid currentColor!important;border-radius:0!important;padding:5px 8px 0!important;margin:0!important;box-shadow:none!important}
[data-template-layout="network-footer"]>div[style*="grid-area: header"]>div:nth-child(2){grid-area:qr!important;justify-self:center!important;align-self:center!important}
[data-template-layout="top-code"]{grid-template-columns:minmax(0,.72fr) minmax(0,1.28fr)!important;grid-template-areas:"qr network" "username username" "info info"!important;grid-template-rows:auto auto minmax(0,1fr)!important}
[data-template-layout="top-code"]>div[style*="grid-area: header"]{display:contents!important}
[data-template-layout="top-code"]>div[style*="grid-area: header"]>div:first-child{grid-area:network!important}
[data-template-layout="top-code"]>div[style*="grid-area: header"]>div:nth-child(2){grid-area:qr!important;justify-self:start!important}
[data-template-layout="vertical-info"]{grid-template-columns:minmax(0,.78fr) minmax(0,1.22fr)!important;grid-template-areas:"qr info" "username info" "network network"!important;grid-template-rows:minmax(0,.75fr) minmax(0,.75fr) auto!important}
[data-template-layout="vertical-info"]>div[style*="grid-area: header"]{display:contents!important}
[data-template-layout="vertical-info"]>div[style*="grid-area: header"]>div:first-child{grid-area:network!important}
[data-template-layout="vertical-info"]>div[style*="grid-area: header"]>div:nth-child(2){grid-area:qr!important;justify-self:center!important;align-self:center!important}
[data-template-layout="ticket"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"network network" "username username" "qr info"!important;grid-template-rows:auto auto minmax(0,1fr)!important}
[data-template-layout="ticket"]>div[style*="grid-area: header"]{display:contents!important}
[data-template-layout="ticket"]>div[style*="grid-area: header"]>div:first-child{grid-area:network!important;border-bottom:2px dashed currentColor!important;border-radius:0!important;background:transparent!important;box-shadow:none!important}
[data-template-layout="ticket"]>div[style*="grid-area: header"]>div:nth-child(2){grid-area:qr!important;justify-self:start!important;align-self:center!important}
[data-template-layout="brand-footer"]{grid-template-columns:minmax(0,.82fr) minmax(0,1.18fr)!important;grid-template-areas:"username info" "qr info" "network network"!important;grid-template-rows:minmax(0,.8fr) minmax(0,.6fr) auto!important}
[data-template-layout="brand-footer"]>div[style*="grid-area: header"]{display:contents!important}
[data-template-layout="brand-footer"]>div[style*="grid-area: header"]>div:first-child{grid-area:network!important;background:linear-gradient(90deg,#071b3a,#174ea6)!important;color:#fff!important;border-radius:0!important;margin:0!important;padding:6px!important}
[data-template-layout="brand-footer"]>div[style*="grid-area: header"]>div:first-child :is(div,h3){color:#fff!important}
[data-template-layout="brand-footer"]>div[style*="grid-area: header"]>div:nth-child(2){grid-area:qr!important;justify-self:center!important}
[data-template-layout] > div[style*="grid-area: username"]{min-width:0!important;min-height:0!important;align-self:stretch!important;display:flex!important;flex-direction:column!important;justify-content:center!important;box-sizing:border-box!important}
[data-template-layout] > div[style*="grid-area: info"]{min-width:0!important;min-height:0!important;align-self:stretch!important;align-content:center!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;box-sizing:border-box!important}
[data-template-layout] > div[style*="grid-area: info"]>div{min-width:0!important;min-height:0!important;display:flex!important;flex-direction:column!important;justify-content:center!important;overflow:hidden!important;padding:5px 4px!important}
[data-template-layout] > div[style*="grid-area: username"]>div:last-child{overflow-wrap:anywhere!important;word-break:break-word!important;letter-spacing:1px!important}
[data-template-layout] > div[style*="grid-area: header"]>div:nth-child(2){max-width:100%!important}
[data-template-layout] svg{max-width:100%!important;height:auto}
[data-template-layout^=""]::before{pointer-events:none}
[data-template-id^="plain-"]{background:#fff!important;color:#111827!important}
[data-template-id^="plain-"]>div[style*="grid-area: username"]{background:#fff!important;color:#111827!important;border:2px solid #111827!important;border-radius:3px!important}
[data-template-id^="plain-"]>div[style*="grid-area: info"]>div{background:#fff!important;color:#111827!important;border:1px solid #9ca3af!important;border-radius:2px!important;box-shadow:none!important}
[data-template-id^="plain-"]>div[style*="grid-area: header"]>div:first-child{color:#111827!important}
[data-template-id^="plain-"]>div[style*="grid-area: header"]>div:first-child :is(div,h3){color:#111827!important}
[data-template-id="plain-black-band"]>div[style*="grid-area: header"]>div:first-child,[data-template-id="plain-editorial"]>div[style*="grid-area: header"]>div:first-child{background:#111827!important;color:#fff!important;padding:6px!important}
[data-template-id="plain-black-band"]>div[style*="grid-area: header"]>div:first-child :is(div,h3),[data-template-id="plain-editorial"]>div[style*="grid-area: header"]>div:first-child :is(div,h3){color:#fff!important}
[data-template-id="plain-ink"]>div[style*="grid-area: username"]{border:3px double #111827!important;border-radius:0!important}
[data-template-id="plain-ledger"]>div[style*="grid-area: info"]>div{border-left:3px solid #111827!important;border-radius:0!important}
[data-template-id="plain-stamp"]>div[style*="grid-area: username"]{border:3px double #111827!important;border-radius:50% 4px 50% 4px!important}
[data-template-id="plain-arch"]>div[style*="grid-area: username"]{border-radius:36px 36px 4px 4px!important;border:2px solid #111827!important}
[data-template-id="color-ocean"]>div[style*="grid-area: username"],[data-template-id="color-sapphire"]>div[style*="grid-area: username"]{border-radius:22px 4px 22px 4px!important;border:2px solid #67e8f9!important}
[data-template-id="color-midnight"]>div[style*="grid-area: username"],[data-template-id="color-obsidian"]>div[style*="grid-area: username"]{background:rgba(2,6,23,.72)!important;border:2px solid #d6ad55!important;border-radius:0!important}
[data-template-id="color-firestorm"]>div[style*="grid-area: username"]{border:2px solid #ffb21c!important;border-radius:16px 3px 16px 3px!important}
[data-template-id="color-neon-spectrum"]>div[style*="grid-area: username"]{border:2px solid #70fff0!important;box-shadow:0 0 12px #70fff055!important}
`

const getTemplateCategoryLabel = (category: unknown) => {
  const labels: Record<string, string> = {
    'plain-simple': 'عادي مبسط',
    'plain-luxury': 'عادي فاخر',
    'color-simple': 'ملون مبسط',
    'color-luxury': 'ملون فاخر',
  }
  const key = String(category ?? '')
  return labels[key] || key
}

const sanitizeTextStyles = (value: unknown) => {
  const input = value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, any>
    : {};

  const positions = ['top', 'bottom', 'left', 'right', 'center'];
  const aligns = ['right', 'center', 'left'];
  const borders = ['solid', 'dashed', 'dotted'];
  const fonts = ['default', 'arabic', 'mono', 'serif', 'sans', 'kufi', 'naskh', 'system'];

  const safeColor = (v: unknown, fallback: string) =>
    typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;

  const safeSize = (v: unknown, fallback: number) => {
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(40, Math.max(8, n)) : fallback;
  };

  return Object.fromEntries(
    Object.entries(DEFAULT_TEXT_STYLES).map(([key, defaults]) => {
      const item = input[key] && typeof input[key] === 'object' && !Array.isArray(input[key])
        ? input[key]
        : {};

      return [key, {
        show: typeof item.show === 'boolean' ? item.show : defaults.show,
        fontSize: safeSize(item.fontSize, defaults.fontSize),
        color: safeColor(item.color, defaults.color),
        fontFamily: fonts.includes(item.fontFamily) ? item.fontFamily : defaults.fontFamily,
        position: positions.includes(item.position) ? item.position : defaults.position,
        align: aligns.includes(item.align) ? item.align : defaults.align,
        borderWidth: Number.isFinite(Number(item.borderWidth))
          ? Math.min(6, Math.max(0, Number(item.borderWidth)))
          : defaults.borderWidth,
        borderColor: safeColor(item.borderColor, defaults.borderColor),
        borderStyle: borders.includes(item.borderStyle) ? item.borderStyle : defaults.borderStyle,
        background: item.background === 'transparent'
          ? 'transparent'
          : safeColor(item.background, defaults.background),
      }];
    })
  ) as typeof DEFAULT_TEXT_STYLES;
};

const normalizeTextStylesForCardStyle = (value: unknown, cardStyle: string) => {
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {}
  const safe = sanitizeTextStyles(value)
  return Object.fromEntries(Object.entries(safe).map(([key, config]) => {
    const source = raw[key] && typeof raw[key] === 'object' ? raw[key] : {}
    if (cardStyle === 'plain') {
      const networkBand = key === 'network' && source.background === '#111827'
      return [key, { ...config, color: networkBand ? '#ffffff' : '#111827', borderColor: '#9ca3af', background: networkBand ? '#111827' : config.background === 'transparent' ? 'transparent' : '#f3f4f6' }]
    }
    if (cardStyle === 'three-color') return [key, {
      ...config,
      color: typeof source.color === 'string' && /^#[0-9a-f]{6}$/i.test(source.color) ? source.color : '#172033',
      borderColor: typeof source.borderColor === 'string' && /^#[0-9a-f]{6}$/i.test(source.borderColor) ? source.borderColor : '#9ca3af',
    }]
    return [key, config]
  })) as typeof DEFAULT_TEXT_STYLES
};

type StudioIconName =
  | 'network' | 'number' | 'clock' | 'wallet' | 'text' | 'palette' | 'type'
  | 'printer' | 'history' | 'user' | 'check' | 'data' | 'coin' | 'package'
  | 'image' | 'sparkles' | 'phone' | 'frame' | 'ruler' | 'zap' | 'file' | 'layers'

const STUDIO_ICON_BY_GLYPH: Record<string, StudioIconName> = {
  '◎': 'network', '№': 'number', '◷': 'clock', '◴': 'clock', '▤': 'wallet',
  'Aa': 'text', '◈': 'palette', 'T': 'type', '▣': 'printer', '◫': 'history',
  '◉': 'user', '✓': 'check', '▦': 'data', '¤': 'coin', '▧': 'image',
  '✧': 'sparkles', '▭': 'phone', '⌁': 'ruler', 'ϟ': 'zap', '♛': 'layers',
  '✦': 'sparkles',
}

const STUDIO_ICON_PATHS: Record<StudioIconName, string> = {
  network: 'M12 2a10 10 0 1 0 0 20a10 10 0 0 0 0-20 M2 12h20 M12 2a15 15 0 0 1 0 20 M12 2a15 15 0 0 0 0 20',
  number: 'M10 3L8 21 M16 3l-2 18 M4 9h16 M3 15h16',
  clock: 'M12 8v4l3 2 M22 12a10 10 0 1 1-20 0a10 10 0 0 1 20 0',
  wallet: 'M3 6.5A2.5 2.5 0 0 1 5.5 4H20v16H5.5A2.5 2.5 0 0 1 3 17.5z M3 8h17 M16 13h4',
  text: 'M4 7V4h16v3 M12 4v16 M8 20h8',
  palette: 'M12 3a9 9 0 1 0 0 18h1.2a2 2 0 0 0 1.5-3.3a1.8 1.8 0 0 1 1.4-3h1A4.9 4.9 0 0 0 12 3z M7.5 10h.01 M10 7.5h.01 M14 7.5h.01 M16.5 10h.01',
  type: 'M4 20L12 4l8 16 M7 14h10',
  printer: 'M6 9V3h12v6 M6 18H4V9h16v9h-2 M8 14h8v7H8z',
  history: 'M3 12a9 9 0 1 0 2.6-6.4L3 8 M3 3v5h5 M12 7v5l3 2',
  user: 'M12 12a4 4 0 1 0 0-8a4 4 0 0 0 0 8 M4 21c.8-4 3.5-6 8-6s7.2 2 8 6',
  check: 'M5 12l4 4L19 6',
  data: 'M4 5c0-3 16-3 16 0v14c0 3-16 3-16 0z M4 5c0 3 16 3 16 0 M4 12c0 3 16 3 16 0',
  coin: 'M12 2v20 M17 5H9a3 3 0 0 0 0 6h6a3 3 0 0 1 0 6H6',
  package: 'M3 7l9-4 9 4-9 4z M3 7v10l9 4 9-4V7 M12 11v10',
  image: 'M4 4h16v16H4z M8 10a2 2 0 1 0 0-4a2 2 0 0 0 0 4 M4 16l5-5 4 4 3-3 4 4',
  sparkles: 'M12 3l1.5 5.5L19 10l-5.5 1.5L12 17l-1.5-5.5L5 10l5.5-1.5z M19 15l.7 2.3L22 18l-2.3.7L19 21l-.7-2.3L16 18l2.3-.7z',
  phone: 'M7 2h10v20H7z M10 18h4',
  frame: 'M4 4h16v16H4z M8 8h8v8H8z',
  ruler: 'M3 7l4-4 14 14-4 4z M7 7l2 2 M11 11l2 2 M15 15l2 2',
  zap: 'M13 2L4 13h7l-1 9 10-12h-7z',
  file: 'M6 3h9l5 5v13H6z M14 3v6h6',
  layers: 'M12 3l9 5-9 5-9-5z M3 12l9 5 9-5 M3 16l9 5 9-5',
}

function StudioIcon({ name, size = 18 }: { name: StudioIconName; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      focusable="false"
    >
      <path d={STUDIO_ICON_PATHS[name]} />
    </svg>
  )
}

type InputRowProps = { label: string; children: ReactNode; icon?: string; fieldId?: string; activeField: string }

function InputRow({ label, children, icon = '', fieldId = '', activeField }: InputRowProps) {
  return (
    <div
      id={fieldId ? `studio-field-${fieldId}` : undefined}
      className="print-cards-row"
      data-field={fieldId || undefined}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        marginBottom: '12px',
        padding: '12px 15px',
        background: activeField === fieldId ? 'rgba(0,255,255,0.15)' : 'rgba(0,0,0,0.3)',
        borderRadius: '12px',
        border: activeField === fieldId ? '2px solid #FFD700' : '1px solid rgba(124,58,237,0.30)',
        transition: 'all 0.3s ease',
        boxShadow: activeField === fieldId ? '0 0 20px rgba(124,58,237,0.45)' : 'none'
      }}
    >
      <div style={{ flex: 1, display: 'flex', alignItems: 'center', gap: '8px' }}>
        {children}
      </div>
      <div style={{ color: activeField === fieldId ? '#FFD700' : '#e2e8f0', fontWeight: 'bold', fontSize: '14px', whiteSpace: 'nowrap', display: 'flex', alignItems: 'center', gap: '6px', minWidth: '120px', justifyContent: 'flex-end' }}>
        {icon && <span className="studio-row-icon"><StudioIcon name={STUDIO_ICON_BY_GLYPH[icon] || 'sparkles'} size={16} /></span>}
        {label}
      </div>
    </div>
  )
}
export default function PrintCardsPage() {
  const router = useRouter()
  const [user, setUser] = useState<any>(null)
  const [printedCards, setPrintedCards] = useState<any[]>([])
  const [batchPrintSnapshot, setBatchPrintSnapshot] = useState<any>(null)
  const [showConfirm, setShowConfirm] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [printRetryAvailable, setPrintRetryAvailable] = useState(false)
  const [batchIdempotencyKey, setBatchIdempotencyKey] = useState<string | null>(null)
  const [batchHistory, setBatchHistory] = useState<any[]>([])
  const [historyQuery, setHistoryQuery] = useState('')
  const [historyLoading, setHistoryLoading] = useState(false)
  const [historyError, setHistoryError] = useState('')
  const [restoringBatchId, setRestoringBatchId] = useState<string | null>(null)
  const [restoredBatchId, setRestoredBatchId] = useState<string | null>(null)
  const [activeField, setActiveField] = useState('')
  const [selectedTextStyleKey, setSelectedTextStyleKey] = useState('network')
  const [activeStudioSection, setActiveStudioSection] = useState('identity')
  const [activeToolPanel, setActiveToolPanel] = useState<'numbers' | 'typography' | 'dimensions' | null>(null)
  const [studioEntry, setStudioEntry] = useState<'choose' | 'workspace'>('choose')
  const [studioTask, setStudioTask] = useState<'design' | 'print'>('design')
  const [activeDesignTemplate, setActiveDesignTemplate] = useState('plain-paper')
  const [templateCategory, setTemplateCategory] = useState('plain-simple')
  const templateSwipeStartX = useRef<number | null>(null)
  const [customTemplates, setCustomTemplates] = useState<any[]>([])
  const [customTemplateName, setCustomTemplateName] = useState('')
  const [customTemplateQuery, setCustomTemplateQuery] = useState('')
  const filteredCustomTemplates = useMemo(() => {
    const query = customTemplateQuery.trim().toLocaleLowerCase()
    if (!query) return customTemplates
    return customTemplates.filter((template) => `${template.name ?? ''} ${template.category ?? ''} ${getTemplateCategoryLabel(template.category)}`.toLocaleLowerCase().includes(query))
  }, [customTemplates, customTemplateQuery])
  const filteredBatchHistory = useMemo(() => {
    const query = historyQuery.trim().toLocaleLowerCase()
    if (!query) return batchHistory
    return batchHistory.filter((batch) => {
      const id = String(batch.id ?? '').toLocaleLowerCase()
      const count = String(Number(batch.card_count) || 0)
      const date = batch.created_at ? new Date(batch.created_at).toLocaleString('ar').toLocaleLowerCase() : ''
      return id.includes(query) || count.includes(query) || date.includes(query)
    })
  }, [batchHistory, historyQuery])
  const historyCardsTotal = useMemo(
    () => batchHistory.reduce((total, batch) => total + (Number(batch.card_count) || 0), 0),
    [batchHistory]
  )
  const [cardsCountDraft, setCardsCountDraft] = useState('100')
  const [colsCountDraft, setColsCountDraft] = useState('3')
  const previewRef = useRef<HTMLDivElement>(null)

  const [formData, setFormData] = useState({
    profile: 'DEFAULT',
    customMessage: '',
    textStyles: DEFAULT_TEXT_STYLES,
    validity: '1',
    validityType: 'no-expiry',
    userDuration: '1',
    userDurationType: 'no-expiry',
    dataPackage: 'unlimited',
    dataAmount: '1',
    dataUnit: 'GB',
    networkName: 'Jassas Net',
    cardTime: '1',
    cardTimeType: 'hour',
    cardPrice: '500',
    distributor: '',
    usernameColor: '#111827',
    usernameLength: 8,
    usernamePrefix: '86',
    cardsCount: 100,
    colsCount: 3,
    paperSize: 'A4',
    paperOrientation: 'portrait',
    paperMarginMm: 10,
    cardGapMm: 3,
    cardStyle: 'plain',
    templateId: 'plain-paper',
    cardBackgroundImage: '',
    cardEffect: 'plain',
    colorScheme: 'white-blue',
    cardShape: 'rectangle',
    enableQR: true,
    qrSize: 55,
    rechargeText: '',
    specialOffer: '',
    networkFontSize: 20,
    cardNumberFontSize: 22,
    infoFontSize: 12,
    labelFontSize: 10,
    networkColor: '#111827',
    cardNumberColor: '#111827',
    infoColor: '#111827',
    labelColor: '#4b5563',
    borderWidth: 2,
    borderStyle: 'solid',
    borderColor: '#111827',
    fontFamily: 'default'
  })

  const sheetLayout = useMemo(() => getPrintSheetLayout(formData), [formData.paperSize, formData.paperOrientation, formData.paperMarginMm, formData.cardGapMm, formData.colsCount, formData.cardShape])
  const estimatedSheetPages = Math.max(1, Math.ceil((Number(formData.cardsCount) || 1) / sheetLayout.cardsPerPage))

  const selectedTextStyle =
    (formData.textStyles as any)?.[selectedTextStyleKey] ||
    (DEFAULT_TEXT_STYLES as any)[selectedTextStyleKey]

  const changeTemplateCategory = (category: string) => {
    const isPlain = category.startsWith('plain-')
    const nextStyle = isPlain ? 'plain' : category === 'color-simple' ? 'three-color' : 'colored'
    const nextEffect = category === 'plain-simple' ? 'plain' : category === 'plain-luxury' ? '3d' : category === 'color-simple' ? 'gradient' : '3d'
    setTemplateCategory(category)
    setActiveDesignTemplate('')
    setFormData((current) => ({
      ...current, templateId: '', cardStyle: nextStyle,
      colorScheme: isPlain ? 'white-blue' : category === 'color-simple' ? 'blue-green' : 'blue-gold',
      cardEffect: nextEffect, cardShape: 'rectangle', cardBackgroundImage: isPlain ? '' : current.cardBackgroundImage,
      usernameColor: isPlain ? '#111827' : '#FFD700',
      networkColor: isPlain ? '#111827' : '#172033',
      cardNumberColor: isPlain ? '#111827' : '#172033',
      infoColor: isPlain ? '#111827' : '#172033',
      labelColor: isPlain ? '#4b5563' : '#374151',
      borderColor: isPlain ? '#111827' : '#2563eb',
      textStyles: normalizeTextStylesForCardStyle(isPlain ? { ...current.textStyles, network: { ...current.textStyles.network, background: 'transparent', color: '#111827' } } : undefined, nextStyle),
    }))
  }

  const studioSectionSteps = [
    { id: 'identity', label: 'الهوية', icon: '◎', target: 'studio-field-profile' },
    { id: 'numbers', label: 'الأرقام', icon: '№', target: 'studio-field-prefix' },
    { id: 'duration', label: 'الصلاحية', icon: '◷', target: 'studio-field-validity' },
    { id: 'time', label: 'الوقت والسعر', icon: '▤', target: 'studio-field-cardTime' },
    { id: 'content', label: 'النصوص', icon: 'Aa', target: 'studio-field-customMessage' },
    { id: 'design', label: 'التصميم', icon: '◈', target: 'studio-section-design' },
    { id: 'print', label: 'الطباعة', icon: '▣', target: 'studio-field-count' },
    { id: 'history', label: 'السجل', icon: '◫', target: 'batch-history-heading' },
  ] as const

  const goToStudioStep = (stepId: string) => {
    const step = studioSectionSteps.find((item) => item.id === stepId)
    if (!step) return
    setActiveStudioSection(step.id)
    window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        document.getElementById(step.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
      })
    })
  }



  useEffect(() => {
    let mounted = true

    const loadUser = async () => {
      const supabase = createClient()

      const { data, error } = await supabase.auth.getUser()

      if (!mounted) return

      if (error || !data.user) {
        window.location.href = '/login'
        return
      }

      const metadata = data.user.user_metadata || {}

      setUser({
        id: data.user.id,
        fullName:
          metadata.full_name ||
          data.user.email?.split('@')[0] ||
          'المستخدم',
        email: data.user.email || '',
      })
    }

    loadUser()

    return () => {
      mounted = false
    }
  }, [])

  useEffect(() => {
    const sections = [
      ['identity', 'studio-field-profile'],
      ['numbers', 'studio-field-prefix'],
      ['duration', 'studio-field-validity'],
      ['time', 'studio-field-cardTime'],
      ['content', 'studio-field-customMessage'],
      ['design', 'studio-section-design'],
      ['print', 'studio-field-count'],
      ['history', 'batch-history-heading'],
    ] as const

    if (typeof IntersectionObserver === 'undefined') return

    const visibleSections = new Map<string, number>()
    const observer = new IntersectionObserver((entries) => {
      for (const entry of entries) {
        const sectionId = sections.find(([, targetId]) => targetId === entry.target.id)?.[0]
        if (!sectionId) continue

        if (entry.isIntersecting) {
          visibleSections.set(sectionId, entry.intersectionRatio)
        } else {
          visibleSections.delete(sectionId)
        }
      }

      const activeSection = [...visibleSections.entries()]
        .sort((a, b) => b[1] - a[1])[0]?.[0]

      if (activeSection) setActiveStudioSection(activeSection)
    }, {
      root: null,
      rootMargin: '-18% 0px -62% 0px',
      threshold: [0, 0.1, 0.25, 0.5],
    })

    sections.forEach(([, targetId]) => {
      const target = document.getElementById(targetId)
      if (target) observer.observe(target)
    })

    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    if (!user) return

    let mounted = true

    const loadHistory = async () => {
      setHistoryLoading(true)
      setHistoryError('')

      try {
        const response = await fetch('/api/print-cards', {
          method: 'GET',
          cache: 'no-store',
        })
        const result = await response.json().catch(() => null)

        if (!response.ok || result?.success !== true) {
          throw new Error(result?.message || 'تعذر تحميل سجل الدفعات.')
        }

        if (mounted) {
          setBatchHistory(Array.isArray(result.batches) ? result.batches : [])
        }
      } catch (error) {
        if (mounted) {
          setHistoryError(
            error instanceof Error ? error.message : 'حدث خطأ أثناء تحميل السجل.'
          )
        }
      } finally {
        if (mounted) setHistoryLoading(false)
      }
    }

    void loadHistory()

    return () => {
      mounted = false
    }
  }, [user])


  const currentTemplateCategory = templateCategory

  const createDesignSnapshot = (source: typeof formData) => ({
    templateId: source.templateId,
    cardStyle: source.cardStyle,
    colorScheme: source.colorScheme,
    cardEffect: source.cardEffect,
    cardShape: source.cardShape,
    borderWidth: source.borderWidth,
    borderStyle: source.borderStyle,
    borderColor: source.borderColor,
    fontFamily: source.fontFamily,
    usernameColor: source.usernameColor,
    networkFontSize: source.networkFontSize,
    cardNumberFontSize: source.cardNumberFontSize,
    infoFontSize: source.infoFontSize,
    labelFontSize: source.labelFontSize,
    networkColor: source.networkColor,
    cardNumberColor: source.cardNumberColor,
    infoColor: source.infoColor,
    labelColor: source.labelColor,
    textStyles: source.textStyles,
  })

  const applyDesignSnapshot = (design: any, templateId: string, categoryOverride?: string) => {
    if (!design || typeof design !== 'object' || Array.isArray(design)) return
    const allowedStyles = ['plain', 'luxury', 'three-color', 'colored']
    const resolvedCategory = categoryOverride || templateCategory
    const isMonochromeCategory = resolvedCategory.startsWith('plain-')
    const isSavedTemplate = templateId.startsWith('saved:')
    const resolvedCardStyle = isMonochromeCategory
      ? 'plain'
      : resolvedCategory === 'color-simple'
        ? 'three-color'
        : resolvedCategory === 'color-luxury'
          ? 'colored'
          : (allowedStyles.includes(design.cardStyle) ? design.cardStyle : 'colored')
    const allowedSchemes = Object.keys(colorSchemes)
    const allowedEffects = ['plain', 'gradient', '3d', 'shadow', 'glow']
    const allowedFonts = Object.keys(fontFamilies)
    const isHex = (value: unknown): value is string =>
      typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
    const resolvedScheme = isMonochromeCategory
      ? 'white-blue'
      : allowedSchemes.includes(design.colorScheme) ? design.colorScheme : 'blue-gold'
    const schemeText = (colorSchemes as any)[resolvedScheme]?.text
    const templateTextColor = isMonochromeCategory
      ? '#111827'
      : resolvedCardStyle === 'three-color'
        ? '#172033'
        : isHex(design.textColor) ? design.textColor : isHex(schemeText) ? schemeText : '#ffffff'
    const templateAccent = isMonochromeCategory
      ? '#111827'
      : isHex(design.accent) ? design.accent
        : isHex(design.borderColor) ? design.borderColor
          : (colorSchemes as any)[resolvedScheme]?.accent || '#d6ad55'
    setFormData((current) => {
      const normalizedStyles = normalizeTextStylesForCardStyle(design.textStyles, resolvedCardStyle)
      const resolvedTextStyles = (design.textStyles
        ? normalizedStyles
        : Object.fromEntries(Object.entries(normalizedStyles).map(([key, value]) => [
            key,
            { ...value, color: templateTextColor, borderColor: templateAccent }
          ]))) as typeof DEFAULT_TEXT_STYLES
      return {
        ...current,
        templateId,
        cardStyle: resolvedCardStyle,
        colorScheme: resolvedScheme,
        cardEffect: isMonochromeCategory
          ? (['plain', '3d', 'shadow'].includes(design.cardEffect) ? design.cardEffect : resolvedCategory === 'plain-luxury' ? '3d' : 'plain')
          : allowedEffects.includes(design.cardEffect) ? design.cardEffect : 'gradient',
        cardShape: isSavedTemplate && ['rectangle', 'square'].includes(design.cardShape) ? design.cardShape : 'rectangle',
        borderWidth: Number.isFinite(Number(design.borderWidth)) ? Math.min(8, Math.max(1, Number(design.borderWidth))) : current.borderWidth,
        borderStyle: ['solid', 'dashed', 'dotted'].includes(design.borderStyle) ? design.borderStyle : 'solid',
        borderColor: isMonochromeCategory ? '#111827' : templateAccent,
        fontFamily: allowedFonts.includes(design.fontFamily) ? design.fontFamily : current.fontFamily,
        usernameColor: templateTextColor,
        networkColor: templateTextColor,
        cardNumberColor: templateTextColor,
        infoColor: templateTextColor,
        labelColor: isMonochromeCategory ? '#4b5563' : resolvedCardStyle === 'three-color' ? '#334155' : '#e5e7eb',
        networkFontSize: Number.isFinite(Number(design.networkFontSize)) ? Math.min(40, Math.max(8, Number(design.networkFontSize))) : current.networkFontSize,
        cardNumberFontSize: Number.isFinite(Number(design.cardNumberFontSize)) ? Math.min(40, Math.max(8, Number(design.cardNumberFontSize))) : current.cardNumberFontSize,
        infoFontSize: Number.isFinite(Number(design.infoFontSize)) ? Math.min(30, Math.max(8, Number(design.infoFontSize))) : current.infoFontSize,
        labelFontSize: Number.isFinite(Number(design.labelFontSize)) ? Math.min(24, Math.max(8, Number(design.labelFontSize))) : current.labelFontSize,
        textStyles: resolvedTextStyles,
        cardBackgroundImage: typeof design.cardBackgroundImage === 'string' ? design.cardBackgroundImage : '',
      }
    })
    setTemplateCategory(resolvedCategory)
    setActiveDesignTemplate(templateId)
    setActiveField('cardStyle')
  }

  useEffect(() => {
    if (!user?.id) return
    let active = true
    const loadCustomTemplates = async () => {
      const supabase = createClient()
      const { data, error } = await supabase
        .from('card_design_templates')
        .select('id,name,category,design,created_at,updated_at')
        .eq('user_id', user.id)
        .order('updated_at', { ascending: false })
      if (!active) return
      if (error) {
        console.error('Card template library load failed:', error)
        return
      }
      setCustomTemplates(Array.isArray(data) ? data : [])
    }
    void loadCustomTemplates()
    return () => { active = false }
  }, [user?.id])

  const saveCustomTemplate = async () => {
    const name = customTemplateName.trim()
    if (!user?.id) { alert('انتهت جلسة الدخول. سجّل الدخول ثم حاول مجدداً.'); return }
    if (name.length < 2 || name.length > 48) { alert('اكتب اسماً للقالب بين حرفين و48 حرفاً.'); return }
    if (customTemplates.length >= 12) { alert('وصلت إلى الحد الأقصى: 12 قالباً مخصصاً. احذف قالباً قديماً أولاً.'); return }
    const supabase = createClient()
    const { data, error } = await supabase
      .from('card_design_templates')
      .insert({ user_id: user.id, name, category: currentTemplateCategory, design: createDesignSnapshot(formData) })
      .select('id,name,category,design,created_at,updated_at')
      .single()
    if (error) {
      alert(error.message.includes('CARD_TEMPLATE_LIMIT_REACHED')
        ? 'وصلت إلى الحد الأقصى: 12 قالباً مخصصاً.'
        : 'تعذر حفظ القالب. تحقق من الاتصال ثم حاول مرة أخرى.')
      return
    }
    setCustomTemplates((items) => [data, ...items])
    setCustomTemplateName('')
    alert('تم حفظ القالب في مكتبتك الخاصة.')
  }

  const renameCustomTemplate = async (template: any) => {
    const nextName = window.prompt('اسم القالب الجديد', template.name)?.trim()
    if (!nextName || nextName === template.name) return
    if (nextName.length < 2 || nextName.length > 48) { alert('الاسم يجب أن يكون بين حرفين و48 حرفاً.'); return }
    const supabase = createClient()
    const { data, error } = await supabase.from('card_design_templates')
      .update({ name: nextName }).eq('id', template.id).eq('user_id', user.id)
      .select('id,name,category,design,created_at,updated_at').single()
    if (error) { alert('تعذر تعديل اسم القالب.'); return }
    setCustomTemplates((items) => items.map((item) => item.id === template.id ? data : item))
  }

  const duplicateCustomTemplate = async (template: any) => {
    if (!user?.id) { alert('انتهت جلسة الدخول. سجّل الدخول ثم حاول مجدداً.'); return }
    if (customTemplates.length >= 12) { alert('وصلت إلى الحد الأقصى: 12 قالباً. احذف قالباً قديماً أولاً.'); return }
    const baseName = String(template.name || 'قالب')
    const existingNames = new Set(customTemplates.map((item) => String(item.name || '').trim().toLocaleLowerCase()))
    let copyName = ''
    for (let version = 1; version <= 12; version++) {
      const suffix = version === 1 ? ' - نسخة' : ' - نسخة ' + version
      const candidate = baseName.slice(0, 48 - suffix.length) + suffix
      if (!existingNames.has(candidate.toLocaleLowerCase())) {
        copyName = candidate
        break
      }
    }
    if (!copyName) { alert('تعذر إنشاء اسم فريد للنسخة. أعد المحاولة.'); return }
    const supabase = createClient()
    const { data, error } = await supabase
      .from('card_design_templates')
      .insert({ user_id: user.id, name: copyName, category: template.category, design: template.design })
      .select('id,name,category,design,created_at,updated_at')
      .single()
    if (error) {
      alert(error.message.includes('CARD_TEMPLATE_LIMIT_REACHED')
        ? 'وصلت إلى الحد الأقصى: 12 قالباً.'
        : 'تعذر نسخ القالب. تحقق من الاتصال ثم حاول مرة أخرى.')
      return
    }
    setCustomTemplates((items) => [data, ...items])
    setCustomTemplateQuery('')
  }

  const deleteCustomTemplate = async (template: any) => {
    if (!window.confirm('حذف القالب «' + template.name + '» من مكتبتك؟')) return
    const supabase = createClient()
    const { error } = await supabase.from('card_design_templates')
      .delete().eq('id', template.id).eq('user_id', user.id)
    if (error) { alert('تعذر حذف القالب.'); return }
    setCustomTemplates((items) => items.filter((item) => item.id !== template.id))
  }

  const colorSchemes: any = {
    'blue-gold': { bg: 'linear-gradient(135deg, #1e3c72 0%, #2a5298 50%, #d4af37 100%)', accent: '#FFD700', text: '#ffffff', border: '#FFD700' },
    'purple-silver': { bg: 'linear-gradient(135deg, #667eea 0%, #764ba2 50%, #c0c0c0 100%)', accent: '#c0c0c0', text: '#ffffff', border: '#c0c0c0' },
    'green-gold': { bg: 'linear-gradient(135deg, #134e5e 0%, #71b280 50%, #ffd700 100%)', accent: '#ffd700', text: '#ffffff', border: '#ffd700' },
    'red-black': { bg: 'linear-gradient(135deg, #cb2d3e 0%, #ef473a 50%, #1a1a2e 100%)', accent: '#ff0000', text: '#ffffff', border: '#ff0000' },
    'orange-dark': { bg: 'linear-gradient(135deg, #f12711 0%, #f5af19 50%, #2c3e50 100%)', accent: '#f5af19', text: '#ffffff', border: '#f5af19' },
    'blue-green': { bg: 'linear-gradient(135deg, #0066cc 0%, #00cc66 50%, #00ffff 100%)', accent: '#00ffff', text: '#ffffff', border: '#00ffff' },
    'pure-blue': { bg: 'linear-gradient(135deg, #0047AB 0%, #4169E1 50%, #87CEEB 100%)', accent: '#4169E1', text: '#ffffff', border: '#4169E1' },
    'pure-green': { bg: 'linear-gradient(135deg, #228B22 0%, #32CD32 50%, #90EE90 100%)', accent: '#32CD32', text: '#ffffff', border: '#32CD32' },
    'black-gold': { bg: 'linear-gradient(135deg, #000000 0%, #1a1a1a 50%, #FFD700 100%)', accent: '#FFD700', text: '#FFD700', border: '#FFD700' },
    'white-blue': { bg: 'linear-gradient(135deg, #ffffff 0%, #e0eafc 50%, #0066cc 100%)', accent: '#0066cc', text: '#0066cc', border: '#0066cc' },
    'lime-green': { bg: 'linear-gradient(135deg, #263B16 0%, #5F8F24 45%, #B7F34A 100%)', accent: '#B7F34A', text: '#FFFFFF', border: '#D9FF83' },
    'firestorm': { bg: 'linear-gradient(125deg, #240000 0%, #8f0b16 28%, #f04418 58%, #ffb21c 82%, #fff0a6 100%)', accent: '#ffd166', text: '#fffaf0', border: '#ff6b35' },
    'neon-spectrum': { bg: 'linear-gradient(135deg, #09051f 0%, #5122a8 32%, #087eae 68%, #36f1cd 100%)', accent: '#70fff0', text: '#ffffff', border: '#a78bfa' },
    'aurora': { bg: 'linear-gradient(125deg, #062b35 0%, #087f70 36%, #4c4cb8 72%, #b56bd8 100%)', accent: '#a7f3d0', text: '#ffffff', border: '#67e8f9' },
    'royal-stripes': { bg: 'repeating-linear-gradient(135deg, #07152f 0 18px, #174ea6 18px 36px, #07152f 36px 54px, #b78a2c 54px 60px)', accent: '#f7d77a', text: '#ffffff', border: '#f7d77a' },
  }

  const getCardColors = (style: string, scheme: string) => {
  const base =
    style === "plain"
      ? { bg: "#ffffff", accent: "#111827", text: "#111827", border: "#111827" }
      : style === "luxury"
      ? {
          bg: "linear-gradient(135deg, #071b3a 0%, #123f78 48%, #172b4d 75%, #8b6a28 100%)",
          accent: "#f7d77a",
          text: "#fffaf0",
          border: "#d6ad55",
        }
      : style === "three-color"
      ? {
          bg: (colorSchemes[scheme] || colorSchemes["blue-green"]).bg,
          accent: (colorSchemes[scheme] || colorSchemes["blue-green"]).accent,
          text: "#172033",
          border: (colorSchemes[scheme] || colorSchemes["blue-green"]).border,
        }
      : (colorSchemes[scheme] || colorSchemes["blue-gold"]);

  const light = style === "plain" || style === "three-color";

  return {
    ...base,
    panel: light ? "#f3f4f6" : "rgba(0,0,0,0.3)",
    panelStrong: light ? "#ffffff" : "rgba(0,0,0,0.3)",
    panelAlt: light ? "#f8fafc" : "rgba(255,255,255,0.1)",
    labelText: light ? "#4b5563" : "#e5e7eb",
    infoText: light ? "#111827" : base.text,
    numberText: light ? "#111827" : base.accent,
    offerBg: style === "plain" ? "#f3f4f6" : light ? "#ede9fe" : "rgba(215,175,80,0.2)",
    offerText: style === "plain" ? "#374151" : light ? "#5b21b6" : "#f7d77a",
    rechargeBg: style === "plain" ? "#e5e7eb" : "linear-gradient(135deg, #2563eb, #7c3aed)",
    rechargeText: style === "plain" ? "#111827" : "#ffffff",
  };
};

const fontFamilies: any = {
    'default': 'Segoe UI, Tahoma, Arial, sans-serif',
    'arabic': 'Arial, Tahoma, sans-serif',
    'kufi': '"Noto Kufi Arabic", Tahoma, Arial, sans-serif',
    'naskh': '"Noto Naskh Arabic", "Times New Roman", serif',
    'system': 'system-ui, "Segoe UI", Tahoma, Arial, sans-serif',
    'mono': '"Courier New", monospace',
    'serif': 'Georgia, "Times New Roman", serif',
    'sans': 'Helvetica, Arial, sans-serif'
  }

  const getCardShapeStyle = (shape: string) => ({
    borderRadius: '0px',
    aspectRatio: shape === 'square' ? '1 / 1' : '1.78 / 1',
  })

  // محرك موحد لتنسيق النصوص في المعاينة وPDF
  const getCardTextStyle = (card: any, key: string) => {
    const defaults = DEFAULT_TEXT_STYLES[key as keyof typeof DEFAULT_TEXT_STYLES];
    const safeDefaults = defaults || DEFAULT_TEXT_STYLES.customMessage;
    const config = card.textStyles?.[key] || safeDefaults;

    return {
      display: config.show === false ? 'none' : 'block',
      fontSize: Math.min(40, Math.max(8, Number(config.fontSize) || safeDefaults.fontSize)),
      color: card.cardStyle === 'plain' ? (key === 'network' && config.background === '#111827' ? '#ffffff' : '#111827') : (config.color || safeDefaults.color),
      fontFamily: fontFamilies[config.fontFamily] || fontFamilies.default,
      textAlign: config.align || safeDefaults.align,
      border: Math.min(6, Math.max(0, Number(config.borderWidth) || 0)) + 'px ' +
        (config.borderStyle || 'solid') + ' ' + (card.cardStyle === 'plain' ? '#9ca3af' : (config.borderColor || safeDefaults.borderColor)),
      background: card.cardStyle === 'plain'
        ? (key === 'network' && config.background === '#111827' ? '#111827' : config.background !== 'transparent' ? '#f3f4f6' : 'transparent')
        : (config.background || 'transparent'),
      borderRadius: '8px',
      padding: Number(config.borderWidth) > 0 || config.background !== 'transparent'
        ? '5px 7px'
        : '0px',
      boxSizing: 'border-box' as const,
    };
  };

  const getCardBackgroundImage = (card: any) => {
    const layers: string[] = []
    if (['colored', 'three-color'].includes(card.cardStyle) && typeof card.cardBackgroundImage === 'string' &&
      /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(card.cardBackgroundImage) &&
      card.cardBackgroundImage.length <= 200000) {
      layers.push('linear-gradient(rgba(7,17,38,0.38), rgba(7,17,38,0.38))')
      layers.push('url("' + card.cardBackgroundImage + '")')
    }
    return layers.length ? layers.join(', ') : undefined
  }

  const getCardTextCss = (card: any, key: string) => {
    const s = getCardTextStyle(card, key);
    return `display:${s.display};font-size:${s.fontSize}px;color:${s.color};font-family:${s.fontFamily};text-align:${s.textAlign};border:${s.border};background:${s.background};border-radius:${s.borderRadius};padding:${s.padding};box-sizing:border-box;`;
  };

  const restoreBatch = async (batchId: string) => {
    if (restoringBatchId) return

    setRestoringBatchId(batchId)
    try {
      const response = await fetch(
        '/api/print-cards?batch_id=' + encodeURIComponent(batchId),
        { method: 'GET', cache: 'no-store' }
      )
      const result = await response.json().catch(() => null)

      if (!response.ok || result?.success !== true || !result.batch) {
        throw new Error(result?.message || 'تعذر استرجاع الدفعة.')
      }

      const snapshot = result.batch.print_snapshot
      if (
        !snapshot ||
        snapshot.version !== 1 ||
        !snapshot.template ||
        typeof snapshot.template !== 'object' ||
        Array.isArray(snapshot.template) ||
        !snapshot.settings ||
        typeof snapshot.settings !== 'object' ||
        Array.isArray(snapshot.settings) ||
        !Array.isArray(snapshot.usernames) ||
        snapshot.usernames.length !== Number(result.batch.card_count) ||
        snapshot.usernames.length < 1 ||
        snapshot.usernames.length > 10000
      ) {
        throw new Error('بيانات تصميم هذه الدفعة غير مكتملة أو غير مدعومة.')
      }

      const rawSettings = snapshot.settings
      const allowedStyles = ['colored', 'plain', 'three-color', 'luxury']
      const allowedShapes = ['rectangle', 'square']
      const allowedBorders = ['solid', 'dashed', 'dotted']
      const allowedProfiles = ['DEFAULT', 'PREMIUM', 'BASIC']
      const safeHex = (value: unknown, fallback: string) =>
        typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
          ? value
          : fallback
      const clamp = (value: unknown, fallback: number, min: number, max: number) => {
        const parsed = Number(value)
        return Number.isFinite(parsed)
          ? Math.min(max, Math.max(min, parsed))
          : fallback
      }

      const rawBackgroundImage = snapshot.template &&
        typeof snapshot.template === 'object' &&
        typeof (snapshot.template as Record<string, unknown>).cardBackgroundImage === 'string'
          ? (snapshot.template as Record<string, unknown>).cardBackgroundImage as string
          : ''
      const safeBackgroundImage = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(rawBackgroundImage) &&
        rawBackgroundImage.length <= 200000 ? rawBackgroundImage : ''

      const safeSettings = {
        ...formData,
        ...rawSettings,
        cardBackgroundImage: safeBackgroundImage,
        profile: allowedProfiles.includes(rawSettings.profile) ? rawSettings.profile : 'DEFAULT',
        cardStyle: allowedStyles.includes(rawSettings.cardStyle) ? rawSettings.cardStyle : 'colored',
        colorScheme: Object.prototype.hasOwnProperty.call(colorSchemes, rawSettings.colorScheme)
          ? rawSettings.colorScheme
          : 'blue-gold',
        cardShape: allowedShapes.includes(rawSettings.cardShape) ? rawSettings.cardShape : 'rectangle',
        borderStyle: allowedBorders.includes(rawSettings.borderStyle) ? rawSettings.borderStyle : 'solid',
        fontFamily: Object.prototype.hasOwnProperty.call(fontFamilies, rawSettings.fontFamily)
          ? rawSettings.fontFamily
          : 'default',
        networkName: String(rawSettings.networkName ?? 'Jassas Net').slice(0, 100),
        colsCount: clamp(rawSettings.colsCount, 3, 1, 6),
        qrSize: clamp(rawSettings.qrSize, 55, 40, 80),
        borderWidth: clamp(rawSettings.borderWidth, 2, 1, 8),
        networkFontSize: clamp(rawSettings.networkFontSize, 20, 8, 40),
        cardNumberFontSize: clamp(rawSettings.cardNumberFontSize, 22, 8, 40),
        infoFontSize: clamp(rawSettings.infoFontSize, 12, 8, 30),
        labelFontSize: clamp(rawSettings.labelFontSize, 10, 8, 24),
        usernameColor: safeHex(rawSettings.usernameColor, '#FFD700'),
        networkColor: safeHex(rawSettings.networkColor, '#ffffff'),
        cardNumberColor: safeHex(rawSettings.cardNumberColor, '#FFD700'),
        infoColor: safeHex(rawSettings.infoColor, '#ffffff'),
        labelColor: safeHex(rawSettings.labelColor, '#e0e0e0'),
        borderColor: safeHex(rawSettings.borderColor, '#FFD700'),
        customMessage: String(rawSettings.customMessage ?? '').slice(0, 240),
        textStyles: sanitizeTextStyles(rawSettings.textStyles),
      }

      const template = snapshot.template
      const fallbackColors = getCardColors(safeSettings.cardStyle, safeSettings.colorScheme)

      // Preserve the exact palette saved with the original print batch.
      // Only allow safe CSS color values; fall back per property if invalid.
      const savedColors =
        template.colors &&
        typeof template.colors === 'object' &&
        !Array.isArray(template.colors)
          ? template.colors
          : {}

      const safeCssColor = (value: unknown, fallback: string) =>
        typeof value === 'string' &&
        /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\)|linear-gradient\([\d\s.,%#a-z-]+\))$/i.test(value.trim())
          ? value.trim()
          : fallback

      const colors = {
        bg: safeCssColor(savedColors.bg, fallbackColors.bg),
        accent: safeCssColor(savedColors.accent, fallbackColors.accent),
        text: safeCssColor(savedColors.text, fallbackColors.text),
        border: safeCssColor(savedColors.border, fallbackColors.border),
        panel: safeCssColor(savedColors.panel, fallbackColors.panel),
        panelStrong: safeCssColor(savedColors.panelStrong, fallbackColors.panelStrong),
        panelAlt: safeCssColor(savedColors.panelAlt, fallbackColors.panelAlt),
        labelText: safeCssColor(savedColors.labelText, fallbackColors.labelText),
        infoText: safeCssColor(savedColors.infoText, fallbackColors.infoText),
        numberText: safeCssColor(savedColors.numberText, fallbackColors.numberText),
        offerBg: safeCssColor(savedColors.offerBg, fallbackColors.offerBg),
        offerText: safeCssColor(savedColors.offerText, fallbackColors.offerText),
        rechargeBg: safeCssColor(savedColors.rechargeBg, fallbackColors.rechargeBg),
        rechargeText: safeCssColor(savedColors.rechargeText, fallbackColors.rechargeText),
      }
      const restoredCards = snapshot.usernames.map((rawUsername: unknown, index: number) => {
        const username = String(rawUsername)
        if (!/^\d{1,32}$/.test(username)) {
          throw new Error('يوجد رقم كرت غير صالح داخل الدفعة المحفوظة.')
        }

        return {
          ...template,
          textStyles: safeSettings.textStyles,
          cardBackgroundImage: safeSettings.cardBackgroundImage,
          customMessage: String(template.customMessage ?? safeSettings.customMessage ?? '').slice(0, 240),
          id: 'restored-' + index + '-' + username,
          username,
          network: String(template.network ?? safeSettings.networkName).slice(0, 100),
          validity: String(template.validity ?? safeSettings.validity).slice(0, 80),
          cardTime: String(template.cardTime ?? safeSettings.cardTime).slice(0, 80),
          dataPackage: String(template.dataPackage ?? safeSettings.dataPackage).slice(0, 80),
          price: String(template.price ?? safeSettings.cardPrice).slice(0, 40),
          distributor: String(template.distributor ?? '').slice(0, 100),
          rechargeText: String(template.rechargeText ?? '').slice(0, 160),
          specialOffer: String(template.specialOffer ?? '').slice(0, 160),
          colors,
          fontFamily: fontFamilies[safeSettings.fontFamily],
          cardShape: safeSettings.cardShape,
          borderStyle: safeSettings.borderStyle,
          borderWidth: safeSettings.borderWidth,
          borderColor: safeSettings.borderColor,
          qrEnabled: template.qrEnabled === true,
          qrSize: safeSettings.qrSize,
          networkFontSize: safeSettings.networkFontSize,
          cardNumberFontSize: safeSettings.cardNumberFontSize,
          infoFontSize: safeSettings.infoFontSize,
          labelFontSize: safeSettings.labelFontSize,
          usernameColor: safeSettings.usernameColor,
          networkColor: safeSettings.networkColor,
          cardNumberColor: safeSettings.cardNumberColor,
          infoColor: safeSettings.infoColor,
          labelColor: safeSettings.labelColor,
        }
      })

      setFormData(safeSettings)
      setCardsCountDraft(String(safeSettings.cardsCount ?? 100))
      setColsCountDraft(String(safeSettings.colsCount ?? 3))
      setPrintedCards(restoredCards)
      setBatchPrintSnapshot({
        ...snapshot,
        settings: safeSettings,
      })
      setBatchIdempotencyKey(null)
      setPrintRetryAvailable(false)
      setRestoredBatchId(batchId)
      setShowConfirm(false)

      alert('تم استرجاع الدفعة وتصميمها. يمكنك إعادة طباعتها دون خصم الرصيد.')
    } catch (error) {
      alert(error instanceof Error ? error.message : 'تعذر استرجاع الدفعة.')
    } finally {
      setRestoringBatchId(null)
    }
  }

  const timeLabels: any = { hour: 'ساعة', day: 'يوم', week: 'أسبوع', month: 'شهر' }
  const validityLabels: any = { 'no-expiry': 'بدون مدة', hour: 'ساعة', day: 'يوم', week: 'أسبوع', month: 'شهر' }

  const generateUsername = (prefix: string, length: number) => {
    const safeLength = Math.max(1, Math.min(20, Math.floor(Number(length) || 8)))
    const cleanPrefix = prefix.replace(/[^0-9]/g, '').slice(0, safeLength)
    const remaining = safeLength - cleanPrefix.length
    const randomValues = new Uint32Array(remaining)
    const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined

    if (remaining > 0 && cryptoApi?.getRandomValues) {
      cryptoApi.getRandomValues(randomValues)
    } else {
      for (let i = 0; i < remaining; i++) {
        randomValues[i] = Math.floor(Math.random() * 10)
      }
    }

    return cleanPrefix + Array.from(
      randomValues,
      value => String(value % 10)
    ).join('')
  }

  const previewNumber = useMemo(
    () => generateUsername(formData.usernamePrefix, formData.usernameLength),
    [formData.usernamePrefix, formData.usernameLength]
  )

  const QRCode = ({
    cardNumber,
    size = 55,
  }: {
    cardNumber: string
    size: number
  }) => (
    <QRCodeSVG
      value={cardNumber}
      size={size}
      level="M"
      marginSize={1}
      bgColor="#ffffff"
      fgColor="#000000"
    />
  )

  const getTemplateLayout = (templateId: string) => {
    const layouts: Record<string, string> = {"plain-paper":"classic","plain-ink":"split-banner","plain-blueprint":"vertical-info","plain-gold-frame":"ticket","plain-noir":"right-number","plain-heritage":"network-footer","color-ocean":"split-banner","color-sky":"classic","color-emerald":"vertical-info","color-royal":"network-footer","color-midnight":"right-number","color-amethyst":"ticket","plain-ledger":"top-code","plain-stamp":"right-number","plain-arch":"network-footer","plain-seal":"ticket","color-lagoon":"split-banner","color-citrus":"top-code","color-obsidian":"right-number","color-sapphire":"vertical-info","color-firestorm":"ticket","color-neon-spectrum":"network-footer","color-aurora":"split-banner","color-royal-stripes":"top-code","color-cobalt-band":"brand-footer","plain-double-engrave":"network-footer","plain-architect":"vertical-info","plain-black-band":"top-code","plain-editorial":"ticket","plain-layout-right":"right-number","plain-layout-top":"top-code","plain-layout-column":"vertical-info","plain-layout-footer":"network-footer","color-layout-right":"right-number","color-layout-bottom":"brand-footer","color-layout-split":"split-banner","color-layout-brand":"network-footer"}
    return layouts[templateId] || 'classic'
  }

  const previewCard = {
    templateId: formData.templateId || activeDesignTemplate,
    username: previewNumber,
    customMessage: formData.customMessage,
    textStyles: formData.textStyles,
    validity: formData.validity + ' ' + validityLabels[formData.validityType],
    userDuration: formData.userDuration + ' ' + validityLabels[formData.userDurationType],
    dataPackage: formData.dataPackage === 'unlimited' ? 'بدون حد' : formData.dataAmount + ' ' + formData.dataUnit,
    network: formData.networkName,
    cardTime: formData.cardTime + ' ' + timeLabels[formData.cardTimeType],
    price: formData.cardPrice,
    distributor: formData.distributor,
    qrEnabled: formData.enableQR,
    qrSize: formData.qrSize,
    rechargeText: formData.rechargeText,
    specialOffer: formData.specialOffer,
    cardStyle: formData.cardStyle,
    cardBackgroundImage: formData.cardBackgroundImage,
    cardEffect: formData.cardEffect,
    cardShape: formData.cardShape,
    colors: getCardColors(formData.cardStyle, formData.colorScheme),
    usernameColor: formData.usernameColor,
    networkFontSize: formData.networkFontSize,
    cardNumberFontSize: formData.cardNumberFontSize,
    infoFontSize: formData.infoFontSize,
    labelFontSize: formData.labelFontSize,
    networkColor: formData.networkColor,
    cardNumberColor: formData.cardNumberColor,
    infoColor: formData.infoColor,
    labelColor: formData.cardStyle === 'plain' || formData.cardStyle === 'three-color' ? '#4b5563' : formData.labelColor,
    borderWidth: formData.borderWidth,
    borderStyle: formData.borderStyle,
    borderColor: formData.borderColor,
    fontFamily: fontFamilies[formData.fontFamily]
  }

  const getCardStyle = (card: any, isActive: boolean = false) => {
    const c = card.colors
    let bg = c.bg
    const shapeStyle = getCardShapeStyle(card.cardShape)
    const monochrome = card.cardStyle === 'plain'
    let shadow = monochrome ? 'none' : '0 10px 30px rgba(0,0,0,0.3)'
    let border = monochrome ? '1px solid #111827' : card.borderWidth + 'px ' + card.borderStyle + ' ' + c.border
    let extraStyle: any = {}
    if (card.cardEffect === '3d') {
      shadow = monochrome
        ? '0 5px 0 rgba(17,24,39,.14), inset 0 1px 0 #ffffff, inset 0 -2px 0 rgba(17,24,39,.12)'
        : '0 20px 50px rgba(0,0,0,0.5), inset 0 2px 10px rgba(255,255,255,0.3), inset 0 -2px 10px rgba(0,0,0,0.2)'
      border = (card.borderWidth + 2) + 'px ' + card.borderStyle + ' ' + (monochrome ? '#111827' : c.accent)
    } else if (card.cardEffect === 'shadow') {
      shadow = monochrome
        ? '0 12px 28px rgba(17,24,39,.16), 0 3px 7px rgba(17,24,39,.08)'
        : '0 25px 60px rgba(0,0,0,0.6), 0 15px 40px rgba(0,0,0,0.4)'
    } else if (!monochrome && card.cardEffect === 'glow') {
      shadow = '0 0 30px ' + c.accent + ', 0 0 60px ' + c.accent + '88'
      border = (card.borderWidth + 2) + 'px ' + card.borderStyle + ' ' + c.accent
    }
    if (isActive) {
      shadow = monochrome
        ? '0 0 0 3px rgba(17,24,39,.14), ' + shadow
        : '0 0 0 4px rgba(23,79,134,.24), ' + shadow
      extraStyle.transform = 'scale(1.01)'
    }
    const uploadedBackground = getCardBackgroundImage(card)
    const backgroundLayers = [uploadedBackground, bg].filter(
      (layer): layer is string => typeof layer === 'string' && layer.length > 0
    )

    return {
      // Keep the solid fallback separate from layered gradients/images.
      // React warns when the background shorthand and backgroundImage are
      // updated together on the same element.
      backgroundColor: monochrome ? '#ffffff' : '#1e3c72',
      backgroundImage: backgroundLayers.length ? backgroundLayers.join(', ') : undefined,
      backgroundSize: uploadedBackground ? 'cover, cover, 100% 100%' : undefined,
      backgroundPosition: uploadedBackground ? 'center, center, center' : undefined,
      boxShadow: shadow,
      borderRadius: shapeStyle.borderRadius,
      aspectRatio: shapeStyle.aspectRatio,
      border: border,
      color: c.text,
      padding: '15px',
      position: 'relative',
      overflow: 'hidden',
      fontFamily: card.fontFamily,
      transition: 'all 0.4s cubic-bezier(0.4, 0, 0.2, 1)',
      ...extraStyle
    }
  }

  const generateCards = () => {
    const cards = []
    const qty = Number(cardsCountDraft)
    const columns = Number(colsCountDraft)

    if (!cardsCountDraft || !Number.isInteger(qty) || qty < 1 || qty > 10000) {
      alert('حدد كمية صحيحة بين 1 و10000 كرت.')
      return
    }
    if (!colsCountDraft || !Number.isInteger(columns) || columns < 1 || columns > 6) {
      alert('حدد عدد أعمدة صحيحاً بين 1 و6.')
      return
    }

    let nextIdempotencyKey: string

    try {
      nextIdempotencyKey = createBatchIdempotencyKey()
    } catch {
      alert('تعذر إنشاء مفتاح آمن للدفعة. حدّث الصفحة وحاول مرة أخرى.')
      return
    }

    const colors = getCardColors(formData.cardStyle, formData.colorScheme)
    const usedNumbers = new Set<string>()

    for (let i = 0; i < qty; i++) {
      let username = ''
      let attempts = 0

      do {
        username = generateUsername(formData.usernamePrefix, formData.usernameLength)
        attempts++
      } while (usedNumbers.has(username) && attempts < 100)

      if (usedNumbers.has(username)) {
        alert('تعذر توليد أرقام فريدة لهذه الدفعة. زِد طول الرقم أو غيّر البادئة.')
        return
      }

      usedNumbers.add(username)
      cards.push({
        id: 'JNC-' + Date.now() + '-' + i,
        username: username,
        validity: formData.validity + ' ' + validityLabels[formData.validityType],
        dataPackage: formData.dataPackage === 'unlimited' ? 'بدون حد' : formData.dataAmount + ' ' + formData.dataUnit,
        network: formData.networkName,
        cardTime: formData.cardTime + ' ' + timeLabels[formData.cardTimeType],
        price: formData.cardPrice,
        distributor: formData.distributor,
        qrEnabled: formData.enableQR,
        qrSize: formData.qrSize,
        rechargeText: formData.rechargeText,
        specialOffer: formData.specialOffer,
        customMessage: formData.customMessage,
        textStyles: normalizeTextStylesForCardStyle(formData.textStyles, formData.cardStyle),
        cardBackgroundImage: formData.cardStyle === 'plain' ? '' : formData.cardBackgroundImage,
        templateId: activeDesignTemplate,
        cardStyle: formData.cardStyle,
        cardEffect: formData.cardStyle === 'plain' && !['plain', '3d', 'shadow'].includes(formData.cardEffect) ? 'plain' : formData.cardEffect,
        cardShape: formData.cardShape,
        colors: colors,
        usernameColor: formData.cardStyle === 'plain' ? '#111827' : formData.usernameColor,
        networkFontSize: formData.networkFontSize,
        cardNumberFontSize: formData.cardNumberFontSize,
        infoFontSize: formData.infoFontSize,
        labelFontSize: formData.labelFontSize,
        networkColor: formData.cardStyle === 'plain' ? '#111827' : formData.networkColor,
        cardNumberColor: formData.cardStyle === 'plain' ? '#111827' : formData.cardNumberColor,
        infoColor: formData.cardStyle === 'plain' ? '#111827' : formData.infoColor,
        labelColor: formData.cardStyle === 'plain' ? '#4b5563' : formData.labelColor,
        borderWidth: formData.borderWidth,
        borderStyle: formData.borderStyle,
        borderColor: formData.cardStyle === 'plain' ? '#111827' : formData.borderColor,
        fontFamily: fontFamilies[formData.fontFamily]
      })
    }
    setPrintedCards(cards)
    setRestoredBatchId(null)
    setBatchPrintSnapshot({
      version: 1,
      template: cards[0],
      usernames: cards.map((card) => String(card.username)),
      settings: { ...formData, cardBackgroundImage: '', cardsCount: qty, colsCount: columns },
    })
    setBatchIdempotencyKey(nextIdempotencyKey)
    setPrintRetryAvailable(false)
    setShowConfirm(true)
  }

  const confirmAndPrint = async () => {
    if (isSaving || printedCards.length === 0) return

    if (!batchPrintSnapshot) {
      alert('نسخة تصميم الدفعة غير جاهزة. أنشئ الدفعة مرة أخرى.')
      return
    }

    if (!batchIdempotencyKey) {
      alert('مفتاح الدفعة غير متوفر. أنشئ الدفعة مرة أخرى قبل الحفظ.')
      return
    }

    const printWindow = window.open('', '_blank')
    if (!printWindow) {
      alert('اسمح بفتح النوافذ المنبثقة أولاً، ثم أعد المحاولة.')
      return
    }

    setIsSaving(true)
    try {
      const response = await fetch('/api/print-cards', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          idempotency_key: batchIdempotencyKey,
          print_snapshot: batchPrintSnapshot,
          cards: printedCards.map((card) => ({
            card_code: String(card.username),
            card_value: `${String(card.price ?? '').trim()} جنيه | ${String(card.dataPackage ?? '').trim()} | ${String(card.network ?? '').trim()}`,
            duration: `${String(card.validity ?? '').trim()} | ${String(card.cardTime ?? '').trim()}`,
          })),
        }),
      })

      const result = await response.json().catch(() => null)
      if (!response.ok || result?.success !== true) {
        printWindow.close()
        alert(result?.message || 'تعذر حفظ الكروت. لم تبدأ الطباعة.')
        return
      }

      setShowConfirm(false)
      const printPrepared = await exportSamplePDF(printedCards, true, printWindow, batchPrintSnapshot.settings)
      if (printPrepared) {
        setPrintRetryAvailable(false)
        alert(`تم حفظ ${result.saved_count} كرت وتجهيز صفحة الطباعة. الرصيد المتبقي: ${result.cards_remaining ?? 'غير متاح'}.`)
      } else {
        setPrintRetryAvailable(true)
        alert('تم حفظ الدفعة بالفعل، لكن تعذّر تجهيز الطباعة. استخدم زر إعادة طباعة الدفعة المحفوظة؛ لا تنشئ دفعة جديدة.')
      }
    } catch (error) {
      printWindow.close()
      console.error('Card save request failed:', error)
      alert('انقطع الاتصال قبل تأكيد النتيجة. الدفعة ومفتاحها محفوظان في الصفحة؛ اضغط تأكيد الطباعة مرة أخرى، وسيمنع النظام خصم الرصيد مرتين.')
    } finally {
      setIsSaving(false)
    }
  }

  const exportSamplePDF = async (
    cardsToPrint: any[] = [previewCard],
    batch = false,
    preopenedWindow?: Window | null,
    printSettings: any = formData
  ): Promise<boolean> => {
    if (!Array.isArray(cardsToPrint) || cardsToPrint.length === 0) {
      alert('لا توجد كروت جاهزة للطباعة.')
      return false
    }

    const printWindow = preopenedWindow === undefined
      ? window.open('', '_blank')
      : preopenedWindow
    if (!printWindow) {
      alert('الرجاء السماح بفتح النوافذ المنبثقة')
      return false
    }

    const cardsHTML: string[] = []

    for (const card of cardsToPrint) {
    let qrDataUrl = ''
    try {
      if (card.qrEnabled) {
        qrDataUrl = await QRCodeGenerator.toDataURL(
          card.username,
          {
            width: Math.max(64, Number(card.qrSize) || 55),
            margin: 1,
            errorCorrectionLevel: 'M'
          }
        )
      }
    } catch (error) {
      printWindow.close()
      console.error('QR generation failed:', error)
      alert('تعذر إنشاء رمز QR. حاول مرة أخرى.')
      return false
    }

    const c = card.colors
    let bg = c.bg
    const shapeStyle = getCardShapeStyle(card.cardShape)

    const monochrome = card.cardStyle === 'plain'
    let shadow = monochrome ? 'none' : '0 10px 30px rgba(0,0,0,0.3)'
    let border = monochrome ? '1px solid #9ca3af' : card.borderWidth + 'px ' + card.borderStyle + ' ' + c.border
    if (card.cardEffect === '3d') {
      shadow = monochrome ? '0 5px 0 rgba(17,24,39,.14), inset 0 1px 0 #ffffff, inset 0 -2px 0 rgba(17,24,39,.12)' : '0 20px 50px rgba(0,0,0,0.5), inset 0 2px 10px rgba(255,255,255,0.3), inset 0 -2px 10px rgba(0,0,0,0.2)'
      border = (card.borderWidth + 2) + 'px ' + card.borderStyle + ' ' + (monochrome ? '#111827' : c.accent)
    } else if (card.cardEffect === 'shadow') {
      shadow = monochrome ? '0 12px 28px rgba(17,24,39,.16), 0 3px 7px rgba(17,24,39,.08)' : '0 25px 60px rgba(0,0,0,0.6), 0 15px 40px rgba(0,0,0,0.4)'
    } else if (!monochrome && card.cardEffect === 'glow') {
      shadow = '0 0 30px ' + c.accent + ', 0 0 60px ' + c.accent + '88'
      border = (card.borderWidth + 2) + 'px ' + card.borderStyle + ' ' + c.accent
    }

    const allowedFontFamilies = Object.values(fontFamilies)
    const fontFamily = allowedFontFamilies.includes(card.fontFamily)
      ? card.fontFamily
      : fontFamilies.default

    const effectiveTemplateId = String(card.templateId || printSettings.templateId || activeDesignTemplate || '')
    const cardHTML = `
      <div data-template-id="${escapeHtml(effectiveTemplateId)}" data-template-layout="${escapeHtml(getTemplateLayout(effectiveTemplateId))}" style="position: relative; overflow: hidden; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr); grid-template-areas: 'header header' 'username info'; grid-template-rows: auto minmax(0, 1fr); align-items: start; gap: 8px; background: ${bg}; ${getCardBackgroundImage(card) ? 'background-image: ' + getCardBackgroundImage(card) + '; background-size:cover; background-position:center;' : ''} border-radius: ${shapeStyle.borderRadius}; aspect-ratio: ${shapeStyle.aspectRatio}; border: ${border}; padding: 12px; width: 100%; box-sizing: border-box; color: ${c.text}; margin: 0; break-inside: avoid; page-break-inside: avoid; box-shadow: ${shadow}; font-family: ${fontFamily};">
            ${card.cardStyle !== 'plain' ? `<div style="position:absolute; top:50%; left:50%; transform:translate(-50%,-50%) rotate(-25deg); width:95%; text-align:center; font-size:16px; line-height:1.8; font-weight:900; color:${c.accent}; opacity:0.12; pointer-events:none; z-index:0;">جساس نت كرت<br>JASSAS NET CARD</div>` : ''}
        <div style="grid-area: header; display:flex; justify-content:space-between; align-items:center; position:relative; z-index:1; min-width:0; margin-bottom:0;">
          <div style="flex:1; background:${c.panelAlt}; border-radius:12px; padding:10px 15px; text-align:center; border:${card.cardStyle === 'plain' ? '0' : card.borderWidth + 'px ' + card.borderStyle + ' ' + card.borderColor}; margin-right:${card.qrEnabled || card.rechargeText ? '10px' : '0'}; box-shadow:${card.cardStyle === 'plain' ? 'none' : 'inset 0 2px 10px rgba(0,0,0,0.2)'};">
            <div style="font-size:${card.labelFontSize}px; color:${card.labelColor}; opacity:0.9; margin-bottom:4px;">${card.cardStyle === 'plain' ? 'الشبكة' : '◎ الشبكة'}</div>
            ${card.textStyles?.network?.show !== false ? `<div style="${getCardTextCss(card, 'network')}font-weight:bold;line-height:1.2;text-shadow:0 3px 10px rgba(0,0,0,0.4);">${escapeHtml(card.network)}</div>` : ''}
          </div>
          ${(card.qrEnabled || card.rechargeText) ? `<div style="display:flex; flex-direction:column; gap:6px; flex-shrink:0;">
            ${card.qrEnabled ? `<div style="background:#fff; border-radius:10px; padding:4px; box-shadow:0 4px 15px rgba(0,0,0,0.3); border:2px solid ${c.accent};">
              <img src="${qrDataUrl}" width="${card.qrSize}" height="${card.qrSize}" alt="QR Code" style="display:block; width:${card.qrSize}px; height:${card.qrSize}px;" />
            </div>` : ''}
            ${card.rechargeText && card.textStyles?.recharge?.show !== false ? `<div style="background:${c.rechargeBg}; border-radius:10px; padding:6px 10px; box-shadow:0 4px 15px rgba(37,99,235,0.35); border:1px solid ${c.accent};">
              <div style="${getCardTextCss(card, 'recharge')}font-weight:bold;white-space:nowrap;text-shadow:0 2px 5px rgba(0,0,0,0.3);">⚡ ${escapeHtml(card.rechargeText)}</div>
            </div>` : ''}
          </div>` : ''}
        </div>
        <div style="grid-area: username; min-width:0; align-self:stretch; background: ${c.panel}; border-radius: 12px; padding: 10px 8px; margin:0; border: ${card.cardStyle === 'plain' ? '1px solid #d1d5db' : '2px dashed ' + c.accent}; text-align: center;">
          <div style="font-size: ${card.labelFontSize}px; color: ${card.labelColor}; margin-bottom: 5px;">${card.cardStyle === 'plain' ? 'رقم الكرت / بيانات الدخول' : '№ رقم الكرت / بيانات الدخول'}</div>
          ${card.textStyles?.username?.show !== false ? `<div style="${getCardTextCss(card, 'username')}font-weight:bold;letter-spacing:3px;text-shadow:0 3px 10px rgba(0,0,0,0.5);">${escapeHtml(card.username)}</div>` : ''}
        </div>
        <div style="grid-area: info; min-width:0; display: grid; grid-template-columns: 1fr 1fr; gap: 6px; font-size: ${card.infoFontSize}px;">
          <div style="background: ${c.panel}; padding: 8px; border-radius: 10px; text-align: center; border: 1px solid ${c.accent};">
            <div style="font-size: ${card.labelFontSize}px; color: ${card.labelColor}; margin-bottom: 3px;">◷ الصلاحية</div>
            ${card.textStyles?.validity?.show !== false ? `<div style="${getCardTextCss(card, 'validity')}font-weight:bold;">${escapeHtml(card.validity)}</div>` : ''}
          </div>
          <div style="background: ${c.panel}; padding: 8px; border-radius: 10px; text-align: center; border: 1px solid ${c.accent};">
            <div style="font-size: ${card.labelFontSize}px; color: ${card.labelColor}; margin-bottom: 3px;">◴ الوقت</div>
            ${card.textStyles?.time?.show !== false ? `<div style="${getCardTextCss(card, 'time')}font-weight:bold;">${escapeHtml(card.cardTime)}</div>` : ''}
          </div>
          <div style="background: ${c.panel}; padding: 8px; border-radius: 10px; text-align: center; border: 1px solid ${c.accent};">
            <div style="font-size: ${card.labelFontSize}px; color: ${card.labelColor}; margin-bottom: 3px;">▦ البيانات</div>
            ${card.textStyles?.data?.show !== false ? `<div style="${getCardTextCss(card, 'data')}font-weight:bold;">${escapeHtml(card.dataPackage)}</div>` : ''}
          </div>
          <div style="background: ${c.panel}; padding: 8px; border-radius: 10px; text-align: center; border: 1px solid ${c.accent};">
            <div style="font-size: ${card.labelFontSize}px; color: ${card.labelColor}; margin-bottom: 3px;">¤ السعر</div>
            ${card.textStyles?.price?.show !== false ? `<div style="${getCardTextCss(card, 'price')}font-weight:bold;">${escapeHtml(card.price)}</div>` : ''}
          </div>
        </div>
        ${card.distributor && card.textStyles?.distributor?.show !== false ? `<div style="grid-column:1 / -1; margin-top:0;${getCardTextCss(card, 'distributor')}">الموزع: ${escapeHtml(card.distributor)}</div>` : ''}
        ${card.specialOffer && card.textStyles?.offer?.show !== false ? `<div style="grid-column:1 / -1; margin-top:0;position:relative;z-index:1;${getCardTextCss(card, 'offer')}">✦ ${escapeHtml(card.specialOffer)}</div>` : ''}
        ${card.customMessage && card.textStyles?.customMessage?.show !== false ? `<div style="grid-column:1 / -1; margin-top:0;position:relative;z-index:1;${getCardTextCss(card, 'customMessage')}">${escapeHtml(card.customMessage)}</div>` : ''}
        ${card.textStyles?.warning?.show !== false ? `<div style="grid-column:1 / -1; position:relative;z-index:1;margin-top:0;${getCardTextCss(card, 'warning')}line-height:1.6;font-weight:600;">احتفظ بهذا الكرت بعد التسجيل لاستكمال المدة والاستفادة من الباقة كاملة</div>` : ''}
            <div style="grid-column:1 / -1; position:relative; z-index:1; text-align:center; margin-top:0; padding-top:6px; border-top:1px solid ${c.accent}; font-size:10px; opacity:0.8; color:${c.text};">جساس نت كرت – JASSAS NET CARD</div>
      </div>
    `
    cardsHTML.push(cardHTML)
    }
    const sheet = getPrintSheetLayout(printSettings, cardsToPrint[0]?.cardShape)
    const pageCapacity = batch ? sheet.cardsPerPage : 1
    const singleCardWidthMm = Math.min(sheet.pageWidthMm - sheet.marginMm * 2, (sheet.pageHeightMm - sheet.marginMm * 2) * (cardsToPrint[0]?.cardShape === 'square' ? 1 : 1.78))
    const renderedCardWidthMm = batch ? sheet.cardWidthMm : singleCardWidthMm
    const pageMarkup: string[] = []
    for (let start = 0; start < cardsHTML.length; start += pageCapacity) {
      const pageCards = cardsHTML.slice(start, start + pageCapacity)
      pageMarkup.push('<section class="print-page"><div class="cards-grid" style="display:grid;grid-template-columns:repeat(' + (batch ? sheet.columns : 1) + ',minmax(0,' + renderedCardWidthMm + 'mm));gap:' + sheet.gapMm + 'mm;align-items:start;justify-content:start;">' + pageCards.join('') + '</div></section>')
    }
    const pageCount = pageMarkup.length
    printWindow.document.write('<!DOCTYPE html><html dir="rtl"><head><meta charset="UTF-8"><title>كروت جساس - ' + escapeHtml(printSettings.networkName) + '</title><style>' +
      '@page { size: ' + sheet.pageSize + ' ' + sheet.orientation + '; margin: ' + sheet.marginMm + 'mm; }' +
      '* { box-sizing:border-box; } html,body { margin:0; padding:0; font-family:Arial,Tahoma,sans-serif; background:#f5f5f5; }' +
      '.no-print { background:linear-gradient(135deg,#0f172a,#1e293b); color:#fff; padding:16px; text-align:center; margin:16px; border-radius:12px; }' +
      '.no-print button { padding:12px 25px; margin:5px; border:0; border-radius:8px; font-size:16px; font-weight:bold; cursor:pointer; }' +
      '.print-page { min-height:' + (sheet.pageHeightMm - sheet.marginMm * 2) + 'mm; break-after:page; page-break-after:always; }' +
      '.print-page:last-child { break-after:auto; page-break-after:auto; } .cards-grid > div { min-width:0; width:100%; break-inside:avoid; page-break-inside:avoid; }' +
      '@media screen { .print-page { margin:16px; padding:' + sheet.marginMm + 'mm; background:#fff; box-shadow:0 8px 30px rgba(15,23,42,.16); } }' +
      '@media print { html,body { background:#fff; } .no-print { display:none !important; } .print-page { margin:0; padding:0; } }' +
      CARD_TEMPLATE_DECORATION_CSS + '</style></head><body><div class="no-print"><h2>معاينة ورقة الطباعة — جساس نت كرت</h2><p>' + sheet.pageSize + ' · ' + (sheet.orientation === 'portrait' ? 'عمودي' : 'أفقي') + ' · ' + sheet.columns + ' أعمدة · ' + sheet.rows + ' صفوف تقريباً · ' + sheet.cardsPerPage + ' كرت في الصفحة</p><p>' + cardsHTML.length + ' كرت · ' + pageCount + ' صفحة</p><button onclick="window.print()" style="background:linear-gradient(135deg,#2563eb,#7c3aed);color:#fff;">طباعة / حفظ PDF</button><button onclick="window.close()" style="background:#ef4444;color:#fff;">إغلاق</button></div>' + pageMarkup.join('') + '</body></html>')
    printWindow.document.close()
    return true
  }

  if (!user) {
    return <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg, #0f172a, #1e293b)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}><p>جاري التحميل...</p></div>
  }



  return (
    <div className="print-cards-shell" style={{ minHeight: '100vh', padding: '15px', fontFamily: 'Segoe UI, Tahoma' }}>
      <div style={{ maxWidth: '1120px', width: '100%', margin: '0 auto' }}>
        
        <header className="print-cards-header">
          <div className="print-cards-brand">
            <BrandLogo compact />
            <div className="print-cards-brand-copy">
              <h1>إدارة وطباعة كروت الإنترنت</h1>
              <p>Jassas Net Card · JASSAS SOFT PRO</p>
            </div>
          </div>
          <div className="print-cards-header-actions">
            <button type="button" className="print-cards-back studio-back-icon" aria-label="الرجوع للصفحة السابقة" title="الرجوع للصفحة السابقة" onClick={() => {
              if (typeof window !== 'undefined' && window.history.length > 1) router.back()
              else router.push('/dashboard')
            }}>
              <span aria-hidden="true">←</span>
            </button>
            <AuthThemeToggle />
          </div>
        </header>

        {studioEntry === 'choose' ? (
          <section className="studio-entry-screen" aria-labelledby="studio-entry-title">
            <div className="studio-entry-heading">
              <span className="studio-entry-kicker">JASSAS CARD STUDIO PRO</span>
              <h2 id="studio-entry-title">ابدأ تصميم كروتك</h2>
              <p>اختر نوع الكروت، ثم انتقل إلى التصميم أو تجهيز الطباعة.</p>
            </div>
            <div className="studio-entry-grid studio-entry-grid-main">
  <button type="button" className="studio-entry-card studio-entry-plain studio-entry-main-card" onClick={() => { changeTemplateCategory('plain-simple'); setStudioTask('design'); setStudioEntry('workspace') }}>
    <span className="studio-entry-art"><span><StudioIcon name="file" size={25} /></span><i>JASSAS NET</i><small>MONOCHROME COLLECTION</small></span>
    <strong>الكروت العادية</strong>
    <small>مجموعة أبيض وأسود للطباعة الاقتصادية والاحترافية، دون أي ألوان مضافة.</small>
    <span className="studio-entry-features">عادي مبسط · عادي فاخر · قوالب حبر أسود</span>
    <b>استعراض القوالب العادية ←</b>
  </button>
  <button type="button" className="studio-entry-card studio-entry-color studio-entry-main-card" onClick={() => { changeTemplateCategory('color-simple'); setStudioTask('design'); setStudioEntry('workspace') }}>
    <span className="studio-entry-art"><span><StudioIcon name="palette" size={25} /></span><i>JASSAS NET</i><small>FULL COLOR COLLECTION</small></span>
    <strong>الكروت الملونة</strong>
    <small>مجموعة ألوان متناسقة وتدرجات وتأثيرات بصرية بتصاميم متنوعة.</small>
    <span className="studio-entry-features">ملون مبسط · ملون فاخر · تدرجات وتوهج</span>
    <b>استعراض القوالب الملونة ←</b>
  </button>
</div>
          </section>
        ) : (
          <>

                    {studioTask === 'design' && <>
        {/* المعاينة الديناميكية - تظهر في وضع التصميم فقط */}
        <div ref={previewRef} className="print-cards-preview studio-preview-dock" style={{
          position: 'sticky', top: '4px', zIndex: 100, marginBottom: '12px',
          background: 'rgba(255,255,255,0.05)', backdropFilter: 'blur(18px)',
          borderRadius: '16px', padding: '10px',
          border: '1px solid rgba(124,58,237,0.38)',
          boxShadow: '0 10px 30px rgba(0,0,0,0.28)'
        }}>
          <div className="studio-preview-toolbar" style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', marginBottom: '6px' }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button onClick={() => { void exportSamplePDF() }} style={{ padding: '8px 15px', background: 'linear-gradient(135deg, #2563eb, #7c3aed)', color: '#0f172a', border: 'none', borderRadius: '8px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer', boxShadow: '0 4px 15px rgba(37,99,235,0.30)' }}>
                ▤ عينة PDF
              </button>
            </div>
          </div>
          <div style={{ display: 'flex', justifyContent: 'center' }}>
            <div className="print-cards-preview-card studio-preview-card" data-card-shape={previewCard.cardShape} data-card-style={previewCard.cardStyle} data-template-id={previewCard.templateId} data-template-layout={getTemplateLayout(previewCard.templateId)} style={{ ...getCardStyle(previewCard, activeField !== ''), maxWidth: previewCard.cardShape === 'square' ? '280px' : '440px', width: '100%', aspectRatio: previewCard.cardShape === 'square' ? '1 / 1' : '1.78 / 1', height: 'auto', maxHeight: 'none', minHeight: 0, boxSizing: 'border-box', position: 'relative', overflow: 'hidden', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.15fr)', gridTemplateAreas: '"header header" "username info"', gridTemplateRows: 'auto minmax(0, 1fr)', alignItems: 'start', gap: '6px', padding: '10px' }}>
              {previewCard.cardStyle !== 'plain' && <div aria-hidden="true" style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%) rotate(-25deg)', width: '95%', textAlign: 'center', fontSize: '16px', opacity: 0.12, fontWeight: 900, whiteSpace: 'normal', lineHeight: 1.8, pointerEvents: 'none', zIndex: 0, color: previewCard.colors.accent }}>جساس نت كرت<br />JASSAS NET CARD</div>}
              <div style={{ gridArea: 'header', minWidth: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative', zIndex: 1, marginBottom: 0 }}>
                <div style={{ flex: 1, background: previewCard.colors.panelAlt, backdropFilter: 'blur(10px)', borderRadius: '12px', padding: '10px 15px', textAlign: 'center', border: previewCard.cardStyle === 'plain' ? '0' : previewCard.borderWidth + 'px ' + previewCard.borderStyle + ' ' + previewCard.borderColor, marginRight: (previewCard.qrEnabled || previewCard.rechargeText) ? '10px' : '0', boxShadow: previewCard.cardStyle === 'plain' ? 'none' : 'inset 0 2px 10px rgba(0,0,0,0.2)' }}>
                  <div style={{ fontSize: previewCard.labelFontSize + 'px', color: previewCard.labelColor, opacity: 0.9, marginBottom: '4px' }}>{previewCard.cardStyle === 'plain' ? 'الشبكة' : '◎ الشبكة'}</div>
                  {previewCard.textStyles?.network?.show !== false && <h3 style={{ margin: 0, fontWeight: 'bold', lineHeight: 1.2, textShadow: previewCard.cardStyle === 'plain' ? 'none' : '0 3px 10px rgba(0,0,0,0.4)', ...getCardTextStyle(previewCard, 'network') }}>{previewCard.network}</h3>}
                </div>
                {(previewCard.qrEnabled || previewCard.rechargeText) && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flexShrink: 0 }}>
                    {previewCard.qrEnabled && (
                      <div style={{ background: '#fff', borderRadius: '10px', padding: '4px', boxShadow: '0 4px 15px rgba(0,0,0,0.3)', border: '2px solid ' + previewCard.colors.accent }}>
                        <QRCode cardNumber={previewCard.username} size={previewCard.qrSize} />
                      </div>
                    )}
                    {previewCard.rechargeText && previewCard.textStyles?.recharge?.show !== false && (
                      <div style={{ background: previewCard.colors.rechargeBg, borderRadius: '10px', padding: '6px 10px', boxShadow: '0 4px 15px rgba(37,99,235,0.35)', border: '1px solid ' + previewCard.colors.accent }}>
                        <div style={{ fontWeight: 'bold', whiteSpace: 'nowrap', textShadow: '0 2px 5px rgba(0,0,0,0.3)', ...getCardTextStyle(previewCard, 'recharge') }}>⚡ {previewCard.rechargeText}</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div style={{ gridArea: 'username', minWidth: 0, alignSelf: 'stretch', background: previewCard.colors.panel, backdropFilter: 'blur(10px)', borderRadius: '12px', padding: '10px 8px', position: 'relative', zIndex: 1, border: previewCard.cardStyle === 'plain' ? '1px solid #d1d5db' : '2px dashed ' + previewCard.colors.accent, marginBottom: 0, boxShadow: previewCard.cardStyle === 'plain' ? 'none' : 'inset 0 3px 10px rgba(0,0,0,0.3)' }}>
                <div style={{ fontSize: previewCard.labelFontSize + 'px', color: previewCard.labelColor, opacity: 0.9, textAlign: 'center', marginBottom: '5px' }}>{previewCard.cardStyle === 'plain' ? 'رقم الكرت / اسم المستخدم' : '№ رقم الكرت / اسم المستخدم'}</div>
                {previewCard.textStyles?.username?.show !== false && <div style={{ ...getCardTextStyle(previewCard, 'username'), fontWeight: 'bold', letterSpacing: '3px', textShadow: previewCard.cardStyle === 'plain' ? 'none' : '0 3px 10px rgba(0,0,0,0.5)' }}>{previewCard.username}</div>}
              </div>
              <div style={{ gridArea: 'info', minWidth: 0, fontSize: previewCard.infoFontSize + 'px', position: 'relative', zIndex: 1, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                <div style={{ background: previewCard.colors.panel, padding: '8px', borderRadius: '10px', textAlign: 'center', border: '1px solid ' + previewCard.colors.accent, boxShadow: previewCard.cardStyle === 'plain' ? 'none' : 'inset 0 2px 8px rgba(0,0,0,0.2)' }}>
                  <div style={{ fontSize: previewCard.labelFontSize + 'px', color: previewCard.labelColor, opacity: 0.8, marginBottom: '3px' }}>◷ الصلاحية</div>
                  {previewCard.textStyles?.validity?.show !== false && <div style={{ fontWeight: 'bold', ...getCardTextStyle(previewCard, 'validity') }}>{previewCard.validity}</div>}
                </div>
                <div style={{ background: previewCard.colors.panel, padding: '8px', borderRadius: '10px', textAlign: 'center', border: '1px solid ' + previewCard.colors.accent, boxShadow: previewCard.cardStyle === 'plain' ? 'none' : 'inset 0 2px 8px rgba(0,0,0,0.2)' }}>
                  <div style={{ fontSize: previewCard.labelFontSize + 'px', color: previewCard.labelColor, opacity: 0.8, marginBottom: '3px' }}>◴ الوقت</div>
                  {previewCard.textStyles?.time?.show !== false && <div style={{ fontWeight: 'bold', ...getCardTextStyle(previewCard, 'time') }}>{previewCard.cardTime}</div>}
                </div>
                <div style={{ background: previewCard.colors.panel, padding: '8px', borderRadius: '10px', textAlign: 'center', border: '1px solid ' + previewCard.colors.accent, boxShadow: previewCard.cardStyle === 'plain' ? 'none' : 'inset 0 2px 8px rgba(0,0,0,0.2)' }}>
                  <div style={{ fontSize: previewCard.labelFontSize + 'px', color: previewCard.labelColor, opacity: 0.8, marginBottom: '3px' }}>▦ البيانات</div>
                  {previewCard.textStyles?.data?.show !== false && <div style={{ fontWeight: 'bold', ...getCardTextStyle(previewCard, 'data') }}>{previewCard.dataPackage}</div>}
                </div>
                <div style={{ background: previewCard.colors.panel, padding: '8px', borderRadius: '10px', textAlign: 'center', border: '1px solid ' + previewCard.colors.accent, boxShadow: previewCard.cardStyle === 'plain' ? 'none' : 'inset 0 2px 8px rgba(0,0,0,0.2)' }}>
                  <div style={{ fontSize: previewCard.labelFontSize + 'px', color: previewCard.labelColor, opacity: 0.8, marginBottom: '3px' }}>¤ السعر</div>
                  {previewCard.textStyles?.price?.show !== false && <div style={{ fontWeight: 'bold', ...getCardTextStyle(previewCard, 'price') }}>{previewCard.price}</div>}
                </div>
              </div>
              {previewCard.distributor && previewCard.textStyles?.distributor?.show !== false && <div style={{ gridColumn: '1 / -1', marginTop: 0, position: 'relative', zIndex: 1, ...getCardTextStyle(previewCard, 'distributor') }}>الموزع: {previewCard.distributor}</div>}
              {previewCard.specialOffer && previewCard.textStyles?.offer?.show !== false && <div style={Object.assign(
                  {
                    gridColumn: '1 / -1',
                    marginTop: 0,
                    padding: '6px',
                    background: previewCard.colors.offerBg,
                    borderRadius: '8px',
                    textAlign: 'center' as const,
                    position: 'relative' as const,
                    zIndex: 1,
                    border: '1px solid ' + previewCard.colors.accent,
                  },
                  getCardTextStyle(previewCard, 'offer'),
                  {
                    background: previewCard.textStyles?.offer?.background && previewCard.textStyles.offer.background !== 'transparent'
                      ? previewCard.textStyles.offer.background
                      : previewCard.colors.offerBg,
                    border: Number(previewCard.textStyles?.offer?.borderWidth) > 0
                      ? getCardTextStyle(previewCard, 'offer').border
                      : '1px solid ' + previewCard.colors.accent,
                  }
                )}>✦ {previewCard.specialOffer}</div>}
              {previewCard.customMessage && previewCard.textStyles?.customMessage?.show !== false && (
                <div style={{ gridColumn: '1 / -1', ...getCardTextStyle(previewCard, 'customMessage'), marginTop: 0, position: 'relative', zIndex: 1 }}>
                  {previewCard.customMessage}
                </div>
              )}
                            {previewCard.textStyles?.warning?.show !== false && <div style={{ gridColumn: '1 / -1', marginTop: 0, position: 'relative', zIndex: 1, lineHeight: 1.6, fontWeight: 600, ...getCardTextStyle(previewCard, 'warning') }}>احتفظ بهذا الكرت بعد التسجيل لاستكمال المدة والاستفادة من الباقة كاملة</div>}
            </div>
          </div>
        </div>


        </>}

        <style jsx>{`
          .jassas-creative-dock{display:flex;gap:8px;overflow-x:auto;overscroll-behavior-x:contain;padding:9px;margin:12px 0 18px;border:1px solid rgba(214,173,85,.32);border-radius:18px;background:linear-gradient(135deg,rgba(12,31,62,.94),rgba(20,49,88,.88));box-shadow:0 12px 30px rgba(3,14,34,.18);scrollbar-width:thin}
          .jassas-creative-dock button{flex:1 0 88px;min-width:88px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:11px 8px;border:1px solid transparent;border-radius:13px;background:rgba(255,255,255,.055);color:#eaf1fb;cursor:pointer;transition:transform .2s ease,border-color .2s ease,background .2s ease}
          .jassas-creative-dock button:hover{transform:translateY(-2px);border-color:rgba(214,173,85,.55);background:rgba(255,255,255,.11)}
          .jassas-creative-dock button.is-active{background:linear-gradient(145deg,rgba(40,91,153,.8),rgba(18,48,87,.95));border-color:#d6ad55;color:#ffe7a5}
          .jassas-creative-dock strong{font-size:12px}.jassas-creative-dock small{font-size:10px;color:#b9c8dc;white-space:nowrap}
          .jassas-tool-overlay{position:fixed;inset:0;z-index:1000;display:flex;align-items:flex-end;justify-content:center;padding:16px;background:rgba(3,12,28,.62);backdrop-filter:blur(9px)}
          .jassas-tool-sheet{width:min(100%,620px);max-height:min(82vh,760px);overflow:auto;padding:20px;border:1px solid rgba(214,173,85,.5);border-radius:24px 24px 18px 18px;background:linear-gradient(155deg,#f8fbff,#eaf1f9 70%,#fff);color:#142b49;box-shadow:0 25px 80px rgba(0,0,0,.34);animation:jassas-sheet-in .24s ease-out}
          .jassas-tool-sheet-head{display:flex;justify-content:space-between;align-items:center;gap:12px;padding-bottom:14px;margin-bottom:16px;border-bottom:1px solid #d5dfeb}
          .jassas-tool-sheet-head span{font-size:10px;letter-spacing:1.5px;color:#9a742e;font-weight:900}.jassas-tool-sheet-head h2{font-size:21px;margin:5px 0 0;color:#15365f}
          .jassas-tool-sheet-head>button{width:38px;height:38px;border:0;border-radius:12px;background:#e2eaf4;color:#17375e;font-size:25px;cursor:pointer}
          .jassas-tool-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:13px}
          .jassas-tool-field{display:flex;flex-direction:column;gap:9px;padding:13px;border:1px solid #d8e1ec;border-radius:14px;background:#fff;font-size:13px;font-weight:700;color:#344b68;min-width:0}
          .jassas-tool-field input:not([type=range]):not([type=color]),.jassas-tool-field select{width:100%;min-height:42px;padding:9px 11px;border:1px solid #cbd7e5;border-radius:10px;background:#f8fafc;color:#132d4e;font:inherit}
          .jassas-tool-field input[type=range]{width:100%;accent-color:#245b9c}.jassas-tool-field input[type=color]{width:100%;height:38px;border:0;background:transparent}
          .jassas-tool-readout{grid-column:1/-1;padding:16px;border-radius:14px;background:linear-gradient(135deg,#102b50,#24578c);color:#fff;display:flex;flex-direction:column;gap:6px}
          .jassas-tool-readout span,.jassas-tool-readout small{color:#c7d8ec;font-size:12px}.jassas-tool-readout strong{font-size:26px;letter-spacing:2px;color:#f5d98d}
          .jassas-shape-options{display:flex;gap:8px}.jassas-shape-options button{flex:1;min-height:42px;border:1px solid #cbd7e5;border-radius:10px;background:#f8fafc;color:#24415f;font-weight:700}.jassas-shape-options button.is-active{background:#173d6c;color:#ffe7a5;border-color:#d6ad55}
          .jassas-tool-sheet-foot{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-top:18px;padding-top:14px;border-top:1px solid #d5dfeb}.jassas-tool-sheet-foot span{font-size:11px;color:#62748b}.jassas-tool-sheet-foot button{min-width:90px;min-height:42px;border:0;border-radius:12px;background:linear-gradient(135deg,#1c4d83,#286aa8);color:#fff;font-weight:800}
          @keyframes jassas-sheet-in{from{opacity:0;transform:translateY(18px)}to{opacity:1;transform:translateY(0)}}
          #studio-section-typography{display:none!important}
          @media(max-width:520px){.jassas-tool-grid{grid-template-columns:1fr}.jassas-tool-sheet{padding:16px}.jassas-tool-sheet-foot{align-items:stretch;flex-direction:column}.jassas-tool-sheet-foot button{width:100%}}
        `}</style>
        <nav className="jassas-creative-dock" aria-label="أدوات الاستوديو">
          <button type="button" className={studioTask === 'design' ? 'is-active' : ''} onClick={() => { setStudioTask('design'); goToStudioStep('identity') }}>
            <StudioIcon name="palette" size={19} /><strong>التصميم</strong><small>الهوية والمظهر</small>
          </button>
          <button type="button" onClick={() => { setStudioTask('design'); document.getElementById('studio-section-templates')?.scrollIntoView({behavior:'smooth',block:'start'}) }}>
            <StudioIcon name="layers" size={19} /><strong>القوالب</strong><small>معرض جساس</small>
          </button>
          <button type="button" onClick={() => setActiveToolPanel('numbers')}>
            <StudioIcon name="number" size={19} /><strong>الأرقام</strong><small>الطول والتوليد</small>
          </button>
          <button type="button" onClick={() => setActiveToolPanel('typography')}>
            <StudioIcon name="type" size={19} /><strong>الكتابة</strong><small>الخط والتنسيق</small>
          </button>
          <button type="button" onClick={() => setActiveToolPanel('dimensions')}>
            <StudioIcon name="ruler" size={19} /><strong>الأبعاد</strong><small>الشكل والإطار</small>
          </button>
          <button type="button" className={studioTask === 'print' ? 'is-active' : ''} onClick={() => { setStudioTask('print'); goToStudioStep('print') }}>
            <StudioIcon name="printer" size={19} /><strong>الطباعة</strong><small>الورق وPDF</small>
          </button>
          <button type="button" onClick={() => document.getElementById('batch-history-heading')?.scrollIntoView({behavior:'smooth',block:'start'})}>
            <StudioIcon name="history" size={19} /><strong>السجل</strong><small>الدفعات</small>
          </button>
        </nav>

        {activeToolPanel && (
          <div className="jassas-tool-overlay" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setActiveToolPanel(null) }}>
            <section className="jassas-tool-sheet" role="dialog" aria-modal="true" aria-labelledby="jassas-tool-title">
              <div className="jassas-tool-sheet-head">
                <div>
                  <span>JASSAS QUICK CONTROLS</span>
                  <h2 id="jassas-tool-title">{activeToolPanel === 'numbers' ? 'استوديو الأرقام' : activeToolPanel === 'typography' ? 'استوديو الكتابة' : 'استوديو الأبعاد'}</h2>
                </div>
                <button type="button" aria-label="إغلاق" onClick={() => setActiveToolPanel(null)}>×</button>
              </div>

              {activeToolPanel === 'numbers' && (
                <div className="jassas-tool-grid">
                  <label className="jassas-tool-field">بادئة رقم الكرت
                    <input inputMode="numeric" value={formData.usernamePrefix} maxLength={12} onChange={(event) => setFormData({...formData, usernamePrefix:event.target.value.replace(/[^0-9]/g,'').slice(0,12)})} />
                  </label>
                  <label className="jassas-tool-field">طول الرقم: <b>{formData.usernameLength} أرقام</b>
                    <input type="range" min="6" max="12" value={formData.usernameLength} onChange={(event) => setFormData({...formData, usernameLength:Number(event.target.value)})} />
                  </label>
                  <label className="jassas-tool-field">كمية الكروت
                    <input type="number" min="1" max="10000" value={cardsCountDraft} onChange={(event) => setCardsCountDraft(event.target.value)} />
                  </label>
                  <label className="jassas-tool-field">أعمدة الورقة
                    <select value={colsCountDraft} onChange={(event) => {setColsCountDraft(event.target.value); setFormData({...formData,colsCount:Number(event.target.value)||1})}}>
                      {[1,2,3,4,5,6].map((n)=><option key={n} value={n}>{n} أعمدة</option>)}
                    </select>
                  </label>
                  <div className="jassas-tool-readout"><span>مثال مباشر للرقم</span><strong>{previewNumber}</strong><small>تتغير المعاينة فوراً عند تعديل البادئة أو الطول.</small></div>
                </div>
              )}

              {activeToolPanel === 'typography' && (
                <div className="jassas-tool-grid">
                  <label className="jassas-tool-field">العنصر المراد تنسيقه
                    <select value={selectedTextStyleKey} onChange={(event) => setSelectedTextStyleKey(event.target.value)}>
                      <option value="network">اسم الشبكة</option><option value="username">رقم الكرت</option><option value="validity">الصلاحية</option><option value="time">الوقت</option><option value="data">البيانات</option><option value="price">السعر</option><option value="distributor">الموزع</option><option value="offer">العرض</option><option value="recharge">نص الشحن</option><option value="customMessage">العبارة الحرة</option><option value="warning">التنبيه</option>
                    </select>
                  </label>
                  <label className="jassas-tool-field">حجم الخط: <b>{selectedTextStyle.fontSize}px</b>
                    <input type="range" min="8" max="40" value={selectedTextStyle.fontSize} onChange={(event) => setFormData({...formData,textStyles:{...formData.textStyles,[selectedTextStyleKey]:{...selectedTextStyle,fontSize:Number(event.target.value)}}})} />
                  </label>
                  <label className="jassas-tool-field">نوع الخط
                    <select value={selectedTextStyle.fontFamily} onChange={(event) => setFormData({...formData,textStyles:{...formData.textStyles,[selectedTextStyleKey]:{...selectedTextStyle,fontFamily:event.target.value}}})}>
                      <option value="default">افتراضي</option><option value="arabic">عربي واضح</option><option value="kufi">كوفي</option><option value="naskh">نسخ</option><option value="system">خط النظام</option><option value="sans">حديث</option><option value="serif">كلاسيكي</option><option value="mono">رقمي</option>
                    </select>
                  </label>
                  <label className="jassas-tool-field">محاذاة الكتابة
                    <select value={selectedTextStyle.align} onChange={(event) => setFormData({...formData,textStyles:{...formData.textStyles,[selectedTextStyleKey]:{...selectedTextStyle,align:event.target.value}}})}>
                      <option value="right">يمين</option><option value="center">وسط</option><option value="left">يسار</option>
                    </select>
                  </label>
                  <label className="jassas-tool-field">لون الكتابة
                    <input type="color" disabled={formData.cardStyle === 'plain'} value={selectedTextStyle.color} onChange={(event) => setFormData({...formData,textStyles:{...formData.textStyles,[selectedTextStyleKey]:{...selectedTextStyle,color:event.target.value}}})} />
                  </label>
                  <label className="jassas-tool-field">إظهار العنصر
                    <select value={selectedTextStyle.show === false ? 'no' : 'yes'} onChange={(event) => setFormData({...formData,textStyles:{...formData.textStyles,[selectedTextStyleKey]:{...selectedTextStyle,show:event.target.value === 'yes'}}})}>
                      <option value="yes">ظاهر على الكرت</option><option value="no">مخفي</option>
                    </select>
                  </label>
                </div>
              )}

              {activeToolPanel === 'dimensions' && (
                <div className="jassas-tool-grid">
                  <div className="jassas-tool-field"><span>شكل البطاقة</span>
                    <div className="jassas-shape-options">
                      <button type="button" className={formData.cardShape === 'rectangle' ? 'is-active' : ''} onClick={() => setFormData({...formData,cardShape:'rectangle'})}>▭ مستطيل</button>
                      <button type="button" className={formData.cardShape === 'square' ? 'is-active' : ''} onClick={() => setFormData({...formData,cardShape:'square'})}>□ مربع</button>
                    </div>
                  </div>
                  <label className="jassas-tool-field">سمك الإطار: <b>{formData.borderWidth}px</b>
                    <input type="range" min="1" max="8" value={formData.borderWidth} onChange={(event) => setFormData({...formData,borderWidth:Number(event.target.value)})} />
                  </label>
                  <label className="jassas-tool-field">حجم رمز QR: <b>{formData.qrSize}px</b>
                    <input type="range" min="40" max="80" value={formData.qrSize} onChange={(event) => setFormData({...formData,qrSize:Number(event.target.value)})} />
                  </label>
                  <label className="jassas-tool-field">تأثير البطاقة
                    <select value={formData.cardEffect} onChange={(event) => setFormData({...formData,cardEffect:event.target.value})}>
                      <option value="plain">بسيط</option><option value="gradient">تدرج لوني</option><option value="3d">بارز ثلاثي الأبعاد</option><option value="shadow">ظل ناعم</option><option value="glow">توهج</option>
                    </select>
                  </label>
                </div>
              )}
              <div className="jassas-tool-sheet-foot">
                <span>التغييرات تنعكس مباشرة على معاينة الكرت.</span>
                <button type="button" onClick={() => setActiveToolPanel(null)}>تم</button>
              </div>
            </section>
          </div>
        )}

        {studioTask === 'design' && (
          <div className="studio-template-area">
          <section id="studio-section-templates" className="jassas-template-engine" aria-label="محرك قوالب جساس"
            onTouchStart={(event) => { templateSwipeStartX.current = event.touches[0]?.clientX ?? null }}
            onTouchEnd={(event) => {
              const start = templateSwipeStartX.current;
              const end = event.changedTouches[0]?.clientX;
              templateSwipeStartX.current = null;
              if (start === null || typeof end !== "number" || Math.abs(end - start) < 55) return;
              const next = templateCategory === "plain-simple" ? "plain-luxury" : templateCategory === "plain-luxury" ? "plain-simple" : templateCategory === "color-simple" ? "color-luxury" : "color-simple";
              changeTemplateCategory(next);
            }}>
            <div className="jassas-template-heading">
              <div>
                <span className="jassas-template-kicker">JASSAS TEMPLATE ENGINE PRO</span>
                <h3>مكتبة التصميم الاحترافية</h3>
                <p>العادي أبيض وأسود حصراً، والملون بنظام ألوان مستقل. اختر المبسط أو الفاخر ثم طبّق القالب أو احفظ تصميمك.</p>
              </div>
              <button type="button" className="jassas-template-back" onClick={() => setStudioEntry('choose')}>← أنواع الكروت</button>
              <span className="jassas-template-count">{customTemplates.length}/12 قوالبك</span>
            </div>
            <div className="jassas-template-page-heading">
  <span className="jassas-template-mode-label">{templateCategory.startsWith('plain-') ? 'MONOCHROME COLLECTION' : 'FULL COLOR COLLECTION'}</span>
  <strong>{templateCategory.startsWith('plain-') ? 'مكتبة الكروت العادية' : 'مكتبة الكروت الملونة'}</strong>
  <small>{templateCategory.startsWith('plain-') ? 'كل التصاميم أبيض وأسود؛ اختر مستوى البساطة أو الفخامة.' : 'اختر تصميماً عملياً هادئاً أو هوية ملونة فاخرة.'}</small>
</div>
<div className="jassas-template-categories jassas-template-subcategories" role="tablist" aria-label="مستوى تصميم القوالب">
  {(templateCategory.startsWith('plain-')
    ? [{ id: 'plain-simple', title: 'عادي مبسط', sub: 'واضح واقتصادي', icon: '▤' }, { id: 'plain-luxury', title: 'عادي فاخر', sub: 'نقوش وإطارات أحادية', icon: '♛' }]
    : [{ id: 'color-simple', title: 'ملون مبسط', sub: 'ألوان متوازنة', icon: '◈' }, { id: 'color-luxury', title: 'ملون فاخر', sub: 'تأثيرات وتدرجات', icon: '✦' }]).map((category) => (
    <button key={category.id} type="button" role="tab" aria-selected={templateCategory === category.id} className={templateCategory === category.id ? 'is-active' : ''} onClick={() => changeTemplateCategory(category.id)}>
      <span><StudioIcon name={STUDIO_ICON_BY_GLYPH[category.icon] || 'sparkles'} size={18} /></span>
      <strong>{category.title}</strong><small>{category.sub}</small>
      <em className="jassas-template-category-count">{CARD_DESIGN_TEMPLATES.filter((template) => template.category === category.id).length} قوالب</em>
    </button>
  ))}
</div>
<div className="jassas-template-page-controls"><span>اسحب يميناً أو يساراً للتنقل بين الصفحات</span>
  <button type="button" onClick={() => changeTemplateCategory(templateCategory === 'plain-simple' ? 'plain-luxury' : templateCategory === 'plain-luxury' ? 'plain-simple' : templateCategory === 'color-simple' ? 'color-luxury' : 'color-simple')}>التصنيف التالي ←</button>
</div><div className="jassas-template-grid jassas-template-page-grid" key={templateCategory}>
              {CARD_DESIGN_TEMPLATES.filter((template) => template.category === templateCategory).map((template) => {
                const selected = activeDesignTemplate === template.id
                const swatches: Record<string,string> = {
                  'plain-paper': 'linear-gradient(145deg,#ffffff 0%,#f8fafc 72%,#e5e7eb 100%)',
                  'plain-ink': 'linear-gradient(145deg,#ffffff 0%,#e5e7eb 52%,#111827 53%,#111827 56%,#ffffff 57%)',
                  'plain-blueprint': 'linear-gradient(90deg,transparent 48%,#9ca3af 49%,#9ca3af 51%,transparent 52%),linear-gradient(0deg,#fff,#f3f4f6)',
                  'plain-gold-frame': 'linear-gradient(145deg,#ffffff 0%,#f9fafb 100%)',
                  'plain-noir': 'linear-gradient(145deg,#ffffff 0%,#d1d5db 100%)',
                  'plain-heritage': 'linear-gradient(145deg,#ffffff 0%,#f3f4f6 100%)',
                  'color-ocean': 'linear-gradient(135deg,#075985,#0891b2,#67e8f9)',
                  'color-sky': 'linear-gradient(135deg,#fff,#bfdbfe,#2563eb)',
                  'color-emerald': 'linear-gradient(135deg,#064e3b,#65a30d,#d9f99d)',
                  'color-royal': 'linear-gradient(135deg,#071b3a,#2457a6,#d6ad55)',
                  'color-midnight': 'linear-gradient(135deg,#020617,#111827,#facc15)',
                  'color-amethyst': 'linear-gradient(135deg,#312e81,#8b5cf6,#e9d5ff)',
                  'plain-ledger': 'linear-gradient(90deg,#fff 0 24%,#d1d5db 24.5% 25%,#fff 25.5% 49%,#d1d5db 49.5% 50%,#fff 50.5%),linear-gradient(#fff,#e5e7eb)',
                  'plain-stamp': 'radial-gradient(circle at center,#fff 0 28%,#e5e7eb 29% 30%,#fff 31% 100%)',
                  'plain-arch': 'linear-gradient(90deg,#111827 0 2%,#fff 2% 98%,#111827 98%),linear-gradient(#fff,#e5e7eb)',
                  'plain-seal': 'radial-gradient(circle at 50% 50%,#fff 0 36%,#d1d5db 37% 39%,#fff 40%)',
                  'color-lagoon': 'linear-gradient(135deg,#064e3b,#0e7490,#5eead4)',
                  'color-citrus': 'linear-gradient(135deg,#14532d,#84cc16,#facc15)',
                  'color-obsidian': 'linear-gradient(135deg,#09090b,#27272a 58%,#b45309)',
                  'color-sapphire': 'linear-gradient(135deg,#082f49,#1d4ed8,#cbd5e1)',
                  'color-firestorm': 'linear-gradient(125deg,#240000,#8f0b16,#f04418,#ffb21c,#fff0a6)',
                  'color-neon-spectrum': 'linear-gradient(135deg,#09051f,#5122a8,#087eae,#36f1cd)',
                  'color-aurora': 'linear-gradient(125deg,#062b35,#087f70,#4c4cb8,#b56bd8)',
                  'color-royal-stripes': 'repeating-linear-gradient(135deg,#07152f 0 12px,#174ea6 12px 24px,#07152f 24px 36px,#b78a2c 36px 42px)',
                  'plain-double-engrave': 'linear-gradient(white,white),repeating-linear-gradient(0deg,#111827 0 1px,transparent 1px 7px)',
                  'plain-architect': 'linear-gradient(90deg,#111827 0 2%,#fff 2% 98%,#111827 98%),linear-gradient(#fff,#e5e7eb)',
                  'plain-black-band': 'linear-gradient(180deg,#111827 0 38%,#fff 38% 100%)',
                  'plain-editorial': 'linear-gradient(180deg,#fff 0 30%,#111827 30% 32%,#fff 32% 100%)',
                  'color-cobalt-band': 'linear-gradient(180deg,#071b3a 0 38%,#2457a6 38% 72%,#d6ad55 72% 100%)',

                  'plain-layout-right': 'linear-gradient(90deg,#f8fafc 0 56%,#111827 56% 58%,#fff 58% 100%)',
                  'plain-layout-top': 'linear-gradient(180deg,#111827 0 24%,#fff 24% 100%)',
                  'plain-layout-column': 'linear-gradient(90deg,#111827 0 34%,#f9fafb 34% 100%)',
                  'plain-layout-footer': 'linear-gradient(180deg,#fff 0 70%,#111827 70% 73%,#f3f4f6 73% 100%)',
                  'color-layout-right': 'linear-gradient(90deg,#eff6ff 0 54%,#075985 54% 100%)',
                  'color-layout-bottom': 'linear-gradient(180deg,#dbeafe 0 68%,#1d4ed8 68% 100%)',
                  'color-layout-split': 'linear-gradient(90deg,#071b3a 0 38%,#2563eb 38% 100%)',
                  'color-layout-brand': 'linear-gradient(180deg,#111827 0 70%,#d6ad55 70% 100%)',

                  'plain-stamp': 'radial-gradient(circle at 50% 50%,#fff 0 32%,#111827 33% 35%,#fff 36% 100%)',
                  'plain-seal': 'radial-gradient(circle at 50% 50%,#fff 0 34%,#6b7280 35% 38%,#fff 39% 100%)',
                  'color-royal-stripes': 'repeating-linear-gradient(135deg,#07152f 0 10px,#174ea6 10px 20px,#d6ad55 20px 24px)',
                }
                return (
                  <button key={template.id} type="button" aria-pressed={selected}
                    className={'jassas-template-card' + (selected ? ' is-selected' : '')}
                    onClick={() => applyDesignSnapshot(template, template.id, template.category)}>
                    <span className="jassas-template-art" data-category={template.category} data-template-id={template.id} data-template-layout={getTemplateLayout(template.id)} style={{ background: swatches[template.id] }}>
                      <span className="jassas-template-art-inner"><b>JASSAS NET</b><strong>86 123456</strong><small>INTERNET CARD</small></span>
                    </span>
                    <span className="jassas-template-meta"><strong>{template.name}</strong><small>{template.note}</small></span>
                    <span className="jassas-template-check">{selected ? '✓ مطبق' : 'تطبيق القالب'}</span>
                  </button>
                )
              })}
            </div>
            <div className="jassas-custom-library">
              <div className="jassas-custom-library-title">
                <div><strong>قوالبي المحفوظة</strong><small>تُحفظ في حسابك وتظهر عند تسجيل الدخول من أي جهاز.</small></div>
                <span>{customTemplates.length} من 12</span>
              </div>
              <div className="jassas-save-template-row">
                <input value={customTemplateName} maxLength={48} onChange={(event) => setCustomTemplateName(event.target.value)}
                  placeholder="اسم القالب الذي تريد حفظه" aria-label="اسم القالب المخصص" />
                <button type="button" onClick={() => void saveCustomTemplate()} disabled={customTemplates.length >= 12}>＋ حفظ التصميم الحالي</button>
              </div>
              {customTemplates.length === 0 ? (
                <p className="jassas-empty-templates">لم تحفظ قوالب بعد. اضبط التصميم ثم احفظه هنا لتستخدمه لاحقاً.</p>
              ) : (
                <>
                  <label className="jassas-template-search">
                    <span>بحث في قوالبك المحفوظة</span>
                    <input type="search" value={customTemplateQuery} onChange={(event) => setCustomTemplateQuery(event.target.value)}
                      placeholder="ابحث باسم القالب أو فئته…" aria-label="البحث في القوالب المحفوظة" />
                  </label>
                  <p className="jassas-template-search-count">عرض {filteredCustomTemplates.length} من {customTemplates.length} قالب</p>
                  {filteredCustomTemplates.length === 0 ? (
                    <p className="jassas-empty-templates">لا توجد قوالب تطابق البحث. جرّب كلمة أخرى.</p>
                  ) : (
                    <div className="jassas-saved-template-list">
                      {filteredCustomTemplates.map((template) => (
                        <div className="jassas-saved-template" key={template.id}>
                          <button type="button" className="jassas-saved-template-apply"
                            onClick={() => applyDesignSnapshot(template.design, 'saved:' + template.id, template.category)}>
                            <span className="jassas-saved-template-icon">✦</span>
                            <span><strong>{template.name}</strong><small>{template.category === 'plain-simple' ? 'عادي مبسط' : template.category === 'plain-luxury' ? 'عادي فاخر' : template.category === 'color-simple' ? 'ملون مبسط' : 'ملون فاخر'}</small></span>
                            <b>تطبيق</b>
                          </button>
                          <button type="button" aria-label={'نسخ ' + template.name} title="إنشاء نسخة مستقلة" onClick={() => void duplicateCustomTemplate(template)} disabled={customTemplates.length >= 12}>⧉</button>
                          <button type="button" aria-label={'تعديل اسم ' + template.name} title="تعديل الاسم" onClick={() => void renameCustomTemplate(template)}>✎</button>
                          <button type="button" aria-label={'حذف ' + template.name} title="حذف القالب" onClick={() => void deleteCustomTemplate(template)}>×</button>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </section>
          </div>
        )}

        <section aria-labelledby="batch-history-heading" data-active-step={activeStudioSection} style={{ marginBottom: '20px', padding: '20px', borderRadius: '18px', background: 'rgba(255,255,255,0.06)', border: '1px solid rgba(214,173,85,0.45)', boxShadow: '0 8px 28px rgba(0,0,0,0.18)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '12px', flexWrap: 'wrap', marginBottom: '14px' }}>
            <div>
              <h2 id="batch-history-heading" style={{ color: '#f3d58a', margin: 0, fontSize: '19px' }}>◫ سجل دفعات الطباعة</h2>
              <p style={{ color: '#cbd5e1', margin: '6px 0 0', fontSize: '13px' }}>استرجع أي دفعة سابقة واطبعها بنفس تصميمها دون خصم جديد.</p>
            </div>
            <button type="button" onClick={() => {
              setHistoryLoading(true)
              setHistoryError('')
              void fetch('/api/print-cards', { cache: 'no-store' })
                .then(async (response) => {
                  const result = await response.json().catch(() => null)
                  if (!response.ok || result?.success !== true) throw new Error(result?.message || 'تعذر تحديث السجل.')
                  setBatchHistory(Array.isArray(result.batches) ? result.batches : [])
                })
                .catch((error) => setHistoryError(error instanceof Error ? error.message : 'تعذر تحديث السجل.'))
                .finally(() => setHistoryLoading(false))
            }} disabled={historyLoading} style={{ minHeight: '42px', padding: '9px 14px', borderRadius: '10px', border: '1px solid rgba(214,173,85,0.5)', background: 'rgba(30,64,175,0.35)', color: '#fff', fontWeight: 700, cursor: historyLoading ? 'wait' : 'pointer' }}>
              {historyLoading ? 'جارٍ التحديث...' : '↻ تحديث السجل'}
            </button>
          </div>

          {batchHistory.length > 0 && (
            <div className="studio-history-tools">
              <div className="studio-history-stat">
                <strong>{batchHistory.length}</strong>
                <span>دفعة محفوظة</span>
              </div>
              <div className="studio-history-stat">
                <strong>{historyCardsTotal.toLocaleString('en-US')}</strong>
                <span>كرت في السجل المحمّل</span>
              </div>
              <label className="studio-history-search">
                <span>بحث في الدفعات</span>
                <input type="search" value={historyQuery} onChange={(event) => setHistoryQuery(event.target.value)}
                  placeholder="ابحث بالعدد أو التاريخ أو معرّف الدفعة…" aria-label="البحث في سجل دفعات الطباعة" />
              </label>
              <p className="studio-history-result-count">عرض {filteredBatchHistory.length} من {batchHistory.length} دفعة</p>
            </div>
          )}

          {historyError && <p role="alert" style={{ color: '#fca5a5', fontSize: '13px' }}>{historyError}</p>}
          {historyLoading && batchHistory.length === 0 && <p role="status" style={{ color: '#cbd5e1' }}>جارٍ تحميل الدفعات...</p>}
          {!historyLoading && !historyError && batchHistory.length === 0 && <p style={{ color: '#cbd5e1', fontSize: '14px' }}>لا توجد دفعات محفوظة حتى الآن.</p>}
          {batchHistory.length > 0 && filteredBatchHistory.length === 0 && (
            <p role="status" style={{ color: '#cbd5e1', fontSize: '14px' }}>لا توجد دفعات تطابق عبارة البحث. جرّب رقماً أو تاريخاً أو جزءاً من المعرّف.</p>
          )}

          {filteredBatchHistory.length > 0 && (
            <div style={{ display: 'grid', gap: '10px' }}>
              {filteredBatchHistory.map((batch) => (
                <div key={batch.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap', padding: '13px', borderRadius: '12px', background: 'rgba(15,23,42,0.55)', border: '1px solid rgba(148,163,184,0.2)' }}>
                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ color: '#f8fafc', fontWeight: 800, fontSize: '14px' }}>{Number(batch.card_count) || 0} كرت</div>
                    <div style={{ color: '#cbd5e1', fontSize: '12px', marginTop: '5px' }}>
                      {batch.created_at ? new Date(batch.created_at).toLocaleString('ar') : 'تاريخ غير متاح'}
                    </div>
                    <div style={{ color: '#f3d58a', fontSize: '12px', marginTop: '4px' }}>
                      الرصيد بعد الحفظ: {batch.cards_remaining ?? 'غير متاح'}
                    </div>
                    <div className="studio-history-id" title={String(batch.id)}>معرّف الدفعة: {String(batch.id).slice(0, 8)}…</div>
                  </div>
                  <button type="button" onClick={() => void restoreBatch(String(batch.id))} disabled={restoringBatchId !== null} style={{ minHeight: '44px', padding: '10px 14px', borderRadius: '10px', border: '1px solid rgba(96,165,250,0.65)', background: 'linear-gradient(135deg,#1d4ed8,#4338ca)', color: '#fff', fontWeight: 800, cursor: restoringBatchId !== null ? 'wait' : 'pointer', opacity: restoringBatchId !== null && restoringBatchId !== batch.id ? 0.55 : 1 }}>
                    {restoringBatchId === batch.id ? 'جارٍ الاسترجاع...' : 'استرجاع وإعادة طباعة'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        {restoredBatchId && printedCards.length > 0 && (
          <div role="status" style={{ marginBottom: '18px', padding: '18px', borderRadius: '16px', background: 'rgba(59,130,246,0.12)', border: '1px solid rgba(96,165,250,0.55)', color: '#e2e8f0' }}>
            <div style={{ fontWeight: 800, marginBottom: '8px', color: '#bfdbfe' }}>تم استرجاع الدفعة المحفوظة</div>
            <p style={{ fontSize: '14px', lineHeight: 1.8, marginBottom: '12px' }}>هذه إعادة طباعة فقط. لن يتم إرسال طلب حفظ ولن يُخصم أي رصيد.</p>
            <button type="button" onClick={async () => {
              const prepared = await exportSamplePDF(printedCards, true, undefined, batchPrintSnapshot?.settings || formData)
              if (prepared) alert('تم تجهيز صفحة الطباعة للدفعة المسترجعة.')
            }} style={{ width: '100%', minHeight: '48px', padding: '13px 16px', border: '1px solid rgba(147,197,253,0.7)', borderRadius: '12px', background: 'linear-gradient(135deg, #1d4ed8, #4338ca)', color: '#fff', fontWeight: 800, cursor: 'pointer' }}>
              ▣ إعادة طباعة الدفعة المسترجعة
            </button>
          </div>
        )}

        {printRetryAvailable && printedCards.length > 0 && (
          <div role="status" style={{ marginBottom: '18px', padding: '18px', borderRadius: '16px', background: 'rgba(16,185,129,0.10)', border: '1px solid rgba(16,185,129,0.55)', color: '#e2e8f0' }}>
            <div style={{ fontWeight: 800, marginBottom: '8px', color: '#6ee7b7' }}>تم حفظ الدفعة — الطباعة لم تكتمل</div>
            <p style={{ fontSize: '14px', lineHeight: 1.8, marginBottom: '12px' }}>أعد تجهيز صفحة الطباعة للدفعة نفسها. لن يُرسل طلب حفظ جديد ولن يُخصم الرصيد مرة أخرى.</p>
            <button
              onClick={async () => {
                const prepared = await exportSamplePDF(printedCards, true, undefined, batchPrintSnapshot?.settings || formData)
                if (prepared) {
                  setPrintRetryAvailable(false)
                  alert('تم تجهيز صفحة الطباعة للدفعة المحفوظة.')
                }
              }}
              style={{ width: '100%', padding: '13px 16px', border: '1px solid rgba(110,231,183,0.6)', borderRadius: '12px', background: 'linear-gradient(135deg, #047857, #059669)', color: '#fff', fontWeight: 800, cursor: 'pointer' }}
            >
              إعادة طباعة الدفعة المحفوظة
            </button>
          </div>
        )}

        {/* إعدادات الكرت */}
        <div className="print-cards-settings" data-active-step={activeStudioSection} style={{ background: 'rgba(255,255,255,0.05)', backdropFilter: 'blur(20px)', borderRadius: '20px', padding: '25px', border: '2px solid rgba(124,58,237,0.30)', boxShadow: '0 10px 40px rgba(0,0,0,0.3)' }}>
          <h2 style={{ color: '#FFD700', marginBottom: '20px', fontSize: '22px', fontWeight: 'bold', display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span style={{ fontSize: '28px' }}>⚙️</span> إعدادات الكرت
          </h2>

          <InputRow activeField={activeField} label="البروفايل" icon="◉" fieldId="profile">
            <select value={formData.profile} onChange={(e) => { setFormData({...formData, profile: e.target.value}); setActiveField('profile') }} style={{ flex: 1, padding: '12px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '10px', color: '#fff', fontSize: '15px', textAlign: 'center' }}>
              <option value="DEFAULT">DEFAULT</option>
              <option value="PREMIUM">PREMIUM</option>
              <option value="BASIC">BASIC</option>
            </select>
          </InputRow>

          <InputRow activeField={activeField} label="الصلاحية" icon="✓" fieldId="validity">
            <div style={{ display: 'flex', gap: '8px', flex: 1 }}>
              <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={formData.validity} onChange={(e) => { setFormData({...formData, validity: e.target.value.replace(/[^0-9]/g, '')}); setActiveField('validity') }} style={{ flex: 1, padding: '10px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '8px', color: '#fff', fontSize: '14px', textAlign: 'center' }} />
              <select value={formData.validityType} onChange={(e) => { setFormData({...formData, validityType: e.target.value}); setActiveField('validity') }} style={{ flex: 2, padding: '10px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '8px', color: '#fff', fontSize: '14px', textAlign: 'center' }}>
                <option value="no-expiry">بدون مدة</option>
                <option value="hour">ساعة</option>
                <option value="day">يوم</option>
                <option value="week">أسبوع</option>
                <option value="month">شهر</option>
              </select>
            </div>
          </InputRow>

          <InputRow activeField={activeField} label="مدة المستخدم" icon="◷" fieldId="userDuration">
            <div style={{ display: 'flex', gap: '8px', flex: 1 }}>
              <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={formData.userDuration} onChange={(e) => { setFormData({...formData, userDuration: e.target.value.replace(/[^0-9]/g, '')}); setActiveField('userDuration') }} style={{ flex: 1, padding: '10px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '8px', color: '#fff', fontSize: '14px', textAlign: 'center' }} />
              <select value={formData.userDurationType} onChange={(e) => { setFormData({...formData, userDurationType: e.target.value}); setActiveField('userDuration') }} style={{ flex: 2, padding: '10px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '8px', color: '#fff', fontSize: '14px', textAlign: 'center' }}>
                <option value="no-expiry">بدون مدة</option>
                <option value="hour">ساعة</option>
                <option value="day">يوم</option>
                <option value="week">أسبوع</option>
                <option value="month">شهر</option>
              </select>
            </div>
          </InputRow>

          <InputRow activeField={activeField} label="باقة البيانات" icon="▦" fieldId="dataPackage">
            <div style={{ display: 'flex', gap: '8px', flex: 1 }}>
              <select value={formData.dataPackage} onChange={(e) => { setFormData({...formData, dataPackage: e.target.value}); setActiveField('dataPackage') }} style={{ flex: 1, padding: '10px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '8px', color: '#fff', fontSize: '14px', textAlign: 'center' }}>
                <option value="unlimited">بدون حد</option>
                <option value="limited">محدد</option>
              </select>
              {formData.dataPackage === 'limited' && (
                <>
                  <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={formData.dataAmount} onChange={(e) => { setFormData({...formData, dataAmount: e.target.value.replace(/[^0-9]/g, '')}); setActiveField('dataPackage') }} style={{ flex: 1, padding: '10px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '8px', color: '#fff', fontSize: '14px', textAlign: 'center' }} />
                  <select value={formData.dataUnit} onChange={(e) => { setFormData({...formData, dataUnit: e.target.value}); setActiveField('dataPackage') }} style={{ flex: 1, padding: '10px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '8px', color: '#fff', fontSize: '14px', textAlign: 'center' }}>
                    <option value="MB">MB</option>
                    <option value="GB">GB</option>
                  </select>
                </>
              )}
            </div>
          </InputRow>

          <InputRow activeField={activeField} label="اسم الشبكة" icon="◎" fieldId="network">
            <input type="text" value={formData.networkName} onChange={(e) => { setFormData({...formData, networkName: e.target.value}); setActiveField('network') }} style={{ flex: 1, padding: '12px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '10px', color: '#fff', fontSize: '15px', textAlign: 'center' }} />
          </InputRow>

          <InputRow activeField={activeField} label="وقت الكرت" icon="" fieldId="cardTime">
            <div style={{ display: 'flex', gap: '8px', flex: 1 }}>
              <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={formData.cardTime} onChange={(e) => { setFormData({...formData, cardTime: e.target.value.replace(/[^0-9]/g, '')}); setActiveField('cardTime') }} style={{ flex: 1, padding: '10px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '8px', color: '#fff', fontSize: '14px', textAlign: 'center' }} />
              <select value={formData.cardTimeType} onChange={(e) => { setFormData({...formData, cardTimeType: e.target.value}); setActiveField('cardTime') }} style={{ flex: 2, padding: '10px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '8px', color: '#fff', fontSize: '14px', textAlign: 'center' }}>
                <option value="hour">ساعة</option>
                <option value="day">يوم</option>
                <option value="week">أسبوع</option>
                <option value="month">شهر</option>
              </select>
            </div>
          </InputRow>

          <InputRow activeField={activeField} label="سعر الكرت" icon="¤" fieldId="price">
            <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={formData.cardPrice} onChange={(e) => { setFormData({...formData, cardPrice: e.target.value.replace(/[^0-9]/g, '')}); setActiveField('price') }} style={{ flex: 1, padding: '12px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(183,243,74,0.65)', borderRadius: '10px', color: '#fff', fontSize: '15px', textAlign: 'center' }} />
          </InputRow>

          <InputRow activeField={activeField} label="الموزع" icon="" fieldId="distributor">
            <input type="text" value={formData.distributor} onChange={(e) => { setFormData({...formData, distributor: e.target.value}); setActiveField('distributor') }} placeholder="عبدالرحمن" style={{ flex: 1, padding: '12px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '10px', color: '#fff', fontSize: '15px', textAlign: 'center' }} />
          </InputRow>

          <InputRow activeField={activeField} label="بداية اسم المستخدم" icon="№" fieldId="prefix">
            <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={formData.usernamePrefix} onChange={(e) => { setFormData({...formData, usernamePrefix: e.target.value.replace(/[^0-9]/g, '')}); setActiveField('prefix') }} placeholder="86" maxLength={5} style={{ flex: 1, padding: '12px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '10px', color: '#fff', fontSize: '15px', textAlign: 'center' }} />
          </InputRow>

          <InputRow activeField={activeField} label={`عدد الأرقام: ${formData.usernameLength}`} icon="" fieldId="length">
            <input type="range" min="6" max="20" value={formData.usernameLength} onChange={(e) => { setFormData({...formData, usernameLength: parseInt(e.target.value)}); setActiveField('length') }} style={{ flex: 1 }} />
          </InputRow>

          {formData.cardStyle !== 'plain' && (
            <InputRow activeField={activeField} label="لون اسم المستخدم" icon="◈" fieldId="usernameColor">
              <input type="color" value={formData.usernameColor} onChange={(e) => { setFormData({...formData, usernameColor: e.target.value}); setActiveField('usernameColor') }} style={{ flex: 1, height: '45px', border: 'none', borderRadius: '8px', cursor: 'pointer' }} />
            </InputRow>
          )}

          <InputRow activeField={activeField} label="عدد الكروت" icon="▣" fieldId="count">
            <div className="studio-count-control">
              <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={cardsCountDraft} onChange={(e) => {
                const next = e.target.value.replace(/[^0-9]/g, '').slice(0, 5)
                setCardsCountDraft(next)
                if (next !== '' && Number(next) >= 1 && Number(next) <= 10000) setFormData((current) => ({ ...current, cardsCount: Number(next) }))
                setActiveField('count')
              }} onBlur={() => {
                const parsed = Number(cardsCountDraft)
                if (!cardsCountDraft || !Number.isInteger(parsed) || parsed < 1 || parsed > 10000) {
                  setCardsCountDraft(String(formData.cardsCount))
                }
              }} aria-label="عدد الكروت من 1 إلى 10000" style={{ flex: 1, padding: '12px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '10px', color: '#fff', fontSize: '16px', textAlign: 'center', minWidth: 0 }} />
              <div className="studio-count-presets" role="group" aria-label="اختيار عدد كروت سريع">
                {[10, 50, 100, 250, 500, 1000].map((quantity) => (
                  <button key={quantity} type="button" aria-pressed={formData.cardsCount === quantity}
                    className={formData.cardsCount === quantity ? 'is-active' : ''}
                    onClick={() => { setCardsCountDraft(String(quantity)); setFormData((current) => ({ ...current, cardsCount: quantity })); setActiveField('count') }}>
                    {quantity.toLocaleString('en-US')}{formData.cardsCount === quantity ? ' ✓' : ''}
                  </button>
                ))}
              </div>
              <small className="studio-count-hint">يمكنك إدخال أي عدد من 1 إلى 10,000 كرت.</small>
            </div>
          </InputRow>

          <InputRow activeField={activeField} label="عدد الأعمدة" icon="" fieldId="cols">
            <input type="text" inputMode="numeric" pattern="[0-9]*" autoComplete="off" value={colsCountDraft} onChange={(e) => {
              const next = e.target.value.replace(/[^0-9]/g, '').slice(0, 2)
              setColsCountDraft(next)
              if (next !== '' && Number(next) >= 1 && Number(next) <= 6) setFormData((current) => ({ ...current, colsCount: Number(next) }))
              setActiveField('cols')
            }} onBlur={() => {
              const parsed = Number(colsCountDraft)
              if (!colsCountDraft || !Number.isInteger(parsed) || parsed < 1 || parsed > 6) {
                setColsCountDraft(String(formData.colsCount))
              }
            }} aria-label="عدد الأعمدة من 1 إلى 6" style={{ flex: 1, padding: '12px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '10px', color: '#fff', fontSize: '16px', textAlign: 'center', minWidth: 0 }} />
          </InputRow>



          {studioTask === 'print' && (
            <section className="studio-sheet-layout" aria-labelledby="studio-sheet-layout-title" style={{ margin: '18px 0', padding: '18px', borderRadius: '18px', border: '1px solid rgba(214,173,85,.45)', background: 'rgba(15,35,59,.72)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '10px', flexWrap: 'wrap', marginBottom: '14px' }}>
                <div><h3 id="studio-sheet-layout-title" style={{ color: '#f3d58a', margin: 0 }}>تخطيط ورقة الطباعة</h3><p style={{ color: '#cbd5e1', fontSize: '12px', marginTop: '5px' }}>اضبط الورق والاتجاه والهوامش ثم راجع توزيع الكروت قبل إنشاء PDF.</p></div>
                <span style={{ color: '#f3d58a', fontWeight: 800, fontSize: '12px' }}>{sheetLayout.cardsPerPage} كرت / صفحة</span>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(135px,1fr))', gap: '10px' }}>
                <label style={{ display: 'grid', gap: '6px', color: '#dbeafe', fontSize: '12px' }}>حجم الورق
                  <select value={formData.paperSize} onChange={(e) => setFormData((current) => ({ ...current, paperSize: e.target.value }))} style={{ minHeight: '42px', borderRadius: '10px', padding: '8px', background: '#10243c', color: '#fff', border: '1px solid #526d99' }}>
                    <option value="A4">A4 — 210 × 297 مم</option><option value="A5">A5 — 148 × 210 مم</option><option value="Letter">Letter — 216 × 279 مم</option>
                  </select>
                </label>
                <label style={{ display: 'grid', gap: '6px', color: '#dbeafe', fontSize: '12px' }}>اتجاه الورق
                  <select value={formData.paperOrientation} onChange={(e) => setFormData((current) => ({ ...current, paperOrientation: e.target.value }))} style={{ minHeight: '42px', borderRadius: '10px', padding: '8px', background: '#10243c', color: '#fff', border: '1px solid #526d99' }}>
                    <option value="portrait">عمودي</option><option value="landscape">أفقي</option>
                  </select>
                </label>
                <label style={{ display: 'grid', gap: '6px', color: '#dbeafe', fontSize: '12px' }}>الهامش (مم)
                  <input type="number" min="4" max="20" value={formData.paperMarginMm} onChange={(e) => setFormData((current) => ({ ...current, paperMarginMm: Math.min(20, Math.max(4, Number(e.target.value) || 4)) }))} style={{ minHeight: '42px', borderRadius: '10px', padding: '8px', background: '#10243c', color: '#fff', border: '1px solid #526d99', textAlign: 'center' }} />
                </label>
                <label style={{ display: 'grid', gap: '6px', color: '#dbeafe', fontSize: '12px' }}>المسافة بين الكروت (مم)
                  <input type="number" min="1" max="10" value={formData.cardGapMm} onChange={(e) => setFormData((current) => ({ ...current, cardGapMm: Math.min(10, Math.max(1, Number(e.target.value) || 1)) }))} style={{ minHeight: '42px', borderRadius: '10px', padding: '8px', background: '#10243c', color: '#fff', border: '1px solid #526d99', textAlign: 'center' }} />
                </label>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) minmax(130px,.65fr)', alignItems: 'center', gap: '16px', marginTop: '16px' }}>
                <div style={{ minWidth: 0 }}>
                  <strong style={{ color: '#fff', fontSize: '13px' }}>معاينة توزيع الصفحة الأولى</strong>
                  <p style={{ color: '#cbd5e1', fontSize: '12px', lineHeight: 1.8, marginTop: '5px' }}>{sheetLayout.columns} أعمدة × {sheetLayout.rows} صفوف · {sheetLayout.cardWidthMm.toFixed(1)} × {sheetLayout.cardHeightMm.toFixed(1)} مم تقريباً لكل كرت.</p>
                  <p style={{ color: '#f3d58a', fontSize: '12px', fontWeight: 800 }}>الكمية: {Number(formData.cardsCount).toLocaleString('en-US')} · الصفحات المقدرة: {estimatedSheetPages}</p>
                </div>
                <div aria-label="رسم توضيحي لتوزيع الكروت على الورقة" style={{ width: '100%', aspectRatio: sheetLayout.pageWidthMm + ' / ' + sheetLayout.pageHeightMm, padding: '8px', display: 'grid', gridTemplateColumns: 'repeat(' + sheetLayout.columns + ',minmax(0,1fr))', gridTemplateRows: 'repeat(' + sheetLayout.rows + ',minmax(0,1fr))', gap: '3px', background: '#f8fafc', border: '2px solid #d6ad55', borderRadius: '5px', boxShadow: '0 8px 20px rgba(0,0,0,.25)' }}>
                  {Array.from({ length: Math.min(sheetLayout.cardsPerPage, 36) }, (_, index) => <span key={index} style={{ display: 'grid', placeItems: 'center', minWidth: 0, overflow: 'hidden', border: '1px solid #174f86', borderRadius: formData.cardShape === 'square' ? '3px' : '2px', background: formData.cardStyle === 'plain' ? 'linear-gradient(145deg,#fff,#e5e7eb)' : 'linear-gradient(145deg,#102f58,#1d4f88 65%,#c7a052)', color: formData.cardStyle === 'plain' ? '#17283e' : '#fff', fontSize: 'clamp(5px,1.1vw,9px)', fontWeight: 900 }}>{index + 1}</span>)}
                </div>
              </div>
            </section>
          )}

          <h3 id="studio-section-design" className="jassas-design-mode-heading">ضبط تفاصيل التصميم</h3>
          <p className="studio-design-guidance">تم اختيار نظام التصميم من مكتبة القوالب أعلاه. الخيارات التالية تضبط تفاصيل القالب دون تغيير فئته.</p>

          {['colored', 'three-color'].includes(formData.cardStyle) && (
            <InputRow activeField={activeField} label="نظام الألوان" icon="◒" fieldId="colorScheme">
              <select value={formData.colorScheme} onChange={(e) => { setFormData({...formData, colorScheme: e.target.value}); setActiveField('colorScheme') }} style={{ flex: 1, padding: '10px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '8px', color: '#fff', fontSize: '14px', textAlign: 'center' }}>
                {Object.keys(colorSchemes).map((key: string) => (
                  <option key={key} value={key}>
                    {key === 'blue-gold' && 'أزرق ذهبي'}
                    {key === 'purple-silver' && 'بنفسجي فضي'}
                    {key === 'green-gold' && 'أخضر ذهبي'}
                    {key === 'red-black' && 'أحمر أسود'}
                    {key === 'orange-dark' && 'برتقالي داكن'}
                    {key === 'blue-green' && 'أزرق أخضر'}
                    {key === 'pure-blue' && 'أزرق صافي'}
                    {key === 'pure-green' && 'أخضر صافي'}
                    {key === 'black-gold' && 'أسود ذهبي'}
                    {key === 'white-blue' && 'أبيض أزرق'}
                    {key === 'lime-green' && 'أخضر ليموني'}
                  </option>
                ))}
              </select>
            </InputRow>
          )}

          {['colored', 'three-color'].includes(formData.cardStyle) && (
            <InputRow activeField={activeField} label="صورة خلفية" icon="▧" fieldId="cardBackgroundImage">
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', flex: 1, minWidth: 0 }}>
                <input type="file" accept="image/jpeg,image/png,image/webp" aria-label="اختيار صورة خلفية للكرت"
                  onChange={async (event) => {
                    const file = event.target.files?.[0]
                    if (!file) return
                    try {
                      const compressed = await compressCardBackground(file)
                      setFormData((current) => ({ ...current, cardBackgroundImage: compressed }))
                      setActiveField('cardBackgroundImage')
                    } catch (error) {
                      alert(error instanceof Error ? error.message : 'تعذر تجهيز الصورة.')
                    } finally {
                      event.target.value = ''
                    }
                  }}
                  style={{ width: '100%', color: '#e2e8f0', fontSize: '12px' }} />
                <div style={{ color: '#cbd5e1', fontSize: '11px', lineHeight: 1.6 }}>صورة JPG أو PNG أو WEBP؛ يتم ضغطها تلقائياً قبل حفظ التصميم.</div>
                {formData.cardBackgroundImage && <button type="button"
                  onClick={() => setFormData((current) => ({ ...current, cardBackgroundImage: '' }))}
                  style={{ alignSelf: 'flex-start', padding: '7px 10px', borderRadius: '8px', border: '1px solid rgba(248,113,113,.55)', background: 'rgba(127,29,29,.25)', color: '#fecaca', cursor: 'pointer' }}>
                  إزالة صورة الخلفية
                </button>}
              </div>
            </InputRow>
          )}

          <InputRow activeField={activeField} label="تأثير الكرت" icon="✧" fieldId="cardEffect">
            <select value={formData.cardEffect} onChange={(e) => { setFormData({...formData, cardEffect: e.target.value}); setActiveField('cardEffect') }} style={{ flex: 1, padding: '10px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '8px', color: '#fff', fontSize: '14px', textAlign: 'center' }}>
              <option value="plain">بدون تأثير</option>
              {formData.cardStyle === 'plain' ? (
                <>
                  <option value="3d">نقش بارز أحادي</option>
                  <option value="shadow">ظل طباعي ناعم</option>
                </>
              ) : (
                <>
                  <option value="gradient">تدرج لوني</option>
                  <option value="3d">عمق ثلاثي الأبعاد</option>
                  <option value="shadow">ظل احترافي</option>
                  <option value="glow">توهج لوني</option>
                </>
              )}
            </select>
          </InputRow>

          <InputRow activeField={activeField} label="شكل الكرت" icon="▭" fieldId="cardShape">
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2,minmax(0,1fr))', gap: '8px', flex: 1 }}>
              {([
                { value: 'rectangle', label: 'مستطيل', icon: '▭' },
                { value: 'square', label: 'مربع', icon: '□' },
              ] as const).map((shape) => {
                const selected = formData.cardShape === shape.value
                return (
                  <button key={shape.value} type="button" aria-pressed={selected}
                    onClick={() => { setFormData((current) => ({ ...current, cardShape: shape.value })); setActiveField('cardShape') }}
                    style={{ minHeight: '42px', padding: '8px', background: selected ? 'linear-gradient(135deg, #FFD700, #7c3aed)' : 'rgba(0,0,0,0.5)', color: selected ? '#0f172a' : '#fff', border: selected ? '2px solid #f7d77a' : '1px solid rgba(148,163,184,.3)', borderRadius: '9px', fontSize: '13px', fontWeight: 'bold', cursor: 'pointer' }}>
                    <span aria-hidden="true" style={{ marginInlineEnd: '6px' }}>{shape.icon}</span>{shape.label}
                  </button>
                )
              })}
            </div>
          </InputRow>

          <InputRow activeField={activeField} label="نوع الإطار" icon="▤" fieldId="borderStyle">
            <select value={formData.borderStyle} onChange={(e) => { setFormData({...formData, borderStyle: e.target.value}); setActiveField('borderStyle') }} style={{ flex: 1, padding: '10px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '8px', color: '#fff', fontSize: '14px', textAlign: 'center' }}>
              <option value="solid">متصل ━</option>
              <option value="dashed">متقطع ┄</option>
              <option value="dotted">منقط ┈</option>
            </select>
          </InputRow>

          <InputRow activeField={activeField} label={`سمك الإطار: ${formData.borderWidth}px`} icon="" fieldId="borderWidth">
            <input type="range" min="1" max="8" value={formData.borderWidth} onChange={(e) => { setFormData({...formData, borderWidth: parseInt(e.target.value)}); setActiveField('borderWidth') }} style={{ flex: 1 }} />
          </InputRow>

          <InputRow activeField={activeField} label="QR Code" icon="▭" fieldId="qr">
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flex: 1 }}>
              <input type="checkbox" checked={formData.enableQR} onChange={(e) => { setFormData({...formData, enableQR: e.target.checked}); setActiveField('qr') }} style={{ width: '22px', height: '22px', cursor: 'pointer' }} />
              <span style={{ color: '#e2e8f0', fontSize: '14px' }}>تفعيل</span>
            </div>
          </InputRow>

          {formData.enableQR && (
            <InputRow activeField={activeField} label={`حجم QR: ${formData.qrSize}px`} icon="⌁" fieldId="qrSize">
              <input type="range" min="40" max="80" value={formData.qrSize} onChange={(e) => { setFormData({...formData, qrSize: parseInt(e.target.value)}); setActiveField('qrSize') }} style={{ flex: 1 }} />
            </InputRow>
          )}

          <InputRow activeField={activeField} label="نص الشحن" icon="ϟ" fieldId="recharge">
            <input type="text" value={formData.rechargeText} onChange={(e) => { setFormData({...formData, rechargeText: e.target.value}); setActiveField('recharge') }} placeholder="بنكك، تحويل، يوجد شحن..." style={{ flex: 1, padding: '12px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '10px', color: '#fff', fontSize: '15px', textAlign: 'center' }} />
          </InputRow>

          <InputRow activeField={activeField} label="عرض خاص" icon="" fieldId="special">
            <textarea value={formData.specialOffer} onChange={(e) => { setFormData({...formData, specialOffer: e.target.value}); setActiveField('special') }} rows={2} placeholder="للتواصل: 0123456789" style={{ flex: 1, padding: '12px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '10px', color: '#fff', fontSize: '14px', resize: 'vertical', textAlign: 'center' }} />
          </InputRow>

          <InputRow activeField={activeField} label="عبارة حرة على الكرت" icon="✧" fieldId="customMessage">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', flex: 1 }}>
              <textarea
                value={formData.customMessage}
                maxLength={240}
                onChange={(e) => setFormData({ ...formData, customMessage: e.target.value })}
                rows={2}
                placeholder="مثال: رمضان كريم، عيد سعيد، كل عام وأنتم بخير..."
                style={{ width: '100%', boxSizing: 'border-box', padding: '12px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(214,173,85,0.55)', borderRadius: '10px', color: '#fff', fontSize: '14px', resize: 'vertical', textAlign: 'center' }}
              />
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', color: '#e2e8f0' }}>
                  <input
                    type="checkbox"
                    checked={formData.textStyles.customMessage.show}
                    onChange={(e) => setFormData({
                      ...formData,
                      textStyles: {
                        ...formData.textStyles,
                        customMessage: {
                          ...formData.textStyles.customMessage,
                          show: e.target.checked
                        }
                      }
                    })}
                  />
                  إظهار العبارة على الكرت
                </label>
                <span style={{ color: '#cbd5e1', fontSize: '12px' }}>
                  {formData.customMessage.length}/240
                </span>
              </div>
            </div>
          </InputRow>


          {/* محرر تنسيق النصوص */}
          <section
            id="studio-section-typography"
            aria-label="محرر تنسيق النصوص"
            style={{
              marginTop: '24px',
              padding: '18px',
              borderRadius: '16px',
              background: 'rgba(15,23,42,0.48)',
              border: '1px solid rgba(214,173,85,0.55)',
              boxShadow: '0 8px 24px rgba(0,0,0,0.16)'
            }}
          >
            <h3 style={{
              color: '#f3d58a',
              fontSize: '18px',
              fontWeight: 800,
              margin: '0 0 8px'
            }}>
              Aa محرر تنسيق النصوص
            </h3>
            <p style={{
              color: '#cbd5e1',
              fontSize: '13px',
              lineHeight: 1.7,
              margin: '0 0 15px'
            }}>
              اختر أي خانة وعدّل مظهرها. التغييرات تظهر مباشرة في المعاينة.
            </p>

            <label style={{
              display: 'block',
              color: '#e2e8f0',
              fontSize: '13px',
              fontWeight: 700,
              marginBottom: '7px'
            }}>
              الخانة المراد تنسيقها
            </label>

            <select
              value={selectedTextStyleKey}
              onChange={(e) => setSelectedTextStyleKey(e.target.value)}
              style={{
                width: '100%',
                padding: '12px',
                marginBottom: '16px',
                background: '#172554',
                color: '#fff',
                border: '1px solid rgba(214,173,85,0.55)',
                borderRadius: '10px',
                fontSize: '15px'
              }}
            >
              <option value="network">اسم الشبكة</option>
              <option value="username">رقم الكرت / اسم المستخدم</option>
              <option value="validity">الصلاحية</option>
              <option value="time">الوقت</option>
              <option value="data">حجم البيانات</option>
              <option value="price">السعر</option>
              <option value="distributor">اسم الموزع</option>
              <option value="offer">العرض الخاص</option>
              <option value="recharge">نص الشحن</option>
              <option value="customMessage">العبارة الحرة</option>
              <option value="warning">التنبيه</option>
            </select>

            <div style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '12px',
              padding: '12px',
              marginBottom: '15px',
              borderRadius: '10px',
              background: 'rgba(255,255,255,0.06)'
            }}>
              <span style={{ color: '#f8fafc', fontSize: '14px', fontWeight: 700 }}>
                إظهار هذه الخانة على الكرت
              </span>
              <input
                type="checkbox"
                checked={selectedTextStyle.show !== false}
                onChange={(e) => setFormData({
                  ...formData,
                  textStyles: {
                    ...formData.textStyles,
                    [selectedTextStyleKey]: {
                      ...selectedTextStyle,
                      show: e.target.checked
                    }
                  }
                })}
                style={{ width: '22px', height: '22px' }}
              />
            </div>

            <div style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: '12px'
            }}>
              <label style={{ color: '#e2e8f0', fontSize: '13px' }}>
                حجم الخط: {selectedTextStyle.fontSize}px
                <input
                  type="range"
                  min="8"
                  max="40"
                  value={selectedTextStyle.fontSize}
                  onChange={(e) => setFormData({
                    ...formData,
                    textStyles: {
                      ...formData.textStyles,
                      [selectedTextStyleKey]: {
                        ...selectedTextStyle,
                        fontSize: Number(e.target.value)
                      }
                    }
                  })}
                  style={{ width: '100%', marginTop: '9px' }}
                />
              </label>

              <label style={{ color: '#e2e8f0', fontSize: '13px' }}>
                {formData.cardStyle === 'plain' ? 'لون الحبر (أسود ورمادي فقط)' : 'لون الكتابة'}
                <input
                  type="color"
                  disabled={formData.cardStyle === 'plain'}
                  value={selectedTextStyle.color}
                  onChange={(e) => setFormData({
                    ...formData,
                    textStyles: {
                      ...formData.textStyles,
                      [selectedTextStyleKey]: {
                        ...selectedTextStyle,
                        color: e.target.value
                      }
                    }
                  })}
                  style={{
                    display: 'block',
                    width: '100%',
                    height: '38px',
                    marginTop: '5px',
                    border: 0,
                    borderRadius: '8px',
                    background: 'transparent'
                  }}
                />
              </label>

              <label style={{ color: '#e2e8f0', fontSize: '13px' }}>
                نوع الخط
                <select
                  value={selectedTextStyle.fontFamily}
                  onChange={(e) => setFormData({
                    ...formData,
                    textStyles: {
                      ...formData.textStyles,
                      [selectedTextStyleKey]: {
                        ...selectedTextStyle,
                        fontFamily: e.target.value
                      }
                    }
                  })}
                  style={{
                    width: '100%',
                    padding: '10px',
                    marginTop: '5px',
                    background: '#172554',
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.18)',
                    borderRadius: '8px'
                  }}
                >
                  <option value="default">افتراضي</option>
                  <option value="arabic">عربي واضح</option>
                  <option value="kufi">كوفي</option>
                  <option value="naskh">نسخ</option>
                  <option value="system">خط النظام</option>
                  <option value="sans">حديث</option>
                  <option value="serif">كلاسيكي</option>
                  <option value="mono">رقمي</option>
                </select>
              </label>

              <label style={{ color: '#e2e8f0', fontSize: '13px' }}>
                محاذاة الكتابة
                <select
                  value={selectedTextStyle.align}
                  onChange={(e) => setFormData({
                    ...formData,
                    textStyles: {
                      ...formData.textStyles,
                      [selectedTextStyleKey]: {
                        ...selectedTextStyle,
                        align: e.target.value
                      }
                    }
                  })}
                  style={{
                    width: '100%',
                    padding: '10px',
                    marginTop: '5px',
                    background: '#172554',
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.18)',
                    borderRadius: '8px'
                  }}
                >
                  <option value="right">يمين</option>
                  <option value="center">وسط</option>
                  <option value="left">يسار</option>
                </select>
              </label>

              <label style={{ color: '#e2e8f0', fontSize: '13px' }}>
                سمك الإطار: {selectedTextStyle.borderWidth}px
                <input
                  type="range"
                  min="0"
                  max="6"
                  value={selectedTextStyle.borderWidth}
                  onChange={(e) => setFormData({
                    ...formData,
                    textStyles: {
                      ...formData.textStyles,
                      [selectedTextStyleKey]: {
                        ...selectedTextStyle,
                        borderWidth: Number(e.target.value)
                      }
                    }
                  })}
                  style={{ width: '100%', marginTop: '9px' }}
                />
              </label>

              <label style={{ color: '#e2e8f0', fontSize: '13px' }}>
                {formData.cardStyle === 'plain' ? 'لون الإطار (أحادي)' : 'لون الإطار'}
                <input
                  type="color"
                  disabled={formData.cardStyle === 'plain'}
                  value={selectedTextStyle.borderColor}
                  onChange={(e) => setFormData({
                    ...formData,
                    textStyles: {
                      ...formData.textStyles,
                      [selectedTextStyleKey]: {
                        ...selectedTextStyle,
                        borderColor: e.target.value
                      }
                    }
                  })}
                  style={{
                    display: 'block',
                    width: '100%',
                    height: '38px',
                    marginTop: '5px',
                    border: 0,
                    borderRadius: '8px',
                    background: 'transparent'
                  }}
                />
              </label>

              <label style={{ color: '#e2e8f0', fontSize: '13px' }}>
                شكل الإطار
                <select
                  value={selectedTextStyle.borderStyle}
                  onChange={(e) => setFormData({
                    ...formData,
                    textStyles: {
                      ...formData.textStyles,
                      [selectedTextStyleKey]: {
                        ...selectedTextStyle,
                        borderStyle: e.target.value
                      }
                    }
                  })}
                  style={{
                    width: '100%',
                    padding: '10px',
                    marginTop: '5px',
                    background: '#172554',
                    color: '#fff',
                    border: '1px solid rgba(255,255,255,0.18)',
                    borderRadius: '8px'
                  }}
                >
                  <option value="solid">متصل</option>
                  <option value="dashed">متقطع</option>
                  <option value="dotted">منقط</option>
                </select>
              </label>

              <label style={{ color: '#e2e8f0', fontSize: '13px' }}>
                {formData.cardStyle === 'plain' ? 'خلفية النص (أبيض أو رمادي)' : 'خلفية النص'}
                <input
                  type="color"
                  disabled={formData.cardStyle === 'plain'}
                  value={selectedTextStyle.background !== 'transparent'
                    ? selectedTextStyle.background
                    : '#f3f4f6'}
                  onChange={(e) => setFormData({
                    ...formData,
                    textStyles: {
                      ...formData.textStyles,
                      [selectedTextStyleKey]: {
                        ...selectedTextStyle,
                        background: e.target.value
                      }
                    }
                  })}
                  style={{
                    display: 'block',
                    width: '100%',
                    height: '38px',
                    marginTop: '5px',
                    border: 0,
                    borderRadius: '8px',
                    background: 'transparent'
                  }}
                />
                <button
                  type="button"
                  onClick={() => setFormData({
                    ...formData,
                    textStyles: {
                      ...formData.textStyles,
                      [selectedTextStyleKey]: {
                        ...selectedTextStyle,
                        background: 'transparent'
                      }
                    }
                  })}
                  style={{
                    marginTop: '7px',
                    padding: '6px 9px',
                    color: '#e2e8f0',
                    background: 'rgba(255,255,255,0.1)',
                    border: '1px solid rgba(255,255,255,0.2)',
                    borderRadius: '7px'
                  }}
                >
                  بدون خلفية
                </button>
              </label>
            </div>
          </section>


          {/* أزرار الإنشاء */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginTop: '25px' }}>
            <button onClick={generateCards} style={{ padding: '18px', background: 'linear-gradient(135deg, #2563eb, #7c3aed)', color: '#0f172a', fontSize: '17px', fontWeight: 'bold', borderRadius: '12px', border: 'none', cursor: 'pointer', boxShadow: '0 8px 25px rgba(124,58,237,0.3)', transition: 'all 0.3s' }} onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-3px)'} onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}>
              ▣ إنشاء الكروت
            </button>
            <button onClick={() => { void exportSamplePDF() }} style={{ padding: '18px', background: 'linear-gradient(135deg, #2563eb, #7c3aed)', color: '#fff', fontSize: '17px', fontWeight: 'bold', borderRadius: '12px', border: 'none', cursor: 'pointer', boxShadow: '0 8px 25px rgba(124,58,237,0.3)', transition: 'all 0.3s' }} onMouseEnter={(e) => e.currentTarget.style.transform = 'translateY(-3px)'} onMouseLeave={(e) => e.currentTarget.style.transform = 'translateY(0)'}>
               طباعة عينة PDF
            </button>
          </div>
        </div>
          </>
        )}


        {/* نافذة تأكيد الكمية */}
        {showConfirm && printedCards.length > 0 && (
          <div className="print-cards-modal" style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.9)', backdropFilter: 'blur(10px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '20px', zIndex: 1000 }}>
            <div className="print-cards-modal-card" style={{ background: 'linear-gradient(135deg, #1e293b, #0f172a)', borderRadius: '25px', padding: '30px', maxWidth: '500px', width: '100%', border: '2px solid rgba(124,58,237,0.45)', boxShadow: '0 20px 60px rgba(0,0,0,0.5)' }}>
              <div style={{ textAlign: 'center', marginBottom: '25px' }}>
                <div style={{ fontSize: '60px', marginBottom: '15px' }}>▣</div>
                <h2 style={{ color: '#FFD700', margin: '0 0 10px 0', fontSize: '24px' }}>تأكيد طباعة الكروت</h2>
                <p style={{ color: '#94a3b8', margin: 0, fontSize: '14px' }}>هل تريد طباعة الكروت بالكمية المحددة؟</p>
              </div>
              <div style={{ background: 'rgba(0,255,255,0.1)', borderRadius: '15px', padding: '20px', marginBottom: '25px', border: '1px solid rgba(124,58,237,0.45)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', paddingBottom: '12px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                  <span style={{ color: '#94a3b8' }}>الشبكة:</span>
                  <span style={{ color: '#fff', fontWeight: 'bold' }}>{formData.networkName}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', paddingBottom: '12px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                  <span style={{ color: '#94a3b8' }}>الكمية:</span>
                  <span style={{ color: '#FFD700', fontWeight: 'bold', fontSize: '18px' }}>{printedCards.length} كرت</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', paddingBottom: '12px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                  <span style={{ color: '#94a3b8' }}>المدة:</span>
                  <span style={{ color: '#fff', fontWeight: 'bold' }}>{formData.cardTime} {timeLabels[formData.cardTimeType]}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '12px', paddingBottom: '12px', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                  <span style={{ color: '#94a3b8' }}>السعة:</span>
                  <span style={{ color: '#fff', fontWeight: 'bold' }}>{formData.dataPackage === 'unlimited' ? 'بدون حد' : formData.dataAmount + ' ' + formData.dataUnit}</span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: '#94a3b8' }}>السعر:</span>
                  <span style={{ color: '#FFD700', fontWeight: 'bold', fontSize: '18px' }}>{formData.cardPrice} جنيه</span>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px' }}>
                <button onClick={() => void confirmAndPrint()} disabled={isSaving} style={{ padding: '15px', background: isSaving ? '#64748b' : 'linear-gradient(135deg, #10b981, #059669)', color: '#fff', fontSize: '16px', fontWeight: 'bold', borderRadius: '12px', border: 'none', cursor: isSaving ? 'wait' : 'pointer', opacity: isSaving ? 0.7 : 1, boxShadow: '0 5px 20px rgba(16,185,129,0.4)' }}>
                  {isSaving ? '⏳ جارٍ حفظ الكروت...' : '✅ تأكيد الطباعة'}
                </button>
                <button onClick={() => setShowConfirm(false)} style={{ padding: '15px', background: 'rgba(255,255,255,0.1)', color: '#fff', fontSize: '16px', fontWeight: 'bold', borderRadius: '12px', border: '2px solid rgba(255,255,255,0.2)', cursor: 'pointer' }}>
                  ❌ إلغاء
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
