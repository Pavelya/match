import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it, vi } from 'vitest'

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

import { Breadcrumbs } from './Breadcrumbs'
import { programTrail } from './trail'

// A university's page is made on request, so prefetching it reads the database (MAINT 5.52);
// Explore and the guides are prefetched as before
it('prefetches every step of the trail but the university', () => {
  const trail = programTrail(
    { code: 'CA', name: 'Canada' },
    { id: 'uoft', name: 'University of Toronto' }
  )
  renderToStaticMarkup(<Breadcrumbs trail={trail} />)
  expect(linkProps).toEqual([
    { href: '/programs/search', prefetch: undefined },
    { href: '/study-in-canada-with-ib-diploma', prefetch: undefined },
    { href: '/universities/uoft', prefetch: false }
  ])
})
