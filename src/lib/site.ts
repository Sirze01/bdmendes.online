// Server-side only: read at build time (Docker passes NAME as a build arg,
// `astro dev` reads it from .env).
export const BIRTHDAY_NAME: string =
  import.meta.env.NAME || process.env.NAME || "the birthday person";
