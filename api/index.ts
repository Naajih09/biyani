import { handleHttp } from '../server/http.js'

/**
 * Single Vercel serverless function for the whole API.
 * vercel.json rewrites /api/:path* -> /api/index?__path=:path* so the
 * Hobby plan's 12-function limit is never hit as routes grow.
 * server/http.ts reconstructs the original pathname from __path.
 */
export default handleHttp
