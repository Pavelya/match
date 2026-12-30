import { renderToStaticMarkup } from 'react-dom/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

// The universities on a country guide (MAINT 7.9, board "D4.12 Guide · universities")

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { university: { findMany } } }))

// Each Link's own props, which the HTML doesn't show
const { linkProps } = vi.hoisted(() => ({
  linkProps: [] as { href: string; prefetch?: boolean }[]
}))
vi.mock('next/link', () => ({
  default: ({ prefetch, ...props }: { href: string; prefetch?: boolean }) => {
    linkProps.push({ href: props.href, prefetch })
    return <a {...props} />
  }
}))

import { guide as ireland } from '@/app/study-in-ireland-with-ib-diploma/guide'
import { guide as usa } from '@/app/study-in-usa-with-ib-diploma/guide'
import { CountryGuidePage } from './CountryGuidePage'

const row = (id: string, name: string, city: string, programs: number) => ({
  id,
  name,
  city,
  _count: { programs }
})
const render = async (guide = ireland) => renderToStaticMarkup(await CountryGuidePage({ guide }))
const sectionOf = (html: string) =>
  html.match(/<section id="universities"[\s\S]*?<\/section>/)?.[0] ?? ''
const linksTo = (html: string) =>
  [...html.matchAll(/href="(\/universities\/[^"]*)"/g)].map((match) => match[1])

beforeEach(() => {
  vi.clearAllMocks()
  linkProps.length = 0
  findMany.mockResolvedValue([
    row('ucd', 'University College Dublin', 'Dublin', 25),
    row('tcd', 'Trinity College Dublin', 'Dublin', 56)
  ])
})

describe('the universities on a guide', () => {
  it('links each university once, A–Z, with its city and number of programs', async () => {
    const html = await render()
    expect(linksTo(html)).toEqual(['/universities/tcd', '/universities/ucd'])
    const text = sectionOf(html).replace(/<[^>]+>/g, '')
    expect(text).toContain('Universities in Ireland on IB Match')
    expect(text).toContain('IB Match has 81 programs at 2 universities in Ireland. Each university')
    expect(text).toContain('Trinity College Dublin Dublin · 56 programs')
  })

  it('prefetches none of them, since each prefetch would read the database', async () => {
    await render()
    const universities = linkProps.filter((link) => link.href.startsWith('/universities/'))
    expect(universities.map((link) => link.prefetch)).toEqual([false, false])
  })

  it("asks for the guide's own country, once", async () => {
    await render(usa)
    expect(findMany).toHaveBeenCalledTimes(1)
    expect(findMany.mock.calls[0][0].where.country).toEqual({ code: 'US' })
  })

  it('names the country as a sentence reads it', async () => {
    expect(await render(usa)).toContain('Universities in the USA on IB Match')
  })

  it("comes after the article, so the guide's structured data still describes its own words", async () => {
    const html = await render()
    const end = html.indexOf('</article>')
    expect(end).toBeGreaterThan(0)
    expect(html.indexOf('id="universities"')).toBeGreaterThan(end)
    expect(html.indexOf('id="universities"')).toBeLessThan(html.indexOf('id="more-guides"'))
    // The speakable selectors name `.content-section p` and `article p`
    expect(sectionOf(html)).not.toContain('content-section')
  })

  it('is last in "On this page", on desktop and on a phone', async () => {
    const html = await render()
    expect(
      html.match(/href="#faq"[^>]*>FAQ<\/a><\/li><li[^>]*><a href="#universities"/g)
    ).toHaveLength(2)
    expect(html).toContain(`${ireland.sections.length + 2} sections`)
  })

  it('is left out, with its entry, for a country with no universities', async () => {
    findMany.mockResolvedValue([])
    const html = await render()
    expect(html).not.toContain('#universities')
    expect(html).not.toContain('id="universities"')
    expect(html).toContain(`${ireland.sections.length + 1} sections`)
  })
})
