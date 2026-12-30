import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { universitiesLine, type GuideUniversity } from '@/lib/guides/universities'
import { plural } from '@/lib/universities/details'

/*
 * A guide's universities (MAINT 7.9, board "D4.12 Guide · universities", approved 30 December
 * 2026): one panel, one column, each row one link to the university's page. A server component, as
 * the rest of the guide, so the links are in the HTML and it sends no JavaScript of its own. It
 * doesn't hold its press while a page loads, for the reason in components/ds/Card.tsx (CardLink).
 *
 * No prefetch: a university's page is made on request, so prefetching a row on screen runs that
 * page's metadata, four queries each, for a page nobody opened.
 */

export const UNIVERSITIES_ID = 'universities'
export const UNIVERSITIES_LABEL = 'Universities'

export function GuideUniversities({
  country,
  universities,
  className
}: {
  /** As a sentence reads it: "the USA" */
  country: string
  universities: GuideUniversity[]
  className?: string
}) {
  const heading = `${UNIVERSITIES_ID}-heading`
  return (
    <section id={UNIVERSITIES_ID} aria-labelledby={heading} className={className}>
      <h2 id={heading} className="mb-1 text-h1">
        Universities in {country} on IB Match
      </h2>
      <p className="text-body-l text-muted-foreground">
        {universitiesLine(universities, country)} Each university’s page lists its programs and what
        each one asks of IB students.
      </p>
      <ul aria-labelledby={heading} className="rounded-card border border-border bg-card">
        {universities.map((university) => (
          <li
            key={university.id}
            className="not-first:border-t not-first:border-border first:*:rounded-t-card last:*:rounded-b-card"
          >
            <Link
              href={`/universities/${university.id}`}
              prefetch={false}
              className="group/row press-lg grid min-h-16 grid-cols-[minmax(0,1fr)_1.25rem] items-center gap-x-4 px-4 py-3 hover:bg-muted md:px-5 pressed:bg-border"
            >
              <span className="flex min-w-0 flex-col">
                <span className="text-h3 break-words text-foreground underline-offset-3 group-hover/row:underline">
                  {university.name}
                </span>{' '}
                <span className="text-body text-muted-foreground tabular-nums">
                  {university.city} · {plural(university.programs, 'program')}
                </span>
              </span>
              <ChevronRight aria-hidden="true" size={20} strokeWidth={2} className="text-ink-3" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}
