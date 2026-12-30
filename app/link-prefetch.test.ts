import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { describe, expect, it } from 'vitest'

// Every link to a program or a university says `prefetch={false}` (MAINT 5.52). Both pages are made
// on request, so in production Next would run the page's metadata for each link on screen: six
// queries for a program and four for a university, for a page nobody opened. A click loses
// nothing, since the page itself was never prefetched. Prefetching a static page reads nothing,
// so those links keep the default.

/** The start of a template that addresses one program or one university */
const ROUTE = /^\/(programs|universities)\/$/

interface FoundLink {
  /** "components/match/MatchCard.tsx:54" */
  at: string
  prefetchOff: boolean
}

function sourceFiles(dir: string): string[] {
  return readdirSync(path.join(process.cwd(), dir), { withFileTypes: true, recursive: true })
    .filter((entry) => entry.isFile() && /(?<!\.test)\.tsx?$/.test(entry.name))
    .map((entry) => path.relative(process.cwd(), path.join(entry.parentPath, entry.name)))
    .filter((file) => !file.startsWith('app/generated/'))
    .sort()
}

/** Whether a tag or an object sets `prefetch` to false */
function prefetchOff(holder: ts.JsxAttributes | ts.ObjectLiteralExpression): boolean {
  return holder.properties.some((property) => {
    if (property.name?.getText() !== 'prefetch') return false
    if (ts.isPropertyAssignment(property)) {
      return property.initializer.kind === ts.SyntaxKind.FalseKeyword
    }
    if (!ts.isJsxAttribute(property)) return false
    const value = property.initializer
    return (
      value !== undefined &&
      ts.isJsxExpression(value) &&
      value.expression?.kind === ts.SyntaxKind.FalseKeyword
    )
  })
}

/** What an address is given to, past the brackets and choices around it: `a ? x : y`, `a ?? b` */
function receiver(node: ts.Node): ts.Node {
  let parent = node.parent
  while (
    ts.isParenthesizedExpression(parent) ||
    ts.isConditionalExpression(parent) ||
    ts.isBinaryExpression(parent) ||
    ts.isJsxExpression(parent)
  ) {
    parent = parent.parent
  }
  return parent
}

/**
 * The links to one program or university in a file: a tag's `href`, a crumb's, or a name given the
 * address first and used as an `href` later. An address passed to a function is not a link: it is
 * where sign-in or first run comes back to.
 */
function linksIn(file: string, source: string): FoundLink[] {
  const tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX)
  const links: FoundLink[] = []
  const names = new Set<string>()

  const visit = (node: ts.Node, isAddress: (node: ts.Node) => boolean) => {
    if (isAddress(node)) {
      const to = receiver(node)
      if (ts.isVariableDeclaration(to)) names.add(to.name.getText())
      const holder =
        (ts.isJsxAttribute(to) || ts.isPropertyAssignment(to)) && to.name.getText() === 'href'
          ? to.parent
          : null
      if (holder && (ts.isJsxAttributes(holder) || ts.isObjectLiteralExpression(holder))) {
        const line = tree.getLineAndCharacterOfPosition(node.getStart()).line + 1
        links.push({ at: `${file}:${line}`, prefetchOff: prefetchOff(holder) })
      }
    }
    ts.forEachChild(node, (child) => visit(child, isAddress))
  }

  visit(tree, (node) => ts.isTemplateExpression(node) && ROUTE.test(node.head.text))
  visit(tree, (node) => ts.isIdentifier(node) && names.has(node.text))
  return links
}

describe('links to a program or a university', () => {
  const links = ['app', 'components', 'lib'].flatMap((dir) =>
    sourceFiles(dir).flatMap((file) => linksIn(file, readFileSync(file, 'utf8')))
  )

  it('are found', () => {
    const files = new Set(links.map((link) => link.at.split(':')[0]))
    expect(files).toContain('components/explore/ResultRow.tsx')
    expect(files).toContain('components/match/MatchCard.tsx')
    expect(files).toContain('components/detail/trail.ts')
  })

  it.each(links.map((link) => [link.at, link.prefetchOff]))('%s does not prefetch', (_, off) => {
    expect(off).toBe(true)
  })
})

describe('the check itself', () => {
  const off = (source: string) => linksIn('x.tsx', source).map((link) => link.prefetchOff)

  it('sees a link however its address is written', () => {
    expect(off('<Link href={`/programs/${id}`} />')).toEqual([false])
    expect(off('<Link href={`/programs/${id}`} prefetch />')).toEqual([false])
    expect(off('<Link href={a ? `/universities/${id}` : b} prefetch={null} />')).toEqual([false])
    expect(off('const to = a ? b : `/programs/${id}`; x = <Link href={to} />')).toEqual([false])
    expect(off('x = { label, href: `/universities/${id}` }')).toEqual([false])
  })

  it('accepts one that does not prefetch', () => {
    expect(off('<Link href={`/programs/${id}`} prefetch={false} />')).toEqual([true])
    expect(off('const to = `/programs/${id}`; x = <Link href={to} prefetch={false} />')).toEqual([
      true
    ])
    expect(off('x = { href: `/universities/${id}`, prefetch: false }')).toEqual([true])
  })

  it('leaves other addresses alone', () => {
    expect(off('<Link href="/programs/search" />')).toEqual([])
    expect(off('<Link href={`/programs/search?q=${q}`} />')).toEqual([])
    expect(off('<Link href={`/admin/programs/${id}`} />')).toEqual([])
    expect(off('<Link href={signInTo(`/programs/${id}`)} />')).toEqual([])
  })
})
