/**
 * Page changes for a host's page list or rail (design 10, "Pages"): the current page moved, the list changed (a page added,
 * removed, renamed, moved, or its paper or layout changed), or what is on some pages changed (their pictures are old).
 * DOM-free; one listener sees each change once, after the store has it.
 */
import type { BoardCore } from './board';
import type { BoardRecord, Diff } from './types';

export interface PageChange {
  /** `current`: another page is current. `list`: the pages or their settings. `content`: the shapes on `pages`. */
  readonly kind: 'current' | 'list' | 'content';
  /** The pages the change is about: the new current page, the pages added, removed or changed, or the pages whose shapes changed. */
  readonly pages: readonly string[];
}

const pageOfShape = (r: BoardRecord): string | undefined => (r.id.startsWith('shape:') ? (r as { page?: string }).page : undefined);

/** What a store diff changed, by page: the page records, and the pages whose shapes changed. */
function changesOf(diff: Diff): { list: Set<string>; content: Set<string> } {
  const list = new Set<string>();
  const content = new Set<string>();
  const see = (r: BoardRecord): void => {
    if (r.id.startsWith('page:')) list.add(r.id);
    const page = pageOfShape(r);
    if (page !== undefined) content.add(page);
  };
  for (const r of diff.added) see(r);
  for (const r of diff.removed) see(r);
  for (const u of diff.updated) {
    see(u.before);
    see(u.after);
  }
  return { list, content };
}

/** Calls `fn` at each page change; gives the function that stops it. A listener that throws does not stop the board. */
export function watchPages(core: BoardCore, fn: (change: PageChange) => void): () => void {
  const tell = (change: PageChange): void => {
    try {
      fn(change);
    } catch {
      // a host's listener that throws does not stop the board
    }
  };
  const stopCurrent = core.pages.onCurrent((page) => tell({ kind: 'current', pages: page === null ? [] : [page] }));
  const stopStore = core.store.on((diff) => {
    const { list, content } = changesOf(diff);
    if (list.size > 0) tell({ kind: 'list', pages: [...list] });
    if (content.size > 0) tell({ kind: 'content', pages: [...content] });
  });
  return () => {
    stopCurrent();
    stopStore();
  };
}
