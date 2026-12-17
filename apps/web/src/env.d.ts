declare namespace NodeJS {
  interface ProcessEnv {
    NEXT_PUBLIC_ANSWEL_DEFAULT_BACKEND_URL?: string;
    NEXT_PUBLIC_ANSWEL_PUBLIC_API_URL?: string;
    NEXT_PUBLIC_CONVEX_URL?: string;
    NEXT_PUBLIC_ANSWEL_ERRORS_DSN?: string;
    NEXT_PUBLIC_ANSWEL_SOURCE_COMMIT?: string;
  }
}
