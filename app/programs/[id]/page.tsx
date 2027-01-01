/**
 * Program Detail Page
 *
 * Displays detailed information about a specific university program.
 * Uses ProgramCard with variant="detail" for unified component usage.
 *
 * NOTE: Coordinator access to student program matches is handled by a dedicated route:
 * /coordinator/students/[studentId]/matches/[programId]
 * This page is for students viewing their own matches or public program browsing.
 */

import { notFound } from 'next/navigation'
import { prisma } from '@/lib/prisma'
import { auth } from '@/lib/auth/config'
import { PageContainer } from '@/components/layout/PageContainer'
import { ProgramDetailClient } from './ProgramDetailClient'
import { getProgram, type ProgramPageData } from './program'
import { NewProgramPage } from './NewProgramPage'
import { breadcrumbJsonLd, programTrail } from '@/components/detail/trail'
import { openGraphImages } from '@/lib/brand/metadata'
import { showsNewUi } from '@/lib/new-ui'
import { serializeJsonLd } from '@/lib/utils'
import { calculateMatch } from '@/lib/matching'
import { transformStudent, transformProgram } from '@/lib/matching/transformers'
import type { MatchResult } from '@/lib/matching/types'
import { cutAtWord } from '@/lib/programs/description'
import { requirementsCheck } from '@/lib/programs/entry-year'
import {
  describeRequirement,
  formatCourses,
  formatLevelGrades,
  groupRequirements
} from '@/lib/programs/requirement-groups'

interface PageProps {
  params: Promise<{ id: string }>
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}

/** The site's address, for the breadcrumb structured data */
function siteUrl() {
  return process.env.NEXT_PUBLIC_BASE_URL || 'https://www.ibmatch.com'
}

export async function generateMetadata({ params }: PageProps) {
  const { id } = await params
  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL || 'https://www.ibmatch.com'

  const program = await getProgram(id)

  if (!program) {
    return {
      title: 'Program Not Found'
    }
  }

  // The university's full name, never a stored short form a reader may not know ("AAU" is the
  // University of Klagenfurt), and no word cut: a title past 60 characters is left whole for the
  // search engine to shorten. The root layout adds " | IB Match" (MAINT 7.10).
  const generateSEOTitle = () => {
    const where = `${program.name} at ${program.university.name}`
    if (!program.minIBPoints) return where

    const full = `IB Requirements: ${where} | ${program.minIBPoints} Points`
    return full.length <= 60 ? full : `IB: ${where} | ${program.minIBPoints}pts`
  }

  const title = generateSEOTitle()

  // SEO-optimized meta description with IB requirements (Task 1.2)
  // Format: "Explore IB admission requirements for [Program] at [University].
  //          Minimum [X] IB points, [HL/SL subjects]. See how you stand against each requirement for 2027 entry."
  // Respects 160-char limit for optimal SEO performance. Each ending is no longer than the words
  // it replaced (MAINT 5.47), so no program lost its subjects to a shorter fallback.
  // The year is the intake the requirements were checked for, not today's, and a program never
  // checked names none (MAINT 7.10).
  const generateSEODescription = () => {
    const programName = program.name
    const universityName = program.university.name
    const ibPoints = program.minIBPoints
    const entryYear = program.requirementsEntryYear
    const forEntry = entryYear ? ` for ${entryYear} entry` : ''

    // Build subject requirements string (max 2-3 key subjects for brevity). Each OR group
    // lists its options with their own levels and grades: "English B HL 4 or SL 5". When that
    // is too long, the fallbacks below leave the subjects out.
    let subjectText = ''
    if (program.courseRequirements && program.courseRequirements.length > 0) {
      // Limit to 3 subjects for description brevity
      const subjectsList = groupRequirements(program.courseRequirements)
        .slice(0, 3)
        .map(describeRequirement)
        .join(', ')
      subjectText = `, ${subjectsList}`
    }

    // Build description with progressive fallbacks for length
    if (ibPoints) {
      // Full format with all details
      const fullDesc = `Explore IB admission requirements for ${programName} at ${universityName}. Minimum ${ibPoints} IB points${subjectText}. See how you stand against each requirement${forEntry}.`

      if (fullDesc.length <= 160) {
        return fullDesc
      }

      // Shortened format: remove the entry year
      const withoutYear = `Explore IB admission requirements for ${programName} at ${universityName}. Minimum ${ibPoints} IB points${subjectText}. See how you stand on each.`

      if (withoutYear.length <= 160) {
        return withoutYear
      }

      // More concise: simplify intro
      const concise = `IB requirements for ${programName} at ${universityName}: ${ibPoints} points${subjectText}. See how you stand on each.`

      if (concise.length <= 160) {
        return concise
      }

      // Remove subjects if still too long
      const withoutSubjects = `IB requirements for ${programName} at ${universityName}: minimum ${ibPoints} IB points. Check if you match based on ${entryYear ? `${entryYear}-entry ` : ''}admission data.`

      if (withoutSubjects.length <= 160) {
        return withoutSubjects
      }

      // Ultra-concise fallback
      const minimal = `${programName} at ${universityName} requires ${ibPoints} IB points. See how you stand${forEntry}.`

      if (minimal.length <= 160) {
        return minimal
      }

      // Last resort: shorten the program name, at a word
      const ending = ` at ${universityName} requires ${ibPoints} IB points. See match${forEntry}.`
      return `${cutAtWord(programName, 160 - ending.length)}${ending}`
    }

    // Fallback for programs without IB points: use original description (cleaned)
    return cutAtWord(program.description.replace(/\s+/g, ' ').trim(), 160)
  }

  const description = generateSEODescription()

  return {
    title,
    description,
    openGraph: {
      title,
      description,
      type: 'website',
      url: `${baseUrl}/programs/${id}`,
      siteName: 'IB Match',
      images: program.university.image
        ? [
            {
              url: program.university.image,
              width: 1200,
              height: 630,
              alt: program.university.name
            }
          ]
        : openGraphImages
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description
    },
    alternates: {
      canonical: `${baseUrl}/programs/${id}`
    }
  }
}

