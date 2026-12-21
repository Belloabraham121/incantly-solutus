/**
 * `createBoard(options)` (design 10): the one call a host makes. Tools, toolbar, icons, keys, menus, strings, theme, parts,
 * the pen, limits and read-only are all options; every option is checked once and a wrong entry is reported through
 * `onError` and left out (`tool_unknown`, `icon_invalid`, `shortcut_conflict`), never thrown. With no `container` it makes
 * the headless core: the store, the pages, the tools and the key map, for a server, a test or a host's own screen.
 */
import { BoardCore, registerBuiltInKinds } from '../core/board';
import type { BoardError, BoardResult } from '../core/errors';
import { boardError, ok } from '../core/errors';
import { loadBoard, saveBoard } from '../core/file';
import { KindRegistry } from '../core/kinds/def';
import type { Limits } from '../core/types';
import { ToolHost } from '../core/tools/host';
import { defaultTools, createOverlayState, defaultStyles } from '../core/tools/index';
import type { ToolContext, ToolList, ToolStyles } from '../core/tools/index';
import { SHAPE_TOOLS } from '../core/tools/index';
import { STYLE_PALETTE, StyleWatch, readStyle, writeStyle } from '../core/style';
import type { BoardStyle, StyleField, StylePalette, StyleValues } from '../core/style';
import { watchPages } from '../core/page-watch';
import type { PageChange } from '../core/page-watch';
import { pagePicture } from './picture';
import type { PictureOptions } from './picture';
import { createAgentKit } from './agent';
import type { AgentKit, AgentOption } from './agent';
import { mountBoardView } from './board-view';
import type { BoardView } from './board-view';
import { resolveShell, toolsFor } from './ui/shell';
import { sheetLookOf } from './ui/theme';
import type { Shell, ShellOptions } from './ui/shell';

export interface BoardOptions extends ShellOptions {
  /** Where the board goes on the page (web only); omit for the headless core. */
  readonly container?: HTMLElement;
  /** A saved board (the text of a `.incantly-board` file); a new board with one page when omitted. */
  readonly document?: string;
  /** The tools; default `defaultTools`. `defaultTools.without('star').with(myTool)` filters and extends a list. */
  readonly tools?: ToolList;
  /** Lower limits than the defaults (design 4). */
  readonly limits?: Partial<Limits>;
  /** Told of every error the board can only report: a bad option, `render_failed`, `figure_failed`. */
  readonly onError?: (error: BoardError) => void;
  /** Draw with Canvas 2D only. */
  readonly canvas2dOnly?: boolean;
  /** The agent (design 11): `{ transport }` or `{ server }`; without it the Ask tool says the agent is unavailable. */
  readonly agent?: AgentOption;
}

export interface Board {
  readonly core: BoardCore;
  readonly host: ToolHost;
  /** The checked customisation. */
  readonly shell: Shell;
  /** The view; undefined for a headless board. */
  readonly view: BoardView | undefined;
  /** The board's element on the page; undefined for a headless board. */
  readonly element: HTMLElement | undefined;
  /** The chosen tool's id. */
  readonly tool: string;
  /** Chooses a tool. `tool_unknown` (also sent to `onError`) when the id is not in the tool list. */
  setTool(id: string): BoardResult<undefined>;
  /** The agent: the runner of the board tools (`board_read`, `board`), the service, the circle to ask. Headless boards have it too. */
  readonly agent: AgentKit;
  /** The style of `tool` (default the chosen tool), or of the selection when the tool is not an ink or shape tool (design 10). */
  style(tool?: string): BoardStyle;
  /** Sets one style field for `tool` and the selected shapes (one undo step); `bad_argument`, also sent to `onError`, when wrong. */
  setStyle<F extends StyleField>(field: F, value: StyleValues[F], tool?: string): BoardResult<undefined>;
  /** Calls `fn` at a tool switch, a selection change, a change of a selected shape and a style change; gives the stop. */
  onStyle(fn: (style: BoardStyle) => void): () => void;
  /** The colours, widths, fills, dashes, fonts and nibs of the built-in style bar. */
  readonly palette: StylePalette;
  /** The whole page `pageId`, current or not, fitted on its paper, as a PNG data URL (`render_failed` with no document). */
  picture(pageId: string, options: PictureOptions): BoardResult<string>;
  /** Calls `fn` when the current page, the list of pages, or what is on a page changes; gives the stop. */
  onPages(fn: (change: PageChange) => void): () => void;
  /** The whole board as the text of a `.incantly-board` file. */
  save(): BoardResult<string>;
  dispose(): void;
}

