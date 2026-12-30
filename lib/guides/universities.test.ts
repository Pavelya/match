import { beforeEach, describe, expect, it, vi } from 'vitest'

// The universities each country guide lists (MAINT 7.9)

const { findMany } = vi.hoisted(() => ({ findMany: vi.fn() }))
vi.mock('@/lib/prisma', () => ({ prisma: { university: { findMany } } }))

import { byName, guideUniversities, universitiesLine } from './universities'

const row = (name: string, programs: number, city = 'Dublin') => ({
  id: name.toLowerCase().replaceAll(' ', '-'),
  name,
  city,
  _count: { programs }
})

beforeEach(() => {
  vi.clearAllMocks()
})

describe('guideUniversities', () => {
  it('reads four short fields, once, of the universities in the country with programs', async () => {
    findMany.mockResolvedValue([])
    await guideUniversities('IE')
    expect(findMany).toHaveBeenCalledTimes(1)
    expect(findMany).toHaveBeenCalledWith({
      where: { country: { code: 'IE' }, programs: { some: {} } },
      select: { id: true, name: true, city: true, _count: { select: { programs: true } } }
    })
  })

  it('gives each with its number of programs, by name whatever order they come in', async () => {
    findMany.mockResolvedValue([
      row('University College Dublin', 25),
      row('Trinity College Dublin', 56)
    ])
    expect(await guideUniversities('IE')).toEqual([
      {
        id: 'trinity-college-dublin',
        name: 'Trinity College Dublin',
        city: 'Dublin',
        programs: 56
      },
      {
        id: 'university-college-dublin',
        name: 'University College Dublin',
        city: 'Dublin',
        programs: 25
      }
    ])
  })

  it('passes a failed read on, so a rebuild keeps the page it has', async () => {
    findMany.mockRejectedValue(new Error('no database'))
    await expect(guideUniversities('IE')).rejects.toThrow('no database')
  })
})

describe('byName', () => {
  const sorted = (...names: string[]) => byName(names.map((name) => ({ name }))).map((u) => u.name)

  it('looks past a leading "The", and only a whole word', () => {
    expect(sorted('The University of Manchester', 'University of York', 'Trinity')).toEqual([
      'Trinity',
      'The University of Manchester',
      'University of York'
    ])
    expect(sorted('University of Oslo', 'Theodor Heuss University')).toEqual([
      'Theodor Heuss University',
      'University of Oslo'
    ])
  })

  it('files an accented letter with its plain one', () => {
    expect(sorted('HEC Paris', 'École polytechnique', 'CentraleSupélec')).toEqual([
      'CentraleSupélec',
      'École polytechnique',
      'HEC Paris'
    ])
  })
})

describe('universitiesLine', () => {
  const of = (...programs: number[]) =>
    programs.map((count, i) => ({ id: `${i}`, name: `U${i}`, city: 'City', programs: count }))

  it('counts the programs of them all', () => {
    expect(universitiesLine(of(56, 25), 'Ireland')).toBe(
      'IB Match has 81 programs at 2 universities in Ireland.'
    )
    expect(universitiesLine(of(1200, 34), 'the USA')).toBe(
      'IB Match has 1,234 programs at 2 universities in the USA.'
    )
  })

  it('says one of either in the singular', () => {
    expect(universitiesLine(of(7), 'Ireland')).toBe(
      'IB Match has 7 programs at 1 university in Ireland.'
    )
    expect(universitiesLine(of(1), 'Ireland')).toBe(
      'IB Match has 1 program at 1 university in Ireland.'
    )
  })
})
