import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Sign In',
  description: 'Sign in to IB Match to find your perfect university program match.',
  // Every program page links here under callbackUrls of its own, so crawlers meet one page at many
  // addresses (MAINT 7.10). Followed, never indexed, and not in the sitemap.
  robots: {
    index: false,
    follow: true
  }
}

export default function SignInLayout({ children }: { children: React.ReactNode }) {
  return children
}
