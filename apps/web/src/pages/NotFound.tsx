import { Link, useRouteError } from 'react-router-dom';
import { Empty } from '../components/ui';

export function NotFound() {
  return (
    <div className="panel">
      <Empty title="This page doesn’t exist" action={<Link className="btn" to="/">Go to overview</Link>}>
        The link may be out of date, or the app was removed.
      </Empty>
    </div>
  );
}

/** Shown instead of a blank page if a screen crashes. */
export function RouteError() {
  const error = useRouteError() as Error | undefined;
  return (
    <div style={{ padding: 32 }}>
      <div className="panel">
        <Empty title="This screen hit an error" action={<a className="btn" href="/">Reload ASO Studio</a>}>
          {error?.message ?? 'Unknown error.'} Your data is safe; reloading usually fixes it.
        </Empty>
      </div>
    </div>
  );
}
