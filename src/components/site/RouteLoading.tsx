import { LoadingLogo } from "./LoadingLogo";

/**
 * Shown inside the layout (header and footer stay) while a page loads on navigation. It is added per page folder, not once for
 * `[lang]`, because a loading boundary makes the response stream with status 200 and would turn the 404 of unknown pages
 * (`[...rest]`, blog and `for` slugs, bad bot tokens) into a soft 404.
 */
export function RouteLoading() {
  return <LoadingLogo size={64} className="container-x min-h-[60vh]" />;
}