export default async function ProgramDetailPage({ params, searchParams }: PageProps) {
  const { id } = await params

  const program = await getProgram(id)

  if (!program) {
    notFound()
  }

  // Check if user is logged in and get student profile for matching
  const session = await auth()

  // Both designs send the same structured data (rebranding 2.4, Definition of done 12)
  const jsonLdScript = (
    <script
      type="application/ld+json"
      dangerouslySetInnerHTML={{ __html: serializeJsonLd(programJsonLd(program)) }}
    />
  )

  // The new design (rebranding 2.4) reads the student's profile itself, narrowly
  if (await showsNewUi()) {
    const trail = programTrail(program.university.country, program.university)
    return (
      <>
        {jsonLdScript}
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: serializeJsonLd(breadcrumbJsonLd(trail, siteUrl())) }}
        />
        <NewProgramPage
          program={program}
          trail={trail}
          userId={session?.user?.id ?? null}
          save={(await searchParams)?.save === '1'}
        />
      </>
    )
  }

  let matchResult: MatchResult | null = null
  let studentProfile = null

  if (session?.user?.id) {
    // Only what matching and the card read: an include returned every column of the profile,
    // its courses and its choices
    studentProfile = await prisma.studentProfile.findUnique({
      where: { userId: session.user.id },
      select: {
        totalIBPoints: true,
        tokGrade: true,
        eeGrade: true,
        courses: {
          select: { level: true, grade: true, ibCourse: { select: { id: true, name: true } } }
        },
        preferredFields: { select: { id: true, name: true } },
        preferredCountries: { select: { id: true, name: true } }
      }
    })

    if (studentProfile) {
      const transformedStudent = transformStudent(studentProfile)
      const transformedProgram = transformProgram(program)
      matchResult = calculateMatch({
        student: transformedStudent,
        program: transformedProgram,
        mode: 'BALANCED'
      })
    }
  }

  // Transform program data for ProgramCard
  const programForCard = {
    id: program.id,
    name: program.name,
    description: program.description,
    degreeType: program.degreeType,
    duration: program.duration,
    minIBPoints: program.minIBPoints,
    programUrl: program.programUrl,
    requirementsCheck: requirementsCheck(program.requirementsEntryYear),
    city: program.campusCity ?? program.university.city,
    university: {
      id: program.university.id,
      name: program.university.name,
      abbreviation: program.university.abbreviatedName,
      image: program.university.image,
      imageCredit: program.university.imageCredit,
      websiteUrl: program.university.websiteUrl
    },
    country: {
      id: program.university.country.id,
      name: program.university.country.name,
      code: program.university.country.code,
      flagEmoji: program.university.country.flagEmoji
    },
    fieldOfStudy: {
      id: program.fieldOfStudy.id,
      name: program.fieldOfStudy.name,
      iconName: program.fieldOfStudy.iconName,
      description: program.fieldOfStudy.description
    },
    courseRequirements: program.courseRequirements
  }

  // Transform student profile for ProgramCard
  const studentProfileForCard = studentProfile
    ? {
        courses: studentProfile.courses.map((c) => ({
          ibCourse: { id: c.ibCourse.id, name: c.ibCourse.name },
          level: c.level,
          grade: c.grade
        })),
        preferredFields: studentProfile.preferredFields.map((f) => ({
          id: f.id,
          name: f.name
        })),
        preferredCountries: studentProfile.preferredCountries.map((c) => ({
          id: c.id,
          name: c.name
        })),
        totalIBPoints: studentProfile.totalIBPoints
      }
    : null

  return (
    <PageContainer>
      {jsonLdScript}
      <ProgramDetailClient
        program={programForCard}
        matchResult={matchResult ?? undefined}
        studentProfile={studentProfileForCard}
        isLoggedIn={!!session?.user?.id}
      />
    </PageContainer>
  )
}

