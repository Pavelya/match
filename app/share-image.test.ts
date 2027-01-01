import { beforeEach, describe, expect, it, vi } from 'vitest'

/*
 * A link to any public page shows a picture wherever it is posted (MAINT 7.16). Next merges
 * metadata shallowly: a page that sets `openGraph` replaces the root layout's whole object, and
 * 31 pages lost their image that way. So each page in the sitemap is read as Next reads it, its
 * layouts first, and a page added to the sitemap is checked from that day.
 */

const { prismaMock, getProgram } = vi.hoisted(() => ({
  prismaMock: {
    academicProgram: { findMany: vi.fn() },
    university: { findMany: vi.fn(), findUnique: vi.fn() }
  },
  getProgram: vi.fn()
}))

vi.mock('server-only', () => ({}))
const font = () => ({ variable: 'font' })
vi.mock('next/font/google', () => ({ Geist: font, Geist_Mono: font }))
vi.mock('next/font/local', () => ({ default: font }))
vi.mock('@/lib/prisma', () => ({ prisma: prismaMock }))
vi.mock('@/lib/new-ui', () => ({ showsNewUi: async () => true, newUiForEveryone: () => true }))
vi.mock('@/lib/auth/config', () => ({ auth: async () => null }))
vi.mock('@/lib/matching', () => ({ calculateMatch: vi.fn() }))
vi.mock('./programs/[id]/program', () => ({ getProgram }))
vi.mock('./programs/[id]/NewProgramPage', () => ({ NewProgramPage: () => null }))
vi.mock('./programs/search/NewExplorePage', () => ({ NewExplorePage: () => null }))
vi.mock('./universities/[id]/NewUniversityPage', () => ({ NewUniversityPage: () => null }))

import type { Metadata } from 'next'
import { openGraphImages } from '@/lib/brand/metadata'
import sitemap from './sitemap'

const BASE = 'https://www.ibmatch.com'

interface Segment {
  metadata?: Metadata
  generateMetadata?: (props: { params: Promise<{ id: string }> }) => Promise<Metadata>
}
const segments = import.meta.glob('./**/{layout,page}.tsx') as unknown as Record<
  string,
  () => Promise<Segment>
>

/** The layouts a path renders in, outermost first, then its page */
function segmentsOf(pathname: string): string[] {
  const names = pathname.split('/').filter(Boolean)
  const own = ['.', ...names].join('/')
  const dir = `${own}/page.tsx` in segments ? own : ['.', ...names.slice(0, -1), '[id]'].join('/')
  if (!(`${dir}/page.tsx` in segments)) throw new Error(`No page for ${pathname}`)
  const parents = dir.split('/').map((_, i, all) => all.slice(0, i + 1).join('/'))
  return [...parents.map((parent) => `${parent}/layout.tsx`), `${dir}/page.tsx`].filter(
    (file) => file in segments
  )
}

/** The images a shared link to this path offers */
async function shareImagesOf(pathname: string) {
  let openGraph: Metadata['openGraph']
  for (const file of segmentsOf(pathname)) {
    const { metadata, generateMetadata } = await segments[file]()
    const own = generateMetadata
      ? await generateMetadata({ params: Promise.resolve({ id: 'x' }) })
      : metadata
    if (own && 'openGraph' in own) openGraph = own.openGraph
  }
  return openGraph?.images
}

function universityWith(image: string | null) {
  const university = { name: 'Univ', description: 'About it', image, country: { name: 'Poland' } }
  prismaMock.university.findUnique.mockResolvedValue(university)
  getProgram.mockResolvedValue({
    name: 'Physics',
    description: 'From the university',
    minIBPoints: 38,
    courseRequirements: [],
    university
  })
}

describe('The share image', () => {
  beforeEach(() => {
    vi.stubEnv('NEXT_PUBLIC_BASE_URL', BASE)
    const updatedAt = new Date('2026-10-05')
    prismaMock.academicProgram.findMany.mockResolvedValue([
      { id: 'p1', universityId: 'u1', updatedAt }
    ])
    prismaMock.university.findMany.mockResolvedValue([{ id: 'u1', updatedAt }])
  })

  it('is on every page in the sitemap, a program and a university without a photo included', async () => {
    universityWith(null)
    const paths = (await sitemap()).map(({ url }) => new URL(url).pathname)
    expect(paths.length).toBeGreaterThan(35)

    const without: string[] = []
    for (const path of paths) {
      const images = await shareImagesOf(path)
      if (images !== openGraphImages) without.push(path)
    }
    expect(without).toEqual([])
  })

  it.each(['/programs/p1', '/universities/u1'])("is the university's photo on %s", async (path) => {
    universityWith('https://storage.example/univ.jpeg')
    expect(await shareImagesOf(path)).toEqual([
      { url: 'https://storage.example/univ.jpeg', width: 1200, height: 630, alt: 'Univ' }
    ])
  })
})
