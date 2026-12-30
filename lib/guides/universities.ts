import { prisma } from '@/lib/prisma'
import { plural } from '@/lib/universities/details'

/*
 * The universities a country guide lists (MAINT 7.9, board "D4.12 Guide · universities", approved
 * 30 December 2026): links in the HTML, so a crawler that starts at Home reaches every university,
 * and every program through its university's page.
 */

export interface GuideUniversity {
  id: string
  name: string
  city: string
  programs: number
}

/**
 * The country's universities with at least one program, A–Z. One narrow read each time a guide is
 * built: in a build, then once a week. Nothing catches a failed read on purpose: the weekly
 * rebuild then keeps the page it has, and a build stops rather than ship guides without their
 * lists.
 */
export async function guideUniversities(countryCode: string): Promise<GuideUniversity[]> {
  const rows = await prisma.university.findMany({
    where: { country: { code: countryCode }, programs: { some: {} } },
    select: { id: true, name: true, city: true, _count: { select: { programs: true } } }
  })
  return byName(rows.map(({ _count, ...row }) => ({ ...row, programs: _count.programs })))
}

/**
 * A–Z as a reader looks a name up: "The University of Manchester" under U, "École polytechnique"
 * under E.
 */
export function byName<T extends { name: string }>(universities: T[]): T[] {
  const key = (name: string) => name.replace(/^the\s+/i, '')
  return [...universities].sort((a, b) => key(a.name).localeCompare(key(b.name), 'en'))
}

/** "IB Match has 81 programs at 2 universities in Ireland." */
export function universitiesLine(universities: GuideUniversity[], country: string): string {
  const programs = universities.reduce((sum, university) => sum + university.programs, 0)
  return `IB Match has ${plural(programs, 'program')} at ${plural(universities.length, 'university', 'universities')} in ${country}.`
}