/** A tool context with no screen: no camera drawing, no frames. The tools still run on the core. */
function headlessContext(core: BoardCore, kit: AgentKit): ToolContext {
  return {
    core,
    circle: kit.circle,
    styles: defaultStyles(),
    overlay: createOverlayState(),
    camera: () => core.camera,
    requestFrame: () => undefined,
    strokeEnded: () => undefined,
    strokeDropped: () => undefined,
  };
}

/** Makes a board. Returns an error (never throws) when the saved board cannot be read. */
export function createBoard(options: BoardOptions = {}): BoardResult<Board> {
  const report = (e: BoardError): void => {
    try {
      options.onError?.(e);
    } catch {
      // a host's listener that throws does not stop the board
    }
  };
  const tools = toolsFor(options.tools ?? defaultTools, options.readOnly === true);
  const shell = resolveShell(options, tools, report);
  const kinds = new KindRegistry();
  registerBuiltInKinds(kinds);
  let core: BoardCore;
  if (options.document !== undefined) {
    const loaded = loadBoard(options.document, { kinds, ...(options.limits !== undefined ? { limits: options.limits } : {}) });
    if (!loaded.ok) return loaded;
    const made = BoardCore.create({ store: loaded.value.store, onError: report });
    if (!made.ok) return made;
    core = made.value;
  } else {
    const made = BoardCore.create({ kinds, ...(options.limits !== undefined ? { limits: options.limits } : {}), onError: report });
    if (!made.ok) return made;
    core = made.value;
  }
  if (options.container === undefined) {
    const kit = createAgentKit(core, options.agent, { onError: report });
    const context = headlessContext(core, kit);
    const host = new ToolHost(context, tools, options.readOnly === true ? 'hand' : 'pen', shell.keys);
    const style = headlessStyle(core, host, shell, context.styles, options.readOnly === true, report);
    return ok(boardOf(core, host, shell, undefined, kit, report, style, () => {
      style.watch.dispose();
      core.dispose();
    }));
  }
  const mounted = mountBoardView({
    container: options.container,
    core,
    tools,
    shell,
    onError: report,
    ...(options.agent !== undefined ? { agent: options.agent } : {}),
    ...(options.canvas2dOnly === true ? { canvas2dOnly: true } : {}),
  });
  if (!mounted.ok) return mounted;
  const view = mounted.value;
  return ok(boardOf(core, view.host, shell, view, view.agent, report, view, () => {
    view.dispose();
    core.dispose();
  }));
}

/** What `Board` forwards for its style and pages: the view's, or the headless board's own. */
type StyleParts = Pick<Board, 'style' | 'setStyle' | 'onStyle' | 'picture' | 'onPages'>;

/** The style API of a board with no screen: the same reads and writes on the headless context's styles. */
function headlessStyle(core: BoardCore, host: ToolHost, shell: Shell, styles: ToolStyles, readOnly: boolean, report: (e: BoardError) => void): StyleParts & { readonly watch: StyleWatch } {
  const shapeTools: ReadonlySet<string> = new Set(SHAPE_TOOLS.map((t) => t.id));
  const watch = new StyleWatch(core, host, () => readStyle(core, styles, host.tool, shapeTools));
  return {
    watch,
    style: (tool) => readStyle(core, styles, tool ?? host.tool, shapeTools),
    setStyle: (field, value, tool) => {
      const done = readOnly ? boardError('bad_argument', 'This board is read only.') : writeStyle(core, styles, tool ?? host.tool, shapeTools, field, value);
      if (!done.ok) report(done);
      else watch.changed();
      return done;
    },
    onStyle: (fn) => watch.on(fn),
    picture: (pageId, opts) => pagePicture(core, typeof document === 'undefined' ? undefined : document, () => null, pageId, opts, sheetLookOf(shell.theme.vars)),
    onPages: (fn) => watchPages(core, fn),
  };
}

function boardOf(core: BoardCore, host: ToolHost, shell: Shell, view: BoardView | undefined, agent: AgentKit, report: (e: BoardError) => void, style: StyleParts, end: () => void): Board {
  return {
    core,
    host,
    shell,
    view,
    element: view?.element,
    agent,
    get tool(): string {
      return host.tool;
    },
    setTool: (id) => {
      const done = host.setTool(id);
      if (!done.ok) report(done);
      return done;
    },
    style: (tool) => style.style(tool),
    setStyle: (field, value, tool) => style.setStyle(field, value, tool),
    onStyle: (fn) => style.onStyle(fn),
    palette: STYLE_PALETTE,
    picture: (pageId, opts) => style.picture(pageId, opts),
    onPages: (fn) => style.onPages(fn),
    save: () => saveBoard(core.store),
    dispose: end,
  };
}
