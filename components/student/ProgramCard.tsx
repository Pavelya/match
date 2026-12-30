/**
 * ProgramCard Component
 *
 * Unified component for displaying university programs.
 * Used across matches page, search results, and program detail page.
 *
 * Variants:
 * - 'card' (default): Compact card for lists with "View Program Details" button
 * - 'detail': Full detail view for program page with description, requirements grid
 *
 * Props:
 * - variant: Display mode ('card' | 'detail')
 * - showMatchDetails: Set to false to hide match-specific sections
 * - studentProfile: For detail variant - enables personalized requirement status
 */

'use client'

import { useState, useEffect } from 'react'
import Link from 'next/link'
import Image from 'next/image'
import { Card, CardContent } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import {
  ArrowRight,
  Bookmark,
  GraduationCap,
  Clock,
  Check,
  ExternalLink,
  AlertCircle,
  MapPin
} from 'lucide-react'
import { cn } from '@/lib/utils'
import type { MatchResult, SubjectMatchDetail } from '@/lib/matching/types'
import type { RequirementsCheck } from '@/lib/programs/entry-year'
import { NO_IB_MINIMUM, NO_IB_MINIMUM_NOTE } from '@/lib/programs/ib-minimum'
import { FieldIcon, SubjectGroupIcon } from '@/lib/icons'
import {
  formatCourses,
  formatLevelGrades,
  groupRequirements,
  optionsForCourse,
  type RequirementOption
} from '@/lib/programs/requirement-groups'
import { SignUpCTA } from '@/components/student/SignUpCTA'
import { ImageCredit } from '@/components/shared/ImageCredit'

// Course requirement for detail view
interface CourseRequirement {
  id: string
  ibCourse: {
    id: string
    name: string
    code: string
    group: number
  }
  requiredLevel: string
  minGrade: number
  isCritical: boolean
  orGroupId?: string | null
}

// Student course for matching requirements
interface StudentCourse {
  ibCourse: {
    id: string
    name: string
  }
  level: string
  grade: number
}

// Student profile for personalized status
interface StudentProfile {
  courses: StudentCourse[]
  preferredFields: { id: string; name: string }[]
  preferredCountries: { id: string; name: string }[]
  totalIBPoints: number | null
}

interface ProgramCardProps {
  program: {
    id: string
    name: string
    universityId?: string
    university: {
      id?: string
      name: string
      abbreviation?: string | null
      image?: string | null
      /** The image's credit; the detail variant captions the image with it. */
      imageCredit?: string | null
      description?: string
      websiteUrl?: string
    }
    country: {
      id?: string
      name: string
      code: string
      flagEmoji?: string | null
    }
    fieldOfStudy: {
      id?: string
      name: string
      iconName?: string | null
      description?: string | null
    }
    degreeType: string
    duration: string
    minIBPoints?: number | null
    city?: string | null
    // Detail-only fields
    description?: string
    programUrl?: string | null
    courseRequirements?: CourseRequirement[]
    /** Which intake the requirements were checked for; the page computes it. */
    requirementsCheck?: RequirementsCheck
  }
  matchResult?: MatchResult
  /** Display variant: 'card' for lists, 'detail' for full page */
  variant?: 'card' | 'detail'
  /** Set to false to hide match-specific sections (score bar, requirements, preferences) */
  showMatchDetails?: boolean
  /** Student profile for personalized requirement status (detail variant) */
  studentProfile?: StudentProfile | null
  isSaved?: boolean
  onSave?: (programId: string) => void
  onUnsave?: (programId: string) => void
  className?: string
  /** Coordinator view: pass student profile ID to link to program with student context */
  coordinatorStudentId?: string
  /** Set to true when coordinator is viewing a student's program match (disables save, changes labels) */
  isCoordinatorView?: boolean
  /** Whether the user is logged in (enables sign-up CTA for logged-out users in detail view) */
  isLoggedIn?: boolean
}

/**
 * How far to trust the requirements: the intake they were checked for, and a pointer to
 * the university's own page when that is not the current one.
 */