/** JSON-LD structured data for SEO and AI search (Task 2.1: Enhanced with Course schema) */
function programJsonLd(program: ProgramPageData) {
  return {
    '@context': 'https://schema.org',
    '@type': 'EducationalOccupationalProgram',
    name: program.name,
    description: program.description,
    provider: {
      '@type': 'CollegeOrUniversity',
      name: program.university.name,
      url: program.university.websiteUrl,
      address: {
        '@type': 'PostalAddress',
        addressLocality: program.campusCity ?? program.university.city,
        addressCountry: program.university.country.code
      }
    },
    educationalProgramMode: 'full-time',
    programType: program.degreeType,
    timeToComplete: program.duration,
    occupationalCategory: program.fieldOfStudy.name,
    offers: {
      '@type': 'Offer',
      category: 'Academic Program'
    },
    // Course schema for IB requirements (Task 2.1). One Course per requirement: an OR group
    // names every course it accepts. When its options do not share one level and grade,
    // competencyRequired gives each its own ("HL 4 or SL 5"), and educationalLevel is left out.
    hasCourse:
      program.courseRequirements && program.courseRequirements.length > 0
        ? groupRequirements(program.courseRequirements).map((group) => {
            const courses = group.options.flatMap((o) => o.courses)
            const levelGrades = group.options.flatMap((o) => o.levelGrades)
            const levels = new Set(levelGrades.map((lg) => lg.level))
            const [first] = group.rows
            return {
              '@type': 'Course',
              name: formatCourses(courses),
              courseCode: courses.length === 1 ? first.ibCourse.code : undefined,
              educationalLevel: levels.size === 1 ? first.requiredLevel : undefined, // "HL" or "SL"
              competencyRequired:
                group.options.length > 1
                  ? describeRequirement(group)
                  : levelGrades.length > 1
                    ? formatLevelGrades(levelGrades)
                    : `Minimum grade ${first.minGrade}`,
              inLanguage: 'en',
              provider: {
                '@type': 'Organization',
                name: 'International Baccalaureate Organization',
                url: 'https://www.ibo.org'
              }
            }
          })
        : undefined,
    // EducationalOccupationalCredential for IB Diploma admission requirements (Task 2.2)
    educationalCredentialAwarded: program.minIBPoints
      ? {
          '@type': 'EducationalOccupationalCredential',
          credentialCategory: 'International Baccalaureate Diploma',
          competencyRequired: `${program.minIBPoints} IB Points`,
          educationalLevel: 'High School',
          recognizedBy: {
            '@type': 'CollegeOrUniversity',
            name: program.university.name,
            url: program.university.websiteUrl
          }
        }
      : undefined
  }
}
