import type paper from 'paper';
import paperCorePkg from 'paper/dist/paper-core.js';

const paperLib: typeof paper =
  'PaperScope' in paperCorePkg
    ? (paperCorePkg as unknown as typeof paper)
    : (paperCorePkg as unknown as { default: typeof paper }).default;

export type HeadlessPaperScope = paper.PaperScope;

// PaperScope tanpa View/Canvas agar berjalan identik di Node.js dan Browser.
export function createHeadlessPaperScope(): HeadlessPaperScope {
  const scope = new paperLib.PaperScope();
  scope.settings.insertItems = false;
  new scope.Project(undefined as unknown as HTMLCanvasElement);
  return scope;
}
