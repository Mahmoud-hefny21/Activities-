// Where to go after signing in. Only same-site paths are ever followed (no open redirect):
// anything else, or no ?redirect= at all, goes to the home page.
export function studentReturnTarget(search, origin) {
  const target = new URLSearchParams(search).get('redirect') || '/';
  try {
    const parsed = new URL(target, origin);
    // "/.//host" normalizes to "//host", which a browser reads as another site.
    return target.startsWith('/') && parsed.origin === origin && !parsed.pathname.startsWith('//')
      ? `${parsed.pathname}${parsed.search}${parsed.hash}`
      : '/';
  } catch {
    return '/';
  }
}

// After Google sign-in: staff accounts go to the dashboard the server names (same site only);
// students, and anything unexpected, use the ?redirect= rule above.
export function googleReturnTarget(result, search, origin) {
  if (!result?.authenticated || result.role === 'student' || typeof result.redirect !== 'string')
    return studentReturnTarget(search, origin);
  try {
    const target = new URL(result.redirect, origin);
    if (result.redirect.startsWith('/') && target.origin === origin && !target.pathname.startsWith('//'))
      return target.pathname + target.search + target.hash;
  } catch {
    /* Fall back to the same-site return link. */
  }
  return studentReturnTarget(search, origin);
}

// Admin sign-in: ?returnTo= may only name an admin tool page (/admin or /admin/<tool>, with an
// optional query), never the sign-in page or the retired /admin/global; anything else is /admin.
export function adminDestination(search) {
  const target = new URLSearchParams(search).get('returnTo') || '/admin';
  return /^\/admin(?:\/(?!login(?:\?|$)|global(?:\?|$))[a-z-]+)?(?:\?[^#]*)?$/.test(target) ? target : '/admin';
}
