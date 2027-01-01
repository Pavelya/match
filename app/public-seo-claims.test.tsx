import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

/*
 * The titles, descriptions and structured data that search engines read say what the
 * legal review left standing (docs/legal-review/claims.md, MAINT 7.4): IB Match is not a
 * non-profit and not non-commercial (schools pay), and "the only" platform is a claim about every
 * competitor. Both designs share this copy, so it is checked once. The same goes for the FAQ list
 * and for how the structured data describes the score (MAINT 5.45). IB Match gives no probability,
 * so neither Explore's questions nor a program's description promises one (MAINT 5.47).
 */

vi.mock('@/lib/new-ui', () => ({ showsNewUi: vi.fn(async () => false) }))
vi.mock('@/components/layout/StudentFooter', () => ({ StudentFooter: () => null }))
vi.mock('@/lib/brand/metadata', () => ({
  openGraphImages: [{ url: '/share.png' }],
  organizationLogo: () => ({ url: 'https://example.test/logo.png' })
}))
vi.mock('@/lib/legal-documents', () => ({ getPublishedDocument: vi.fn(async () => null) }))
vi.mock('@/lib/auth/config', () => ({ auth: vi.fn(async () => null) }))
vi.mock('@/lib/prisma', () => ({ prisma: { university: { findUnique: vi.fn() } } }))
vi.mock('./programs/[id]/program', () => ({ getProgram: vi.fn() }))
vi.mock('./programs/[id]/NewProgramPage', () => ({ NewProgramPage: () => null }))
vi.mock('./universities/[id]/NewUniversityPage', () => ({ NewUniversityPage: () => null }))
vi.mock('@/lib/matching', () => ({ calculateMatch: vi.fn() }))

import HomePage, { metadata as homeMetadata } from './page'
import FAQPage from './faqs/page'
import { NewHowItWorks } from './how-it-works/NewHowItWorks'
import HowItWorksPage from './how-it-works/page'
import SupportUsPage, { metadata as supportMetadata } from './support-us/page'
import { generateMetadata as programMetadata } from './programs/[id]/page'
import { getProgram } from './programs/[id]/program'
import { generateMetadata as universityMetadata } from './universities/[id]/page'
import { prisma } from '@/lib/prisma'
import { EXPLORE_QUESTIONS } from '@/lib/explore/questions'

/** Every JSON-LD block in the markup, as one string */
function jsonLd(markup: string): string {
  const blocks = markup.match(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g) ?? []
  expect(blocks.length).toBeGreaterThan(0)
  return blocks.join('\n')
}

function metadataText(metadata: object): string {
  return JSON.stringify(metadata)
}

describe('Support us', () => {
  it('does not call IB Match a non-profit or non-commercial in its metadata', () => {
    expect(metadataText(supportMetadata)).not.toMatch(/non-?profit|non-?commercial/i)
  })

  it('does not tell search engines it is a non-profit or non-commercial', async () => {
    const data = jsonLd(renderToStaticMarkup(await SupportUsPage()))
    expect(data).not.toMatch(/nonprofitStatus|NonprofitType|non-?commercial/i)
  })

  it('says what donations pay for, with no allocation', () => {
    expect(String(supportMetadata.description)).toContain('hosting, the database, search and email')
    expect(metadataText(supportMetadata)).not.toMatch(/infrastructure, development, and growth/i)
  })
})

describe('Home', () => {
  it('does not claim to be the only platform', async () => {
    expect(metadataText(homeMetadata)).not.toMatch(/the only /i)
    expect(jsonLd(renderToStaticMarkup(await HomePage()))).not.toMatch(/the only /i)
  })

  it('does not say it was built by an IB graduate', () => {
    expect(metadataText(homeMetadata)).not.toMatch(/built by an? (former )?IB/i)
  })
})

describe('How it works', () => {
  it('does not promise instant filtering in its structured data', async () => {
    const data = jsonLd(renderToStaticMarkup(await HowItWorksPage()))
    expect(data).not.toMatch(/instant/i)
  })

  it('names the three factors the page names in its structured data', async () => {
    const data = jsonLd(renderToStaticMarkup(await HowItWorksPage()))
    const page = renderToStaticMarkup(NewHowItWorks())
    for (const factor of ['Academic match', 'Location match', 'Field match']) {
      expect(page).toContain(factor)
      expect(data).toContain(factor)
    }
    expect(data).not.toMatch(/IB Points Compatibility|Subject Match|Preference Alignment/)
  })
})

