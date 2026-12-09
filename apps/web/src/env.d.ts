/// <reference types="astro/client" />

interface ImportMetaEnv {
  readonly PUBLIC_UBIGO_REPO?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

declare namespace App {
  interface Locals {
    jsonLd?: unknown;
  }
}