function RequirementsCheckNote({
  check,
  programUrl
}: {
  check: RequirementsCheck
  programUrl?: string | null
}) {
  if (check.status === 'current') {
    return (
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
        Requirements checked for {check.entryYear} entry
      </p>
    )
  }
  const site = programUrl ? (
    <a
      href={programUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="underline underline-offset-2 hover:text-primary"
    >
      the university&apos;s site
    </a>
  ) : (
    "the university's site"
  )
  return (
    <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
      <AlertCircle className="mt-px h-3.5 w-3.5 shrink-0 text-amber-600" />
      <span>
        {check.status === 'older'
          ? `Checked for ${check.entryYear} entry`
          : 'Requirements not yet checked'}{' '}
        — confirm on {site}
      </span>
    </p>
  )
}

/**
 * The points tile for a program that sets no IB minimum (US universities admit holistically),
 * where the points tile would otherwise be missing without a word.
 */
function NoIBMinimumTile() {
  return (
    <div className="rounded-xl border-2 border-border p-3">
      <div className="flex items-start gap-2">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted">
          <GraduationCap className="h-4 w-4 text-current opacity-70" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="font-medium text-sm leading-tight">Total IB Points</p>
          <p className="text-xs text-muted-foreground">{NO_IB_MINIMUM_NOTE}</p>
        </div>
      </div>
    </div>
  )
}

/**
 * Get match rating text and color based on score
 */
function getMatchRating(score: number): { label: string; color: string } {
  if (score >= 0.9) return { label: 'Excellent Match', color: 'text-green-600' }
  if (score >= 0.75) return { label: 'Strong Match', color: 'text-green-600' }
  if (score >= 0.6) return { label: 'Good Match', color: 'text-blue-600' }
  if (score >= 0.4) return { label: 'Fair Match', color: 'text-amber-600' }
  return { label: 'Weak Match', color: 'text-red-600' }
}

/**
 * Check if student meets a course requirement
 */
function getRequirementStatus(
  requirement: CourseRequirement,
  studentCourses: StudentCourse[]
): { met: boolean; status: string; color: string } {
  const studentCourse = studentCourses.find((sc) => sc.ibCourse.id === requirement.ibCourse.id)

  if (!studentCourse) {
    return { met: false, status: 'Not taken in your diploma', color: 'text-red-500' }
  }

  // HL satisfies SL requirement
  const levelMet =
    requirement.requiredLevel === 'SL' || studentCourse.level === requirement.requiredLevel
  const gradeMet = studentCourse.grade >= requirement.minGrade

  if (levelMet && gradeMet) {
    return { met: true, status: 'Requirement met', color: 'text-primary' }
  }

  if (!levelMet) {
    // Student has SL but HL required
    return {
      met: false,
      status: `You have SL${studentCourse.grade}, needs HL${requirement.minGrade}`,
      color: 'text-red-500'
    }
  }

  // Level met but grade below - show what they have vs what's needed
  const gradeGap = requirement.minGrade - studentCourse.grade
  const isHLForSL = studentCourse.level === 'HL' && requirement.requiredLevel === 'SL'

  if (gradeGap === 1) {
    return {
      met: false,
      status: isHLForSL
        ? `HL${studentCourse.grade} counts for SL - just 1 grade below (partial credit)`
        : `You have ${studentCourse.level}${studentCourse.grade}, need ${requirement.minGrade}+ (close!)`,
      color: 'text-orange-600'
    }
  }

  // Larger grade gap
  return {
    met: false,
    status: isHLForSL
      ? `HL${studentCourse.grade} counts for SL - need grade ${requirement.minGrade}+ (partial credit)`
      : `You have ${studentCourse.level}${studentCourse.grade}, need grade ${requirement.minGrade}+`,
    color: isHLForSL ? 'text-orange-600' : 'text-destructive'
  }
}

/**
 * Process requirements: for OR groups, select the best matching option.
 * Returns one entry per requirement: the row the status is checked against, and what the tile
 * names. For an OR group that is the course the student took, at every level and grade the
 * group accepts it; when they took none of its courses, the whole group.
 */
function processRequirementsForDisplay(
  requirements: CourseRequirement[],
  studentCourses: StudentCourse[]
): { key: string; requirement: CourseRequirement; options: RequirementOption[] }[] {
  return groupRequirements(requirements).map((group) => {
    // Find which option the student actually took
    let bestReq: CourseRequirement | null = null
    let bestScore = 0

    for (const option of group.rows) {
      if (!studentCourses.some((sc) => sc.ibCourse.id === option.ibCourse.id)) continue
      const status = getRequirementStatus(option, studentCourses)
      // Prioritize: met > close or partial credit > short
      const score = status.met ? 3 : status.color === 'text-orange-600' ? 2 : 1
      if (score > bestScore) {
        bestScore = score
        bestReq = option
      }
      // If we found a met requirement, stop searching
      if (status.met) break
    }

    if (!bestReq) return { key: group.key, requirement: group.rows[0], options: group.options }
    return {
      key: group.key,
      requirement: bestReq,
      options: optionsForCourse(group, bestReq.ibCourse.id)
    }
  })
}

/**
 * Process requirements for card display: for OR groups, show the option that matched.
 * Uses match result data instead of student courses (for card variant without full student profile).
 * The matcher names the course, not the level, so an OR group shows that course at every level
 * and grade the group accepts it; with no match, the whole group.
 */
function processRequirementsForCardDisplay(
  requirements: CourseRequirement[],
  subjectMatches: SubjectMatchDetail[] | undefined
): {
  key: string
  requirement: CourseRequirement
  options: RequirementOption[]
  status: string
  reason?: string
}[] {
  // Helper to find match for a specific courseId
  const findMatchForCourse = (courseId: string): SubjectMatchDetail | undefined => {
    return subjectMatches?.find((sm) => {
      // Check if it's a regular SubjectRequirement with matching courseId
      if ('courseId' in sm.requirement && sm.requirement.courseId === courseId) {
        return true
      }
      // Check if it's an ORGroupRequirement that contains this courseId in options
      if ('options' in sm.requirement) {
        return sm.requirement.options.some((opt) => opt.courseId === courseId)
      }
      return false
    })
  }

  return groupRequirements(requirements).map((group) => {
    // For OR groups, the match entry is the same for all options in the group
    const match = findMatchForCourse(group.rows[0].ibCourse.id)
    const matchedReq = match?.matchedCourseId
      ? group.rows.find((row) => row.ibCourse.id === match.matchedCourseId)
      : undefined

    return {
      key: group.key,
      requirement: matchedReq ?? group.rows[0],
      options: matchedReq ? optionsForCourse(group, matchedReq.ibCourse.id) : group.options,
      status: match?.status || 'NO_MATCH',
      reason: match?.reason
    }
  })
}

/**
 * The course names and required levels and grades on a requirement tile. One course, or one
 * OR group, at one level and grade keeps the compact line ("HL • Required: 5"). Otherwise each
 * option shows its own levels and grades ("English B, Required: HL 4 or SL 5").
 */
function RequirementOptions({ options }: { options: RequirementOption[] }) {
  if (options.length === 1 && options[0].levelGrades.length === 1) {
    const [{ level, minGrade }] = options[0].levelGrades
    return (
      <>
        <p className="font-medium text-sm leading-tight">{formatCourses(options[0].courses)}</p>
        <p className="text-xs text-muted-foreground">
          {level} • Required: {minGrade}
        </p>
      </>
    )
  }

  return (
    <>
      {options.map((option, index) => (
        <div key={option.courses.map((c) => c.id).join()}>
          {index > 0 && (
            <p className="my-1 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
              or
            </p>
          )}
          <p className="font-medium text-sm leading-tight">{formatCourses(option.courses)}</p>
          <p className="text-xs text-muted-foreground">
            Required: {formatLevelGrades(option.levelGrades)}
          </p>
        </div>
      ))}
    </>
  )
}

export function ProgramCard({
  program,
  matchResult,
  variant = 'card',
  showMatchDetails = true,
  studentProfile,
  isSaved = false,
  onSave,
  onUnsave,
  className,
  coordinatorStudentId,
  isCoordinatorView = false,
  isLoggedIn = true
}: ProgramCardProps) {
  const [saved, setSaved] = useState(isSaved)
  // State for animated progress bar - start at 0, animate to actual value
  const [showProgress, setShowProgress] = useState(false)

  // Sync internal state with isSaved prop when it changes
  useEffect(() => {
    setSaved(isSaved)
  }, [isSaved])

  // Trigger progress bar animation after component mounts
  useEffect(() => {
    // Small delay to ensure the element is rendered before animation starts
    const timer = setTimeout(() => {
      setShowProgress(true)
    }, 100)
    return () => clearTimeout(timer)
  }, [])

  const handleSaveToggle = () => {
    if (saved) {
      onUnsave?.(program.id)
      setSaved(false)
    } else {
      onSave?.(program.id)
      setSaved(true)
    }
  }

  const matchScore = matchResult?.overallScore ?? 0
  const matchPercentage = Math.round(matchScore * 100)
  // Animated percentage: 0 initially, then actual value after mount
  const animatedPercentage = showProgress ? matchPercentage : 0
  const matchRating = matchResult ? getMatchRating(matchScore) : null

  // Determine match description
  const getMatchDescription = () => {
    if (!matchResult) return ''
    const parts = []
    if (!matchResult.fieldMatch.isMatch && !matchResult.fieldMatch.noPreferences)
      parts.push('field')
    if (!matchResult.locationMatch.isMatch && !matchResult.locationMatch.noPreferences)
      parts.push('location')

    if (parts.length === 2) return 'Outside your field and location preferences'
    if (parts.length === 1) return `Outside your ${parts[0]} preferences`
    if (matchResult.fieldMatch.isMatch && matchResult.locationMatch.isMatch)
      return 'Matches your field and location preferences'
    return 'Based on your academic profile'
  }

  const isDetailView = variant === 'detail'

  // Build program detail URL - use coordinator route for coordinator view
  const programDetailUrl = coordinatorStudentId
    ? `/coordinator/students/${coordinatorStudentId}/matches/${program.id}`
    : `/programs/${program.id}`

  // Wrapper component - Card for card variant, div for detail
  const Wrapper = isDetailView ? 'div' : Card
  const wrapperProps = isDetailView
    ? { className: cn('space-y-8', className) }
    : {
        className: cn(
          'overflow-hidden',
          'transition-all duration-200 ease-out',
          // Mobile-friendly: lifts on desktop hover, scales on mobile tap
          'hover-lift',
          'active:scale-[0.995]',
          className
        )
      }

  return (
    <Wrapper {...wrapperProps}>
      {isDetailView ? (
        // Detail View Layout
        <>
          {/* Back to results - only show for student view, coordinator page has its own back link */}
          {!isCoordinatorView && (
            <button
              onClick={() => window.history.back()}
              className="text-primary hover:underline text-sm inline-flex items-center gap-1"
            >
              ← Back to results
            </button>
          )}

          {/* Hero Section */}
          <div className="flex flex-col sm:flex-row gap-4 sm:gap-6">
            {/* University Image - Same size as card variant, with its credit as the caption */}
            <figure className="shrink-0 w-full sm:w-44">
              <div className="relative aspect-[16/9] sm:aspect-square w-full sm:h-44 sm:w-44 overflow-hidden rounded-xl bg-muted">
                {program.university.image ? (
                  <Image
                    src={program.university.image}
                    alt={program.university.name}
                    fill
                    sizes="(min-width: 640px) 176px, 100vw"
                    className="object-cover"
                    priority
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/10 to-primary/5">
                    <GraduationCap className="h-12 w-12 text-primary/30" />
                  </div>
                )}
              </div>
              {program.university.image && <ImageCredit credit={program.university.imageCredit} />}
            </figure>

            {/* Program Info */}
            <div className="flex-1 space-y-3">
              <div>
                <h1 className="text-2xl font-bold">{program.name}</h1>
                {program.universityId || program.university.id ? (
                  <Link
                    href={`/universities/${program.universityId || program.university.id}`}
                    prefetch={false}
                    className="text-muted-foreground hover:text-primary hover:underline transition-colors"
                  >
                    {program.university.name}
                  </Link>
                ) : (
                  <p className="text-muted-foreground">{program.university.name}</p>
                )}
                {program.city && (
                  <p className="flex items-center gap-1 text-muted-foreground text-sm">
                    <MapPin className="h-3.5 w-3.5" />
                    {program.city}
                  </p>
                )}
              </div>

              {/* Quick Info Bar - Same styling as card variant */}
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-muted/50 px-4 py-3 text-sm">
                <span className="flex items-center gap-1.5 text-foreground">
                  <span style={{ fontSize: '26px' }} className="leading-none">
                    {program.country.flagEmoji || '🌍'}
                  </span>
                  {program.country.name}
                </span>
                <span className="flex items-center gap-1.5 text-foreground">
                  <FieldIcon
                    fieldName={program.fieldOfStudy.name}
                    className="h-4 w-4 text-muted-foreground"
                  />
                  {program.fieldOfStudy.name}
                </span>
                <span className="flex items-center gap-1.5 text-foreground">
                  <Clock className="h-4 w-4 text-muted-foreground" />
                  {program.duration}
                </span>
                <span className="flex items-center gap-1.5 text-foreground">
                  <GraduationCap className="h-4 w-4 text-muted-foreground" />
                  {program.degreeType}
                </span>
                {program.minIBPoints !== undefined && (
                  <span className="flex items-center gap-1.5 text-primary font-medium">
                    <GraduationCap className="h-4 w-4" />
                    {program.minIBPoints ? `${program.minIBPoints} IB Points` : NO_IB_MINIMUM}
                  </span>
                )}
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap gap-3">
                {/* Save button - only for student view */}
                {!isCoordinatorView && (
                  <Button variant="outline" size="sm" onClick={handleSaveToggle} className="gap-2">
                    <Bookmark className={cn('h-4 w-4', saved && 'fill-current')} />
                    {saved ? 'Saved' : 'Save Program'}
                  </Button>
                )}
                {program.programUrl && (
                  <Button size="sm" asChild className="gap-2">
                    <a href={program.programUrl} target="_blank" rel="noopener noreferrer">
                      Visit Program Website
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Match Score Section - Only shown for logged-in users with matchResult */}
          {matchResult && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-semibold">{matchRating?.label}</span>
                <span className="text-lg font-bold">{matchPercentage}%</span>
              </div>

              {/* Progress Bar - Same color as card variant */}
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full bg-primary transition-all duration-700 ease-out"
                  style={{ width: `${animatedPercentage}%` }}
                />
              </div>

              <p className="text-sm text-muted-foreground">{getMatchDescription()}</p>
            </div>
          )}

          {/* Program Overview */}
          {program.description && (
            <div className="space-y-3">
              <h2 className="text-lg font-semibold">Program Overview</h2>
              <p className="text-muted-foreground whitespace-pre-line">{program.description}</p>
            </div>
          )}

          {/* Sign-Up CTA for Logged-Out Users */}
          {!isLoggedIn && !isCoordinatorView && (
            <SignUpCTA
              programId={program.id}
              programName={program.name}
              universityName={program.university.name}
            />
          )}

          {/* Academic Requirements - Unified Grid Layout */}
          {(program.minIBPoints !== undefined || (program.courseRequirements?.length ?? 0) > 0) && (
            <div className="space-y-3">
              <div className="space-y-1">
                <h4 className="font-semibold text-sm">Academic Requirements</h4>
                {program.requirementsCheck && (
                  <RequirementsCheckNote
                    check={program.requirementsCheck}
                    programUrl={program.programUrl}
                  />
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* IB Points Tile */}
                {program.minIBPoints === null && <NoIBMinimumTile />}
                {program.minIBPoints && matchResult && (
                  <div
                    className={cn(
                      'rounded-xl border-2 p-3',
                      matchResult.academicMatch.meetsPointsRequirement
                        ? 'border-primary/20 bg-primary/5'
                        : 'border-destructive/20 bg-transparent'
                    )}
                  >
                    <div className="flex items-start gap-2">
                      <div
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                          matchResult.academicMatch.meetsPointsRequirement
                            ? 'bg-primary/10'
                            : 'bg-muted'
                        )}
                      >
                        <GraduationCap className="h-4 w-4 text-current opacity-70" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm leading-tight">Total IB Points</p>
                        <p className="text-xs text-muted-foreground">
                          Required: {program.minIBPoints} points
                        </p>
                        {matchResult.academicMatch.meetsPointsRequirement ? (
                          <p className="text-xs mt-0.5 flex items-center gap-1 text-primary">
                            <Check className="h-2.5 w-2.5" />
                            Requirement met
                          </p>
                        ) : (
                          <p className="text-xs mt-0.5 flex items-center gap-1 text-destructive">
                            <AlertCircle className="h-2.5 w-2.5" />
                            Need {matchResult.academicMatch.pointsShortfall} more points
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                )}

                {/* Course Requirement Tiles - With Student Profile */}
                {program.courseRequirements &&
                  program.courseRequirements.length > 0 &&
                  studentProfile &&
                  processRequirementsForDisplay(
                    program.courseRequirements,
                    studentProfile.courses
                  ).map(({ key, requirement: req, options }) => {
                    const status = getRequirementStatus(req, studentProfile.courses)
                    const isPartialCredit = !status.met && status.color === 'text-orange-600'
                    const borderStyle = status.met
                      ? 'border-primary/20 bg-primary/5'
                      : isPartialCredit
                        ? 'border-orange-200 bg-transparent'
                        : 'border-destructive/20 bg-transparent'

                    return (
                      <div key={key} className={cn('rounded-xl border-2 p-3', borderStyle)}>
                        <div className="flex items-start gap-2">
                          <div
                            className={cn(
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                              status.met ? 'bg-primary/10' : 'bg-muted'
                            )}
                          >
                            <SubjectGroupIcon
                              groupId={req.ibCourse.group}
                              className={cn(
                                'h-4 w-4',
                                status.met ? 'text-primary' : 'text-muted-foreground'
                              )}
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <RequirementOptions options={options} />
                            <p
                              className={cn('text-xs mt-0.5 flex items-center gap-1', status.color)}
                            >
                              {status.met ? (
                                <Check className="h-2.5 w-2.5" />
                              ) : (
                                <AlertCircle className="h-2.5 w-2.5" />
                              )}
                              {status.status}
                            </p>
                          </div>
                        </div>
                      </div>
                    )
                  })}

                {/* Course Requirement Tiles - Without Student Profile (Public View) */}
                {program.courseRequirements &&
                  program.courseRequirements.length > 0 &&
                  !studentProfile &&
                  groupRequirements(program.courseRequirements).map((group) => {
                    // An OR group naming one course at several levels has no "One of" badge:
                    // "Required: HL 4 or SL 5" already says it.
                    const courseCount = group.options.reduce((n, o) => n + o.courses.length, 0)
                    return (
                      <div
                        key={group.key}
                        className={cn(
                          'rounded-xl border-2 border-muted p-3',
                          courseCount > 1 && 'relative'
                        )}
                      >
                        {courseCount > 1 && (
                          <div className="absolute -top-2 right-3 px-2 py-0.5 bg-amber-100 dark:bg-amber-900/30 text-amber-700 dark:text-amber-400 text-[10px] font-semibold uppercase tracking-wide rounded-full">
                            One of
                          </div>
                        )}
                        <div className="flex items-start gap-2">
                          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-muted">
                            <SubjectGroupIcon
                              groupId={group.rows[0].ibCourse.group}
                              className="h-4 w-4 text-muted-foreground"
                            />
                          </div>
                          <div className="flex-1 min-w-0">
                            <RequirementOptions options={group.options} />
                          </div>
                        </div>
                      </div>
                    )
                  })}
              </div>
            </div>
          )}

          {/* Preferences - Smaller cards matching Academic Requirements */}
          {matchResult && (
            <div className="space-y-3">
              <h4 className="font-semibold text-sm">
                {isCoordinatorView ? "Student's Preferences" : 'Your Preferences'}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Field Preference */}
                <div
                  className={cn(
                    'rounded-xl border-2 p-3',
                    matchResult.fieldMatch.isMatch
                      ? 'border-primary/20 bg-primary/5'
                      : 'border-destructive/20 bg-transparent'
                  )}
                >
                  <div className="flex items-start gap-2">
                    <div
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                        matchResult.fieldMatch.isMatch ? 'bg-primary/10' : 'bg-muted'
                      )}
                    >
                      <FieldIcon
                        fieldName={program.fieldOfStudy.name}
                        className={cn(
                          'h-4 w-4',
                          matchResult.fieldMatch.isMatch ? 'text-primary' : 'text-destructive'
                        )}
                      />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm leading-tight truncate">
                        {program.fieldOfStudy.name}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">
                        {program.fieldOfStudy.description || 'Field of Study'}
                      </p>
                      {matchResult.fieldMatch.isMatch ? (
                        <p className="text-xs mt-0.5 flex items-center gap-1 text-primary">
                          <Check className="h-2.5 w-2.5" />
                          Matches your interests
                        </p>
                      ) : matchResult.fieldMatch.noPreferences ? (
                        <p className="text-xs mt-0.5 text-muted-foreground">No preferences set</p>
                      ) : (
                        <p className="text-xs mt-0.5 flex items-center gap-1 text-destructive">
                          <AlertCircle className="h-2.5 w-2.5" />
                          Outside your field preferences
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Location Preference */}
                <div
                  className={cn(
                    'rounded-xl border-2 p-3',
                    matchResult.locationMatch.isMatch
                      ? 'border-primary/20 bg-primary/5'
                      : 'border-destructive/20 bg-transparent'
                  )}
                >
                  <div className="flex items-start gap-2">
                    <div
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                        matchResult.locationMatch.isMatch ? 'bg-primary/10' : 'bg-muted'
                      )}
                    >
                      <span className="text-base">{program.country.flagEmoji || '🌍'}</span>
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm leading-tight">{program.country.name}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {program.city || 'Location'}
                      </p>
                      {matchResult.locationMatch.isMatch ? (
                        <p className="text-xs mt-0.5 flex items-center gap-1 text-primary">
                          <Check className="h-2.5 w-2.5" />
                          Preferred location
                        </p>
                      ) : matchResult.locationMatch.noPreferences ? (
                        <p className="text-xs mt-0.5 text-muted-foreground">No preferences set</p>
                      ) : (
                        <p className="text-xs mt-0.5 flex items-center gap-1 text-destructive">
                          <AlertCircle className="h-2.5 w-2.5" />
                          Outside your location preferences
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </>
      ) : (
        // Card View Layout (Original)
        <CardContent className="p-0">
          {/* Header Section */}
          <div className="flex flex-col sm:flex-row gap-4 sm:gap-6 p-5 sm:p-6">
            {/* University Image */}
            <div className="shrink-0 w-full sm:w-auto">
              <div className="relative aspect-[16/9] sm:aspect-square w-full sm:h-48 sm:w-48 overflow-hidden rounded-xl bg-muted">
                {program.university.image ? (
                  <Image
                    src={program.university.image}
                    alt={program.university.name}
                    fill
                    sizes="(min-width: 640px) 192px, 100vw"
                    className="object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center bg-gradient-to-br from-primary/10 to-primary/5">
                    <GraduationCap className="h-12 w-12 text-primary/30" />
                  </div>
                )}
              </div>
            </div>

            {/* Program Info */}
            <div className="flex-1 flex flex-col justify-between min-h-[176px] sm:min-h-0">
              <div className="space-y-3">
                {/* Title Row with Save */}
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <Link href={programDetailUrl} prefetch={false} className="hover:underline">
                      <h3 className="text-lg sm:text-xl font-bold text-foreground leading-tight">
                        {program.name}
                      </h3>
                    </Link>
                    <p className="text-sm text-muted-foreground">
                      {program.universityId || program.university.id ? (
                        <Link
                          href={`/universities/${program.universityId || program.university.id}`}
                          prefetch={false}
                          className="hover:text-primary hover:underline transition-colors"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {program.university.name}
                        </Link>
                      ) : (
                        <span>{program.university.name}</span>
                      )}
                    </p>
                    {program.city && (
                      <p className="flex items-center gap-1 text-sm text-muted-foreground">
                        <MapPin className="h-3.5 w-3.5" />
                        {program.city}
                      </p>
                    )}
                  </div>

                  {/* Save Button */}
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={handleSaveToggle}
                    className="shrink-0 -mt-1 hover:scale-110 transition-transform duration-150"
                    aria-label={saved ? 'Unsave program' : 'Save program'}
                  >
                    <Bookmark
                      className={cn(
                        'h-5 w-5 transition-all duration-200',
                        saved && 'fill-primary text-primary scale-110'
                      )}
                    />
                  </Button>
                </div>

                {/* Quick Info */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-xl bg-muted/50 px-4 py-3 text-sm">
                  <span className="flex items-center gap-1.5 text-foreground">
                    <span style={{ fontSize: '26px' }} className="leading-none">
                      {program.country.flagEmoji || '🌍'}
                    </span>
                    {program.country.name}
                  </span>
                  <span className="flex items-center gap-1.5 text-foreground">
                    <FieldIcon
                      fieldName={program.fieldOfStudy.name}
                      className="h-4 w-4 text-muted-foreground"
                    />
                    {program.fieldOfStudy.name}
                  </span>
                  <span className="flex items-center gap-1.5 text-foreground">
                    <Clock className="h-4 w-4 text-muted-foreground" />
                    {program.duration}
                  </span>
                  <span className="flex items-center gap-1.5 text-foreground">
                    <GraduationCap className="h-4 w-4 text-muted-foreground" />
                    {program.degreeType}
                  </span>
                  {program.minIBPoints !== undefined && (
                    <span className="flex items-center gap-1.5 text-primary font-medium">
                      <GraduationCap className="h-4 w-4" />
                      {program.minIBPoints ? `${program.minIBPoints} IB Points` : NO_IB_MINIMUM}
                    </span>
                  )}
                </div>
              </div>

              {/* View Details CTA */}
              <div className="mt-3 sm:mt-0">
                <Button asChild className="gap-2">
                  <Link href={programDetailUrl} prefetch={false}>
                    View Program Details
                    <ArrowRight className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </div>
          </div>

          {/* Match Score Section - Card variant */}
          {matchResult && showMatchDetails && (
            <div className="px-5 sm:px-6 pb-5 sm:pb-6 space-y-5">
              {/* Score Header */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold">{matchRating?.label}</span>
                  <span className="text-lg font-bold">{matchPercentage}%</span>
                </div>

                {/* Progress Bar */}
                <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full bg-primary transition-all duration-700 ease-out"
                    style={{ width: `${animatedPercentage}%` }}
                  />
                </div>

                <p className="text-sm text-muted-foreground">{getMatchDescription()}</p>
              </div>

              {/* Academic Requirements */}
              {(program.minIBPoints !== undefined ||
                (program.courseRequirements?.length ?? 0) > 0) && (
                <div className="space-y-3">
                  <h4 className="font-semibold text-sm">Academic Requirements</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {/* IB Points Tile */}
                    {program.minIBPoints === null && <NoIBMinimumTile />}
                    {program.minIBPoints && (
                      <div
                        className={cn(
                          'rounded-xl border-2 p-3',
                          matchResult.academicMatch.meetsPointsRequirement
                            ? 'border-primary/20 bg-primary/5'
                            : 'border-destructive/20 bg-transparent'
                        )}
                      >
                        <div className="flex items-start gap-2">
                          <div
                            className={cn(
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                              matchResult.academicMatch.meetsPointsRequirement
                                ? 'bg-primary/10'
                                : 'bg-muted'
                            )}
                          >
                            <GraduationCap className="h-4 w-4 text-current opacity-70" />
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="font-medium text-sm leading-tight">Total IB Points</p>
                            <p className="text-xs text-muted-foreground">
                              Required: {program.minIBPoints} points
                            </p>
                            {matchResult.academicMatch.meetsPointsRequirement ? (
                              <p className="text-xs mt-0.5 flex items-center gap-1 text-primary">
                                <Check className="h-2.5 w-2.5" />
                                Requirement met
                              </p>
                            ) : (
                              <p className="text-xs mt-0.5 flex items-center gap-1 text-destructive">
                                <AlertCircle className="h-2.5 w-2.5" />
                                Need {matchResult.academicMatch.pointsShortfall} more points
                              </p>
                            )}
                          </div>
                        </div>
                      </div>
                    )}

                    {/* Course Requirement Tiles - Card Variant */}
                    {program.courseRequirements &&
                      program.courseRequirements.length > 0 &&
                      processRequirementsForCardDisplay(
                        program.courseRequirements,
                        matchResult.academicMatch.subjectMatches
                      ).map(({ key, requirement: req, options, status, reason }) => {
                        const isMet = status === 'FULL_MATCH'
                        const isPartial = status === 'PARTIAL_MATCH'
                        const borderStyle = isMet
                          ? 'border-primary/20 bg-primary/5'
                          : isPartial
                            ? 'border-orange-200 bg-transparent'
                            : 'border-destructive/20 bg-transparent'

                        return (
                          <div key={key} className={cn('rounded-xl border-2 p-3', borderStyle)}>
                            <div className="flex items-start gap-2">
                              <div
                                className={cn(
                                  'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                                  isMet ? 'bg-primary/10' : 'bg-muted'
                                )}
                              >
                                <SubjectGroupIcon
                                  groupId={req.ibCourse.group}
                                  className={cn(
                                    'h-4 w-4',
                                    isMet ? 'text-primary' : 'text-muted-foreground'
                                  )}
                                />
                              </div>
                              <div className="flex-1 min-w-0">
                                <RequirementOptions options={options} />
                                {isMet ? (
                                  <p className="text-xs mt-0.5 flex items-center gap-1 text-primary">
                                    <Check className="h-2.5 w-2.5" />
                                    Requirement met
                                  </p>
                                ) : isPartial ? (
                                  <p className="text-xs mt-0.5 flex items-center gap-1 text-orange-600">
                                    <AlertCircle className="h-2.5 w-2.5" />
                                    {reason || 'Partially met'}
                                  </p>
                                ) : (
                                  <p className="text-xs mt-0.5 flex items-center gap-1 text-destructive">
                                    <AlertCircle className="h-2.5 w-2.5" />
                                    {reason || 'Not taken in your diploma'}
                                  </p>
                                )}
                              </div>
                            </div>
                          </div>
                        )
                      })}
                  </div>
                </div>
              )}

              {/* Preferences */}
              <div className="space-y-3">
                <h4 className="font-semibold text-sm">
                  {isCoordinatorView ? "Student's Preferences" : 'Your Preferences'}
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {/* Field Preference */}
                  <div
                    className={cn(
                      'rounded-xl border-2 p-3',
                      matchResult.fieldMatch.isMatch
                        ? 'border-primary/20 bg-primary/5'
                        : 'border-destructive/20 bg-transparent'
                    )}
                  >
                    <div className="flex items-start gap-2">
                      <div
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                          matchResult.fieldMatch.isMatch ? 'bg-primary/10' : 'bg-muted'
                        )}
                      >
                        <FieldIcon
                          fieldName={program.fieldOfStudy.name}
                          className={cn(
                            'h-4 w-4',
                            matchResult.fieldMatch.isMatch ? 'text-primary' : 'text-destructive'
                          )}
                        />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm leading-tight truncate">
                          {program.fieldOfStudy.name}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {program.fieldOfStudy.description || 'Field of Study'}
                        </p>
                        {matchResult.fieldMatch.isMatch ? (
                          <p className="text-xs mt-0.5 flex items-center gap-1 text-primary">
                            <Check className="h-2.5 w-2.5" />
                            Matches your interests
                          </p>
                        ) : matchResult.fieldMatch.noPreferences ? (
                          <p className="text-xs mt-0.5 text-muted-foreground">No preferences set</p>
                        ) : (
                          <p className="text-xs mt-0.5 flex items-center gap-1 text-destructive">
                            <AlertCircle className="h-2.5 w-2.5" />
                            Outside your field preferences
                          </p>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Location Preference */}
                  <div
                    className={cn(
                      'rounded-xl border-2 p-3',
                      matchResult.locationMatch.isMatch
                        ? 'border-primary/20 bg-primary/5'
                        : 'border-destructive/20 bg-transparent'
                    )}
                  >
                    <div className="flex items-start gap-2">
                      <div
                        className={cn(
                          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
                          matchResult.locationMatch.isMatch ? 'bg-primary/10' : 'bg-muted'
                        )}
                      >
                        <span className="text-base">{program.country.flagEmoji || '🌍'}</span>
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm leading-tight">{program.country.name}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {program.city || 'Location'}
                        </p>
                        {matchResult.locationMatch.isMatch ? (
                          <p className="text-xs mt-0.5 flex items-center gap-1 text-primary">
                            <Check className="h-2.5 w-2.5" />
                            Preferred location
                          </p>
                        ) : matchResult.locationMatch.noPreferences ? (
                          <p className="text-xs mt-0.5 text-muted-foreground">No preferences set</p>
                        ) : (
                          <p className="text-xs mt-0.5 flex items-center gap-1 text-destructive">
                            <AlertCircle className="h-2.5 w-2.5" />
                            Outside your location preferences
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </CardContent>
      )}
    </Wrapper>
  )
}