describe('FAQs', () => {
  it('says what a coordinator can view, as the invitation does', async () => {
    const data = jsonLd(renderToStaticMarkup(await FAQPage()))
    expect(data).toContain('can view your academic profile, matches and saved programs')
  })
})

describe('Explore', () => {
  it('promises no probability in the questions its structured data repeats', () => {
    const answers = EXPLORE_QUESTIONS.map(({ answer }) => answer).join('\n')
    expect(answers).not.toMatch(/probabilit/i)
    expect(answers).toContain('see how you stand against each requirement')
  })

  it('does not undercount the programs', () => {
    const answers = EXPLORE_QUESTIONS.map(({ answer }) => answer).join('\n')
    expect(answers).not.toMatch(/over 1,?000/i)
  })
})

describe('Program pages', () => {
  const course = (id: string, name: string) => ({
    id,
    requiredLevel: 'HL',
    minGrade: 6,
    orGroupId: null,
    ibCourse: { id, name, code: id }
  })
  const subjects = [course('a', 'Mathematics Analysis and Approaches'), course('b', 'Physics')]

  /** The metadata of a 38-point program checked for 2027 entry, with `fields` changed */
  async function metadataOf(fields: object) {
    vi.mocked(getProgram).mockResolvedValue({
      id: 'p',
      name: 'Physics',
      description: 'From the university',
      minIBPoints: 38,
      requirementsEntryYear: 2027,
      courseRequirements: [],
      fieldOfStudy: { name: 'Engineering' },
      university: { name: 'Univ', image: null, country: { name: 'Poland' } },
      ...fields
    } as never)
    const metadata = await programMetadata({ params: Promise.resolve({ id: 'p' }) })
    return { title: String(metadata.title), description: String(metadata.description) }
  }

  /** The description of a program whose name and university take up `names` characters */
  async function describeProgram(names: number, courseRequirements: unknown[] = [], fields = {}) {
    const name = 'n'.repeat(names - 4)
    return (await metadataOf({ name, courseRequirements, ...fields })).description
  }

  // Each fallback in generateMetadata, from the longest. "Check if you match" stays as it was.
  it.each([
    ['every detail', 20, [], /^Explore .*each requirement for 2027 entry\.$/],
    ['without the year', 60, [], /^Explore .*Minimum 38 IB points\. See how you stand on each\.$/],
    [
      'the short intro',
      90,
      [],
      /^IB requirements for .*: 38 points\. See how you stand on each\.$/
    ],
    [
      'no subjects',
      50,
      subjects,
      /^IB requirements for .*Check if you match based on 2027-entry admission data\.$/
    ],
    [
      'the fewest words',
      90,
      subjects,
      /requires 38 IB points\. See how you stand for 2027 entry\.$/
    ],
    ['a cut name', 110, subjects, /requires 38 IB points\. See match for 2027 entry\.$/]
  ])('promises no probability with %s', async (_, names, courses, ending) => {
    const description = await describeProgram(names, courses)
    expect(description).toMatch(ending)
    expect(description).not.toMatch(/probabilit/i)
    expect(description.length).toBeLessThanOrEqual(160)
  })

  // MAINT 7.10: the clock wrote "2026/27" on every program, whatever was checked
  it.each([
    [20, []],
    [50, subjects],
    [90, subjects],
    [110, subjects]
  ])(
    'names no year for a program never checked (%i characters of names)',
    async (names, courses) => {
      const description = await describeProgram(names, courses, { requirementsEntryYear: null })
      expect(description).not.toMatch(/20\d\d|for entry|null|undefined/)
      expect(description).toMatch(/[a-z]\.$/)
      expect(description.length).toBeLessThanOrEqual(160)
    }
  )

  it('shortens a long program name at a word', async () => {
    const name = `${'Business with Extended Major in Artificial Intelligence and '.repeat(3)}Arts`
    const { description } = await metadataOf({ name, courseRequirements: subjects })
    expect(description).toMatch(
      /^Business with .* (Major|in|Artificial|Intelligence|and|with)… at Univ requires/
    )
    expect(description.length).toBeLessThanOrEqual(160)
  })

  it("cuts the university's own words at a word, with an ellipsis", async () => {
    const description = 'Reporting, producing and publishing stories. '.repeat(6)
    const cut = (await metadataOf({ minIBPoints: null, description })).description
    expect(cut).toMatch(/(Reporting|producing|and|publishing|stories)…$/)
    expect(cut.length).toBeLessThanOrEqual(160)
  })

  const klagenfurt = { name: 'University of Klagenfurt', abbreviatedName: 'AAU', image: null }
  const longProgram = 'Information and Communications Engineering'
  const longUniversity = {
    name: 'Hong Kong University of Science and Technology',
    abbreviatedName: 'HKUST',
    image: null
  }

  // Every shape the title has. The root layout adds " | IB Match".
  it.each([
    [
      'short, with points',
      { name: 'Education', minIBPoints: 30, university: { name: 'McGill University' } },
      'IB Requirements: Education at McGill University | 30 Points'
    ],
    [
      'medium, with points',
      { name: 'Biochemistry', minIBPoints: 30, university: klagenfurt },
      'IB: Biochemistry at University of Klagenfurt | 30pts'
    ],
    [
      'a long program, with points',
      { name: longProgram, minIBPoints: 24, university: klagenfurt },
      'IB: Information and Communications Engineering at University of Klagenfurt | 24pts'
    ],
    [
      'a long university, with points',
      { name: 'Physics', minIBPoints: 36, university: longUniversity },
      'IB: Physics at Hong Kong University of Science and Technology | 36pts'
    ],
    [
      'short, no points',
      { name: 'Journalism', minIBPoints: null, university: { name: 'Arizona State University' } },
      'Journalism at Arizona State University'
    ],
    [
      'long, no points',
      { name: longProgram, minIBPoints: null, university: longUniversity },
      'Information and Communications Engineering at Hong Kong University of Science and Technology'
    ]
  ])('titles in full, no word cut and no initials: %s', async (_, fields, title) => {
    expect((await metadataOf(fields)).title).toBe(title)
  })
})

