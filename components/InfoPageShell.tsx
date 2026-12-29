"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import BrandLogo from "@/components/BrandLogo"
import AuthThemeToggle from "@/components/AuthThemeToggle"

export type InfoSection = {
  title: string
  paragraphs?: string[]
  bullets?: string[]
}

type InfoPageShellProps = {
  eyebrow: string
  title: string
  description: string
  updatedAt?: string
  sections: InfoSection[]
  relatedLinks?: { href: string; label: string }[]
}

export default function InfoPageShell({
  eyebrow,
  title,
  description,
  updatedAt,
  sections,
  relatedLinks = [],
}: InfoPageShellProps) {
  const router = useRouter()

  return (
    <main className="jassas-info-shell" dir="rtl">
      <div className="jassas-info-glow jassas-info-glow-one" aria-hidden="true" />
      <div className="jassas-info-glow jassas-info-glow-two" aria-hidden="true" />
      <div className="jassas-info-container">
        <header className="jassas-info-topbar">
          <button type="button" className="jassas-info-back" onClick={() => { if (window.history.length > 1) router.back(); else router.push("/login") }} aria-label="العودة">
            <span aria-hidden="true">→</span>
            <span>رجوع</span>
          </button>
          <AuthThemeToggle />
        </header>

        <section className="jassas-info-hero">
          <BrandLogo compact />
          <span className="jassas-info-eyebrow">{eyebrow}</span>
          <h1>{title}</h1>
          <p>{description}</p>
          {updatedAt ? <small>{updatedAt}</small> : null}
        </section>

        <div className="jassas-info-content">
          {sections.map((section, index) => (
            <section className="jassas-info-section" key={section.title}>
              <div className="jassas-info-section-number">{String(index + 1).padStart(2, "0")}</div>
              <div className="jassas-info-section-body">
                <h2>{section.title}</h2>
                {section.paragraphs?.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
                {section.bullets?.length ? (
                  <ul>{section.bullets.map((item) => <li key={item}>{item}</li>)}</ul>
                ) : null}
              </div>
            </section>
          ))}
        </div>

        {relatedLinks.length > 0 ? (
          <nav className="jassas-info-related" aria-label="روابط ذات صلة">
            {relatedLinks.map((link) => <Link key={link.href} href={link.href}>{link.label}<span aria-hidden="true">←</span></Link>)}
          </nav>
        ) : null}

        <footer className="jassas-info-footer">
          <BrandLogo compact />
          <p>إدارة كروت الإنترنت باحتراف وأمان</p>
          <div>
            <Link href="/about">عن التطبيق</Link>
            <Link href="/apps">تطبيقاتنا</Link>
            <Link href="/privacy">الخصوصية</Link>
            <Link href="/terms">الشروط</Link>
            <Link href="/help">المساعدة</Link>
          </div>
          <small>© {new Date().getFullYear()} JASSAS SOFT PRO · JASSAS NET CARD</small>
        </footer>
      </div>
    </main>
  )
}
