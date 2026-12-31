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
  { id: 'plain-blueprint', name: 'إطار هندسي', note: 'عادي مبسط · إطار معماري مزدوج وحبر أسود', category: 'plain-simple', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'plain', cardShape: 'square', borderWidth: 2, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'sans' },
  { id: 'plain-gold-frame', name: 'الإطار الملكي الأحادي', note: 'عادي فاخر · إطار أسود بارز وعمق طباعي', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'kufi' },
  { id: 'plain-noir', name: 'أسود ملكي', note: 'عادي فاخر · حبر أسود على ورق أبيض', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'shadow', cardShape: 'square', borderWidth: 2, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'serif' },
  { id: 'plain-heritage', name: 'تراث عربي', note: 'عادي فاخر · خط نسخي وإطار رمادي أنيق', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#4b5563', accent: '#111827', textColor: '#111827', fontFamily: 'naskh' },
  { id: 'color-ocean', name: 'محيط هادئ', note: 'ملون مبسط · أزرق وتركواز', category: 'color-simple', cardStyle: 'three-color', colorScheme: 'blue-green', cardEffect: 'gradient', cardShape: 'rectangle', borderWidth: 1, borderColor: '#67e8f9', accent: '#67e8f9', textColor: '#ffffff', fontFamily: 'sans' },
  { id: 'color-sky', name: 'سماء صافية', note: 'ملون مبسط · أبيض وأزرق', category: 'color-simple', cardStyle: 'three-color', colorScheme: 'white-blue', cardEffect: 'gradient', cardShape: 'square', borderWidth: 1, borderColor: '#60a5fa', accent: '#2563eb', textColor: '#172033', fontFamily: 'system' },
  { id: 'color-emerald', name: 'زمرد منعش', note: 'ملون مبسط · أخضر متوازن', category: 'color-simple', cardStyle: 'three-color', colorScheme: 'green-gold', cardEffect: 'gradient', cardShape: 'rectangle', borderWidth: 2, borderColor: '#a3e635', accent: '#d9f99d', textColor: '#ffffff', fontFamily: 'arabic' },
  { id: 'color-royal', name: 'الأزرق الملكي', note: 'ملون فاخر · أزرق عميق وذهب', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'blue-gold', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#f7d77a', accent: '#f7d77a', textColor: '#fffaf0', fontFamily: 'kufi' },
  { id: 'color-midnight', name: 'ليل وذهب', note: 'ملون فاخر · أسود وذهبي متوهج', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'black-gold', cardEffect: 'glow', cardShape: 'square', borderWidth: 3, borderColor: '#facc15', accent: '#facc15', textColor: '#fff7d6', fontFamily: 'serif' },
  { id: 'color-amethyst', name: 'جمشت فضي', note: 'ملون فاخر · بنفسجي وفضي', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'purple-silver', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 2, borderColor: '#d8b4fe', accent: '#e9d5ff', textColor: '#ffffff', fontFamily: 'arabic' },
  { id: 'plain-simple-grid', name: 'شبكة مرتبة', note: 'عادي مبسط · اسم الشبكة وQR في عمودين واضحين', category: 'plain-simple', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'plain', cardShape: 'rectangle', borderWidth: 2, borderColor: '#374151', accent: '#111827', textColor: '#111827', fontFamily: 'system' },
  { id: 'plain-luxury-column', name: 'عمود النخبة', note: 'عادي فاخر · اسم الشبكة أعلى اليمين وQR تحته', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'kufi' },
  { id: 'plain-luxury-arch', name: 'قوس أصيل', note: 'عادي فاخر · تكوين مقوس ورقم مركزي', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'shadow', cardShape: 'rectangle', borderWidth: 3, borderColor: '#374151', accent: '#111827', textColor: '#111827', fontFamily: 'naskh' },
  { id: 'plain-luxury-editorial', name: 'محراب طباعي', note: 'عادي فاخر · عنوان جانبي وتفاصيل متوازنة', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 4, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'serif' },
  { id: 'plain-luxury-stamp', name: 'ختم فاخر', note: 'عادي فاخر · QR داخل ختم وإطار مزدوج', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: 'shadow', cardShape: 'rectangle', borderWidth: 4, borderColor: '#4b5563', accent: '#111827', textColor: '#111827', fontFamily: 'kufi' },
  { id: 'plain-luxury-rail', name: 'شريط كلاسيكي', note: 'عادي فاخر · شريط جانبي وبيانات في شبكة', category: 'plain-luxury', cardStyle: 'plain', colorScheme: 'white-blue', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#111827', accent: '#111827', textColor: '#111827', fontFamily: 'system' },
  { id: 'color-simple-coral', name: 'مرجان سماوي', note: 'ملون مبسط · تركواز ومرجاني بتكوين جانبي', category: 'color-simple', cardStyle: 'three-color', colorScheme: 'blue-green', cardEffect: 'gradient', cardShape: 'rectangle', borderWidth: 2, borderColor: '#fb7185', accent: '#fb7185', textColor: '#ffffff', fontFamily: 'sans' },
  { id: 'color-simple-lagoon', name: 'بحيرة فيروز', note: 'ملون مبسط · خلفية فاتحة وQR جانبي', category: 'color-simple', cardStyle: 'three-color', colorScheme: 'white-blue', cardEffect: 'gradient', cardShape: 'rectangle', borderWidth: 2, borderColor: '#0891b2', accent: '#0e7490', textColor: '#164e63', fontFamily: 'system' },
  { id: 'color-luxury-sultan', name: 'سلطان الذهب', note: 'ملون فاخر · اسم الشبكة يمين وQR أسفله', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'blue-gold', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 4, borderColor: '#fbbf24', accent: '#fbbf24', textColor: '#fff7d6', fontFamily: 'kufi' },
  { id: 'color-luxury-onyx', name: 'أونيكس أسود', note: 'ملون فاخر · شريط أسود وQR داخل لوحة', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'black-gold', cardEffect: 'glow', cardShape: 'rectangle', borderWidth: 3, borderColor: '#d6ad55', accent: '#d6ad55', textColor: '#fff7d6', fontFamily: 'serif' },
  { id: 'color-luxury-pearl', name: 'لؤلؤة زرقاء', note: 'ملون فاخر · سطح لؤلؤي وإطار أزرق', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'white-blue', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 3, borderColor: '#60a5fa', accent: '#1d4ed8', textColor: '#172554', fontFamily: 'naskh' },
  { id: 'color-luxury-copper', name: 'نحاس ملكي', note: 'ملون فاخر · نحاسي داكن وQR جانبي', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'blue-gold', cardEffect: 'gradient', cardShape: 'rectangle', borderWidth: 3, borderColor: '#fb923c', accent: '#fdba74', textColor: '#fff7ed', fontFamily: 'kufi' },
  { id: 'color-luxury-aurora', name: 'شفق بنفسجي', note: 'ملون فاخر · تدرج بنفسجي وتكوين قطري', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'purple-silver', cardEffect: 'glow', cardShape: 'rectangle', borderWidth: 3, borderColor: '#c4b5fd', accent: '#ddd6fe', textColor: '#faf5ff', fontFamily: 'arabic' },
  { id: 'color-luxury-royal-teal', name: 'فيروز ملكي', note: 'ملون فاخر · زمرد وذهب مع QR مستقل', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'blue-green', cardEffect: '3d', cardShape: 'rectangle', borderWidth: 4, borderColor: '#5eead4', accent: '#facc15', textColor: '#ecfeff', fontFamily: 'system' },
  { id: 'color-luxury-crimson', name: 'ياقوت قرمزي', note: 'ملون فاخر · أحمر عميق وطبقات متباينة', category: 'color-luxury', cardStyle: 'colored', colorScheme: 'black-gold', cardEffect: 'shadow', cardShape: 'rectangle', borderWidth: 3, borderColor: '#fda4af', accent: '#fecdd3', textColor: '#fff1f2', fontFamily: 'serif' },
] as const

const INITIAL_ROYAL_TEXT_STYLES = Object.fromEntries(
  Object.entries(DEFAULT_TEXT_STYLES).map(([key, config]) => [
    key,
    {
      ...config,
      color: key === 'username' || key === 'customMessage' ? '#f7d77a' : '#fffaf0',
      borderColor: '#f7d77a',
      fontFamily: 'kufi',
    },
  ])
) as typeof DEFAULT_TEXT_STYLES;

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

const normalizeTextStylesForCardStyle = (value: unknown, cardStyle: string, colorScheme = 'blue-green') => {
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, any> : {}
  const safe = sanitizeTextStyles(value)
  return Object.fromEntries(Object.entries(safe).map(([key, config]) => {
    const source = raw[key] && typeof raw[key] === 'object' ? raw[key] : {}
    if (cardStyle === 'plain') return [key, { ...config, color: '#111827', borderColor: '#9ca3af', background: config.background === 'transparent' ? 'transparent' : '#f3f4f6' }]
    if (cardStyle === 'three-color') return [key, {
      ...config,
      color: typeof source.color === 'string' && /^#[0-9a-f]{6}$/i.test(source.color)
        ? source.color
        : colorScheme === 'white-blue' ? '#172033' : '#ffffff',
      borderColor: typeof source.borderColor === 'string' && /^#[0-9a-f]{6}$/i.test(source.borderColor)
        ? source.borderColor
        : colorScheme === 'white-blue' ? '#2563eb' : '#ffffff',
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
  const [studioEntry, setStudioEntry] = useState<'choose' | 'workspace'>('choose')
  const [studioTask, setStudioTask] = useState<'design' | 'print'>('design')
  const [activeDesignTemplate, setActiveDesignTemplate] = useState('color-royal')
  const [templateCategory, setTemplateCategory] = useState('color-luxury')
  const [customTemplates, setCustomTemplates] = useState<any[]>([])
  const [customTemplateName, setCustomTemplateName] = useState('')
  const [customTemplateQuery, setCustomTemplateQuery] = useState('')
  const filteredCustomTemplates = useMemo(() => {
    const query = customTemplateQuery.trim().toLocaleLowerCase()
    if (!query) return customTemplates
    return customTemplates.filter((template) => `${template.name ?? ''} ${template.category ?? ''}`.toLocaleLowerCase().includes(query))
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
    textStyles: INITIAL_ROYAL_TEXT_STYLES,
    validity: '1',
    validityType: 'no-expiry',
    dataPackage: 'unlimited',
    dataAmount: '1',
    dataUnit: 'GB',
    networkName: 'Jassas Net',
    cardTime: '1',
    cardTimeType: 'hour',
    cardPrice: '500',
    distributor: '',
    usernameColor: '#f7d77a',
    usernameLength: 8,
    usernamePrefix: '86',
    cardsCount: 100,
    colsCount: 3,
    paperSize: 'A4',
    cardWidthMm: 70,
    cardStyle: 'colored',
    templateId: 'color-royal',
    cardBackgroundImage: '',
    cardEffect: '3d',
    colorScheme: 'blue-gold',
    accentColor: '#f7d77a',
    cardShape: 'rectangle',
    enableQR: true,
    qrSize: 55,
    rechargeText: '',
    specialOffer: '',
    networkFontSize: 20,
    cardNumberFontSize: 22,
    infoFontSize: 12,
    labelFontSize: 10,
    networkColor: '#ffffff',
    cardNumberColor: '#FFD700',
    infoColor: '#ffffff',
    labelColor: '#fffaf0',
    borderWidth: 3,
    borderStyle: 'solid',
    borderColor: '#f7d77a',
    fontFamily: 'kufi'
  })

  const selectedTextStyle =
    (formData.textStyles as any)?.[selectedTextStyleKey] ||
    (DEFAULT_TEXT_STYLES as any)[selectedTextStyleKey]

  const changeTemplateCategory = (category: string) => {
    // Keep edits intact when the active category is tapped again.
    if (category === templateCategory) return
    // Apply a complete starter template so category changes cannot retain
    // the previous category's shape, border, typography, or visual effects.
    const firstTemplate = CARD_DESIGN_TEMPLATES.find((template) => template.category === category && template.cardShape === formData.cardShape)
    if (!firstTemplate) return
    applyDesignSnapshot(firstTemplate, firstTemplate.id, category)
  }

  const studioSectionSteps = [
    { id: 'identity', label: 'الهوية', icon: '◎', target: 'studio-field-profile' },
    { id: 'numbers', label: 'الأرقام', icon: '№', target: 'studio-field-prefix' },
    { id: 'duration', label: 'الصلاحية', icon: '◷', target: 'studio-field-validity' },
    { id: 'time', label: 'الوقت والسعر', icon: '▤', target: 'studio-field-cardTime' },
    { id: 'content', label: 'النصوص', icon: 'Aa', target: 'studio-field-customMessage' },
    { id: 'design', label: 'التصميم', icon: '◈', target: 'studio-section-design' },
    { id: 'typography', label: 'الخطوط', icon: 'T', target: 'studio-section-typography' },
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
      ['typography', 'studio-section-typography'],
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
    cardStyle: source.cardStyle,
    colorScheme: source.colorScheme,
    accent: source.accentColor,
    cardBackgroundImage: source.cardBackgroundImage,
    cardEffect: source.cardEffect,
    cardShape: source.cardShape,
    borderWidth: source.borderWidth,
    borderStyle: source.borderStyle,
    borderColor: source.borderColor,
    fontFamily: source.fontFamily,
    fieldFontsExplicit: true,
    fieldColorsExplicit: true,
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
    const allowedCategories = ['plain-simple', 'plain-luxury', 'color-simple', 'color-luxury']
    const requestedCategory = categoryOverride || templateCategory
    const resolvedCategory = allowedCategories.includes(requestedCategory) ? requestedCategory : templateCategory
    const isMonochromeCategory = resolvedCategory.startsWith('plain-')
    const resolvedCardStyle = isMonochromeCategory
      ? 'plain'
      : resolvedCategory === 'color-simple'
        ? 'three-color'
        : resolvedCategory === 'color-luxury'
          ? 'colored'
          : (allowedStyles.includes(design.cardStyle) ? design.cardStyle : 'colored')
    const allowedSchemes = Object.keys(colorSchemes)
    const allowedEffects = ['plain', 'gradient', '3d', 'shadow', 'glow']
    const allowedShapes = ['rectangle', 'square']
    const allowedFonts = Object.keys(fontFamilies)
    const sourceIsMonochrome = design.cardStyle === 'plain' || (typeof design.category === 'string' && design.category.startsWith('plain-'))
    const resolvedColorScheme = isMonochromeCategory
      ? 'white-blue'
      : sourceIsMonochrome
        ? (resolvedCategory === 'color-simple' ? 'blue-green' : 'blue-gold')
        : allowedSchemes.includes(design.colorScheme) ? design.colorScheme : 'blue-gold'
    const schemePalette = colorSchemes[resolvedColorScheme] || colorSchemes['blue-gold']
    const safeDesignColor = (value: unknown, fallback: string) =>
      typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback
    const resolvedTextColor = isMonochromeCategory
      ? '#111827'
      : sourceIsMonochrome ? schemePalette.text : safeDesignColor(design.textColor, schemePalette.text)
    const resolvedAccent = isMonochromeCategory
      ? '#111827'
      : sourceIsMonochrome ? schemePalette.accent : safeDesignColor(design.accent, safeDesignColor(design.borderColor, schemePalette.accent))
    const normalizedStyles = normalizeTextStylesForCardStyle(
      design.textStyles,
      resolvedCardStyle,
      resolvedColorScheme
    )
    const hasSavedFieldStyles = Boolean(
      design.textStyles && typeof design.textStyles === 'object' && !Array.isArray(design.textStyles)
    )
    const hasCustomizedFieldColors = hasSavedFieldStyles && (
      design.fieldColorsExplicit === true ||
      Object.entries(design.textStyles || {}).some(([fieldKey, fieldStyle]) => {
        const defaults = DEFAULT_TEXT_STYLES[fieldKey as keyof typeof DEFAULT_TEXT_STYLES]
        const style = fieldStyle as any
        return Boolean(defaults && (
          (typeof style?.color === 'string' && style.color !== defaults.color) ||
          (typeof style?.borderColor === 'string' && style.borderColor !== defaults.borderColor)
        ))
      })
    )
    const resolvedTextStyles = Object.fromEntries(
      Object.entries(normalizedStyles).map(([key, config]) => {
        const source = hasSavedFieldStyles ? design.textStyles?.[key] || {} : {}
        const inheritedColor = key === 'username' || key === 'customMessage' ? resolvedAccent : resolvedTextColor
        const sourceColor = hasCustomizedFieldColors
          ? safeDesignColor(source.color, inheritedColor)
          : inheritedColor
        const sourceBorderColor = hasCustomizedFieldColors ? safeDesignColor(source.borderColor, resolvedAccent) : resolvedAccent
        const sourceFont = hasSavedFieldStyles && allowedFonts.includes(source.fontFamily) &&
          (source.fontFamily !== 'default' || design.fieldFontsExplicit === true)
          ? source.fontFamily
          : (allowedFonts.includes(design.fontFamily) ? design.fontFamily : config.fontFamily)
        return [key, {
          ...config,
          color: isMonochromeCategory ? '#111827' : sourceColor,
          borderColor: isMonochromeCategory ? '#9ca3af' : sourceBorderColor,
          fontFamily: sourceFont,
        }]
      })
    ) as typeof DEFAULT_TEXT_STYLES
    setFormData((current) => ({
      ...current,
      cardStyle: resolvedCardStyle,
      templateId,
      colorScheme: resolvedColorScheme,
      accentColor: isMonochromeCategory ? '#111827' : resolvedAccent,
      cardEffect: isMonochromeCategory
        ? (['plain', '3d', 'shadow'].includes(design.cardEffect) ? design.cardEffect : resolvedCategory === 'plain-luxury' ? '3d' : 'plain')
        : sourceIsMonochrome ? (resolvedCategory === 'color-simple' ? 'gradient' : '3d')
          : allowedEffects.includes(design.cardEffect) ? design.cardEffect : current.cardEffect,
      borderWidth: Number.isFinite(Number(design.borderWidth)) ? Math.min(8, Math.max(1, Number(design.borderWidth))) : current.borderWidth,
      borderStyle: ['solid', 'dashed', 'dotted'].includes(design.borderStyle) ? design.borderStyle : current.borderStyle,
      borderColor: isMonochromeCategory
        ? (['#111827', '#4b5563', '#6b7280', '#9ca3af', '#d1d5db'].includes(String(design.borderColor).toLowerCase()) ? design.borderColor : '#111827')
        : sourceIsMonochrome ? schemePalette.border
          : /^#[0-9a-f]{6}$/i.test(String(design.borderColor)) ? design.borderColor : current.borderColor,
      fontFamily: allowedFonts.includes(design.fontFamily) ? design.fontFamily : current.fontFamily,
      usernameColor: isMonochromeCategory ? '#111827' : (resolvedTextStyles.username?.color || safeDesignColor(design.usernameColor, resolvedTextColor)),
      networkFontSize: Number.isFinite(Number(design.networkFontSize)) ? Math.min(40, Math.max(8, Number(design.networkFontSize))) : current.networkFontSize,
      cardNumberFontSize: Number.isFinite(Number(design.cardNumberFontSize)) ? Math.min(40, Math.max(8, Number(design.cardNumberFontSize))) : current.cardNumberFontSize,
      infoFontSize: Number.isFinite(Number(design.infoFontSize)) ? Math.min(30, Math.max(8, Number(design.infoFontSize))) : current.infoFontSize,
      labelFontSize: Number.isFinite(Number(design.labelFontSize)) ? Math.min(24, Math.max(8, Number(design.labelFontSize))) : current.labelFontSize,
      networkColor: isMonochromeCategory ? '#111827' : safeDesignColor(design.networkColor, resolvedTextColor),
      cardNumberColor: isMonochromeCategory ? '#111827' : safeDesignColor(design.cardNumberColor, resolvedTextColor),
      infoColor: isMonochromeCategory ? '#111827' : safeDesignColor(design.infoColor, resolvedTextColor),
      labelColor: isMonochromeCategory ? '#4b5563' : safeDesignColor(design.labelColor, resolvedTextColor),
      textStyles: resolvedTextStyles,
      cardBackgroundImage: isMonochromeCategory ? '' : (
        typeof design.cardBackgroundImage === 'string' &&
        /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(design.cardBackgroundImage) &&
        design.cardBackgroundImage.length <= 200000
          ? design.cardBackgroundImage
          : ''
      ),
    }))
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
    const copyName = (baseName + ' - نسخة').slice(0, 48)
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
  }

  const getCardColors = (style: string, scheme: string, accentOverride?: string, borderOverride?: string, textOverride?: string) => {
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
          text: (colorSchemes[scheme] || colorSchemes["blue-green"]).text,
          border: (colorSchemes[scheme] || colorSchemes["blue-green"]).border,
        }
      : (colorSchemes[scheme] || colorSchemes["blue-gold"]);

  const monochrome = style === "plain"
  const light = monochrome || (style === "three-color" && scheme === "white-blue")
  const safeAccent = monochrome
    ? '#111827'
    : (typeof accentOverride === 'string' && /^#[0-9a-f]{6}$/i.test(accentOverride) ? accentOverride : base.accent)
  const safeText = monochrome
    ? '#111827'
    : (typeof textOverride === 'string' && /^#[0-9a-f]{6}$/i.test(textOverride) ? textOverride : base.text)
  const safeBorder = monochrome
    ? (['#111827', '#4b5563', '#6b7280', '#9ca3af', '#d1d5db'].includes(String(borderOverride).toLowerCase()) ? borderOverride : '#111827')
    : (typeof borderOverride === 'string' && /^#[0-9a-f]{6}$/i.test(borderOverride) ? borderOverride : base.border)
  const resolvedBase = {
    ...base,
    accent: safeAccent,
    border: safeBorder,
    text: safeText,
  }

  return {
    ...resolvedBase,
    panel: light ? "#f3f4f6" : "rgba(0,0,0,0.3)",
    panelStrong: light ? "#ffffff" : "rgba(0,0,0,0.3)",
    panelAlt: light ? "#f8fafc" : "rgba(255,255,255,0.1)",
    labelText: light ? "#4b5563" : "#e5e7eb",
    infoText: light ? "#111827" : safeText,
    numberText: light ? "#111827" : safeAccent,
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
    borderRadius: '14px',
    aspectRatio: shape === 'square' ? '1 / 1' : '1.78 / 1',
  })

  const getEffectiveCardWidthMm = (paperSize: string, requestedWidth: number, columns: number) => {
    const paperWidthMm = ({ A4: 210, A5: 148, Letter: 216 } as Record<string, number>)[paperSize] || 210
    const pageMarginMm = paperSize === 'A5' ? 8 : 15
    const columnCount = Math.max(1, Math.min(6, Math.floor(Number(columns) || 1)))
    const gapMm = 12 * 25.4 / 96
    const availableWidthMm = (paperWidthMm - pageMarginMm * 2 - gapMm * (columnCount - 1)) / columnCount
    const desiredWidthMm = Math.min(100, Math.max(50, Number(requestedWidth) || 70))
    return Math.max(1, Math.floor(Math.min(desiredWidthMm, availableWidthMm) * 10) / 10)
  }

  // محرك موحد لتنسيق النصوص في المعاينة وPDF
  const getCardTextStyle = (card: any, key: string) => {
    const defaults = DEFAULT_TEXT_STYLES[key as keyof typeof DEFAULT_TEXT_STYLES];
    const safeDefaults = defaults || DEFAULT_TEXT_STYLES.customMessage;
    const config = card.textStyles?.[key] || safeDefaults;

    return {
      display: config.show === false ? 'none' : 'block',
      fontSize: Math.min(40, Math.max(8, Number(config.fontSize) || safeDefaults.fontSize)),
      color: card.cardStyle === 'plain' ? '#111827' : (config.color || safeDefaults.color),
      fontFamily: fontFamilies[config.fontFamily] || fontFamilies.default,
      textAlign: config.align || safeDefaults.align,
      border: Math.min(6, Math.max(0, Number(config.borderWidth) || 0)) + 'px ' +
        (config.borderStyle || 'solid') + ' ' + (card.cardStyle === 'plain' ? '#9ca3af' : (config.borderColor || safeDefaults.borderColor)),
      background: card.cardStyle === 'plain'
        ? (config.background !== 'transparent' ? '#f3f4f6' : 'transparent')
        : (config.background || 'transparent'),
      borderRadius: '8px',
      padding: Number(config.borderWidth) > 0 || config.background !== 'transparent'
        ? '5px 7px'
        : '0px',
      boxSizing: 'border-box' as const,
    };
  };

  const getCardBaseBackground = (card: any) => {
    const background = card.colors?.bg
    if (card.cardStyle !== 'plain' && card.cardEffect === 'plain' && typeof background === 'string') {
      return background.match(/#[0-9a-f]{6}/i)?.[0] || '#1e3c72'
    }
    return background
  }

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
      const allowedEffects = ['plain', 'gradient', '3d', 'shadow', 'glow']
      const allowedProfiles = ['DEFAULT', 'PREMIUM', 'BASIC']
      const allowedValidityTypes = ['no-expiry', 'hour', 'day', 'week', 'month']
      const allowedTimeTypes = ['hour', 'day', 'week', 'month']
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

      const template = snapshot.template
      const rawBackgroundImage = typeof template.cardBackgroundImage === 'string'
        ? template.cardBackgroundImage
        : ''
      const safeBackgroundImage = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(rawBackgroundImage) &&
        rawBackgroundImage.length <= 200000 ? rawBackgroundImage : ''
      const restoredCardStyle = allowedStyles.includes(rawSettings.cardStyle)
        ? rawSettings.cardStyle
        : allowedStyles.includes(template.cardStyle) ? template.cardStyle : 'colored'
      const restoredColorScheme = Object.prototype.hasOwnProperty.call(colorSchemes, rawSettings.colorScheme)
        ? rawSettings.colorScheme
        : 'blue-gold'
      const restoredTextStyles = normalizeTextStylesForCardStyle(
        sanitizeTextStyles(template.textStyles ?? rawSettings.textStyles),
        restoredCardStyle,
        restoredColorScheme
      )

      const safeSettings = {
        ...formData,
        ...rawSettings,
        cardBackgroundImage: safeBackgroundImage,
        profile: allowedProfiles.includes(rawSettings.profile) ? rawSettings.profile : 'DEFAULT',
        cardStyle: restoredCardStyle,
        cardEffect: allowedEffects.includes(rawSettings.cardEffect) ? rawSettings.cardEffect : allowedEffects.includes(template.cardEffect) ? template.cardEffect : 'gradient',
        colorScheme: restoredColorScheme,
        cardShape: allowedShapes.includes(rawSettings.cardShape) ? rawSettings.cardShape : 'rectangle',
        borderStyle: allowedBorders.includes(rawSettings.borderStyle) ? rawSettings.borderStyle : allowedBorders.includes(template.borderStyle) ? template.borderStyle : 'solid',
        fontFamily: Object.prototype.hasOwnProperty.call(fontFamilies, rawSettings.fontFamily)
          ? rawSettings.fontFamily
          : (Object.entries(fontFamilies).find(([, family]) => family === template.fontFamily)?.[0] || 'default'),
        networkName: String(rawSettings.networkName ?? 'Jassas Net').slice(0, 100),
        validity: String(rawSettings.validity ?? '1').replace(/[^0-9]/g, '').slice(0, 8) || '1',
        validityType: allowedValidityTypes.includes(rawSettings.validityType) ? rawSettings.validityType : 'no-expiry',
        cardTime: String(rawSettings.cardTime ?? '1').replace(/[^0-9]/g, '').slice(0, 8) || '1',
        cardTimeType: allowedTimeTypes.includes(rawSettings.cardTimeType) ? rawSettings.cardTimeType : 'hour',
        dataPackage: rawSettings.dataPackage === 'limited' ? 'limited' : 'unlimited',
        dataAmount: String(rawSettings.dataAmount ?? '1').replace(/[^0-9]/g, '').slice(0, 8) || '1',
        dataUnit: rawSettings.dataUnit === 'MB' ? 'MB' : 'GB',
        cardPrice: String(rawSettings.cardPrice ?? '500').replace(/[^0-9]/g, '').slice(0, 12),
        distributor: String(rawSettings.distributor ?? '').slice(0, 100),
        rechargeText: String(rawSettings.rechargeText ?? '').slice(0, 160),
        specialOffer: String(rawSettings.specialOffer ?? '').slice(0, 160),
        usernamePrefix: String(rawSettings.usernamePrefix ?? '86').replace(/[^0-9]/g, '').slice(0, 5),
        usernameLength: Math.floor(clamp(rawSettings.usernameLength, 8, 6, 20)),
        cardsCount: Math.floor(clamp(rawSettings.cardsCount, 100, 1, 10000)),
        enableQR: typeof rawSettings.enableQR === 'boolean' ? rawSettings.enableQR : template.qrEnabled === true,
        colsCount: Math.floor(clamp(rawSettings.colsCount, 3, 1, 6)),
        paperSize: ['A4', 'A5', 'Letter'].includes(String(rawSettings.paperSize)) ? String(rawSettings.paperSize) : 'A4',
        cardWidthMm: Math.floor(clamp(rawSettings.cardWidthMm, 70, 50, 100)),
        qrSize: Math.floor(clamp(rawSettings.qrSize ?? template.qrSize, 55, 40, 80)),
        borderWidth: Math.floor(clamp(rawSettings.borderWidth ?? template.borderWidth, 2, 1, 8)),
        networkFontSize: Math.floor(clamp(rawSettings.networkFontSize, 20, 8, 40)),
        cardNumberFontSize: Math.floor(clamp(rawSettings.cardNumberFontSize, 22, 8, 40)),
        infoFontSize: Math.floor(clamp(rawSettings.infoFontSize, 12, 8, 30)),
        labelFontSize: Math.floor(clamp(rawSettings.labelFontSize, 10, 8, 24)),
        usernameColor: safeHex(restoredTextStyles.username?.color, safeHex(rawSettings.usernameColor, '#f7d77a')),
        networkColor: safeHex(rawSettings.networkColor, '#ffffff'),
        cardNumberColor: safeHex(rawSettings.cardNumberColor, '#FFD700'),
        infoColor: safeHex(rawSettings.infoColor, '#ffffff'),
        labelColor: restoredCardStyle === 'plain' ? '#4b5563' : safeHex(rawSettings.labelColor, safeHex(template.labelColor, safeHex(template.colors?.text, (colorSchemes[restoredColorScheme] || colorSchemes['blue-gold']).text))),
        accentColor: restoredCardStyle === 'plain' ? '#111827' : safeHex(rawSettings.accentColor, safeHex(template.colors?.accent, (colorSchemes[restoredColorScheme] || colorSchemes['blue-gold']).accent)),
        borderColor: restoredCardStyle === 'plain'
          ? (['#111827', '#4b5563', '#6b7280', '#9ca3af', '#d1d5db'].includes(String(rawSettings.borderColor ?? template.borderColor).toLowerCase()) ? (rawSettings.borderColor ?? template.borderColor) : '#111827')
          : safeHex(rawSettings.borderColor, safeHex(template.borderColor, (colorSchemes[restoredColorScheme] || colorSchemes['blue-gold']).border)),
        customMessage: String(rawSettings.customMessage ?? '').slice(0, 240),
        textStyles: restoredTextStyles,
      }

      const fallbackColors = getCardColors(safeSettings.cardStyle, safeSettings.colorScheme, safeSettings.accentColor, safeSettings.borderColor, safeSettings.labelColor)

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

      const colors = safeSettings.cardStyle === 'plain'
        ? fallbackColors
        : {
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
          cardStyle: safeSettings.cardStyle,
          cardEffect: safeSettings.cardEffect,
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
          qrEnabled: safeSettings.enableQR,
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

  const previewCard = {
    username: previewNumber,
    customMessage: formData.customMessage,
    textStyles: formData.textStyles,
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
    cardStyle: formData.cardStyle,
    templateId: formData.templateId || activeDesignTemplate,
    cardBackgroundImage: formData.cardBackgroundImage,
    cardEffect: formData.cardEffect,
    cardShape: formData.cardShape,
    colors: getCardColors(formData.cardStyle, formData.colorScheme, formData.accentColor, formData.borderColor, formData.labelColor),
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
    let bg = getCardBaseBackground(card)
    const shapeStyle = getCardShapeStyle(card.cardShape)
    const monochrome = card.cardStyle === 'plain'
    let shadow = monochrome ? 'none' : '0 10px 30px rgba(0,0,0,0.3)'
    let border = monochrome ? card.borderWidth + 'px ' + card.borderStyle + ' ' + card.borderColor : card.borderWidth + 'px ' + card.borderStyle + ' ' + (/^#[0-9a-f]{6}$/i.test(String(card.borderColor)) ? card.borderColor : c.border)
    let extraStyle: any = {}
    if (card.cardEffect === '3d') {
      shadow = monochrome
        ? '0 5px 0 rgba(17,24,39,.14), inset 0 1px 0 #ffffff, inset 0 -2px 0 rgba(17,24,39,.12)'
        : '0 20px 50px rgba(0,0,0,0.5), inset 0 2px 10px rgba(255,255,255,0.3), inset 0 -2px 10px rgba(0,0,0,0.2)'
      border = (card.borderWidth + 2) + 'px ' + card.borderStyle + ' ' + card.borderColor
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
    const gradientBackground = typeof bg === 'string' && /^(linear-gradient|radial-gradient)\(/i.test(bg)
      ? bg
      : undefined
    const backgroundLayers = [uploadedBackground, gradientBackground].filter(
      (layer): layer is string => typeof layer === 'string' && layer.length > 0
    )
    const solidFallback = typeof bg === 'string' ? bg.match(/#[0-9a-f]{6}/i)?.[0] : undefined

    return {
      // Keep the solid fallback separate from layered gradients/images.
      // React warns when the background shorthand and backgroundImage are
      // updated together on the same element.
      backgroundColor: monochrome ? '#ffffff' : (solidFallback || '#1e3c72'),
      backgroundImage: backgroundLayers.length ? backgroundLayers.join(', ') : undefined,
      backgroundSize: uploadedBackground
        ? (gradientBackground ? 'cover, cover, 100% 100%' : 'cover, cover')
        : undefined,
      backgroundPosition: uploadedBackground
        ? (gradientBackground ? 'center, center, center' : 'center, center')
        : undefined,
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

    const cleanPrefix = formData.usernamePrefix.replace(/[^0-9]/g, '').slice(0, formData.usernameLength)
    const availableSuffixes = 10 ** Math.max(0, formData.usernameLength - cleanPrefix.length)
    if (qty > availableSuffixes) {
      alert('عدد الكروت المطلوب أكبر من عدد الأرقام الفريدة المتاحة. زِد عدد خانات اسم المستخدم أو قلّل طول البادئة.')
      return
    }

    let nextIdempotencyKey: string

    try {
      nextIdempotencyKey = createBatchIdempotencyKey()
    } catch {
      alert('تعذر إنشاء مفتاح آمن للدفعة. حدّث الصفحة وحاول مرة أخرى.')
      return
    }

    const colors = getCardColors(formData.cardStyle, formData.colorScheme, formData.accentColor, formData.borderColor, formData.labelColor)
    const usedNumbers = new Set<string>()

    for (let i = 0; i < qty; i++) {
      let username = ''
      let attempts = 0

      do {
        username = generateUsername(formData.usernamePrefix, formData.usernameLength)
        attempts++
      } while (usedNumbers.has(username) && attempts < 100000)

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
        cardStyle: formData.cardStyle,
        templateId: formData.templateId || activeDesignTemplate,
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
    const safePaperSize = ['A4', 'A5', 'Letter'].includes(String(printSettings.paperSize)) ? String(printSettings.paperSize) : 'A4'
    const safePaperMargin = safePaperSize === 'A5' ? '8mm' : '15mm'
    const safeColumns = batch ? Math.floor(Math.max(1, Math.min(6, Number(printSettings.colsCount) || 3))) : 1
    const safeCardWidthMm = getEffectiveCardWidthMm(safePaperSize, Number(printSettings.cardWidthMm) || 70, safeColumns)

    for (const card of cardsToPrint) {
    let qrDataUrl = ''
    try {
      if (card.qrEnabled) {
        qrDataUrl = await QRCodeGenerator.toDataURL(
          card.username,
          {
            width: Math.max(32, Number(card.qrSize) || 55),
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
    let bg = getCardBaseBackground(card)
    const shapeStyle = getCardShapeStyle(card.cardShape)

    const monochrome = card.cardStyle === 'plain'
    let shadow = monochrome ? 'none' : '0 10px 30px rgba(0,0,0,0.3)'
    let border = monochrome ? card.borderWidth + 'px ' + card.borderStyle + ' ' + card.borderColor : card.borderWidth + 'px ' + card.borderStyle + ' ' + (/^#[0-9a-f]{6}$/i.test(String(card.borderColor)) ? card.borderColor : c.border)
    if (card.cardEffect === '3d') {
      shadow = monochrome ? '0 5px 0 rgba(17,24,39,.14), inset 0 1px 0 #ffffff, inset 0 -2px 0 rgba(17,24,39,.12)' : '0 20px 50px rgba(0,0,0,0.5), inset 0 2px 10px rgba(255,255,255,0.3), inset 0 -2px 10px rgba(0,0,0,0.2)'
      border = (card.borderWidth + 2) + 'px ' + card.borderStyle + ' ' + card.borderColor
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

    const cardHTML = `
      <div class="jassas-print-card" data-template="${escapeHtml(card.templateId || 'color-royal')}" data-card-shape="${escapeHtml(card.cardShape || 'rectangle')}" style="position: relative; overflow: hidden; display: grid; grid-template-columns: minmax(0, .92fr) minmax(0, 1.08fr); grid-template-areas: 'username network' 'tools info'; align-items: stretch; gap: 5px; background: ${bg}; ${getCardBackgroundImage(card) ? 'background-image: ' + getCardBackgroundImage(card) + '; background-size:cover; background-position:center;' : ''} border-radius: ${shapeStyle.borderRadius}; aspect-ratio: ${shapeStyle.aspectRatio}; border: ${border}; padding: 8px; width: ${safeCardWidthMm}mm; max-width: 100%; justify-self: center; box-sizing: border-box; color: ${c.text}; margin: 0; break-inside: avoid; page-break-inside: avoid; box-shadow: ${shadow}; font-family: ${fontFamily};">
            <div aria-hidden="true" style="position:absolute;inset:10px;z-index:4;pointer-events:none;border:1px solid ${card.cardStyle === 'plain' ? '#6b7280' : 'rgba(240,213,142,.48)'};border-radius:12px;"></div>
            ${card.cardStyle !== 'plain' ? `<div style="position:absolute; top:50%; left:50%; transform:translate(-50%,-50%) rotate(-25deg); width:95%; text-align:center; font-size:16px; line-height:1.8; font-weight:900; color:${c.accent}; opacity:0.035; pointer-events:none; z-index:0;">جساس نت كرت<br>JASSAS NET CARD</div>` : ''}
        <div class="card-header" style="grid-area:header; display:flex; justify-content:space-between; align-items:center; position:relative; z-index:1; min-width:0; margin-bottom:0;">
          <div class="card-network" style="flex:1; min-width:0; background:${c.panelAlt}; border-radius:12px; padding:10px 15px; text-align:center; border:${card.cardStyle === 'plain' ? '1px solid #9ca3af' : card.borderWidth + 'px ' + card.borderStyle + ' ' + card.borderColor}; margin-right:${card.qrEnabled || card.rechargeText ? '10px' : '0'}; box-shadow:${card.cardStyle === 'plain' ? 'none' : 'inset 0 2px 10px rgba(0,0,0,0.2)'};">
            <div style="font-size:${card.labelFontSize}px; color:${card.labelColor}; opacity:0.9; margin-bottom:4px;">${card.cardStyle === 'plain' ? 'الشبكة' : '◎ الشبكة'}</div>
            ${card.textStyles?.network?.show !== false ? `<div style="${getCardTextCss(card, 'network')}font-weight:bold;line-height:1.2;text-shadow:${card.cardStyle === 'plain' ? 'none' : '0 3px 10px rgba(0,0,0,0.4)'};">${escapeHtml(card.network)}</div>` : ''}
          </div>
          ${(card.qrEnabled || card.rechargeText) ? `<div class="card-tools" style="display:flex; flex-direction:column; gap:6px; flex-shrink:0;">
            ${card.qrEnabled ? `<div class="card-qr-frame" style="background:#fff; border-radius:10px; padding:4px; box-shadow:0 4px 15px rgba(0,0,0,0.3); border:2px solid ${c.accent};">
              <img src="${qrDataUrl}" width="${card.qrSize}" height="${card.qrSize}" alt="QR Code" style="display:block; width:${card.qrSize}px; height:${card.qrSize}px;" />
            </div>` : ''}
            ${card.rechargeText && card.textStyles?.recharge?.show !== false ? `<div style="background:${c.rechargeBg}; border-radius:10px; padding:6px 10px; box-shadow:${card.cardStyle === 'plain' ? 'none' : '0 4px 15px rgba(37,99,235,0.35)'}; border:1px solid ${c.accent};">
              <div style="${getCardTextCss(card, 'recharge')}font-weight:bold;white-space:nowrap;text-shadow:${card.cardStyle === 'plain' ? 'none' : '0 2px 5px rgba(0,0,0,0.3)'};">${card.cardStyle === 'plain' ? 'نص الشحن: ' : '⚡ '}${escapeHtml(card.rechargeText)}</div>
            </div>` : ''}
          </div>` : ''}
        </div>
        <div class="card-username" style="grid-area:username; grid-column:1/-1; min-width:0; align-self:stretch; background: ${c.panel}; border-radius: 10px; padding: 7px 10px; margin:0; border: ${card.cardStyle === 'plain' ? '1px solid #9ca3af' : '2px solid ' + c.accent}; text-align: center; overflow:hidden;">
          <div style="font-size: ${card.labelFontSize}px; color: ${card.labelColor}; margin-bottom: 5px;">${card.cardStyle === 'plain' ? 'رقم الكرت / اسم المستخدم' : '№ رقم الكرت / بيانات الدخول'}</div>
          ${card.textStyles?.username?.show !== false ? `<div style="${getCardTextCss(card, 'username')}display:block;max-width:100%;overflow-wrap:anywhere;word-break:break-word;font-weight:bold;letter-spacing:1px;line-height:1.2;text-shadow:${card.cardStyle === 'plain' ? 'none' : '0 3px 10px rgba(0,0,0,0.5)'};">${escapeHtml(card.username)}</div>` : ''}
        </div>
        <div class="card-info" style="grid-area:info; grid-column:1/-1; min-width:0; display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 5px; font-size: ${card.infoFontSize}px;">
          <div style="background: ${c.panel}; padding: 8px; border-radius: 10px; text-align: center; border: 1px solid ${card.cardStyle === 'plain' ? '#d1d5db' : c.accent};">
            <div style="font-size: ${card.labelFontSize}px; color: ${card.labelColor}; margin-bottom: 3px;">◷ الصلاحية</div>
            ${card.textStyles?.validity?.show !== false ? `<div style="${getCardTextCss(card, 'validity')}font-weight:bold;">${escapeHtml(card.validity)}</div>` : ''}
          </div>
          <div style="background: ${c.panel}; padding: 8px; border-radius: 10px; text-align: center; border: 1px solid ${card.cardStyle === 'plain' ? '#d1d5db' : c.accent};">
            <div style="font-size: ${card.labelFontSize}px; color: ${card.labelColor}; margin-bottom: 3px;">◴ الوقت</div>
            ${card.textStyles?.time?.show !== false ? `<div style="${getCardTextCss(card, 'time')}font-weight:bold;">${escapeHtml(card.cardTime)}</div>` : ''}
          </div>
          <div style="background: ${c.panel}; padding: 8px; border-radius: 10px; text-align: center; border: 1px solid ${card.cardStyle === 'plain' ? '#d1d5db' : c.accent};">
            <div style="font-size: ${card.labelFontSize}px; color: ${card.labelColor}; margin-bottom: 3px;">▦ البيانات</div>
            ${card.textStyles?.data?.show !== false ? `<div style="${getCardTextCss(card, 'data')}font-weight:bold;">${escapeHtml(card.dataPackage)}</div>` : ''}
          </div>
          <div style="background: ${c.panel}; padding: 8px; border-radius: 10px; text-align: center; border: 1px solid ${card.cardStyle === 'plain' ? '#d1d5db' : c.accent};">
            <div style="font-size: ${card.labelFontSize}px; color: ${card.labelColor}; margin-bottom: 3px;">¤ السعر</div>
            ${card.textStyles?.price?.show !== false ? `<div style="${getCardTextCss(card, 'price')}font-weight:bold;">${escapeHtml(card.price)}</div>` : ''}
          </div>
        </div>
        ${card.distributor && card.textStyles?.distributor?.show !== false ? `<div style="grid-column:1 / -1; margin-top:0;${getCardTextCss(card, 'distributor')}">الموزع: ${escapeHtml(card.distributor)}</div>` : ''}
        ${card.specialOffer && card.textStyles?.offer?.show !== false ? `<div style="grid-column:1 / -1; margin-top:0;position:relative;z-index:1;${getCardTextCss(card, 'offer')}background:${card.textStyles?.offer?.background && card.textStyles.offer.background !== 'transparent' ? card.textStyles.offer.background : c.offerBg};border:${Number(card.textStyles?.offer?.borderWidth) > 0 ? getCardTextStyle(card, 'offer').border : '1px solid ' + c.accent};border-radius:8px;padding:6px;text-align:center;">✦ ${escapeHtml(card.specialOffer)}</div>` : ''}
        ${card.customMessage && card.textStyles?.customMessage?.show !== false ? `<div style="grid-column:1 / -1; margin-top:0;position:relative;z-index:1;${getCardTextCss(card, 'customMessage')}">${escapeHtml(card.customMessage)}</div>` : ''}
        ${card.textStyles?.warning?.show !== false ? `<div style="grid-column:1 / -1; position:relative;z-index:1;margin-top:0;${getCardTextCss(card, 'warning')}line-height:1.6;font-weight:600;">احتفظ بهذا الكرت بعد التسجيل لاستكمال المدة والاستفادة من الباقة كاملة</div>` : ''}
            <div style="grid-column:1 / -1; position:relative; z-index:1; text-align:center; margin-top:0; padding-top:6px; border-top:1px solid ${c.accent}; font-size:10px; opacity:0.8; color:${c.text};">جساس نت كرت – JASSAS NET CARD</div>
      </div>
    `
    cardsHTML.push(cardHTML)
    }
    printWindow.document.write(`<!DOCTYPE html><html dir="rtl"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin="anonymous"><link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;500;600;700;800;900&family=Noto+Kufi+Arabic:wght@400;500;600;700;800&family=Noto+Naskh+Arabic:wght@400;500;600;700&display=swap" rel="stylesheet"><title>عينة كرت - ${escapeHtml(printSettings.networkName)}</title><style>@page { size: ${safePaperSize}; margin: ${safePaperMargin}; } body { margin: 0; font-family: Arial, Tahoma, sans-serif; background: #f5f5f5; padding: 20px; } .no-print { background: linear-gradient(135deg, #0f172a, #1e293b); color: #fff; padding: 20px; text-align: center; margin-bottom: 20px; border-radius: 12px; } .no-print button { padding: 12px 25px; margin: 5px; border: none; border-radius: 8px; font-size: 16px; font-weight: bold; cursor: pointer; } [data-template="plain-paper"]{border:1px solid #9ca3af!important;border-radius:13px!important;box-shadow:0 3px 8px rgba(15,23,42,.08),inset 0 0 0 3px #fff!important}[data-template="plain-ink"]{border:3px solid #111827!important;border-radius:3px!important;box-shadow:5px 5px 0 #d1d5db,inset 0 0 0 2px #fff!important}[data-template="plain-blueprint"]{border:2px dashed #111827!important;border-radius:0!important;box-shadow:inset 0 0 0 4px #fff,inset 0 0 0 5px #111827!important}[data-template="plain-gold-frame"]{border:4px double #111827!important;border-radius:12px!important;box-shadow:inset 0 0 0 4px #fff,inset 0 0 0 5px #6b7280!important}[data-template="plain-noir"]{border:4px solid #111827!important;border-radius:22px 4px!important;box-shadow:0 10px 20px rgba(17,24,39,.18),inset 0 0 0 2px #fff!important}[data-template="plain-heritage"]{border:5px double #4b5563!important;border-radius:2px!important;box-shadow:inset 0 0 0 4px #fff,inset 0 0 0 5px #9ca3af!important}[data-template="color-ocean"]{border:3px solid #67e8f9!important;border-radius:20px 5px!important;box-shadow:0 10px 24px rgba(8,145,178,.28),inset 0 0 0 2px rgba(255,255,255,.22)!important}[data-template="color-sky"]{border:2px solid #2563eb!important;border-radius:5px!important;box-shadow:inset 0 0 0 4px rgba(255,255,255,.68),0 8px 18px rgba(37,99,235,.18)!important}[data-template="color-emerald"]{border:3px dashed #a3e635!important;border-radius:22px 5px 5px!important;box-shadow:0 10px 24px rgba(22,101,52,.25),inset 0 0 0 2px rgba(255,255,255,.18)!important}[data-template="color-royal"]{border:4px double #f7d77a!important;border-radius:14px!important;box-shadow:0 12px 28px rgba(7,27,58,.32),inset 0 0 0 3px rgba(247,215,122,.25)!important}[data-template="color-midnight"]{border:3px solid #facc15!important;border-radius:3px!important;box-shadow:0 0 18px rgba(250,204,21,.28),inset 0 0 0 3px rgba(250,204,21,.16)!important}[data-template="color-amethyst"]{border:3px solid #d8b4fe!important;border-radius:22px 5px 22px 5px!important;box-shadow:0 10px 26px rgba(139,92,246,.28),inset 0 0 0 2px rgba(233,213,255,.3)!important}
[data-template] .card-header,.studio-preview-card .studio-preview-header{display:contents!important}
[data-template] .card-network,.studio-preview-card .studio-preview-network{grid-area:network!important;min-width:0;align-self:stretch;display:flex;flex-direction:column;justify-content:center;box-sizing:border-box}
[data-template] .card-tools,.studio-preview-card .studio-preview-tools{grid-area:tools!important;min-width:0;align-self:center;justify-self:stretch;display:flex;flex-direction:row!important;flex-wrap:wrap;align-items:center;justify-content:center;gap:6px!important}
[data-template] .card-username,.studio-preview-card .studio-preview-username{grid-area:username!important;grid-column:auto!important;min-width:0;align-self:stretch;display:flex;flex-direction:column;justify-content:center;box-sizing:border-box}
[data-template] .card-info,.studio-preview-card .studio-preview-info{grid-area:info!important;grid-column:auto!important;min-width:0;align-self:stretch;grid-template-columns:repeat(2,minmax(0,1fr))!important;align-content:center}
[data-template] .card-info>div,.studio-preview-card .studio-preview-info>div{min-width:0;display:flex;flex-direction:column;justify-content:center;gap:3px;box-sizing:border-box;overflow-wrap:anywhere}
[data-template] .card-info>div>div,.studio-preview-card .studio-preview-info>div>div{opacity:1!important;font-weight:700!important;line-height:1.25}
[data-template] .card-network h3,.studio-preview-card .studio-preview-network h3{opacity:1!important;font-weight:900!important;overflow-wrap:anywhere;word-break:break-word}
[data-template] .card-username,.studio-preview-card .studio-preview-username{background:#fff!important;color:#111827!important}
[data-template^="plain-"] .card-network,[data-template^="plain-"] .studio-preview-network{background:#fff!important;color:#111827!important;border:2px solid #111827!important}
[data-template^="plain-"] .card-username,[data-template^="plain-"] .studio-preview-username{border:2px solid #111827!important}
[data-template^="plain-"] .card-info>div,[data-template^="plain-"] .studio-preview-info>div{background:#fff!important;border:1px solid #6b7280!important;color:#111827!important}
[data-template^="plain-"] .card-network h3,[data-template^="plain-"] .studio-preview-network h3{color:#111827!important;text-shadow:none!important}
[data-template^="plain-"] .card-username *,[data-template^="plain-"] .studio-preview-username *{color:#111827!important;text-shadow:none!important}
[data-template="plain-paper"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"network" "username" "info" "tools"!important}
[data-template="plain-ink"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"username network" "info info" "tools tools"!important}
[data-template="plain-blueprint"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"network username" "network info" "tools tools"!important}
[data-template="plain-gold-frame"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"username" "info" "network" "tools"!important}
[data-template="plain-noir"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"network network" "info username" "tools tools"!important}
[data-template="plain-heritage"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"network username" "info info" "tools tools"!important}
[data-template="color-ocean"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"network username" "network info" "tools tools"!important}
[data-template="color-sky"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"username" "network" "info" "tools"!important}
[data-template="color-emerald"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"network" "info" "username" "tools"!important}
[data-template="color-royal"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"username network" "info info" "tools tools"!important}
[data-template="color-midnight"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"network network" "username info" "tools tools"!important}
[data-template="color-amethyst"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"network username" "info info" "tools tools"!important}
[data-template="plain-ink"] .card-network,[data-template="plain-ink"] .studio-preview-network{border-radius:2px!important;border-left:5px solid #111827!important}
[data-template="plain-blueprint"] .card-network,[data-template="plain-blueprint"] .studio-preview-network{border-radius:0!important;border:2px dashed #111827!important}
[data-template="plain-gold-frame"] .card-username,[data-template="plain-gold-frame"] .studio-preview-username{border:4px double #111827!important;border-radius:10px!important}
[data-template="plain-noir"] .card-network,[data-template="plain-noir"] .studio-preview-network{border-radius:20px 4px!important;border:3px solid #111827!important}
[data-template="plain-heritage"] .card-network,[data-template="plain-heritage"] .studio-preview-network{border:4px double #4b5563!important;border-radius:2px!important}
[data-template="color-ocean"] .card-network,[data-template="color-ocean"] .studio-preview-network{background:linear-gradient(145deg,#083344,#0e7490)!important;color:#ecfeff!important;border:2px solid #67e8f9!important;border-radius:18px 4px!important}
[data-template="color-sky"] .card-network,[data-template="color-sky"] .studio-preview-network{background:#eff6ff!important;color:#172554!important;border:2px solid #2563eb!important;border-radius:5px!important}
[data-template="color-emerald"] .card-network,[data-template="color-emerald"] .studio-preview-network{background:linear-gradient(145deg,#064e3b,#166534)!important;color:#f0fdf4!important;border:2px dashed #bef264!important;border-radius:22px 5px!important}
[data-template="color-royal"] .card-network,[data-template="color-royal"] .studio-preview-network{background:linear-gradient(145deg,#071b3a,#1d4ed8)!important;color:#fffaf0!important;border:3px double #f7d77a!important;border-radius:14px!important}
[data-template="color-midnight"] .card-network,[data-template="color-midnight"] .studio-preview-network{background:linear-gradient(145deg,#020617,#111827)!important;color:#fef3c7!important;border:2px solid #facc15!important;border-radius:3px!important}
[data-template="color-amethyst"] .card-network,[data-template="color-amethyst"] .studio-preview-network{background:linear-gradient(145deg,#312e81,#6d28d9)!important;color:#faf5ff!important;border:2px solid #e9d5ff!important;border-radius:20px 4px!important}
@media(max-width:520px){.studio-preview-card[data-template="plain-ink"],.studio-preview-card[data-template="plain-blueprint"],.studio-preview-card[data-template="plain-noir"],.studio-preview-card[data-template="plain-heritage"],.studio-preview-card[data-template="color-ocean"],.studio-preview-card[data-template="color-royal"],.studio-preview-card[data-template="color-midnight"],.studio-preview-card[data-template="color-amethyst"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important}.studio-preview-card .studio-preview-tools{flex-direction:row!important}.studio-preview-card .studio-preview-info>div{padding:5px 4px!important}}

[data-card-shape="square"][data-template="plain-paper"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"network" "username" "info" "tools"!important}
[data-card-shape="square"][data-template="plain-ink"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"username" "network" "info" "tools"!important}
[data-card-shape="square"][data-template="plain-blueprint"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"network" "info" "username" "tools"!important}
[data-card-shape="square"][data-template="plain-gold-frame"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"username" "info" "network" "tools"!important}
[data-card-shape="square"][data-template="plain-noir"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"network" "username" "info" "tools"!important}
[data-card-shape="square"][data-template="plain-heritage"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"info" "network" "username" "tools"!important}
[data-card-shape="square"][data-template="color-ocean"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"network" "username" "info" "tools"!important}
[data-card-shape="square"][data-template="color-sky"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"username" "network" "info" "tools"!important}
[data-card-shape="square"][data-template="color-emerald"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"info" "username" "network" "tools"!important}
[data-card-shape="square"][data-template="color-royal"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"username" "network" "info" "tools"!important}
[data-card-shape="square"][data-template="color-midnight"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"network" "info" "username" "tools"!important}
[data-card-shape="square"][data-template="color-amethyst"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"network" "username" "info" "tools"!important}
 [data-template="plain-simple-grid"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"network tools" "username username" "info info"!important}[data-template="plain-luxury-column"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"info network" "info tools" "username username"!important}[data-template="plain-luxury-arch"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"network username" "tools info" "tools info"!important}[data-template="plain-luxury-editorial"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"username network" "info tools" "info tools"!important}[data-template="plain-luxury-stamp"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"network" "tools" "username" "info"!important}[data-template="plain-luxury-rail"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"tools network" "username username" "info info"!important}[data-template="plain-luxury-medallion"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"network network" "username tools" "info info"!important}[data-template="color-simple-coral"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"network tools" "username username" "info info"!important}[data-template="color-simple-lagoon"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"tools network" "username username" "info info"!important}[data-template="color-luxury-sultan"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"info network" "info tools" "username username"!important}[data-template="color-luxury-onyx"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"network tools" "username username" "info info"!important}[data-template="color-luxury-pearl"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"network" "username" "tools" "info"!important}[data-template="color-luxury-copper"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"tools network" "info info" "username username"!important}[data-template="color-luxury-aurora"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"network username" "tools info" "tools info"!important}[data-template="color-luxury-royal-teal"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"username network" "info tools" "info tools"!important}[data-template="color-luxury-crimson"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"username" "network" "tools" "info"!important}[data-template^="plain-"] .card-qr-frame{border:2px solid #111827!important;border-radius:4px!important;box-shadow:0 2px 0 #d1d5db!important}
[data-template^="color-"] .card-qr-frame{border:2px solid currentColor!important;border-radius:9px!important;box-shadow:0 4px 12px rgba(2,6,23,.24)!important}
[data-template="plain-luxury-stamp"] .card-qr-frame{border:4px double #111827!important;border-radius:50%!important;padding:7px!important}
[data-template="color-luxury-sultan"] .card-qr-frame{border:4px double #fbbf24!important;border-radius:50%!important;padding:6px!important}
[data-template="color-luxury-onyx"] .card-qr-frame{border:3px solid #d6ad55!important;border-radius:2px!important}
[data-template="color-luxury-aurora"] .card-qr-frame{border:3px solid #c4b5fd!important;border-radius:18px 4px!important}
[data-template="color-luxury-royal-teal"] .card-qr-frame{border:3px double #facc15!important;border-radius:14px!important}
[data-card-shape="square"][data-template^="plain-"],[data-card-shape="square"][data-template^="color-"]{grid-template-columns:minmax(0,1fr)!important;grid-template-areas:"network" "username" "tools" "info"!important}
/* Print composition mirrors the live preview. */
[data-template] .card-header{display:contents!important}
[data-template] .card-network{grid-area:network!important;grid-column:auto!important;min-width:0;margin:0!important;display:flex;flex-direction:column;justify-content:center}
[data-template] .card-username{grid-area:username!important;grid-column:auto!important;min-width:0;display:flex;flex-direction:column;justify-content:center}
[data-template] .card-tools{grid-area:tools!important;grid-column:auto!important;display:flex!important;flex-direction:column!important;align-items:center;justify-content:center;min-width:0}
[data-template] .card-info{grid-area:info!important;grid-column:auto!important;display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;align-content:center;min-width:0}
[data-template] .card-info>div{min-width:0;min-height:38px;display:flex;flex-direction:column;justify-content:center;overflow-wrap:anywhere}
[data-template][data-card-shape="square"]{grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-areas:"network network" "username tools" "info info"!important}
[data-template][data-card-shape="square"] .card-info{grid-template-columns:repeat(2,minmax(0,1fr))!important}
[data-template^="plain-"] .card-network,[data-template^="plain-"] .card-username,[data-template^="plain-"] .card-info>div{background:#fff!important;color:#111827!important}
/* Template-specific PDF layout: mirrors the live preview. */
.jassas-print-card{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-auto-rows:minmax(0,auto);gap:5px!important;align-items:stretch}
.jassas-print-card .card-header{display:contents!important}
.jassas-print-card .card-network{grid-area:network!important;grid-column:auto!important;min-width:0;margin:0!important;display:flex;flex-direction:column;justify-content:center}
.jassas-print-card .card-tools{grid-area:tools!important;grid-column:auto!important;display:flex!important;flex-direction:column!important;align-items:center;justify-content:center;min-width:0}
.jassas-print-card .card-username{grid-area:username!important;grid-column:auto!important;min-width:0;display:flex;flex-direction:column;justify-content:center}
.jassas-print-card .card-info{grid-area:info!important;grid-column:auto!important;display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;align-content:center;min-width:0}
.jassas-print-card .card-info>div{min-width:0;min-height:0;display:flex;flex-direction:column;justify-content:center;overflow-wrap:anywhere}
.jassas-print-card .card-qr-frame{display:grid;place-items:center;max-width:100%;box-sizing:border-box;background:#fff!important}
.jassas-print-card[data-template="plain-paper"]{grid-template-areas:"username network" "tools info"!important}.jassas-print-card[data-template="plain-paper"][data-card-shape="square"]{grid-template-areas:"network network" "username tools" "info info"!important}.jassas-print-card[data-template="plain-ink"]{grid-template-areas:"network username" "info tools"!important}.jassas-print-card[data-template="plain-ink"][data-card-shape="square"]{grid-template-areas:"username username" "network tools" "info info"!important}.jassas-print-card[data-template="plain-blueprint"]{grid-template-areas:"tools network" "username info"!important}.jassas-print-card[data-template="plain-blueprint"][data-card-shape="square"]{grid-template-areas:"tools network" "username username" "info info"!important}.jassas-print-card[data-template="plain-gold-frame"]{grid-template-areas:"network tools" "info username"!important}.jassas-print-card[data-template="plain-gold-frame"][data-card-shape="square"]{grid-template-areas:"network tools" "info info" "username username"!important}.jassas-print-card[data-template="plain-noir"]{grid-template-areas:"username tools" "network info"!important}.jassas-print-card[data-template="plain-noir"][data-card-shape="square"]{grid-template-areas:"username tools" "network network" "info info"!important}.jassas-print-card[data-template="plain-heritage"]{grid-template-areas:"tools username" "info network"!important}.jassas-print-card[data-template="plain-heritage"][data-card-shape="square"]{grid-template-areas:"tools username" "info info" "network network"!important}.jassas-print-card[data-template="color-ocean"]{grid-template-areas:"network username" "info tools"!important}.jassas-print-card[data-template="color-ocean"][data-card-shape="square"]{grid-template-areas:"username username" "network tools" "info info"!important}.jassas-print-card[data-template="color-sky"]{grid-template-areas:"tools network" "username info"!important}.jassas-print-card[data-template="color-sky"][data-card-shape="square"]{grid-template-areas:"tools network" "username username" "info info"!important}.jassas-print-card[data-template="color-emerald"]{grid-template-areas:"network tools" "info username"!important}.jassas-print-card[data-template="color-emerald"][data-card-shape="square"]{grid-template-areas:"network tools" "info info" "username username"!important}.jassas-print-card[data-template="color-royal"]{grid-template-areas:"username tools" "network info"!important}.jassas-print-card[data-template="color-royal"][data-card-shape="square"]{grid-template-areas:"username tools" "network network" "info info"!important}.jassas-print-card[data-template="color-midnight"]{grid-template-areas:"tools username" "info network"!important}.jassas-print-card[data-template="color-midnight"][data-card-shape="square"]{grid-template-areas:"tools username" "info info" "network network"!important}.jassas-print-card[data-template="color-amethyst"]{grid-template-areas:"username network" "tools info"!important}.jassas-print-card[data-template="color-amethyst"][data-card-shape="square"]{grid-template-areas:"network network" "username tools" "info info"!important}.jassas-print-card[data-template="plain-simple-grid"]{grid-template-areas:"tools network" "username info"!important}.jassas-print-card[data-template="plain-simple-grid"][data-card-shape="square"]{grid-template-areas:"tools network" "username username" "info info"!important}.jassas-print-card[data-template="plain-luxury-column"]{grid-template-areas:"network tools" "info username"!important}.jassas-print-card[data-template="plain-luxury-column"][data-card-shape="square"]{grid-template-areas:"network tools" "info info" "username username"!important}.jassas-print-card[data-template="plain-luxury-arch"]{grid-template-areas:"username tools" "network info"!important}.jassas-print-card[data-template="plain-luxury-arch"][data-card-shape="square"]{grid-template-areas:"username tools" "network network" "info info"!important}.jassas-print-card[data-template="plain-luxury-editorial"]{grid-template-areas:"tools username" "info network"!important}.jassas-print-card[data-template="plain-luxury-editorial"][data-card-shape="square"]{grid-template-areas:"tools username" "info info" "network network"!important}.jassas-print-card[data-template="plain-luxury-stamp"]{grid-template-areas:"username network" "tools info"!important}.jassas-print-card[data-template="plain-luxury-stamp"][data-card-shape="square"]{grid-template-areas:"network network" "username tools" "info info"!important}.jassas-print-card[data-template="plain-luxury-rail"]{grid-template-areas:"network username" "info tools"!important}.jassas-print-card[data-template="plain-luxury-rail"][data-card-shape="square"]{grid-template-areas:"username username" "network tools" "info info"!important}.jassas-print-card[data-template="color-simple-coral"]{grid-template-areas:"username tools" "network info"!important}.jassas-print-card[data-template="color-simple-coral"][data-card-shape="square"]{grid-template-areas:"username tools" "network network" "info info"!important}.jassas-print-card[data-template="color-simple-lagoon"]{grid-template-areas:"tools username" "info network"!important}.jassas-print-card[data-template="color-simple-lagoon"][data-card-shape="square"]{grid-template-areas:"tools username" "info info" "network network"!important}.jassas-print-card[data-template="color-luxury-sultan"]{grid-template-areas:"username network" "tools info"!important}.jassas-print-card[data-template="color-luxury-sultan"][data-card-shape="square"]{grid-template-areas:"network network" "username tools" "info info"!important}.jassas-print-card[data-template="color-luxury-onyx"]{grid-template-areas:"network username" "info tools"!important}.jassas-print-card[data-template="color-luxury-onyx"][data-card-shape="square"]{grid-template-areas:"username username" "network tools" "info info"!important}.jassas-print-card[data-template="color-luxury-pearl"]{grid-template-areas:"tools network" "username info"!important}.jassas-print-card[data-template="color-luxury-pearl"][data-card-shape="square"]{grid-template-areas:"tools network" "username username" "info info"!important}.jassas-print-card[data-template="color-luxury-copper"]{grid-template-areas:"network tools" "info username"!important}.jassas-print-card[data-template="color-luxury-copper"][data-card-shape="square"]{grid-template-areas:"network tools" "info info" "username username"!important}.jassas-print-card[data-template="color-luxury-aurora"]{grid-template-areas:"username tools" "network info"!important}.jassas-print-card[data-template="color-luxury-aurora"][data-card-shape="square"]{grid-template-areas:"username tools" "network network" "info info"!important}.jassas-print-card[data-template="color-luxury-royal-teal"]{grid-template-areas:"tools username" "info network"!important}.jassas-print-card[data-template="color-luxury-royal-teal"][data-card-shape="square"]{grid-template-areas:"tools username" "info info" "network network"!important}.jassas-print-card[data-template="color-luxury-crimson"]{grid-template-areas:"tools network" "username info"!important}.jassas-print-card[data-template="color-luxury-crimson"][data-card-shape="square"]{grid-template-areas:"tools network" "username username" "info info"!important}.jassas-print-card:not(:has(.card-tools))[data-card-shape="rectangle"]{grid-template-areas:"username network" "info info"!important}.jassas-print-card:not(:has(.card-tools))[data-card-shape="square"]{grid-template-areas:"network network" "username username" "info info"!important}.jassas-print-card[data-card-shape="square"] .card-info{grid-template-columns:repeat(2,minmax(0,1fr))!important}.jassas-print-card[data-template^="plain-"] .card-network,.jassas-print-card[data-template^="plain-"] .card-username,.jassas-print-card[data-template^="plain-"] .card-info>div{background:#fff!important;color:#111827!important}/* JASSAS PDF FINAL COMPOSITION — mirror live preview layout. */
.jassas-print-card{display:grid!important;grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;grid-template-rows:minmax(0,1fr) minmax(0,1fr)!important;grid-auto-rows:minmax(min-content,auto)!important;grid-auto-flow:row!important;align-items:stretch!important;gap:5px!important;overflow:hidden!important;box-sizing:border-box!important}
.jassas-print-card .card-header{display:contents!important}
.jassas-print-card .card-network{grid-area:network!important;grid-column:auto!important;grid-row:auto!important;min-width:0!important;min-height:0!important;margin:0!important;padding:6px!important;display:flex!important;flex-direction:column!important;justify-content:center!important;align-items:center!important;overflow:hidden!important}
.jassas-print-card .card-tools{grid-area:tools!important;grid-column:auto!important;grid-row:auto!important;min-width:0!important;min-height:0!important;max-width:100%!important;margin:0!important;padding:3px!important;display:flex!important;flex-direction:column!important;align-items:center!important;justify-content:center!important;overflow:hidden!important}
.jassas-print-card .card-qr-frame{width:min(100%,76px)!important;max-width:100%!important;aspect-ratio:1!important;display:grid!important;place-items:center!important;box-sizing:border-box!important;overflow:hidden!important}
.jassas-print-card .card-qr-frame img{width:100%!important;height:100%!important;max-width:100%!important;object-fit:contain!important}
.jassas-print-card .card-username{grid-area:username!important;grid-column:auto!important;grid-row:auto!important;min-width:0!important;min-height:0!important;margin:0!important;padding:6px!important;display:flex!important;flex-direction:column!important;justify-content:center!important;align-items:center!important;overflow:hidden!important}
.jassas-print-card .card-info{grid-area:info!important;grid-column:auto!important;grid-row:auto!important;min-width:0!important;min-height:0!important;display:grid!important;grid-template-columns:repeat(2,minmax(0,1fr))!important;grid-template-rows:repeat(2,minmax(0,1fr))!important;gap:4px!important;overflow:hidden!important}
.jassas-print-card .card-info>div{min-width:0!important;min-height:0!important;padding:4px!important;display:flex!important;flex-direction:column!important;justify-content:center!important;align-items:center!important;overflow:hidden!important;overflow-wrap:anywhere!important}
.jassas-print-card>div[style*="grid-column: 1 / -1"]{grid-column:1/-1!important;grid-row:auto!important;min-width:0!important;max-width:100%!important;margin:0!important;padding:3px 5px!important;position:relative!important;z-index:2!important;overflow-wrap:anywhere!important;box-sizing:border-box!important}
.jassas-print-card[data-template^="plain-"] .card-network,.jassas-print-card[data-template^="plain-"] .card-username,.jassas-print-card[data-template^="plain-"] .card-info>div{background:#fff!important;color:#111827!important;text-shadow:none!important}
.jassas-print-card[data-template="plain-paper"]{grid-template-areas:"username network" "tools info"!important}.jassas-print-card[data-template="plain-paper"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"network network" "username username" "tools info"!important}.jassas-print-card[data-template="plain-ink"]{grid-template-areas:"network username" "info tools"!important}.jassas-print-card[data-template="plain-ink"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"username username" "network tools" "info info"!important}.jassas-print-card[data-template="plain-blueprint"]{grid-template-areas:"tools network" "username info"!important}.jassas-print-card[data-template="plain-blueprint"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"tools network" "username username" "info info"!important}.jassas-print-card[data-template="plain-gold-frame"]{grid-template-areas:"network tools" "info username"!important}.jassas-print-card[data-template="plain-gold-frame"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"network tools" "info info" "username username"!important}.jassas-print-card[data-template="plain-noir"]{grid-template-areas:"username tools" "network info"!important}.jassas-print-card[data-template="plain-noir"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"username tools" "network network" "info info"!important}.jassas-print-card[data-template="plain-heritage"]{grid-template-areas:"tools username" "info network"!important}.jassas-print-card[data-template="plain-heritage"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"tools username" "info info" "network network"!important}.jassas-print-card[data-template="color-ocean"]{grid-template-areas:"network username" "info tools"!important}.jassas-print-card[data-template="color-ocean"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"username username" "network tools" "info info"!important}.jassas-print-card[data-template="color-sky"]{grid-template-areas:"tools network" "username info"!important}.jassas-print-card[data-template="color-sky"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"tools network" "username username" "info info"!important}.jassas-print-card[data-template="color-emerald"]{grid-template-areas:"network tools" "info username"!important}.jassas-print-card[data-template="color-emerald"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"network tools" "info info" "username username"!important}.jassas-print-card[data-template="color-royal"]{grid-template-areas:"username tools" "network info"!important}.jassas-print-card[data-template="color-royal"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"username tools" "network network" "info info"!important}.jassas-print-card[data-template="color-midnight"]{grid-template-areas:"tools username" "info network"!important}.jassas-print-card[data-template="color-midnight"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"tools username" "info info" "network network"!important}.jassas-print-card[data-template="color-amethyst"]{grid-template-areas:"username network" "tools info"!important}.jassas-print-card[data-template="color-amethyst"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"network network" "username username" "tools info"!important}.jassas-print-card[data-template="plain-simple-grid"]{grid-template-areas:"tools network" "username info"!important}.jassas-print-card[data-template="plain-simple-grid"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"tools network" "username username" "info info"!important}.jassas-print-card[data-template="plain-luxury-column"]{grid-template-areas:"network tools" "info username"!important}.jassas-print-card[data-template="plain-luxury-column"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"network tools" "info info" "username username"!important}.jassas-print-card[data-template="plain-luxury-arch"]{grid-template-areas:"username tools" "network info"!important}.jassas-print-card[data-template="plain-luxury-arch"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"username tools" "network network" "info info"!important}.jassas-print-card[data-template="plain-luxury-editorial"]{grid-template-areas:"tools username" "info network"!important}.jassas-print-card[data-template="plain-luxury-editorial"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"tools username" "info info" "network network"!important}.jassas-print-card[data-template="plain-luxury-stamp"]{grid-template-areas:"username network" "tools info"!important}.jassas-print-card[data-template="plain-luxury-stamp"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"network network" "username username" "tools info"!important}.jassas-print-card[data-template="plain-luxury-rail"]{grid-template-areas:"network username" "info tools"!important}.jassas-print-card[data-template="plain-luxury-rail"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"username username" "network tools" "info info"!important}.jassas-print-card[data-template="color-simple-coral"]{grid-template-areas:"username tools" "network info"!important}.jassas-print-card[data-template="color-simple-coral"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"username tools" "network network" "info info"!important}.jassas-print-card[data-template="color-simple-lagoon"]{grid-template-areas:"tools username" "info network"!important}.jassas-print-card[data-template="color-simple-lagoon"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"tools username" "info info" "network network"!important}.jassas-print-card[data-template="color-luxury-sultan"]{grid-template-areas:"username network" "tools info"!important}.jassas-print-card[data-template="color-luxury-sultan"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"network network" "username username" "tools info"!important}.jassas-print-card[data-template="color-luxury-onyx"]{grid-template-areas:"network username" "info tools"!important}.jassas-print-card[data-template="color-luxury-onyx"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"username username" "network tools" "info info"!important}.jassas-print-card[data-template="color-luxury-pearl"]{grid-template-areas:"tools network" "username info"!important}.jassas-print-card[data-template="color-luxury-pearl"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"tools network" "username username" "info info"!important}.jassas-print-card[data-template="color-luxury-copper"]{grid-template-areas:"network tools" "info username"!important}.jassas-print-card[data-template="color-luxury-copper"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"network tools" "info info" "username username"!important}.jassas-print-card[data-template="color-luxury-aurora"]{grid-template-areas:"username tools" "network info"!important}.jassas-print-card[data-template="color-luxury-aurora"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"username tools" "network network" "info info"!important}.jassas-print-card[data-template="color-luxury-royal-teal"]{grid-template-areas:"tools username" "info network"!important}.jassas-print-card[data-template="color-luxury-royal-teal"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"tools username" "info info" "network network"!important}.jassas-print-card[data-template="color-luxury-crimson"]{grid-template-areas:"tools network" "username info"!important}.jassas-print-card[data-template="color-luxury-crimson"][data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"tools network" "username username" "info info"!important}.jassas-print-card:not(:has(.card-tools)){grid-template-areas:"username network" "info info"!important}.jassas-print-card:not(:has(.card-tools))[data-card-shape="square"]{grid-template-rows:repeat(3,minmax(0,1fr))!important;grid-template-areas:"network network" "username username" "info info"!important}
/* Optional QR/recharge block: do not reserve an empty grid cell in the PDF. */
.jassas-print-card[data-template="plain-simple-grid"]:not(:has(.card-tools)){
 grid-template-columns:minmax(0,1fr) minmax(0,1fr)!important;
 grid-template-rows:minmax(0,1fr) minmax(0,1fr)!important;
 grid-template-areas:"username network" "info info"!important;
}
.jassas-print-card[data-template="plain-simple-grid"]:not(:has(.card-tools))[data-card-shape="square"]{
 grid-template-columns:minmax(0,1fr)!important;
 grid-template-rows:repeat(3,minmax(0,1fr))!important;
 grid-template-areas:"network" "username" "info"!important;
}
@media print { body { padding: 0; background: #fff; } .no-print { display: none !important; } }</style></head><body><div class="no-print"><h2>▣ عينة الكرت - طباعة PDF</h2><p>حجم الورق: ${safePaperSize} · العرض الفعلي للكرت: ${safeCardWidthMm} مم · الأعمدة: ${safeColumns} · اضغط زر الطباعة واختر حفظ كملف PDF.</p><button id="print-action" disabled onclick="window.print()" style="background: linear-gradient(135deg, #2563eb, #7c3aed); color: #0f172a; opacity:.55;">جارٍ تحميل الخطوط...</button><button onclick="window.close()" style="background: #ef4444; color: #fff;">إغلاق</button></div><script>(function(){const button=document.getElementById('print-action');const enable=()=>{if(button){button.disabled=false;button.style.opacity='1';button.textContent='طباعة / حفظ PDF';}};if(document.fonts&&document.fonts.ready){document.fonts.ready.then(enable,enable);}else{enable();}})();</script><div class="cards-grid" style="display:grid;grid-template-columns:repeat(${safeColumns},minmax(0,1fr));gap:12px;align-items:start;">${cardsHTML.join('')}</div></body></html>`)
    printWindow.document.close()
    return true
  }

  if (!user) {
    return <div style={{ minHeight: '100vh', background: 'linear-gradient(135deg, #0f172a, #1e293b)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}><p>جاري التحميل...</p></div>
  }



  return (
    <div className="print-cards-shell" data-card-style={formData.cardStyle} data-template-category={templateCategory} style={{ minHeight: '100vh', padding: '15px', fontFamily: 'Segoe UI, Tahoma' }}>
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
            <div className="studio-entry-grid">
              <button type="button" className="studio-entry-card studio-entry-plain" onClick={() => { changeTemplateCategory('plain-simple'); setStudioTask('design'); setStudioEntry('workspace') }}>
                <span className="studio-entry-art"><span><StudioIcon name="file" size={25} /></span><i>JASSAS NET</i><small>HOTSPOT VOUCHER</small></span>
                <strong>الكروت العادية</strong>
                <small>أسود وأبيض فقط؛ واضح واقتصادي للطباعة</small>
                <span className="studio-entry-features">حبر أسود · ورق أبيض · إطارات وزخارف أحادية</span>
                <b>اختيار الكروت العادية ←</b>
              </button>
              <button type="button" className="studio-entry-card studio-entry-color" onClick={() => { changeTemplateCategory('color-simple'); setStudioTask('design'); setStudioEntry('workspace') }}>
                <span className="studio-entry-art"><span><StudioIcon name="palette" size={25} /></span><i>JASSAS NET</i><small>PREMIUM HOTSPOT</small></span>
                <strong>الكروت الملونة</strong>
                <small>ألوان كاملة وخلفيات وتدرجات وتأثيرات متنوعة</small>
                <span className="studio-entry-features">تدرجات · زخارف · قوالب ملونة</span>
                <b>اختيار الكروت الملونة ←</b>
              </button>
            </div>
          </section>
        ) : (
          <>
            <div className="studio-workspace-topline studio-card-type-switch" role="group" aria-label="اختيار فئة الكروت">
              <span className="studio-type-switch-label">فئة الكروت</span>
              <button type="button" className={['plain','luxury'].includes(formData.cardStyle) ? 'is-active' : ''} aria-pressed={['plain','luxury'].includes(formData.cardStyle)} onClick={() => changeTemplateCategory('plain-simple')}>
                <span aria-hidden="true"><StudioIcon name="file" size={20} /></span><strong>الكروت العادية</strong><small>أسود وأبيض</small>
              </button>
              <button type="button" className={['three-color','colored'].includes(formData.cardStyle) ? 'is-active' : ''} aria-pressed={['three-color','colored'].includes(formData.cardStyle)} onClick={() => changeTemplateCategory('color-simple')}>
                <span aria-hidden="true"><StudioIcon name="palette" size={20} /></span><strong>الكروت الملونة</strong><small>ألوان كاملة</small>
              </button>
            </div>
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
            <div className="print-cards-preview-card studio-preview-card" data-card-shape={previewCard.cardShape} data-card-style={previewCard.cardStyle} data-template={activeDesignTemplate} style={{ ...getCardStyle(previewCard, activeField !== ''), maxWidth: previewCard.cardShape === 'square' ? '280px' : '440px', width: '100%', aspectRatio: previewCard.cardShape === 'square' ? '1 / 1' : '1.78 / 1', height: 'auto', maxHeight: 'none', minHeight: 0, boxSizing: 'border-box', position: 'relative', overflow: 'hidden', display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gridTemplateAreas: '"username network" "tools info"', alignItems: 'stretch', gap: '6px', padding: '12px' }}>
              {previewCard.cardStyle !== 'plain' && <div aria-hidden="true" style={{ position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%, -50%) rotate(-25deg)', width: '95%', textAlign: 'center', fontSize: '16px', opacity: 0.035, fontWeight: 900, whiteSpace: 'normal', lineHeight: 1.8, pointerEvents: 'none', zIndex: 0, color: previewCard.colors.accent }}>جساس نت كرت<br />JASSAS NET CARD</div>}
              <div className="studio-preview-header" style={{ gridArea: 'header', minWidth: 0, display: 'flex', justifyContent: 'space-between', alignItems: 'center', position: 'relative', zIndex: 1, marginBottom: 0 }}>
                <div className="studio-preview-network" style={{ flex: 1, minWidth: 0, background: previewCard.colors.panelAlt, backdropFilter: 'blur(10px)', borderRadius: '12px', padding: '10px 15px', textAlign: 'center', border: previewCard.cardStyle === 'plain' ? '1px solid #9ca3af' : previewCard.borderWidth + 'px ' + previewCard.borderStyle + ' ' + previewCard.borderColor, marginRight: (previewCard.qrEnabled || previewCard.rechargeText) ? '10px' : '0', boxShadow: previewCard.cardStyle === 'plain' ? 'none' : 'inset 0 2px 10px rgba(0,0,0,0.2)' }}>
                  <div style={{ fontSize: previewCard.labelFontSize + 'px', color: previewCard.labelColor, opacity: 0.9, marginBottom: '4px' }}>{previewCard.cardStyle === 'plain' ? 'الشبكة' : '◎ الشبكة'}</div>
                  {previewCard.textStyles?.network?.show !== false && <h3 style={{ margin: 0, fontWeight: 'bold', lineHeight: 1.2, textShadow: previewCard.cardStyle === 'plain' ? 'none' : '0 3px 10px rgba(0,0,0,0.4)', ...getCardTextStyle(previewCard, 'network') }}>{previewCard.network}</h3>}
                </div>
                {(previewCard.qrEnabled || previewCard.rechargeText) && (
                  <div className="studio-preview-tools" style={{ display: 'flex', flexDirection: 'column', gap: '6px', flexShrink: 0 }}>
                    {previewCard.qrEnabled && (
                      <div className="studio-preview-qr-frame" style={{ background: '#fff', borderRadius: '10px', padding: '4px', boxShadow: '0 4px 15px rgba(0,0,0,0.3)', border: '2px solid ' + previewCard.colors.accent }}>
                        <QRCode cardNumber={previewCard.username} size={previewCard.qrSize} />
                      </div>
                    )}
                    {previewCard.rechargeText && previewCard.textStyles?.recharge?.show !== false && (
                      <div style={{ background: previewCard.colors.rechargeBg, borderRadius: '10px', padding: '6px 10px', boxShadow: previewCard.cardStyle === 'plain' ? 'none' : '0 4px 15px rgba(37,99,235,0.35)', border: '1px solid ' + previewCard.colors.accent }}>
                        <div style={{ fontWeight: 'bold', whiteSpace: 'nowrap', textShadow: previewCard.cardStyle === 'plain' ? 'none' : '0 2px 5px rgba(0,0,0,0.3)', ...getCardTextStyle(previewCard, 'recharge') }}>{previewCard.cardStyle === 'plain' ? 'نص الشحن: ' : '⚡ '}{previewCard.rechargeText}</div>
                      </div>
                    )}
                  </div>
                )}
              </div>
              <div className="studio-preview-username" style={{ gridArea: 'username', gridColumn: '1 / -1', minWidth: 0, alignSelf: 'stretch', background: previewCard.colors.panel, backdropFilter: 'blur(10px)', borderRadius: '10px', padding: '8px 12px', position: 'relative', zIndex: 1, border: previewCard.cardStyle === 'plain' ? '1px solid #9ca3af' : '2px solid ' + previewCard.colors.accent, marginBottom: 0, boxShadow: previewCard.cardStyle === 'plain' ? 'inset 0 1px 0 #fff' : 'inset 0 3px 10px rgba(0,0,0,0.3)' }}>
                <div style={{ fontSize: previewCard.labelFontSize + 'px', color: previewCard.labelColor, opacity: 1, textAlign: 'center', marginBottom: '4px', fontWeight: 700 }}>{previewCard.cardStyle === 'plain' ? 'رقم الكرت / اسم المستخدم' : '№ رقم الكرت / اسم المستخدم'}</div>
                {previewCard.textStyles?.username?.show !== false && <div style={{ ...getCardTextStyle(previewCard, 'username'), display: 'block', maxWidth: '100%', overflowWrap: 'anywhere', wordBreak: 'break-word', fontWeight: 'bold', letterSpacing: 'clamp(1px, .45vw, 3px)', lineHeight: 1.25, textAlign: 'center', textShadow: previewCard.cardStyle === 'plain' ? 'none' : '0 3px 10px rgba(0,0,0,0.5)' }}>{previewCard.username}</div>}
              </div>
              <div className="studio-preview-info" style={{ gridArea: 'info', gridColumn: '1 / -1', minWidth: 0, fontSize: previewCard.infoFontSize + 'px', position: 'relative', zIndex: 1, display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: '6px' }}>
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
              <div style={{ gridColumn: '1 / -1', position: 'relative', zIndex: 1, textAlign: 'center', marginTop: 0, paddingTop: '6px', borderTop: '1px solid ' + previewCard.colors.accent, fontSize: '10px', opacity: 0.8, color: previewCard.colors.text }}>
                جساس نت كرت – JASSAS NET CARD
              </div>
            </div>
          </div>
          <div className="studio-preview-caption" aria-label="مقاسات الطباعة" style={{ direction: 'rtl' }}>
            <span>الورق: {formData.paperSize}</span>
            <span>عرض الكرت في الدفعة: {getEffectiveCardWidthMm(formData.paperSize, formData.cardWidthMm, formData.colsCount)} مم</span>
            <span>الأعمدة: {formData.colsCount}</span>
          </div>
        </div>


        </>}

        <nav className="studio-workspace-tabs" aria-label="مساحة العمل">
          <button type="button" className={studioTask === 'design' ? 'is-active' : ''} onClick={() => { setStudioTask('design'); goToStudioStep('identity') }}><span><StudioIcon name="palette" size={18} /></span><strong>التصميم</strong><small>القوالب والألوان والخطوط</small></button>
          <button type="button" className={studioTask === 'print' ? 'is-active' : ''} onClick={() => { setStudioTask('print'); goToStudioStep('print') }}><span><StudioIcon name="printer" size={18} /></span><strong>الطباعة</strong><small>المقاسات والتوزيع وملف PDF</small></button>
        </nav>

        <div className="studio-stepper-wrap" hidden={studioTask === 'print'}>
          <nav className="studio-section-nav" aria-label="خطوات إعداد تصميم الكرت">
          {studioSectionSteps.map((section) => (
            <button
              key={section.id}
              type="button"
              className={`studio-section-tab${activeStudioSection === section.id ? ' is-active' : ''}`}
              aria-current={activeStudioSection === section.id ? 'location' : undefined}
              onClick={() => goToStudioStep(section.id)}
            >
              <span className="studio-section-icon" aria-hidden="true"><StudioIcon name={STUDIO_ICON_BY_GLYPH[section.icon] || 'sparkles'} size={15} /></span>
              <span>{section.label}</span>
            </button>
          ))}
          </nav>
          <div className="studio-step-controls">
            <button type="button" onClick={() => {
              const index = studioSectionSteps.findIndex((item) => item.id === activeStudioSection)
              goToStudioStep(studioSectionSteps[Math.max(0, index - 1)].id)
            }} disabled={activeStudioSection === studioSectionSteps[0].id}>السابق</button>
            <span>{Math.max(1, studioSectionSteps.findIndex((item) => item.id === activeStudioSection) + 1)} / {studioSectionSteps.length}</span>
            <button type="button" onClick={() => {
              const index = studioSectionSteps.findIndex((item) => item.id === activeStudioSection)
              goToStudioStep(studioSectionSteps[Math.min(studioSectionSteps.length - 1, index + 1)].id)
            }} disabled={activeStudioSection === studioSectionSteps[studioSectionSteps.length - 1].id}>التالي ←</button>
          </div>
        </div>

        {studioTask === 'design' && (
          <div className="studio-template-area">
          <section id="studio-section-templates" className="jassas-template-engine" aria-label="محرك قوالب جساس">
            <div className="jassas-template-heading">
              <div>
                <span className="jassas-template-kicker">JASSAS TEMPLATE ENGINE PRO</span>
                <h3>مكتبة التصميم الاحترافية</h3>
                <p>العادي أبيض وأسود حصراً، والملون بنظام ألوان مستقل. اختر المبسط أو الفاخر ثم طبّق القالب أو احفظ تصميمك.</p>
              </div>
              <span className="jassas-template-count">{customTemplates.length}/12 قوالبك</span>
            </div>
            <div className="jassas-template-categories" role="tablist" aria-label="تصنيف القوالب">
              {([
                { id: 'plain-simple', title: 'عادي مبسط', sub: 'نظيف واقتصادي', icon: '▤' },
                { id: 'plain-luxury', title: 'عادي فاخر', sub: 'زخارف أحادية', icon: '♛' },
                { id: 'color-simple', title: 'ملون مبسط', sub: 'ألوان متوازنة', icon: '◈' },
                { id: 'color-luxury', title: 'ملون فاخر', sub: 'تأثيرات ملكية', icon: '✦' },
              ]).map((category) => (
                <button key={category.id} type="button" role="tab" aria-selected={templateCategory === category.id}
                  className={templateCategory === category.id ? 'is-active' : ''}
                  onClick={() => changeTemplateCategory(category.id)}>
                  <span><StudioIcon name={STUDIO_ICON_BY_GLYPH[category.icon] || 'sparkles'} size={18} /></span><strong>{category.title}</strong><small>{category.sub}</small>
                </button>
              ))}
            </div>
            <div className="jassas-template-grid">
              {CARD_DESIGN_TEMPLATES.filter((template) => template.category === templateCategory && template.cardShape === formData.cardShape).map((template) => {
                const selected = activeDesignTemplate === template.id
                const swatches: Record<string,string> = {
                  'plain-paper': 'linear-gradient(145deg,#ffffff 0%,#f8fafc 72%,#e5e7eb 100%)',
                  'plain-ink': 'linear-gradient(145deg,#ffffff 0%,#e5e7eb 52%,#111827 53%,#111827 56%,#ffffff 57%)',
                  'plain-blueprint': 'linear-gradient(145deg,#ffffff 0%,#f3f4f6 100%)',
                  'plain-gold-frame': 'linear-gradient(145deg,#ffffff 0%,#f9fafb 100%)',
                  'plain-noir': 'linear-gradient(145deg,#ffffff 0%,#d1d5db 100%)',
                  'plain-heritage': 'linear-gradient(145deg,#ffffff 0%,#f3f4f6 100%)',
                  'color-ocean': 'linear-gradient(135deg,#075985,#0891b2,#67e8f9)',
                  'color-sky': 'linear-gradient(135deg,#fff,#bfdbfe,#2563eb)',
                  'color-emerald': 'linear-gradient(135deg,#064e3b,#65a30d,#d9f99d)',
                  'color-royal': 'linear-gradient(135deg,#071b3a,#2457a6,#d6ad55)',
                  'color-midnight': 'linear-gradient(135deg,#020617,#111827,#facc15)',
                  'color-amethyst': 'linear-gradient(135deg,#312e81,#8b5cf6,#e9d5ff)',
                  'plain-simple-grid': 'linear-gradient(135deg,#fff,#e5e7eb)',
                  'plain-luxury-column': 'linear-gradient(135deg,#fff,#d1d5db)',
                  'plain-luxury-arch': 'linear-gradient(135deg,#f9fafb,#9ca3af)',
                  'plain-luxury-editorial': 'linear-gradient(135deg,#fff,#e5e7eb)',
                  'plain-luxury-stamp': 'linear-gradient(135deg,#f3f4f6,#fff)',
                  'plain-luxury-rail': 'linear-gradient(135deg,#fff,#9ca3af)',
                  'color-simple-coral': 'linear-gradient(135deg,#0e7490,#14b8a6,#fb7185)',
                  'color-simple-lagoon': 'linear-gradient(135deg,#ecfeff,#67e8f9,#0e7490)',
                  'color-luxury-sultan': 'linear-gradient(135deg,#082f49,#1d4ed8,#fbbf24)',
                  'color-luxury-onyx': 'linear-gradient(135deg,#020617,#334155,#d6ad55)',
                  'color-luxury-pearl': 'linear-gradient(135deg,#fff,#bfdbfe,#1d4ed8)',
                  'color-luxury-copper': 'linear-gradient(135deg,#431407,#c2410c,#fdba74)',
                  'color-luxury-aurora': 'linear-gradient(135deg,#312e81,#7c3aed,#c4b5fd)',
                  'color-luxury-royal-teal': 'linear-gradient(135deg,#064e3b,#0f766e,#facc15)',
                  'color-luxury-crimson': 'linear-gradient(135deg,#4c0519,#be123c,#fda4af)',
                }
                return (
                  <button key={template.id} type="button" aria-pressed={selected}
                    className={'jassas-template-card' + (selected ? ' is-selected' : '')}
                    onClick={() => applyDesignSnapshot(template, template.id, template.category)}>
                    <span className={'jassas-template-art jassas-template-art-' + template.id} data-template={template.id} data-category={template.category} style={{ background: swatches[template.id] }}>
                      <span className="jassas-template-art-inner"><b>JASSAS NET</b><strong>86 123456</strong><small>INTERNET CARD</small><span className="jassas-template-thumb-qr"><QRCode cardNumber="86123456" size={28} /></span></span>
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

          <InputRow activeField={activeField} label="بروفايل MikroTik" icon="◉" fieldId="profile">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', flex: 1, minWidth: 0 }}>
              <select value={formData.profile} onChange={(e) => { setFormData({...formData, profile: e.target.value}); setActiveField('profile') }} style={{ width: '100%', padding: '12px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '10px', color: '#fff', fontSize: '15px', textAlign: 'center' }}>
                <option value="DEFAULT">DEFAULT</option>
                <option value="PREMIUM">PREMIUM</option>
                <option value="BASIC">BASIC</option>
              </select>
              <small style={{ color: '#cbd5e1', fontSize: '11px', lineHeight: 1.6 }}>
                يُحفظ مع بيانات الدفعة للتوثيق؛ لا يطبّق إعدادات الراوتر تلقائياً من صفحة الطباعة.
              </small>
            </div>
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
              <input type="color" value={formData.usernameColor} onChange={(e) => {
                const nextColor = e.target.value
                setFormData((current) => ({
                  ...current,
                  usernameColor: nextColor,
                  textStyles: {
                    ...current.textStyles,
                    username: { ...current.textStyles.username, color: nextColor },
                  },
                }))
                setActiveField('usernameColor')
              }} style={{ flex: 1, height: '45px', border: 'none', borderRadius: '8px', cursor: 'pointer' }} />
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

          <InputRow activeField={activeField} label="حجم ورق الطباعة" icon="▣" fieldId="paperSize">
            <select value={formData.paperSize} onChange={(e) => {
              setFormData((current) => ({ ...current, paperSize: e.target.value }))
              setActiveField('paperSize')
            }} style={{ flex: 1, padding: '10px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '8px', color: '#fff', fontSize: '14px', textAlign: 'center' }}>
              <option value="A4">A4 — قياسي (21 × 29.7 سم)</option>
              <option value="A5">A5 — صغير (14.8 × 21 سم)</option>
              <option value="Letter">Letter — أمريكي (21.6 × 27.9 سم)</option>
            </select>
          </InputRow>

          <InputRow activeField={activeField} label={`الحد الأقصى لعرض الكرت: ${formData.cardWidthMm} مم`} icon="⌁" fieldId="cardWidthMm">
            <input type="range" min="50" max="100" step="1" value={formData.cardWidthMm}
              onChange={(e) => {
                setFormData((current) => ({ ...current, cardWidthMm: Number(e.target.value) }))
                setActiveField('cardWidthMm')
              }} style={{ flex: 1 }} />
          </InputRow>



          <h3 id="studio-section-design" className="jassas-design-mode-heading">ضبط تفاصيل التصميم</h3>
          <p className="studio-design-guidance">تم اختيار نظام التصميم من مكتبة القوالب أعلاه. الخيارات التالية تضبط تفاصيل القالب دون تغيير فئته.</p>

          {['colored', 'three-color'].includes(formData.cardStyle) && (
            <InputRow activeField={activeField} label="نظام الألوان" icon="◒" fieldId="colorScheme">
              <select value={formData.colorScheme} onChange={(e) => {
                const nextScheme = e.target.value
                const palette = colorSchemes[nextScheme] || colorSchemes['blue-gold']
                setFormData((current) => ({
                  ...current,
                  colorScheme: nextScheme,
                  accentColor: palette.accent,
                  usernameColor: palette.text,
                  networkColor: palette.text,
                  cardNumberColor: palette.text,
                  infoColor: palette.text,
                  labelColor: palette.text,
                  borderColor: palette.border,
                  textStyles: Object.fromEntries(Object.entries(current.textStyles).map(([key, config]) => [key, {
                    ...config,
                    color: palette.text,
                    borderColor: palette.accent,
                  }])) as typeof DEFAULT_TEXT_STYLES,
                }))
                setActiveField('colorScheme')
              }} style={{ flex: 1, padding: '10px', background: 'rgba(0,0,0,0.5)', border: '2px solid rgba(124,58,237,0.45)', borderRadius: '8px', color: '#fff', fontSize: '14px', textAlign: 'center' }}>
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
                    onClick={() => {
                      const shapeTemplate = CARD_DESIGN_TEMPLATES.find((template) =>
                        template.cardShape === shape.value && template.category === templateCategory
                      )
                      setFormData((current) => ({ ...current, cardShape: shape.value }))
                      if (shapeTemplate) {
                        applyDesignSnapshot(shapeTemplate, shapeTemplate.id, templateCategory)
                      } else {
                        setActiveField('cardShape')
                      }
                    }}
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