describe('University pages', () => {
  it('titles the page with the name alone, and cuts the description at a word', async () => {
    vi.mocked(prisma.university.findUnique).mockResolvedValue({
      name: 'McGill University',
      description: 'Founded in 1821, McGill is a public university.\n\n'.repeat(5),
      image: null
    } as never)
    const metadata = await universityMetadata({ params: Promise.resolve({ id: 'u' }) })
    expect(metadata.title).toBe('McGill University')
    expect(metadata.description).toMatch(/ (Founded|in|1821|McGill|is|a|public|university)…$/)
    expect(metadata.description).not.toMatch(/\n/)
    expect(String(metadata.description).length).toBeLessThanOrEqual(160)
  })
})

// The root layout's template adds " | IB Match" to a page's title, and search engines read no
// `keywords` (MAINT 7.10). A page that names the site itself uses `title: { absolute }`.
describe('Every page', () => {
  const files = readdirSync(path.join(process.cwd(), 'app'), {
    withFileTypes: true,
    recursive: true
  })
    .filter((entry) => entry.isFile() && /^(page|layout)\.tsx$/.test(entry.name))
    .map((entry) => path.join(entry.parentPath, entry.name))
    .map((file) => ({
      file: path.relative(process.cwd(), file),
      source: readFileSync(file, 'utf8')
    }))

  it('has pages to check', () => {
    expect(files.length).toBeGreaterThan(50)
  })

  it('leaves the site name to the root layout', () => {
    const named = files.filter(({ source }) => /^ {2}title: .*IB Match/m.test(source))
    const once = named.filter(({ source }) => !/^ {2}title: \{ absolute: /m.test(source))
    // Home shares the root layout's segment, so the template does not reach it
    expect(once.map(({ file }) => file)).toEqual(['app/page.tsx'])
  })

  it('sends no keywords tag', () => {
    const tagged = files.filter(({ source }) => /^\s+keywords(:|,?$)/m.test(source))
    expect(tagged.map(({ file }) => file)).toEqual([])
  })
})
